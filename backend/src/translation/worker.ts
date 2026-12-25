import { z } from "zod";
import type { AiGateway } from "../ai-gateway.js";
import { JobExecutionError, type JobHandler } from "../jobs/contracts.js";
import { approvedTranslationCapabilities, type SupabaseTranslationRepository, type TranslationInput } from "./repository.js";

const inputSchema = z.object({ workflowId: z.string().uuid() }).strict();
const translationOutput = z.object({
  translatedText: z.string().trim().min(1).max(100_000),
  targetLanguage: z.string().trim().min(1).max(100),
  sourceLanguage: z.string().trim().min(1).max(100).nullable().optional(),
}).strict();

export function createTranslationJobHandler(input: { repository: SupabaseTranslationRepository; gateway: AiGateway }): JobHandler {
  return async ({ job, workerId, signal, reportProgress }) => {
    const parsed = inputSchema.safeParse(job.inputRef);
    if (!parsed.success || !job.ownerId || !job.workspaceId) throw new JobExecutionError({ category: "invalid_input", retryable: false });
    const workflow = await input.repository.getWorkflow(job.ownerId, parsed.data.workflowId);
    if (!workflow || workflow.workspace_id !== job.workspaceId) throw new JobExecutionError({ category: "unauthorized", retryable: false });
    const request = workflow.input as unknown as TranslationInput;
    const target = approvedTranslationCapabilities.languages.find((language) => language.code.toLowerCase() === request.targetLanguage.toLowerCase());
    const source = request.sourceLanguage === "auto"
      ? null
      : approvedTranslationCapabilities.languages.find((language) => language.code.toLowerCase() === request.sourceLanguage.toLowerCase());
    if (!target || (request.sourceLanguage !== "auto" && !source) || request.text.length > approvedTranslationCapabilities.maxInputCharacters) {
      throw new JobExecutionError({ category: "invalid_input", retryable: false });
    }
    try {
      signal.throwIfAborted();
      await input.repository.updateState({ workflowId: workflow.id, jobId: job.id, workerId, status: "running" });
      await reportProgress({ phase: "translating", completed: 0, total: 2 });
      const result = await input.gateway.run({
        actorId: workflow.owner_id,
        workspaceId: workflow.workspace_id,
        requestId: job.id,
        task: "translate",
        input: {
          text: request.text,
          options: {
            mode: request.mode, sourceLanguage: request.sourceLanguage, targetLanguage: request.targetLanguage,
            ...(request.style ? { style: request.style } : {}), approvedLanguages: approvedTranslationCapabilities.languages.map((language) => language.code),
          },
        },
        keyMode: "platform",
        signal,
      });
      const output = translationOutput.parse(result.output);
      if (output.targetLanguage.toLowerCase() !== target.code.toLowerCase()) throw new Error("TRANSLATION_TARGET_LANGUAGE_MISMATCH");
      const detectedSource = output.sourceLanguage?.toLowerCase();
      const canonicalDetected = detectedSource ? approvedTranslationCapabilities.languages.find((language) => language.code.toLowerCase() === detectedSource)?.code : null;
      if (output.sourceLanguage && !canonicalDetected) throw new Error("TRANSLATION_SOURCE_LANGUAGE_UNSUPPORTED");
      if (source && canonicalDetected && source.code.toLowerCase() !== canonicalDetected.toLowerCase()) throw new Error("TRANSLATION_SOURCE_LANGUAGE_MISMATCH");
      const savedResult = {
        mode: request.mode, output: output.translatedText, sourceLanguage: request.sourceLanguage === "auto" ? canonicalDetected : source?.code ?? null,
        targetLanguage: target.code, style: request.mode === "simplify" ? request.style ?? null : null,
      };
      signal.throwIfAborted();
      await reportProgress({ phase: "saving_translation", completed: 1, total: 2 });
      await input.repository.updateState({ workflowId: workflow.id, jobId: job.id, workerId, status: "completed", result: { result: savedResult } });
      await reportProgress({ phase: "completed", completed: 2, total: 2 });
      return { workflowId: workflow.id, outcome: "completed" };
    } catch (error) {
      signal.throwIfAborted();
      if (job.retryCount >= job.maxRetries) {
        await input.repository.updateState({ workflowId: workflow.id, jobId: job.id, workerId, status: "failed", errorCode: "TRANSLATION_EXECUTION_FAILED" }).catch(() => false);
      }
      if (error instanceof JobExecutionError) throw error;
      throw new JobExecutionError({ category: "transient_provider", retryable: true });
    }
  };
}
