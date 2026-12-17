import { describe, expect, it, vi } from "vitest";
import { ByokService, parseKeyringJson, type ByokRepository, type CredentialValidator, type Keyring, type StoredCredential } from "../../src/byok.js";

class MemoryCredentialRepository implements ByokRepository {
  readonly entries = new Map<string, StoredCredential>();
  private key(ownerId: string, providerId: string) { return `${ownerId}:${providerId}`; }
  async get(ownerId: string, providerId: string) { return this.entries.get(this.key(ownerId, providerId)) ?? null; }
  async put(credential: StoredCredential) { this.entries.set(this.key(credential.ownerId, credential.providerId), structuredClone(credential)); }
  async revoke(ownerId: string, providerId: string, updatedAt: string) {
    const record = await this.get(ownerId, providerId);
    if (record) await this.put({ ...record, ciphertext: null, status: "revoked", updatedAt });
  }
  async delete(ownerId: string, providerId: string) { this.entries.delete(this.key(ownerId, providerId)); }
}

const userA = "10000000-0000-4000-8000-000000000001";
const userB = "20000000-0000-4000-8000-000000000002";
const keyV1 = Buffer.alloc(32, 1);
const keyV2 = Buffer.alloc(32, 2);
const initialKeyring: Keyring = { currentVersion: 1, keys: new Map([[1, keyV1]]) };

function setup(plan: "free" | "paid" | "pro" = "pro", validate: CredentialValidator["validate"] = async () => true) {
  const repository = new MemoryCredentialRepository();
  const validator = { validate: vi.fn(validate) };
  const service = new ByokService(repository, async () => plan === "pro", new Map([["test-provider", validator]]), initialKeyring);
  return { repository, validator, service };
}

