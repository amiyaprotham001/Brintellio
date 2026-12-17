export type ProviderErrorKind =
  | "disabled"
  | "invalid_request"
  | "invalid_response"
  | "unauthorized"
  | "rate_limited"
  | "timeout"
  | "unavailable"
  | "circuit_open"
  | "unsupported";

export class ProviderError extends Error {
  constructor(
    readonly providerId: string,
    readonly kind: ProviderErrorKind,
    message: string,
    readonly status?: number,
    readonly retryAfterMs?: number,
  ) {
    super(message);
    this.name = "ProviderError";
  }
}

export function normalizeProviderError(providerId: string, error: unknown): ProviderError {
  if (error instanceof ProviderError) return error;
  if (error instanceof Error && (error.name === "AbortError" || error.name === "TimeoutError")) {
    return new ProviderError(providerId, "timeout", "Provider request timed out.");
  }
  return new ProviderError(providerId, "unavailable", "Provider request failed.");
}
