import { z } from "zod";

export function isCalendarDate(value: string) {
  if (!value) return true;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export function calendarDateRangeError(from: string, to: string) {
  if (!isCalendarDate(from)) return { field: "from" as const, message: "Enter a valid start date." };
  if (!isCalendarDate(to)) return { field: "to" as const, message: "Enter a valid end date." };
  if (from && to && from > to) return { field: "to" as const, message: "Start date must be on or before the end date." };
  return null;
}

export const researchSubmissionSchema = z.object({
  question: z.string().trim().min(20, "Enter a research question with at least 20 characters.").max(2000, "Use 2,000 characters or fewer."),
  topic: z.string().trim().max(120, "Use 120 characters or fewer."),
  since: z.string().refine(isCalendarDate, "Enter a valid start date."),
  until: z.string().refine(isCalendarDate, "Enter a valid end date."),
  resourceTypes: z.array(z.enum(["web", "academic"])).max(2),
  depth: z.enum(["quick", "standard", "detailed"]),
}).superRefine((value, context) => {
  const rangeError = calendarDateRangeError(value.since, value.until);
  if (rangeError) {
    context.addIssue({ code: "custom", path: [rangeError.field === "from" ? "since" : "until"], message: rangeError.message });
  }
});

export type ResearchSubmissionValues = z.infer<typeof researchSubmissionSchema>;
