import { z } from "zod";

export const billingStateSchema = z.object({
  planId: z.string().nullable(),
  status: z.string(),
  currentPeriodEnd: z.string().nullable(),
  cancelAtPeriodEnd: z.boolean(),
  byokEligible: z.boolean(),
}).strict();

export const billingPlansSchema = z.object({
  plans: z.array(z.object({ planId: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,79}$/) }).strict()),
}).strict();

export const billingCheckoutResponseSchema = z.object({
  url: z.string().url(),
  checkoutId: z.string().min(1),
}).strict();

export const billingPortalResponseSchema = z.object({
  url: z.string().url(),
}).strict();
