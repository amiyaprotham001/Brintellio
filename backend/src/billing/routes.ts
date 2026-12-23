import { z } from "zod";
import { timingSafeEqual } from "node:crypto";
import type { Context } from "hono";
import type { OpenAPIHono } from "@hono/zod-openapi";
import { createAuthenticationMiddleware, type TokenVerifier } from "../auth.js";
import type { AppConfig } from "../config.js";
import type { AppEnv } from "../types.js";
import { isInvalidPolarEvent, isInvalidPolarSignature, isUnknownPolarEvent, PolarGateway } from "./polar.js";
import type { BillingRepository } from "./repository.js";
import { PolarBillingService } from "./service.js";
import { MonetagPolicyService } from "./monetag.js";

const planSchema = z.object({ planId: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,79}$/) }).strict();
const consentSchema = z.object({ granted: z.boolean(), policyVersion: z.string().min(1).max(80) }).strict();
function fail(context: Context<AppEnv>, status: 400 | 403 | 404 | 409 | 413 | 503, code: string, message: string) {
  return context.json({ error: { code, message, requestId: context.get("requestId") } }, status);
}

const refundSchema = z.object({
  orderId: z.string().uuid(),
  amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  reason: z.enum(["duplicate", "fraudulent", "customer_request", "service_disruption", "satisfaction_guarantee", "other"]),
  idempotencyKey: z.string().min(1).max(200),
}).strict();

const reconcileSchema = z.object({ ownerId: z.string().uuid() }).strict();
const creditReconcileSchema = z.object({
  ownerId: z.string().uuid(),
  scopeKind: z.enum(["user", "workspace"]),
  scopeId: z.string().uuid(),
  unit: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,59}$/),
}).strict();

function authorizedAdmin(header: string | undefined, configuredKey: string | undefined) {
  const provided = /^Bearer\s+(\S+)$/i.exec(header ?? "")?.[1];
  if (!provided || !configuredKey) return false;
  const candidate = Buffer.from(provided);
  const expected = Buffer.from(configuredKey);
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

async function readBoundedBody(request: Request, maxBytes: number) {
  const declared = Number(request.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > maxBytes) throw new RangeError("Webhook body exceeds limit");
  if (!request.body) throw new SyntaxError("Webhook body is missing");
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        throw new RangeError("Webhook body exceeds limit");
      }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8");
}