describe("Pro BYOK credential lifecycle", () => {
  it("parses a versioned secret-manager keyring and rejects malformed or missing keys", () => {
    const keyV1Encoded = keyV1.toString("base64url");
    const keyV2Encoded = keyV2.toString("base64url");
    const parsed = parseKeyringJson(JSON.stringify({ currentVersion: 2, keys: { "1": keyV1Encoded, "2": keyV2Encoded } }));
    expect(parsed.currentVersion).toBe(2);
    expect(parsed.keys.get(1)).toEqual(keyV1);
    expect(parsed.keys.get(2)).toEqual(keyV2);
    expect(() => parseKeyringJson("not-json")).toThrow("BYOK encryption keyring is invalid");
    expect(() => parseKeyringJson(JSON.stringify({ currentVersion: 3, keys: { "1": keyV1Encoded } })))
      .toThrow("BYOK current encryption key is unavailable");
  });

  it.each(["free", "paid"] as const)("does not let %s users register keys", async (plan) => {
    const { service, repository, validator } = setup(plan);
    await expect(service.register(userA, "test-provider", "test-personal-provider-key"))
      .rejects.toThrow("BYOK entitlement is unavailable");
    expect(repository.entries.size).toBe(0);
    expect(validator.validate).not.toHaveBeenCalled();
  });

  it("allows Pro to validate and encrypt a key without returning plaintext", async () => {
    const { service, repository, validator } = setup();
    const result = await service.register(userA, "test-provider", "test-personal-provider-key");
    const stored = await repository.get(userA, "test-provider");
    expect(result).toEqual({ providerId: "test-provider", credentialVersion: 1, status: "active" });
    expect(validator.validate).toHaveBeenCalledOnce();
    expect(stored?.ciphertext).toBeTruthy();
    expect(stored?.ciphertext).not.toContain("test-personal-provider-key");
    expect(JSON.stringify(result)).not.toContain("test-personal-provider-key");
    const validatorBuffer = validator.validate.mock.calls[0]?.[0];
    expect(validatorBuffer?.every((byte) => byte === 0)).toBe(true);
    let decryptedBuffer: Buffer | undefined;
    await service.withCredential(userA, "test-provider", async (key) => {
      decryptedBuffer = key;
      return "used";
    });
    expect(decryptedBuffer?.every((byte) => byte === 0)).toBe(true);
    await expect(service.withCredential(userA, "test-provider", async (key) => key.toString("utf8")))
      .resolves.toBe("test-personal-provider-key");
  });

  it("rejects invalid keys and unknown providers without persisting credential material", async () => {
    const invalid = setup("pro", async () => false);
    await expect(invalid.service.register(userA, "test-provider", "test-personal-provider-key"))
      .rejects.toThrow("Provider credential is invalid");
    await expect(invalid.service.register(userA, "unregistered-provider", "test-personal-provider-key"))
      .rejects.toThrow("Provider credential is invalid");
    expect(invalid.repository.entries.size).toBe(0);

    const validatorFailure = setup("pro", async () => { throw new Error("test-personal-provider-key leaked"); });
    await expect(validatorFailure.service.register(userA, "test-provider", "test-personal-provider-key"))
      .rejects.toThrow("Provider credential is invalid");
  });

  it("isolates keys by owner and provider and does not fall back across users", async () => {
    const { service } = setup();
    await service.register(userA, "test-provider", "user-a-personal-provider-key");
    await expect(service.withCredential(userB, "test-provider", async () => "unexpected"))
      .rejects.toThrow("Provider credential is unavailable");
    await expect(service.withCredential(userA, "other-provider", async () => "unexpected"))
      .rejects.toThrow("Provider credential is unavailable");
  });

  it("cryptographically binds ciphertext to owner, provider, key version, and credential version", async () => {
    const { service, repository } = setup();
    await service.register(userA, "test-provider", "user-a-personal-provider-key");
    const record = await repository.get(userA, "test-provider");
    expect(record?.ciphertext).toMatch(/^v2\./);
    await repository.put({ ...record!, ownerId: userB });
    await expect(service.withCredential(userB, "test-provider", async () => "unexpected")).rejects.toThrow();

    await repository.put({ ...record!, providerId: "other-provider" });
    await expect(service.withCredential(userA, "other-provider", async () => "unexpected")).rejects.toThrow();

    await repository.put({ ...record!, credentialVersion: record!.credentialVersion + 1 });
    await expect(service.withCredential(userA, "test-provider", async () => "unexpected")).rejects.toThrow();
  });

  it("supports key rotation, revocation and permanent deletion", async () => {
    const repository = new MemoryCredentialRepository();
    const service = new ByokService(repository, async () => true, new Map([["test-provider", { validate: async () => true }]]), {
      currentVersion: 1,
      keys: new Map([[1, keyV1]]),
    });
    await service.register(userA, "test-provider", "test-personal-provider-key");
    const before = await repository.get(userA, "test-provider");
    const rotating = new ByokService(repository, async () => true, new Map(), {
      currentVersion: 2,
      keys: new Map([[1, keyV1], [2, keyV2]]),
    });
    await expect(rotating.rotate(userA, "test-provider")).resolves.toBe(2);
    const after = await repository.get(userA, "test-provider");
    expect(after?.keyVersion).toBe(2);
    expect(after?.ciphertext).not.toBe(before?.ciphertext);
    await expect(rotating.withCredential(userA, "test-provider", async (key) => key.toString("utf8")))
      .resolves.toBe("test-personal-provider-key");

    await rotating.revoke(userA, "test-provider");
    expect((await repository.get(userA, "test-provider"))?.ciphertext).toBeNull();
    await expect(rotating.withCredential(userA, "test-provider", async () => "unexpected"))
      .rejects.toThrow("Provider credential is unavailable");
    await rotating.delete(userA, "test-provider");
    expect(await repository.get(userA, "test-provider")).toBeNull();
  });

  it("requires a well-formed 32-byte encryption key", () => {
    expect(() => new ByokService(new MemoryCredentialRepository(), async () => true, new Map(), {
      currentVersion: 1,
      keys: new Map([[1, Buffer.alloc(16)]]),
    })).toThrow("32-byte AES-256 keys");
  });
});
