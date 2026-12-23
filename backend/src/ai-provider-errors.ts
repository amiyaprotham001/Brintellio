export class AiProviderError extends Error {
  constructor(readonly code: "RATE_LIMITED" | "PROVIDER_FAILURE", readonly safeToFallback: boolean) {
    super(code === "RATE_LIMITED" ? "AI provider rate limit reached" : "AI provider request failed");
    this.name = "AiProviderError";
  }
}
