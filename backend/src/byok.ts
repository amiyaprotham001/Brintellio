import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

export type FeatureEntitlementCheck = (ownerId: string, featureKey: string) => Promise<boolean>;
export type StoredCredential = {
  ownerId: string;
  providerId: string;
  ciphertext: string | null;
  keyVersion: number;
  credentialVersion: number;
  status: "active" | "revoked";
  updatedAt: string;
};

export type ByokRepository = {
  get(ownerId: string, providerId: string): Promise<StoredCredential | null>;
  put(credential: StoredCredential): Promise<void>;
  revoke(ownerId: string, providerId: string, updatedAt: string): Promise<void>;
  delete(ownerId: string, providerId: string): Promise<void>;
};

export type CredentialValidator = { validate(key: Buffer): Promise<boolean> };
export type Keyring = { currentVersion: number; keys: ReadonlyMap<number, Buffer> };

export function parseKeyringJson(value: string): Keyring {
  let parsed: unknown;
  try { parsed = JSON.parse(value); }
  catch { throw new Error("BYOK encryption keyring is invalid"); }
  if (typeof parsed !== "object" || parsed === null) throw new Error("BYOK encryption keyring is invalid");
  const record = parsed as { currentVersion?: unknown; keys?: unknown };
  if (!Number.isSafeInteger(record.currentVersion) || (record.currentVersion as number) < 1
    || typeof record.keys !== "object" || record.keys === null || Array.isArray(record.keys)) {
    throw new Error("BYOK encryption keyring is invalid");
  }
  const keys = new Map<number, Buffer>();
  for (const [versionText, encoded] of Object.entries(record.keys)) {
    const version = Number(versionText);
    if (!/^[1-9]\d*$/.test(versionText) || !Number.isSafeInteger(version) || typeof encoded !== "string"
      || !/^[A-Za-z0-9_-]{43}$/.test(encoded)) throw new Error("BYOK encryption keyring is invalid");
    const key = Buffer.from(encoded, "base64url");
    if (key.length !== 32) throw new Error("BYOK encryption keyring is invalid");
    keys.set(version, key);
  }
  if (!keys.has(record.currentVersion as number)) throw new Error("BYOK current encryption key is unavailable");
  return { currentVersion: record.currentVersion as number, keys };
}

function assertKeyring(keyring: Keyring) {
  if (!Number.isInteger(keyring.currentVersion) || keyring.currentVersion < 1 || !keyring.keys.has(keyring.currentVersion)
    || [...keyring.keys.entries()].some(([version, key]) => !Number.isInteger(version) || version < 1 || key.length !== 32)) {
    throw new Error("BYOK keyring must contain versioned 32-byte AES-256 keys");
  }
}

function credentialContext(ownerId: string, providerId: string, keyVersion: number, credentialVersion: number) {
  return Buffer.from(JSON.stringify(["brintellio-byok-v2", ownerId, providerId, keyVersion, credentialVersion]));
}

function encrypt(plaintext: Buffer, key: Buffer, context: Buffer) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(context);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return ["v2", iv, cipher.getAuthTag(), ciphertext].map((part) => typeof part === "string" ? part : part.toString("base64url")).join(".");
}

function decrypt(encoded: string, key: Buffer, context: Buffer) {
  const [version, ivText, tagText, ciphertextText, ...extra] = encoded.split(".");
  if (version !== "v2" || !ivText || !tagText || !ciphertextText || extra.length > 0) throw new Error("Invalid encrypted credential");
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivText, "base64url"));
  decipher.setAAD(context);
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(ciphertextText, "base64url")), decipher.final()]);
}

export class ByokService {
  constructor(
    private readonly repository: ByokRepository,
    private readonly allowsFeature: FeatureEntitlementCheck,
    private readonly validators: ReadonlyMap<string, CredentialValidator>,
    private readonly keyring: Keyring,
    private readonly now = () => new Date().toISOString(),
  ) { assertKeyring(keyring); }

