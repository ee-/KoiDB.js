export function isThenable(value: unknown): boolean {
  if (typeof value !== "function" && (typeof value !== "object" || value === null)) {
    return false;
  }
  try {
    return "then" in value && typeof value.then === "function";
  } catch {
    return true;
  }
}

/**
 * Attach a rejection handler without trusting an own catch or then override.
 * Handler exceptions are swallowed so a hostile thenable cannot escape.
 */
export function consumeThenable(
  value: unknown,
  onRejected: (reason: unknown) => void,
): void {
  const reject = (reason: unknown): void => {
    try {
      onRejected(reason);
    } catch {
      // Rejection handling must not surface as an unhandled rejection.
    }
  };
  try {
    if (value instanceof Promise) {
      Promise.prototype.then.call(value, undefined, reject);
      return;
    }
  } catch {
    // Fall through for objects that only look like promises.
  }
  try {
    Promise.prototype.then.call(Promise.resolve(value), undefined, reject);
  } catch {
    // A hostile thenable cannot be observed further.
  }
}
