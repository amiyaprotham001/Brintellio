import type { StorageAccess } from "./contracts.js";
import { MAX_UPLOAD_BYTES, validateFileContent } from "./file-validation.js";

export type AudioTask = "text_to_speech" | "speech_to_text" | "audio_briefing" | "audio_summary" | "podcast_generation";

export type AudioJob = {
  id: string;
  ownerId: string;
  workspaceId: string;
  task: AudioTask;
  sourceAssetIds: readonly string[];
  language: string;
  voice: string | null;
  outputFormat: "audio/mpeg" | "audio/wav" | "audio/ogg";
  maxDurationMs: number;
};

export type AudioUsage = {
  inputTokens: number | null;
  outputTokens: number | null;
  estimatedCostMicrosUsd: number | null;
  actualCostMicrosUsd: number | null;
};

export type GeneratedAudio = {
  bytes: Uint8Array;
  mimeType: string;
  durationMs: number;
  voice: string | null;
  language: string;
  usage: AudioUsage;
};

export type TranscribedAudio = {
  text: string;
  language: string;
  durationMs: number;
  usage: AudioUsage;
};

export interface AudioProvider {
  readonly providerId: string;
  readonly modelId: string;
  textToSpeech(input: { text: string; language: string; voice: string | null; format: AudioJob["outputFormat"]; maxDurationMs: number; signal?: AbortSignal }): Promise<GeneratedAudio>;
  speechToText(input: { bytes: Uint8Array; mimeType: string; language: string; signal?: AbortSignal }): Promise<TranscribedAudio>;
  audioBriefing(input: { sourceText: string; language: string; voice: string | null; format: AudioJob["outputFormat"]; maxDurationMs: number; signal?: AbortSignal }): Promise<GeneratedAudio>;
  audioSummary(input: { sourceText: string; language: string; voice: string | null; format: AudioJob["outputFormat"]; maxDurationMs: number; signal?: AbortSignal }): Promise<GeneratedAudio>;
  podcastGeneration(input: { sourceText: string; language: string; voice: string | null; format: AudioJob["outputFormat"]; maxDurationMs: number; signal?: AbortSignal }): Promise<GeneratedAudio>;
}

export type AudioJobRepository = {
  loadLeasedJob(jobId: string): Promise<AudioJob | null>;
  resolveAuthorizedSources(ownerId: string, workspaceId: string, assetIds: readonly string[]): Promise<{ text: string; audio?: { bytes: Uint8Array; mimeType: string } }>;
  storePrivateAudio(input: { ownerId: string; workspaceId: string; bytes: Uint8Array; mimeType: string; filename: string }): Promise<{ assetId: string }>;
  discardPrivateAudio(assetId: string): Promise<void>;
  saveTranscript(input: { ownerId: string; workspaceId: string; sourceAssetIds: readonly string[]; text: string; language: string }): Promise<{ transcriptId: string }>;
  complete(jobId: string, result: { assetId: string | null; transcriptId: string | null; providerId: string; modelId: string; voice: string | null; language: string; durationMs: number; usage: AudioUsage }): Promise<void>;
  fail(jobId: string, reasonCode: string): Promise<void>;
  recordUsage(input: { ownerId: string; workspaceId: string; assetId: string | null; task: AudioTask; providerId: string; modelId: string; voice: string | null; language: string; durationMs: number | null; usage: AudioUsage; status: "succeeded" | "failed" | "usage_unavailable" }): Promise<void>;
};

export class AudioJobProcessor {
  constructor(private readonly repository: AudioJobRepository, private readonly providers: ReadonlyMap<string, AudioProvider>) {}

