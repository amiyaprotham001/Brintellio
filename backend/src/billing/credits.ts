import type { BillingRepository } from "./repository.js";

export type CreditScope = { scopeKind: "user" | "workspace"; scopeId: string };

export class CreditLedgerService {
  constructor(private readonly repository: BillingRepository) {}

  grant(ownerId: string, scope: CreditScope, unit: string, units: number, idempotencyKey: string, sourceRef?: string) {
    if (!Number.isSafeInteger(units) || units <= 0) throw new Error("Credit grants must be positive integer units");
    return this.repository.grantCredits({ ownerId, ...scope, unit, units, idempotencyKey, ...(sourceRef ? { sourceRef } : {}) });
  }

  reserve(ownerId: string, scope: CreditScope, unit: string, units: number, idempotencyKey: string) {
    if (!Number.isSafeInteger(units) || units <= 0) throw new Error("Credit reservations must be positive integer units");
    return this.repository.reserveCredits({ ownerId, ...scope, unit, units, idempotencyKey });
  }

  settle(ownerId: string, reservationId: string, actualUnits: number, settlementKey: string) {
    if (!Number.isSafeInteger(actualUnits) || actualUnits < 0) throw new Error("Credit settlement units must be a non-negative integer");
    return this.repository.settleCredits({ ownerId, reservationId, actualUnits, settlementKey });
  }

  release(ownerId: string, reservationId: string, releaseKey: string) {
    return this.repository.releaseCredits({ ownerId, reservationId, releaseKey });
  }

  reverse(ownerId: string, entryId: string, units: number, idempotencyKey: string, sourceRef?: string) {
    if (!Number.isSafeInteger(units) || units <= 0) throw new Error("Credit reversals must be positive integer units");
    return this.repository.reverseCredits({ ownerId, entryId, units, idempotencyKey, ...(sourceRef ? { sourceRef } : {}) });
  }

  reconcile(ownerId: string, scope: CreditScope, unit: string) {
    return this.repository.reconcileCredits({ ownerId, ...scope, unit });
  }
}

export class UsageLimitService {
  constructor(private readonly repository: BillingRepository) {}

  async reserveForScope(ownerId: string, scope: CreditScope, limitKey: string, units: number, idempotencyKey: string) {
    const rows = await this.repository.reserveUsage({ ownerId, ...scope, limitKey, units, idempotencyKey });
    const result = rows[0];
    if (!result) throw new Error("Usage limit reservation returned no result");
    return { id: result.reservation_id, duplicate: result.duplicate, unit: result.unit };
  }

  async reserveAiRequest(input: { actorId: string; limitKey: string; idempotencyKey: string }) {
    const reservation = await this.reserveForScope(input.actorId, { scopeKind: "user", scopeId: input.actorId }, input.limitKey, 1, input.idempotencyKey);
    if (reservation.unit !== "request") {
      await this.settleForOwner(input.actorId, reservation.id, 0);
      throw new Error("AI usage limit unit is not configured as requests");
    }
    return { id: reservation.id, duplicate: reservation.duplicate };
  }

  reserve(input: { actorId: string; workspaceId: string | null; limitKey: string; units: number; idempotencyKey: string }) {
    if (input.units !== 1) throw new Error("AI usage reservations must be one task operation");
    return this.reserveAiRequest(input);
  }

  async settleForOwner(ownerId: string, reservationId: string, actualUnits: number) {
    await this.repository.settleUsage(ownerId, reservationId, actualUnits);
  }

  settle(input: { ownerId: string; reservationId: string; units: number }) {
    return this.settleForOwner(input.ownerId, input.reservationId, input.units);
  }

  reconcile(ownerId: string, scope: CreditScope, limitKey: string, windowStart: string) {
    return this.repository.reconcileUsage({ ownerId, ...scope, limitKey, windowStart });
  }
}
