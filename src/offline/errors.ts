export const OFFLINE_ERROR_CODES = Object.freeze([
  "capability",
  "permission",
  "busy",
  "not_found",
  "already_exists",
  "format_too_new",
  "corruption",
  "quota",
  "conflict",
] as const);

export type OfflineErrorCode = (typeof OFFLINE_ERROR_CODES)[number];

export class OfflineError extends Error {
  readonly code: OfflineErrorCode;

  constructor(code: OfflineErrorCode, message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "OfflineError";
    this.code = code;
  }
}

export class OfflineCapabilityError extends OfflineError {
  override readonly code = "capability" as const;

  constructor(
    message = "Offline storage is not supported in this context",
    options?: ErrorOptions,
  ) {
    super("capability", message, options);
    this.name = "OfflineCapabilityError";
  }
}

export class OfflinePermissionError extends OfflineError {
  override readonly code = "permission" as const;

  constructor(
    message = "Persistent storage permission was not granted",
    options?: ErrorOptions,
  ) {
    super("permission", message, options);
    this.name = "OfflinePermissionError";
  }
}

export class OfflineBusyError extends OfflineError {
  override readonly code = "busy" as const;

  constructor(message = "Database is already open in another context", options?: ErrorOptions) {
    super("busy", message, options);
    this.name = "OfflineBusyError";
  }
}

export class OfflineNotFoundError extends OfflineError {
  override readonly code = "not_found" as const;

  constructor(message = "Database does not exist", options?: ErrorOptions) {
    super("not_found", message, options);
    this.name = "OfflineNotFoundError";
  }
}

export class OfflineAlreadyExistsError extends OfflineError {
  override readonly code = "already_exists" as const;

  constructor(message = "Database already exists", options?: ErrorOptions) {
    super("already_exists", message, options);
    this.name = "OfflineAlreadyExistsError";
  }
}

export class OfflineFormatTooNewError extends OfflineError {
  override readonly code = "format_too_new" as const;

  constructor(message = "Database format is newer than this client supports", options?: ErrorOptions) {
    super("format_too_new", message, options);
    this.name = "OfflineFormatTooNewError";
  }
}

export class OfflineCorruptionError extends OfflineError {
  override readonly code = "corruption" as const;

  constructor(message = "Database data is corrupt", options?: ErrorOptions) {
    super("corruption", message, options);
    this.name = "OfflineCorruptionError";
  }
}

export class OfflineQuotaError extends OfflineError {
  override readonly code = "quota" as const;

  constructor(message = "Storage quota was exceeded", options?: ErrorOptions) {
    super("quota", message, options);
    this.name = "OfflineQuotaError";
  }
}

export class OfflineConflictError extends OfflineError {
  override readonly code = "conflict" as const;

  constructor(message = "Commit conflicts with the current database state", options?: ErrorOptions) {
    super("conflict", message, options);
    this.name = "OfflineConflictError";
  }
}

function errorName(error: unknown): string {
  if (typeof error !== "object" || error === null || !("name" in error)) return "";
  const name: unknown = error.name;
  return typeof name === "string" ? name : "";
}

export function toOfflineError(error: unknown): OfflineError {
  if (error instanceof OfflineError) return error;
  const name = errorName(error);
  if (name === "QuotaExceededError") {
    return new OfflineQuotaError("Storage quota was exceeded", { cause: error });
  }
  if (name === "VersionError") {
    return new OfflineFormatTooNewError(
      "Database was created by a newer client",
      { cause: error },
    );
  }
  if (name === "SecurityError" || name === "NotAllowedError") {
    return new OfflinePermissionError("The browser denied access to offline storage", {
      cause: error,
    });
  }
  if (name === "NotSupportedError") {
    return new OfflineCapabilityError("The browser does not support this storage operation", {
      cause: error,
    });
  }
  return new OfflineCorruptionError("Offline storage operation failed", { cause: error });
}
