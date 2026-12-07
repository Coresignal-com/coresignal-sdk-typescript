/** The facts of an error response from the API. */
export interface APIStatusErrorDetails {
  /** The HTTP status code. */
  readonly statusCode: number;
  /** The response body, parsed from JSON when possible, otherwise the raw text, or `null` when empty. */
  readonly body: unknown;
  /** The response headers, with lowercase names. A header the API did not send is `undefined`. */
  readonly headers: Readonly<Record<string, string | undefined>>;
  /** How many times the request was sent, retries included. */
  readonly attempts: number;
  /** Milliseconds the API asked to wait before trying again, from its `Retry-After` header, or `null`. */
  readonly retryAfter: number | null;
}

/** What a {@link TransportError} carries besides its message. */
export interface TransportErrorOptions {
  /** How many times the request was sent, retries included. */
  readonly attempts: number;
  /** The error that stopped the request. */
  readonly cause?: unknown;
}

/**
 * Base class for every error from the API or the connection.
 *
 * Catch it to handle any API or connection failure in one place. A missing or invalid API key throws it too, when the
 * client is created. An invalid argument throws a `RangeError` instead, and IDs or a `download` destination of the
 * wrong type throw a `TypeError`.
 */
export class CoresignalError extends Error {
  static {
    CoresignalError.prototype.name = "CoresignalError";
  }
}

/**
 * The API answered with an error status.
 *
 * The subclasses cover the statuses that need different handling. Any other error status throws this class itself.
 * `message` is the server's own error message, unchanged. When the response has none, it is the HTTP reason phrase.
 */
export class APIStatusError extends CoresignalError {
  static {
    APIStatusError.prototype.name = "APIStatusError";
  }

  /** The HTTP status code. */
  readonly statusCode: number;
  /** The response body, parsed from JSON when possible, otherwise the raw text, or `null` when empty. */
  readonly body: unknown;
  /** The response headers, with lowercase names. A header the API did not send is `undefined`. */
  readonly headers: Readonly<Record<string, string | undefined>>;
  /** How many times the request was sent, retries included. */
  readonly attempts: number;
  /**
   * Milliseconds the API asked to wait before trying again, from its `Retry-After` header, or `null` when it did not
   * say. The API sends it with 429 responses and sometimes with 503.
   */
  readonly retryAfter: number | null;

  /**
   * Create the error from the facts of the failed response.
   *
   * @param message - The server's own error message, unchanged.
   * @param details - The status, body, headers, attempts and wait of the failed response.
   */
  constructor(message: string, details: APIStatusErrorDetails) {
    super(message);
    this.statusCode = details.statusCode;
    this.body = details.body;
    this.headers = details.headers;
    this.attempts = details.attempts;
    this.retryAfter = details.retryAfter;
  }
}

/**
 * The API rejected the request as invalid (400 or 422).
 *
 * Check the parameters: `message` and `body` say which ones the API did not accept.
 */
export class RequestValidationError extends APIStatusError {
  static {
    RequestValidationError.prototype.name = "RequestValidationError";
  }
}

/** The API key is missing, wrong, or not allowed to use this endpoint (401 or 403). */
export class AuthenticationError extends APIStatusError {
  static {
    AuthenticationError.prototype.name = "AuthenticationError";
  }
}

/** The account does not have enough credits for this request (402). */
export class PaymentRequiredError extends APIStatusError {
  static {
    PaymentRequiredError.prototype.name = "PaymentRequiredError";
  }
}

/** The requested record or page does not exist (404). */
export class NotFoundError extends APIStatusError {
  static {
    NotFoundError.prototype.name = "NotFoundError";
  }
}

/**
 * Too many requests in a short time (429).
 *
 * The client already retried the request before throwing this error, unless the API asked to wait longer than a
 * minute. `retryAfter` says how long the API asked to wait.
 */
export class RateLimitError extends APIStatusError {
  static {
    RateLimitError.prototype.name = "RateLimitError";
  }
}

/**
 * The API failed to handle the request (5xx).
 *
 * Only 503 is retried automatically. A 500, 502 or 504 is thrown at once.
 */
export class ServerError extends APIStatusError {
  static {
    ServerError.prototype.name = "ServerError";
  }
}

/**
 * The request failed before a complete, readable response arrived.
 *
 * Causes include a refused connection, a timeout, or a connection closed after the request was sent. The original
 * error is available as `cause`. Only failures to connect, such as a refused connection or a connection timeout, are
 * retried.
 */
export class TransportError extends CoresignalError {
  static {
    TransportError.prototype.name = "TransportError";
  }

  /** How many times the request was sent, retries included. */
  readonly attempts: number;

  /**
   * Create the error.
   *
   * @param message - What went wrong.
   * @param options - How many times the request was sent, and the error that stopped it.
   */
  constructor(message: string, options: TransportErrorOptions) {
    super(message, { cause: options.cause });
    this.attempts = options.attempts;
  }
}
