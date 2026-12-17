import pino, { type Logger } from "pino";

export function createLogger(level: string): Logger {
  return pino({
    level,
    redact: {
      paths: [
        "req.headers.authorization",
        "req.headers.cookie",
        "req.headers.x-api-key",
        "headers.authorization",
        "headers.cookie",
        "headers.x-api-key",
        "accessToken",
        "refreshToken",
        "apiKey",
        "openaiApiKey",
        "AI_PROXY_API_KEY",
        "req.body.key",
        "body.key",
        "key",
        "password",
        "secret",
      ],
      censor: "[REDACTED]",
    },
  });
}
