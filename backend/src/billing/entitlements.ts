import type { BillingRepository, Entitlement } from "./repository.js";

export const entitlementKeys = {
  byok: "byok",
  ads: "ads",
} as const;

export class EntitlementService {
  constructor(private readonly repository: BillingRepository) {}

  async resolve(ownerId: string, featureKey: string): Promise<Entitlement> {
    if (!ownerId || !featureKey || featureKey.length > 120) {
      return { allowed: false, plan_id: null, plan_version: null, is_paid: null };
    }
    try { return await this.repository.entitlement(ownerId, featureKey); }
    catch { return { allowed: false, plan_id: null, plan_version: null, is_paid: null }; }
  }

  async allows(ownerId: string, featureKey: string): Promise<boolean> {
    return (await this.resolve(ownerId, featureKey)).allowed;
  }

  async allowsModel(ownerId: string, modelId: string): Promise<boolean> {
    try { return await this.repository.modelAllowed(ownerId, modelId); }
    catch { return false; }
  }
}