export function registerBillingRoutes(
  app: OpenAPIHono<AppEnv>,
  config: AppConfig,
  verifier: TokenVerifier | undefined,
  repository: BillingRepository | null,
  polar: PolarGateway | null,
) {
  const auth = createAuthenticationMiddleware(verifier ?? null);
  const billing = repository && polar ? new PolarBillingService(config, repository, polar) : null;
  const monetag = repository ? new MonetagPolicyService(config, repository) : null;

  app.post("/api/v1/billing/webhooks/polar", async (context) => {
    if (!billing || !polar || !config.POLAR_WEBHOOK_SECRET || !config.POLAR_BILLING_ENABLED) {
      return fail(context, 503, "BILLING_UNAVAILABLE", "Billing webhooks are not configured.");
    }
    let rawBody: string;
    try { rawBody = await readBoundedBody(context.req.raw, 262_144); }
    catch (error) {
      return fail(context, error instanceof RangeError ? 413 : 400, "INVALID_WEBHOOK", "Webhook request body is invalid.");
    }
    const signatureHeaders = Object.fromEntries(
      ["webhook-id", "webhook-timestamp", "webhook-signature", "webhook-api-version"]
        .map((name) => [name, context.req.header(name) ?? ""]),
    );
    if (!signatureHeaders["webhook-id"] || !signatureHeaders["webhook-timestamp"]
      || !signatureHeaders["webhook-signature"] || !signatureHeaders["webhook-api-version"]) {
      return fail(context, 400, "INVALID_WEBHOOK", "Required webhook headers are missing.");
    }
    let event: unknown;
    try { event = await polar.verifyWebhook(rawBody, signatureHeaders); }
    catch (error) {
      if (isInvalidPolarSignature(error)) return fail(context, 403, "INVALID_WEBHOOK_SIGNATURE", "Webhook signature is invalid.");
      if (isUnknownPolarEvent(error)) return context.body(null, 204);
      if (isInvalidPolarEvent(error)) return fail(context, 400, "INVALID_WEBHOOK", "Webhook payload is invalid.");
      return fail(context, 503, "WEBHOOK_UNAVAILABLE", "Webhook verification is temporarily unavailable.");
    }
    const apiVersion = signatureHeaders["webhook-api-version"];
    if (apiVersion !== "2026-10") return fail(context, 400, "UNSUPPORTED_WEBHOOK_VERSION", "Webhook API version is not supported.");
    try {
      const result = await billing.receiveWebhook(signatureHeaders["webhook-id"], apiVersion, event as never);
      return context.json({ received: true, duplicate: result.duplicate, outcome: result.outcome }, 200);
    } catch {
      return fail(context, 503, "WEBHOOK_PROCESSING_FAILED", "Webhook processing will be retried.");
    }
  });

  app.post("/api/v1/admin/billing/refunds", async (context) => {
    if (!authorizedAdmin(context.req.header("authorization"), config.BILLING_ADMIN_API_KEY)) {
      return fail(context, 403, "FORBIDDEN", "Billing administration is not authorized.");
    }
    if (!billing || !config.POLAR_REFUNDS_ENABLED) return fail(context, 503, "REFUNDS_DISABLED", "Refund execution is not enabled.");
    const parsed = refundSchema.safeParse(await context.req.json().catch(() => null));
    if (!parsed.success) return fail(context, 400, "INVALID_REFUND", "Refund details are invalid.");
    try {
      const result = await billing.refund(parsed.data);
      return context.json(result, result.duplicate ? 200 : 202);
    } catch {
      return fail(context, 409, "REFUND_NOT_ACCEPTED", "The refund could not be accepted; reconcile its provider status before retrying.");
    }
  });

  app.post("/api/v1/admin/billing/reconcile", async (context) => {
    if (!authorizedAdmin(context.req.header("authorization"), config.BILLING_ADMIN_API_KEY)) {
      return fail(context, 403, "FORBIDDEN", "Billing administration is not authorized.");
    }
    if (!billing || !config.POLAR_BILLING_ENABLED) return fail(context, 503, "BILLING_UNAVAILABLE", "Billing reconciliation is not configured.");
    const parsed = reconcileSchema.safeParse(await context.req.json().catch(() => null));
    if (!parsed.success) return fail(context, 400, "INVALID_RECONCILIATION", "A valid account identifier is required.");
    try {
      const result = await billing.reconcileCustomer(parsed.data.ownerId);
      return context.json({ reconciled: true, outcome: result?.outcome ?? "unknown", orders: result?.orders ?? 0, refunds: result?.refunds ?? 0 }, 200);
    } catch { return fail(context, 503, "RECONCILIATION_FAILED", "Reconciliation failed and can be retried safely."); }
  });

  app.post("/api/v1/admin/billing/credits/reconcile", async (context) => {
    if (!authorizedAdmin(context.req.header("authorization"), config.BILLING_ADMIN_API_KEY)) {
      return fail(context, 403, "FORBIDDEN", "Billing administration is not authorized.");
    }
    if (!repository) return fail(context, 503, "BILLING_UNAVAILABLE", "Credit reconciliation is not configured.");
    const parsed = creditReconcileSchema.safeParse(await context.req.json().catch(() => null));
    if (!parsed.success || parsed.success && parsed.data.scopeKind === "user" && parsed.data.ownerId !== parsed.data.scopeId) {
      return fail(context, 400, "INVALID_RECONCILIATION", "Credit account details are invalid.");
    }
    try {
      const result = await repository.reconcileCredits({
        ownerId: parsed.data.ownerId,
        scopeKind: parsed.data.scopeKind,
        scopeId: parsed.data.scopeId,
        unit: parsed.data.unit,
      });
      return context.json({ reconciled: true, result: result[0] ?? null }, 200);
    } catch { return fail(context, 503, "RECONCILIATION_FAILED", "Credit reconciliation failed."); }
  });

  app.use("/api/v1/billing/*", auth);
  app.use("/api/v1/billing", auth);
  app.use("/api/v1/monetag/*", auth);
  app.use("/api/v1/monetag", auth);

  app.get("/api/v1/billing/state", async (context) => {
    const actor = context.get("actor");
    if (!repository) return fail(context, 503, "BILLING_UNAVAILABLE", "Billing storage is not configured.");
    try {
      const [state, byok] = await Promise.all([
        repository.accountState(actor.id), repository.entitlement(actor.id, "byok"),
      ]);
      if (!state) return fail(context, 503, "BILLING_STATE_UNAVAILABLE", "Billing state is not available.");
      return context.json({
        planId: state.plan_id,
        status: state.status,
        currentPeriodEnd: state.current_period_end,
        cancelAtPeriodEnd: state.cancel_at_period_end,
        byokEligible: byok.allowed,
      });
    } catch { return fail(context, 503, "BILLING_STATE_UNAVAILABLE", "Billing state is temporarily unavailable."); }
  });

  app.get("/api/v1/billing/plans", async (context) => {
    if (!repository || !config.POLAR_BILLING_ENABLED) return context.json({ plans: [] });
    try {
      const plans = await repository.availablePaidPlans(config.POLAR_ENVIRONMENT);
      return context.json({ plans: plans.map((planId) => ({ planId })) });
    } catch { return fail(context, 503, "BILLING_PLANS_UNAVAILABLE", "Available plans could not be loaded."); }
  });

  app.post("/api/v1/billing/checkout", async (context) => {
    const actor = context.get("actor");
    if (!billing || !config.POLAR_BILLING_ENABLED) return fail(context, 503, "BILLING_UNAVAILABLE", "Checkout is not configured.");
    const parsed = planSchema.safeParse(await context.req.json().catch(() => null));
    if (!parsed.success) return fail(context, 400, "INVALID_PLAN", "A valid plan identifier is required.");
    try {
      const checkout = await billing.checkout(actor.id, parsed.data.planId);
      if (!checkout.url || !checkout.url.startsWith("https://")) return fail(context, 503, "CHECKOUT_UNAVAILABLE", "Checkout could not be created.");
      return context.json({ url: checkout.url, checkoutId: checkout.id }, 201);
    } catch { return fail(context, 503, "CHECKOUT_UNAVAILABLE", "Checkout could not be created."); }
  });

  app.post("/api/v1/billing/portal", async (context) => {
    const actor = context.get("actor");
    if (!billing || !config.POLAR_BILLING_ENABLED) return fail(context, 503, "BILLING_UNAVAILABLE", "The customer portal is not configured.");
    try {
      const session = await billing.portal(actor.id);
      if (!session.customer_portal_url || !session.customer_portal_url.startsWith("https://")) return fail(context, 503, "PORTAL_UNAVAILABLE", "The customer portal is unavailable.");
      return context.json({ url: session.customer_portal_url }, 201);
    } catch { return fail(context, 503, "PORTAL_UNAVAILABLE", "The customer portal is unavailable."); }
  });

  app.post("/api/v1/billing/subscription/change", async (context) => {
    const actor = context.get("actor");
    if (!billing || !config.POLAR_BILLING_ENABLED) return fail(context, 503, "BILLING_UNAVAILABLE", "Subscription changes are not configured.");
    const parsed = planSchema.safeParse(await context.req.json().catch(() => null));
    if (!parsed.success) return fail(context, 400, "INVALID_PLAN", "A valid plan identifier is required.");
    try {
      await billing.changePlan(actor.id, parsed.data.planId);
      return context.json({ accepted: true, status: "pending_provider_sync" }, 202);
    } catch (error) {
      return fail(context, error instanceof Error && error.message === "PLAN_CHANGE_UNAVAILABLE" ? 409 : 503,
        "PLAN_CHANGE_UNAVAILABLE", "Subscription changes are unavailable until an approved plan mapping and proration policy are configured.");
    }
  });

  app.post("/api/v1/billing/subscription/cancel", async (context) => {
    const actor = context.get("actor");
    if (!billing || !config.POLAR_BILLING_ENABLED) return fail(context, 503, "BILLING_UNAVAILABLE", "Subscription cancellation is not configured.");
    try {
      await billing.cancelAtPeriodEnd(actor.id);
      return context.json({ accepted: true, status: "pending_provider_sync" }, 202);
    } catch { return fail(context, 409, "SUBSCRIPTION_UNAVAILABLE", "There is no active subscription to cancel."); }
  });

  app.post("/api/v1/monetag/consent", async (context) => {
    const actor = context.get("actor");
    if (!repository) return fail(context, 503, "ADS_UNAVAILABLE", "Advertising policy storage is not configured.");
    const parsed = consentSchema.safeParse(await context.req.json().catch(() => null));
    if (!parsed.success) return fail(context, 400, "INVALID_CONSENT", "A valid consent decision is required.");
    try {
      await repository.recordConsent(actor.id, parsed.data.granted, parsed.data.policyVersion);
      return context.json({ recorded: true, granted: parsed.data.granted }, 200);
    } catch { return fail(context, 503, "CONSENT_UNAVAILABLE", "The consent decision could not be recorded."); }
  });

  app.get("/api/v1/monetag/placement", async (context) => {
    const actor = context.get("actor");
    if (!monetag || !config.MONETAG_ENABLED) return context.json({ eligible: false }, 200);
    const path = context.req.query("path") ?? "";
    if (!path.startsWith("/") || path.length > 500 || path.includes("?") || path.includes("#") || path.includes("\\")) {
      return fail(context, 400, "INVALID_PLACEMENT", "A valid public route path is required.");
    }
    return context.json(await monetag.placement(actor.id, path), 200);
  });

  app.get("/api/v1/billing/health", (context) => context.json({
    enabled: config.POLAR_BILLING_ENABLED && Boolean(repository && polar),
    environment: config.POLAR_BILLING_ENABLED ? config.POLAR_ENVIRONMENT : "disabled",
  }));
}