  async process(jobId: string, providerId: string, signal?: AbortSignal) {
    const job = await this.repository.loadLeasedJob(jobId);
    if (!job || job.id !== jobId || !job.ownerId || !job.workspaceId) throw new Error("AUDIO_JOB_UNAVAILABLE");
    if (!Number.isSafeInteger(job.maxDurationMs) || job.maxDurationMs < 1 || job.maxDurationMs > 30 * 60 * 1_000
      || !job.language || job.language.length > 64 || (job.voice !== null && job.voice.length > 128)) {
      await this.repository.fail(jobId, "AUDIO_REQUEST_INVALID");
      throw new Error("AUDIO_REQUEST_INVALID");
    }
    const provider = this.providers.get(providerId);
    if (!provider || provider.providerId !== providerId) {
      await this.repository.fail(jobId, "AUDIO_PROVIDER_UNAVAILABLE");
      throw new Error("AUDIO_PROVIDER_UNAVAILABLE");
    }
    let assetId: string | null = null;
    let durationMs: number | null = null;
    let usage: AudioUsage = { inputTokens: null, outputTokens: null, estimatedCostMicrosUsd: null, actualCostMicrosUsd: null };
    try {
      const sources = await this.repository.resolveAuthorizedSources(job.ownerId, job.workspaceId, job.sourceAssetIds);
      if (job.task === "speech_to_text") {
        if (!sources.audio || sources.audio.bytes.byteLength > MAX_UPLOAD_BYTES) throw new Error("AUDIO_SOURCE_INVALID");
        const mimeType = validateFileContent(sources.audio.bytes, sources.audio.mimeType, "audio");
        const result = await provider.speechToText({ bytes: sources.audio.bytes, mimeType, language: job.language, ...(signal ? { signal } : {}) });
        if (!result.text.trim() || result.text.length > 100_000 || !result.language || result.language.length > 64
          || !Number.isSafeInteger(result.durationMs) || result.durationMs < 0 || result.durationMs > job.maxDurationMs
          || !validUsage(result.usage)) throw new Error("TRANSCRIPTION_INVALID");
        durationMs = result.durationMs;
        usage = result.usage;
        const transcript = await this.repository.saveTranscript({ ownerId: job.ownerId, workspaceId: job.workspaceId, sourceAssetIds: job.sourceAssetIds, text: result.text, language: result.language });
        await this.repository.complete(jobId, { assetId: null, transcriptId: transcript.transcriptId, providerId: provider.providerId, modelId: provider.modelId, voice: null, language: result.language, durationMs, usage });
        await this.record(job, provider, null, durationMs, usage, "succeeded", { voice: null, language: result.language }).catch(() => {});
        return { jobId, assetId: null, transcriptId: transcript.transcriptId, durationMs };
      }

      if (!sources.text.trim() || sources.text.length > 100_000) throw new Error("AUDIO_SOURCE_TEXT_REQUIRED");
      let result: GeneratedAudio;
      if (job.task === "text_to_speech") {
        result = await provider.textToSpeech({ text: sources.text, language: job.language, voice: job.voice, format: job.outputFormat, maxDurationMs: job.maxDurationMs, ...(signal ? { signal } : {}) });
      } else if (job.task === "audio_briefing") {
        result = await provider.audioBriefing({ sourceText: sources.text, language: job.language, voice: job.voice, format: job.outputFormat, maxDurationMs: job.maxDurationMs, ...(signal ? { signal } : {}) });
      } else if (job.task === "audio_summary") {
        result = await provider.audioSummary({ sourceText: sources.text, language: job.language, voice: job.voice, format: job.outputFormat, maxDurationMs: job.maxDurationMs, ...(signal ? { signal } : {}) });
      } else {
        result = await provider.podcastGeneration({ sourceText: sources.text, language: job.language, voice: job.voice, format: job.outputFormat, maxDurationMs: job.maxDurationMs, ...(signal ? { signal } : {}) });
      }
      if (!Number.isSafeInteger(result.durationMs) || result.durationMs < 1 || result.durationMs > job.maxDurationMs) throw new Error("AUDIO_DURATION_INVALID");
      if (!result.language || result.language.length > 64 || (result.voice !== null && result.voice.length > 128) || !validUsage(result.usage)) throw new Error("AUDIO_PROVIDER_RESULT_INVALID");
      validateFileContent(result.bytes, result.mimeType, "audio");
      if (result.mimeType !== job.outputFormat || result.bytes.byteLength > MAX_UPLOAD_BYTES) throw new Error("AUDIO_OUTPUT_INVALID");
      const stored = await this.repository.storePrivateAudio({ ownerId: job.ownerId, workspaceId: job.workspaceId, bytes: result.bytes, mimeType: result.mimeType, filename: `${job.task}.${extension(result.mimeType)}` });
      assetId = stored.assetId;
      durationMs = result.durationMs;
      usage = result.usage;
      await this.repository.complete(jobId, { assetId, transcriptId: null, providerId: provider.providerId, modelId: provider.modelId, voice: result.voice, language: result.language, durationMs, usage });
      await this.record(job, provider, assetId, durationMs, usage, "succeeded", { voice: result.voice, language: result.language }).catch(() => {});
      return { jobId, assetId, transcriptId: null, durationMs };
    } catch {
      if (assetId) await this.repository.discardPrivateAudio(assetId).catch(() => {});
      await this.repository.fail(jobId, signal?.aborted ? "AUDIO_CANCELLED" : "AUDIO_PROCESSING_FAILED");
      await this.record(job, provider, assetId, durationMs, usage, "failed").catch(() => {});
      throw new Error("AUDIO_PROCESSING_FAILED");
    }
  }

  private record(job: AudioJob, provider: AudioProvider, assetId: string | null, durationMs: number | null, usage: AudioUsage, status: "succeeded" | "failed" | "usage_unavailable" = "succeeded", actual: { voice: string | null; language: string } = { voice: job.voice, language: job.language }) {
    return this.repository.recordUsage({ ownerId: job.ownerId, workspaceId: job.workspaceId, assetId, task: job.task, providerId: provider.providerId, modelId: provider.modelId, voice: actual.voice, language: actual.language, durationMs, usage, status: usage.inputTokens === null && usage.outputTokens === null && status === "succeeded" ? "usage_unavailable" : status });
  }
}

function extension(mimeType: string): string {
  if (mimeType === "audio/mpeg") return "mp3";
  if (mimeType === "audio/wav") return "wav";
  if (mimeType === "audio/ogg") return "ogg";
  return "m4a";
}

function validUsage(usage: AudioUsage): boolean {
  const validCount = (value: number | null) => value === null || (Number.isSafeInteger(value) && value >= 0 && value <= 2_147_483_647);
  const validCost = (value: number | null) => value === null || (Number.isSafeInteger(value) && value >= 0);
  return validCount(usage.inputTokens) && validCount(usage.outputTokens)
    && validCost(usage.estimatedCostMicrosUsd) && validCost(usage.actualCostMicrosUsd);
}

export type AudioWorkerAccess = (ownerId: string, workspaceId: string) => Promise<StorageAccess>;
