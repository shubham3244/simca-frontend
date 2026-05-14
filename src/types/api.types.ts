export interface ApiFieldError {
  field: string;
  message: string;
}

/**
 * Shape of every non-2xx response from simca-core (and any service that uses
 * @fix-network/core-platform's GlobalExceptionFilter). The library always
 * returns: { error, message, statusCode, traceId }.
 *
 * `errors?` is reserved for a future structured-validation filter — it's
 * optional today and safely no-ops in places that read it (e.g. LoginShell's
 * per-field setError loop).
 */
export interface ApiErrorResponse {
  statusCode: number;
  /** HTTP status name, e.g. "Bad Request", "Unauthorized". */
  error: string;
  message: string;
  /** Request correlation id — same value as the X-Trace-Id response header. */
  traceId?: string;
  errors?: ApiFieldError[];
}
