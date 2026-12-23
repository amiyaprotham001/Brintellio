import { describe, expect, it } from "vitest";
import { AccountDeletionError, AccountDeletionService, type AccountDeletionRepository, type AccountDeletionRequest } from "../../src/account-deletion.js";
import { createLogger } from "../../src/logger.js";

const request: AccountDeletionRequest = {
  id: "10000000-0000-4000-8000-000000000001",
  ownerId: "20000000-0000-4000-8000-000000000002",
  phase: "quiesce",
  attempts: 1,
};

function createHarness(overrides: Partial<AccountDeletionRepository> = {}, providerOverrides: Partial<{
  blockUser(ownerId: string): Promise<void>;
  deleteOwnerObjects(ownerId: string): Promise<void>;
  deleteAuthUser(ownerId: string): Promise<void>;
}> = {}) {
  const calls: string[] = [];
  const repository: AccountDeletionRepository = {
    request: async () => ({ id: request.id, status: "queued" }),
    claim: async () => request,
    heartbeat: async () => { calls.push("heartbeat"); },
    prepare: async () => { calls.push("prepare"); return true; },
    retainBilling: async () => { calls.push("retainBilling"); },
    purgePrivateData: async () => { calls.push("purgePrivateData"); },
    setPhase: async (_id, _worker, phase) => { calls.push(`phase:${phase}`); },
    defer: async () => { calls.push("defer"); },
    fail: async (_id, _worker, code) => { calls.push(`fail:${code}`); },
    complete: async () => { calls.push("complete"); },
    purgeExpiredBillingRecords: async () => { calls.push("purgeExpiredBillingRecords"); },
    ...overrides,
  };
  const provider = {
    blockUser: async (id: string) => { calls.push(`block:${id}`); },
    deleteOwnerObjects: async (id: string) => { calls.push(`objects:${id}`); },
    deleteAuthUser: async (id: string) => { calls.push(`auth:${id}`); },
    ...providerOverrides,
  };
  const service = new AccountDeletionService(repository, provider, createLogger("silent"));
  return { service, calls, repository };
}

describe("account deletion worker", () => {
  it("removes storage and account data in durable, ordered phases", async () => {
    const { service, calls } = createHarness();
    expect(await service.runOnce()).toBe(true);
    expect(calls).toEqual([
      "purgeExpiredBillingRecords",
      `block:${request.ownerId}`,
      "prepare",
      "phase:retain_billing",
      "retainBilling",
      "phase:purge_private_data",
      "purgePrivateData",
      "phase:delete_auth",
      `auth:${request.ownerId}`,
      "phase:delete_storage",
      `objects:${request.ownerId}`,
      "complete",
    ]);
  });

  it("waits for active jobs before deleting private files or the Auth user", async () => {
    const { service, calls } = createHarness({ prepare: async () => { calls.push("prepare"); return false; } });
    expect(await service.runOnce()).toBe(true);
    expect(calls.slice(-3)).toEqual([`block:${request.ownerId}`, "prepare", "defer"]);
    expect(calls.some((call) => call.startsWith("objects:") || call.startsWith("auth:"))).toBe(false);
  });

  it("retries storage failures after Auth has already removed private database access", async () => {
    const { service, calls } = createHarness({}, {
      deleteOwnerObjects: async () => { calls.push("objects-failed"); throw new AccountDeletionError("ACCOUNT_DELETION_STORAGE_UNAVAILABLE"); },
    });
    expect(await service.runOnce()).toBe(true);
    expect(calls).toContain("fail:ACCOUNT_DELETION_STORAGE_UNAVAILABLE");
    expect(calls).toContain(`auth:${request.ownerId}`);
    expect(calls).not.toContain("complete");
  });

  it("resumes from the persisted phase without repeating completed retention", async () => {
    const resumed = { ...request, phase: "delete_storage" as const };
    const { service, calls } = createHarness({ claim: async () => resumed });
    expect(await service.runOnce()).toBe(true);
    expect(calls).not.toContain("prepare");
    expect(calls).not.toContain("retainBilling");
    expect(calls).toContain(`objects:${request.ownerId}`);
    expect(calls).not.toContain(`auth:${request.ownerId}`);
    expect(calls).toContain("complete");
  });

  it("creates an idempotent request and blocks the account immediately", async () => {
    const { service, calls } = createHarness();
    await expect(service.request(request.ownerId, "verified-token")).resolves.toEqual({ id: request.id, status: "queued" });
    expect(calls.slice(-1)).toEqual([`block:${request.ownerId}`]);
  });
});
