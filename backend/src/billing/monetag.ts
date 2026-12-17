import type { AppConfig } from "../config.js";
import type { BillingRepository } from "./repository.js";

const NEVER_ADVERTISE_PATHS = [
  /^\/app(?:\/|$)/i,
  /^\/api(?:\/|$)/i,
  /^\/auth(?:\/|$)/i,
  /^\/(?:checkout|billing|login|register|verify-email|forgot-password|reset-password|security|admin|settings|documents)(?:\/|$)/i,
  /^\/(?:[^/]+\/)*(?:checkout|billing|login|register|security|admin|settings|documents)(?:\/|$)/i,
];

export class MonetagPolicyService {
  constructor(private readonly config: AppConfig, private readonly repository: BillingRepository) {}

  async placement(ownerId: string, inputPath: string) {
    if (!this.config.MONETAG_ENABLED || inputPath.length > 500 || !inputPath.startsWith("/")) return { eligible: false } as const;
    let path: string;
    try { path = decodeURIComponent(inputPath); }
    catch { return { eligible: false } as const; }
    if (path.includes("?") || path.includes("#") || path.includes("\\") || path.includes("//")
      || path.split("/").some((segment) => segment === "." || segment === "..")
      || NEVER_ADVERTISE_PATHS.some((pattern) => pattern.test(path))) return { eligible: false } as const;
    try {
      const placement = await this.repository.adPlacement(ownerId, path);
      return placement.eligible && placement.zone_id && placement.ad_format
        ? { eligible: true as const, zoneId: placement.zone_id, format: placement.ad_format }
        : { eligible: false as const };
    } catch { return { eligible: false } as const; }
  }
}
