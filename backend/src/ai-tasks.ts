import { z } from "zod";

const sourceSchema = z.object({
  id: z.string().min(1).max(300),
  version: z.string().min(1).max(200),
  text: z.string().max(80_000).optional(),
}).strict();

export const aiTaskInputSchema = z.object({
  text: z.string().max(40_000).optional(),
  items: z.array(z.unknown()).max(200).optional(),
  sources: z.array(sourceSchema).max(100).optional(),
  options: z.record(z.string(), z.unknown()).optional(),
}).strict();

const embeddingTaskInputSchema = aiTaskInputSchema.extend({
  text: z.string().min(1).max(40_000).optional(),
  items: z.array(z.string().min(1).max(40_000)).min(1).max(200).optional(),
}).refine((input) => (input.text !== undefined) !== (input.items !== undefined));

const textOutput = z.object({ text: z.string().max(100_000) }).strict();
const citedTextOutput = z.object({ text: z.string().max(100_000), citations: z.array(z.string().max(300)).max(500) }).strict();
const verificationAssessmentOutput = z.object({
  claims: z.array(z.object({
    index: z.number().int().min(0).max(4),
    status: z.enum(["supported", "contradicted", "uncertain"]),
    supportingSourceIds: z.array(z.string().min(1).max(300)).max(12),
    conflictingSourceIds: z.array(z.string().min(1).max(300)).max(12),
    contextSourceIds: z.array(z.string().min(1).max(300)).max(12),
    insufficientSourceIds: z.array(z.string().min(1).max(300)).max(12),
    uncertainty: z.array(z.string().trim().min(1).max(500)).max(8),
    confidence: z.enum(["moderate", "low", "not_assessed"]),
  }).strict()).max(5),
}).strict();

export const aiTaskContracts = {
  classify: { inputSchema: aiTaskInputSchema, outputSchema: z.object({ labels: z.array(z.string().max(200)).max(100) }).strict(), contextBudget: 4_000, capability: "text", permission: "ai:classify", cache: "exact", accounting: "billable" },
  extract: { inputSchema: aiTaskInputSchema, outputSchema: z.object({ fields: z.record(z.string(), z.unknown()) }).strict(), contextBudget: 8_000, capability: "structured_output", permission: "ai:extract", cache: "exact", accounting: "billable" },
  summarize: { inputSchema: aiTaskInputSchema, outputSchema: textOutput, contextBudget: 24_000, capability: "text", permission: "ai:summarize", cache: "exact", accounting: "billable" },
  explain: { inputSchema: aiTaskInputSchema, outputSchema: textOutput, contextBudget: 16_000, capability: "text", permission: "ai:explain", cache: "none", accounting: "billable" },
  research_plan: { inputSchema: aiTaskInputSchema, outputSchema: z.object({ queries: z.array(z.string().max(1_000)).max(50) }).strict(), contextBudget: 12_000, capability: "structured_output", permission: "ai:research", cache: "none", accounting: "billable" },
  research_synthesis: { inputSchema: aiTaskInputSchema, outputSchema: citedTextOutput, contextBudget: 48_000, capability: "structured_output", permission: "ai:research", cache: "none", accounting: "billable" },
  compare_sources: { inputSchema: aiTaskInputSchema, outputSchema: z.object({ comparisons: z.array(z.object({ claim: z.string(), sources: z.array(z.string()), notes: z.string() }).strict()).max(200) }).strict(), contextBudget: 32_000, capability: "structured_output", permission: "ai:research", cache: "none", accounting: "billable" },
  extract_claims: { inputSchema: aiTaskInputSchema, outputSchema: z.object({ claims: z.array(z.object({ text: z.string(), sourceId: z.string() }).strict()).max(500) }).strict(), contextBudget: 24_000, capability: "structured_output", permission: "ai:research", cache: "exact", accounting: "billable" },
  verify_claims: { inputSchema: aiTaskInputSchema, outputSchema: z.object({ claims: z.array(z.object({ text: z.string(), status: z.enum(["supported", "contradicted", "uncertain"]), sources: z.array(z.string()) }).strict()).max(500) }).strict(), contextBudget: 40_000, capability: "structured_output", permission: "ai:research", cache: "none", accounting: "billable" },
  verification_assessment: { inputSchema: aiTaskInputSchema, outputSchema: verificationAssessmentOutput, contextBudget: 48_000, capability: "structured_output", permission: "ai:research", cache: "none", accounting: "billable" },
  translate: { inputSchema: aiTaskInputSchema, outputSchema: z.object({ translatedText: z.string().trim().min(1).max(100_000), targetLanguage: z.string().trim().min(1).max(100), sourceLanguage: z.string().trim().min(1).max(100).nullable().optional() }).strict(), contextBudget: 16_000, capability: "structured_output", permission: "ai:translate", cache: "exact", accounting: "billable" },
  assistant_reply: { inputSchema: aiTaskInputSchema, outputSchema: citedTextOutput, contextBudget: 24_000, capability: "structured_output", permission: "ai:assistant", cache: "none", accounting: "billable" },
  assistant_chat: { inputSchema: aiTaskInputSchema, outputSchema: textOutput, contextBudget: 12_000, capability: "structured_output", permission: "ai:assistant", cache: "none", accounting: "billable" },
  document_qa: { inputSchema: aiTaskInputSchema, outputSchema: citedTextOutput, contextBudget: 32_000, capability: "structured_output", permission: "ai:document_read", cache: "exact", accounting: "billable" },
  generate_audio: { inputSchema: aiTaskInputSchema, outputSchema: z.object({ mediaId: z.string().uuid(), format: z.string().max(80), durationSeconds: z.number().nonnegative() }).strict(), contextBudget: 4_000, capability: "audio_output", permission: "ai:audio", cache: "none", accounting: "billable" },
  embeddings: { inputSchema: embeddingTaskInputSchema, outputSchema: z.object({ vectors: z.array(z.array(z.number().finite()).min(1).max(32_768)).max(200), dimensions: z.number().int().positive().max(32_768) }).strict(), contextBudget: 16_000, capability: "embeddings", permission: "ai:embed", cache: "exact", accounting: "billable" },
} as const;

export type AiTask = keyof typeof aiTaskContracts;
export type AiTaskInput = z.infer<typeof aiTaskInputSchema>;
export type AiTaskOutput = z.infer<(typeof aiTaskContracts)[AiTask]["outputSchema"]>;
export type AiTaskCapability = "text" | "structured_output" | "audio_output" | "embeddings";

export function validateTaskInput(task: AiTask, input: unknown) {
  return aiTaskContracts[task].inputSchema.safeParse(input);
}

export function validateTaskOutput(task: AiTask, output: unknown) {
  return aiTaskContracts[task].outputSchema.safeParse(output);
}
