import { randomUUID } from "node:crypto";
import type { Logger } from "pino";

export type AccountDeletionPhase = "quiesce" | "retain_billing" | "delete_storage" | "purge_private_data" | "delete_auth";
export type AccountDeletionRequest = {
  id: string;
  ownerId: string;
  phase: AccountDeletionPhase;
  attempts: number;
};

export type AccountDeletionRepository = {
  request(ownerId: string, accessToken: string): Promise<{ id: string; status: string }>;
  claim(workerId: string): Promise<AccountDeletionRequest | null>;
  heartbeat(requestId: string, workerId: string): Promise<void>;
  prepare(requestId: string, workerId: string): Promise<boolean>;
  retainBilling(requestId: string, workerId: string): Promise<void>;
  purgePrivateData(requestId: string, workerId: string): Promise<void>;
  setPhase(requestId: string, workerId: string, phase: Exclude<AccountDeletionPhase, "quiesce">): Promise<void>;
  defer(requestId: string, workerId: string, seconds: number): Promise<void>;
  fail(requestId: string, workerId: string, code: string, retrySeconds: number): Promise<void>;
  complete(requestId: string, workerId: string): Promise<void>;
  purgeExpiredBillingRecords(): Promise<void>;
};

export type AccountDeletionProvider = {
  blockUser(ownerId: string): Promise<void>;
  deleteOwnerObjects(ownerId: string): Promise<void>;
  deleteAuthUser(ownerId: string): Promise<void>;
};

export class AccountDeletionError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "AccountDeletionError";
  }
}

export class AccountDeletionService {
  private readonly workerId = randomUUID();
  private stopping = false;
  private running = false;
  private wakePoll: (() => void) | null = null;
  private lastRetentionSweep = 0;

  constructor(
    private readonly repository: AccountDeletionRepository,
    private readonly provider: AccountDeletionProvider,
    private readonly logger: Logger,
    private readonly pollIntervalMs = 5_000,
  ) {}

  async request(ownerId: string, accessToken: string): Promise<{ id: string; status: string }> {
    const request = await this.repository.request(ownerId, accessToken);
    try {
      await this.provider.blockUser(ownerId);
    } catch {
      this.logger.warn({ requestId: request.id }, "account block deferred to deletion worker");
    }
    return request;
  }

  async runOnce(): Promise<boolean> {
    if (this.stopping || this.running) return false;
    this.running = true;
    try {
      if (Date.now() - this.lastRetentionSweep >= 24 * 60 * 60 * 1_000) {
        try {
          await this.repository.purgeExpiredBillingRecords();
          this.lastRetentionSweep = Date.now();
        } catch {
          this.lastRetentionSweep = Date.now();
          this.logger.warn("expired billing retention cleanup failed");
        }
      }
      const request = await this.repository.claim(this.workerId);
      if (!request) return false;
      const heartbeat = setInterval(() => {
        void this.repository.heartbeat(request.id, this.workerId).catch(() => {
          this.logger.warn({ requestId: request.id }, "account deletion lease heartbeat failed");
        });
      }, 30_000);
      heartbeat.unref();
      try {
        await this.process(request);
      } catch (error) {
        const code = error instanceof AccountDeletionError ? error.code : "ACCOUNT_DELETION_STEP_FAILED";
        const retrySeconds = Math.min(3_600, 2 ** Math.min(request.attempts, 10));
        await this.repository.fail(request.id, this.workerId, code, retrySeconds);
        this.logger.warn({ requestId: request.id, errorCode: code }, "account deletion step failed");
      } finally {
        clearInterval(heartbeat);
      }
      return true;
    } finally {
      this.running = false;
    }
  }

  async start(): Promise<void> {
    while (!this.stopping) {
      try {
        const processed = await this.runOnce();
        if (!processed && !this.stopping) await this.waitForNextPoll();
      } catch {
        this.logger.error("account deletion worker poll failed");
        if (!this.stopping) await this.waitForNextPoll();
      }
    }
  }

  stop(): void {
    this.stopping = true;
    this.wakePoll?.();
  }

  private async process(request: AccountDeletionRequest): Promise<void> {
    await this.provider.blockUser(request.ownerId);
    let phase = request.phase;

    if (phase === "quiesce") {
      if (!await this.repository.prepare(request.id, this.workerId)) {
        await this.repository.defer(request.id, this.workerId, 10);
        return;
      }
      await this.advance(request.id, "retain_billing");
      phase = "retain_billing";
    }
    if (phase === "retain_billing") {
      await this.repository.retainBilling(request.id, this.workerId);
      await this.advance(request.id, "purge_private_data");
      phase = "purge_private_data";
    }
    if (phase === "purge_private_data") {
      await this.repository.purgePrivateData(request.id, this.workerId);
      await this.advance(request.id, "delete_auth");
      phase = "delete_auth";
    }
    if (phase === "delete_auth") {
      await this.provider.deleteAuthUser(request.ownerId);
      await this.advance(request.id, "delete_storage");
      phase = "delete_storage";
    }
    if (phase === "delete_storage") {
      await this.provider.deleteOwnerObjects(request.ownerId);
      await this.repository.complete(request.id, this.workerId);
    }
  }

  private async advance(requestId: string, phase: Exclude<AccountDeletionPhase, "quiesce">): Promise<void> {
    await this.repository.setPhase(requestId, this.workerId, phase);
  }

  private waitForNextPoll(): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.wakePoll = null;
        resolve();
      }, this.pollIntervalMs);
      timer.unref();
      this.wakePoll = () => {
        clearTimeout(timer);
        this.wakePoll = null;
        resolve();
      };
    });
  }
}
