export class AppError extends Error {
  readonly statusCode = 400;
  readonly code = "VALIDATION_ERROR";

  constructor() {
    super("Request validation failed");
    this.name = "AppError";
  }
}

export type ErrorResponse = {
  error: {
    code: string;
    message: string;
    requestId: string;
  };
};
