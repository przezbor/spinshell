
export type UpdateErrorCode =
  | "not-supported"
  | "check"
  | "download"
  | "checksum"
  | "install";

export class UpdateError extends Error {
  readonly code: UpdateErrorCode;

  constructor(
    code: UpdateErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "UpdateError";
    this.code = code;
  }
}

export function isUpdateError(value: unknown): value is UpdateError {
  return value instanceof UpdateError;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