  async register(ownerId: string, providerId: string, submittedKey: string): Promise<{ providerId: string; credentialVersion: number; status: "active" }> {
    if (!await this.allowsFeature(ownerId, "byok")) throw new Error("BYOK entitlement is unavailable");
    const validator = this.validators.get(providerId);
    if (!validator || submittedKey.length < 16 || submittedKey.length > 8_192) throw new Error("Provider credential is invalid");
    const key = Buffer.from(submittedKey, "utf8");
    try {
      let valid: boolean;
      const validationKey = Buffer.from(key);
      try { valid = await validator.validate(validationKey); }
      catch { throw new Error("Provider credential is invalid"); }
      finally { validationKey.fill(0); }
      if (!valid) throw new Error("Provider credential is invalid");
      const previous = await this.repository.get(ownerId, providerId);
      const credentialVersion = (previous?.credentialVersion ?? 0) + 1;
      await this.repository.put({
        ownerId,
        providerId,
        ciphertext: encrypt(key, this.keyring.keys.get(this.keyring.currentVersion)!, credentialContext(ownerId, providerId, this.keyring.currentVersion, credentialVersion)),
        keyVersion: this.keyring.currentVersion,
        credentialVersion,
        status: "active",
        updatedAt: this.now(),
      });
      return { providerId, credentialVersion, status: "active" };
    } finally { key.fill(0); }
  }

  async withCredential<T>(ownerId: string, providerId: string, operation: (credential: Buffer) => Promise<T>): Promise<T> {
    if (!await this.allowsFeature(ownerId, "byok")) throw new Error("BYOK entitlement is unavailable");
    const record = await this.repository.get(ownerId, providerId);
    if (!record || record.ownerId !== ownerId || record.providerId !== providerId || record.status !== "active" || !record.ciphertext) throw new Error("Provider credential is unavailable");
    const key = this.keyring.keys.get(record.keyVersion);
    if (!key) throw new Error("Provider credential key version is unavailable");
    const plaintext = decrypt(record.ciphertext, key, credentialContext(ownerId, providerId, record.keyVersion, record.credentialVersion));
    try { return await operation(plaintext); }
    finally { plaintext.fill(0); }
  }

  async rotate(ownerId: string, providerId: string): Promise<number> {
    if (!await this.allowsFeature(ownerId, "byok")) throw new Error("BYOK entitlement is unavailable");
    const record = await this.repository.get(ownerId, providerId);
    if (!record || record.ownerId !== ownerId || record.status !== "active" || !record.ciphertext) throw new Error("Provider credential is unavailable");
    const oldKey = this.keyring.keys.get(record.keyVersion);
    if (!oldKey) throw new Error("Provider credential key version is unavailable");
    const plaintext = decrypt(record.ciphertext, oldKey, credentialContext(ownerId, providerId, record.keyVersion, record.credentialVersion));
    try {
      const credentialVersion = record.credentialVersion + 1;
      await this.repository.put({
        ...record,
        ciphertext: encrypt(plaintext, this.keyring.keys.get(this.keyring.currentVersion)!, credentialContext(ownerId, providerId, this.keyring.currentVersion, credentialVersion)),
        keyVersion: this.keyring.currentVersion,
        credentialVersion,
        updatedAt: this.now(),
      });
      return credentialVersion;
    } finally { plaintext.fill(0); }
  }

  async revoke(ownerId: string, providerId: string): Promise<void> {
    await this.repository.revoke(ownerId, providerId, this.now());
  }

  async status(ownerId: string, providerId: string): Promise<{ providerId: string; credentialVersion: number; status: "active" | "revoked" } | null> {
    const record = await this.repository.get(ownerId, providerId);
    if (!record || record.ownerId !== ownerId || record.providerId !== providerId) return null;
    return { providerId, credentialVersion: record.credentialVersion, status: record.status };
  }

  async delete(ownerId: string, providerId: string): Promise<void> {
    await this.repository.delete(ownerId, providerId);
  }
}
