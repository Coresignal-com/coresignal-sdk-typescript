import { AgenticSearch } from "./agentic-search";
import { CompanyMultiSource } from "./company-multi-source";
import { CompanyPost } from "./company-post";
import {
  backoffDelay,
  buildError,
  buildResponse,
  checkedApiKey,
  checkedBaseUrl,
  checkedMaxRetries,
  checkedTimeout,
  DEFAULT_BASE_URL,
  DEFAULT_MAX_RETRIES,
  DEFAULT_TIMEOUT,
  environmentApiKey,
  isRetryableTransportError,
  jsonBody,
  lowercaseHeaders,
  requestHeaders,
  requestUrl,
  retryDelay,
  transportMessage,
} from "./core";
import { DataRequests } from "./data-requests";
import { EmployeeMultiSource } from "./employee-multi-source";
import { EmployeePost } from "./employee-post";
import { TransportError } from "./errors";
import { JobMultiSource } from "./job-multi-source";
import type { Destination, DownloadFile, RequestOptions, SendInit, SendRequest } from "./request";
import type { ApiResponse } from "./response";
import { monotonic, sleep } from "./timing";

/** Settings of a {@link Coresignal} client. */
export interface ClientOptions {
  /**
   * Your Coresignal API key. When omitted, the client reads the `CORESIGNAL_API_KEY` environment variable. Spaces and
   * line breaks around the key are removed.
   */
  readonly apiKey?: string | undefined;
  /**
   * The address of the API without `/cdapi`, an http or https URL such as `https://api.coresignal.com`. Spaces and
   * line breaks around it are removed. Change it only for testing.
   */
  readonly baseUrl?: string | undefined;
  /**
   * Milliseconds to wait at each step of a request before giving up: for the response to start, and each time the
   * client waits for more of it. It is not a limit on the whole request. Defaults to 60000.
   *
   * Node.js's `fetch` gives up connecting after 10 seconds by default, and the client retries a request that could not
   * connect. A timeout of 10000 or less can also stop a request while it is still connecting, and such a request is not
   * retried, because the client cannot tell whether it reached the API. `fetch` also stops waiting after 300 seconds by
   * default, so a timeout above 300000 waits no longer than that.
   */
  readonly timeout?: number | undefined;
  /**
   * How many times to retry a request that cannot have run. Defaults to 2, so a request is sent at most 3 times. Use 0
   * to turn retries off.
   */
  readonly maxRetries?: number | undefined;
  /**
   * Where the client writes one line for each attempt at a request, such as `console`. Without it, nothing is written.
   * An error the logger throws, or a promise it returns that rejects, is ignored, so logging never stops a request.
   */
  readonly logger?: Logger | undefined;
  /**
   * The `fetch` function that sends the requests, for example one that goes through a proxy. Only this client uses
   * it. The client still sends its own URL, API key, identifying headers and timeout with every request, and asks
   * `fetch` not to follow redirects, so the API key never goes to another host. The function must pass on everything
   * in `init`, adding its own settings to it if it needs any: the timeout, the call's `signal` and the redirect setting
   * reach the request only through `init`. It must return a standard `Response` whose `body` is a web
   * `ReadableStream`, as the global `fetch` does. Defaults to the global `fetch`.
   */
  readonly fetch?: typeof fetch | undefined;
}

/** The parts of a line the client writes to its {@link Logger}. A part that does not apply is `null`. */
export interface LogFields {
  /** The HTTP method. */
  readonly method: string;
  /** The URL path, without the query string. A collect by profile URL or shorthand name shows `<profile>` instead. */
  readonly path: string;
  /** The attempt number, from 1. */
  readonly attempt: number;
  /** The status of the response, or `null` when the attempt got no response. */
  readonly statusCode: number | null;
  /** Milliseconds the attempt took. */
  readonly duration: number;
  /** Milliseconds the client waits before the next attempt, or `null` when no attempt follows. */
  readonly retryIn: number | null;
  /** The text of a failure that got no response. */
  readonly error: string | null;
  /**
   * The ID of this attempt's request, from its response's `x-correlation-id` header, or `null` when the response has
   * none or the attempt got no response. Include it when you contact support about this call.
   */
  readonly correlationId: string | null;
}

/**
 * Receives one line for each attempt at a request, as `console` does. The line never holds the API key, the query
 * string or a request or response body.
 */
export interface Logger {
  /** Called once for each attempt, with a readable line and its parts. */
  debug(message: string, fields: LogFields): void;
}

const COLLECTED_PROFILE = /(\/collect\/)(?![0-9]+$).+$/;

interface Attempt {
  readonly method: string;
  readonly url: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string | null;
  readonly timeout: number;
  readonly fetch: typeof fetch | undefined;
  readonly signal: AbortSignal | undefined;
}

interface Reply {
  readonly statusCode: number;
  readonly reason: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: Uint8Array;
}

function logAttempt(
  logger: Logger | undefined,
  attempt: Attempt,
  attempts: number,
  started: number,
  outcome: Reply | string,
  retryIn: number | null,
): void {
  if (logger === undefined) {
    return;
  }
  const duration = monotonic() - started;
  const pathname = new URL(attempt.url).pathname.replace(COLLECTED_PROFILE, "$1<profile>");
  const reply = typeof outcome === "string" ? undefined : outcome;
  const error = typeof outcome === "string" ? outcome : null;
  const correlationId = reply?.headers["x-correlation-id"] ?? null;
  const named = correlationId === null ? "" : `, correlation ID ${correlationId}`;
  const wait = retryIn === null ? "" : `, retrying in ${Math.round(retryIn)} ms`;
  const result = reply === undefined ? error : reply.statusCode;
  const took = `${result} in ${Math.round(duration)} ms`;
  const message = `${attempt.method} ${pathname}: ${took}, attempt ${attempts}${named}${wait}`;
  try {
    const returned: unknown = logger.debug(message, {
      method: attempt.method,
      path: pathname,
      attempt: attempts,
      statusCode: reply?.statusCode ?? null,
      duration,
      retryIn,
      error,
      correlationId,
    });
    if (typeof (returned as PromiseLike<unknown> | undefined)?.then === "function") {
      Promise.resolve(returned).catch(() => undefined);
    }
  } catch {
    return;
  }
}

function isSuccess(statusCode: number): boolean {
  return statusCode >= 200 && statusCode < 300;
}

function concatenate(chunks: readonly Uint8Array[]): Uint8Array {
  const body = new Uint8Array(chunks.reduce((length, chunk) => length + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  return body;
}

class DestinationFailure {
  readonly cause: unknown;
  reply: Reply | undefined;

  constructor(cause: unknown) {
    this.cause = cause;
  }
}

async function destinationWriter(destination: Destination): Promise<WritableStreamDefaultWriter<Uint8Array>> {
  try {
    return (await destination()).getWriter();
  } catch (error) {
    throw new DestinationFailure(error);
  }
}

async function write(writer: WritableStreamDefaultWriter<Uint8Array>, chunk: Uint8Array): Promise<void> {
  try {
    await writer.write(chunk);
  } catch (error) {
    throw new DestinationFailure(error);
  }
}

async function send(attempt: Attempt, destination: Destination | undefined): Promise<Reply> {
  const controller = new AbortController();
  const abort = (): void => {
    controller.abort(new DOMException(`No answer from the API for ${attempt.timeout} ms.`, "TimeoutError"));
  };
  let timer = setTimeout(abort, attempt.timeout);
  const fetcher = attempt.fetch ?? fetch;
  const cancel = (): void => {
    controller.abort(attempt.signal?.reason);
  };
  attempt.signal?.addEventListener("abort", cancel, { once: true });
  try {
    const response = await fetcher(attempt.url, {
      method: attempt.method,
      headers: attempt.headers,
      body: attempt.body,
      redirect: "manual",
      signal: controller.signal,
    });
    clearTimeout(timer);
    const reader = response.body?.getReader();
    const chunks: Uint8Array[] = [];
    let writer: WritableStreamDefaultWriter<Uint8Array> | undefined;
    try {
      writer =
        destination !== undefined && isSuccess(response.status) ? await destinationWriter(destination) : undefined;
      for (;;) {
        if (reader === undefined) {
          break;
        }
        timer = setTimeout(abort, attempt.timeout);
        const read = await reader.read();
        clearTimeout(timer);
        if (read.done) {
          break;
        }
        if (writer === undefined) {
          chunks.push(read.value);
        } else {
          await write(writer, read.value);
        }
      }
    } catch (error) {
      await reader?.cancel().catch(() => undefined);
      if (error instanceof DestinationFailure) {
        error.reply = {
          statusCode: response.status,
          reason: response.statusText,
          headers: lowercaseHeaders(response.headers),
          body: new Uint8Array(),
        };
      }
      throw error;
    } finally {
      writer?.releaseLock();
    }
    return {
      statusCode: response.status,
      reason: response.statusText,
      headers: lowercaseHeaders(response.headers),
      body: concatenate(chunks),
    };
  } finally {
    clearTimeout(timer);
    attempt.signal?.removeEventListener("abort", cancel);
  }
}

/**
 * Client for the Coresignal API.
 *
 * Create one client and reuse it for all requests. Every request identifies the SDK to the API. A request is retried
 * automatically only when it cannot have run: a 429 or 503 response, or a failure to connect, such as a refused
 * connection or a connection timeout. Any other failure is thrown at once, so your code decides whether to send the
 * request again.
 *
 * @example
 * ```ts
 * import { Coresignal } from "coresignal";
 *
 * const client = new Coresignal({ apiKey: "your-api-key" });
 * const response = await client.companyMultiSource.collect(12345);
 * console.log(response.data);
 * ```
 */
export class Coresignal {
  /** Multi-source company data: collect and search. */
  readonly companyMultiSource: CompanyMultiSource;
  /** Multi-source employee data: collect and search. */
  readonly employeeMultiSource: EmployeeMultiSource;
  /** Multi-source job data: collect and search. */
  readonly jobMultiSource: JobMultiSource;
  /** Company posts: collect and search. */
  readonly companyPost: CompanyPost;
  /** Employee posts: collect and search. */
  readonly employeePost: EmployeePost;
  /** Bulk Collect requests: check whether their files are ready, wait for them and download them. */
  readonly dataRequests: DataRequests;
  /** Agentic Search: a query from a prompt, and how many records it matches. */
  readonly agenticSearch: AgenticSearch;
  readonly #baseUrl: string;
  readonly #headers: Readonly<Record<string, string>>;
  readonly #timeout: number;
  readonly #maxRetries: number;
  readonly #logger: Logger | undefined;
  readonly #fetch: typeof fetch | undefined;

  /**
   * Create a client.
   *
   * @param options - The API key and the settings every request uses.
   * @throws CoresignalError When no API key is passed and `CORESIGNAL_API_KEY` is not set, or the key contains
   *   characters an HTTP header cannot carry. The message never includes the key.
   * @throws RangeError When `baseUrl` is not an http or https URL, `timeout` is not greater than 0, or `maxRetries` is
   *   not a whole number of 0 or more.
   */
  constructor(options: ClientOptions = {}) {
    const apiKey = checkedApiKey(options.apiKey === undefined ? environmentApiKey() : options.apiKey);
    this.#maxRetries = checkedMaxRetries(options.maxRetries ?? DEFAULT_MAX_RETRIES);
    this.#timeout = checkedTimeout(options.timeout ?? DEFAULT_TIMEOUT);
    this.#baseUrl = checkedBaseUrl(options.baseUrl ?? DEFAULT_BASE_URL);
    this.#headers = requestHeaders(apiKey);
    this.#logger = options.logger;
    this.#fetch = options.fetch;
    const send: SendRequest = (method, path, init) => this.#request(method, path, init);
    const download: DownloadFile = (path, destination, requestOptions) =>
      this.#download(path, destination, requestOptions);
    this.dataRequests = new DataRequests(send, download);
    this.companyMultiSource = new CompanyMultiSource(send, this.dataRequests);
    this.employeeMultiSource = new EmployeeMultiSource(send, this.dataRequests);
    this.jobMultiSource = new JobMultiSource(send, this.dataRequests);
    this.companyPost = new CompanyPost(send);
    this.employeePost = new EmployeePost(send);
    this.agenticSearch = new AgenticSearch(send, {
      company: this.companyMultiSource,
      employee: this.employeeMultiSource,
      job: this.jobMultiSource,
    });
  }

  async #request<T>(method: string, path: string, init: SendInit = {}): Promise<ApiResponse<T>> {
    const { reply, attempts } = await this.#exchange(method, path, init, undefined);
    return buildResponse<T>(reply.statusCode, reply.headers, reply.body, attempts, init.exactId === true);
  }

  async #download(path: string, destination: Destination, options?: RequestOptions): Promise<void> {
    await this.#exchange("GET", path, { options }, destination);
  }

  async #exchange(
    method: string,
    path: string,
    init: SendInit,
    destination: Destination | undefined,
  ): Promise<{ readonly reply: Reply; readonly attempts: number }> {
    const timeout = init.options?.timeout === undefined ? this.#timeout : checkedTimeout(init.options.timeout);
    const maxRetries =
      init.options?.maxRetries === undefined ? this.#maxRetries : checkedMaxRetries(init.options.maxRetries);
    const hasBody = init.body !== undefined;
    const attempt: Attempt = {
      method,
      url: requestUrl(this.#baseUrl, path, init.params),
      headers: hasBody ? { ...this.#headers, "Content-Type": "application/json" } : this.#headers,
      body: hasBody ? jsonBody(init.body) : null,
      timeout,
      fetch: this.#fetch,
      signal: init.options?.signal,
    };
    const signal = attempt.signal;
    const logger = this.#logger;
    let attempts = 0;
    for (;;) {
      signal?.throwIfAborted();
      attempts += 1;
      const started = logger === undefined ? 0 : monotonic();
      let reply: Reply;
      try {
        reply = await send(attempt, destination);
      } catch (error) {
        if (signal?.aborted === true) {
          logAttempt(logger, attempt, attempts, started, transportMessage(signal.reason), null);
          throw signal.reason;
        }
        if (error instanceof DestinationFailure) {
          if (error.reply !== undefined) {
            logAttempt(logger, attempt, attempts, started, error.reply, null);
          }
          throw error.cause;
        }
        const message = transportMessage(error);
        if (isRetryableTransportError(error) && attempts <= maxRetries) {
          const delay = backoffDelay(attempts);
          logAttempt(logger, attempt, attempts, started, message, delay);
          await sleep(delay, signal);
          continue;
        }
        logAttempt(logger, attempt, attempts, started, message, null);
        throw new TransportError(message, { attempts, cause: error });
      }
      if (isSuccess(reply.statusCode)) {
        logAttempt(logger, attempt, attempts, started, reply, null);
        return { reply, attempts };
      }
      const now = Date.now();
      const delay = attempts <= maxRetries ? retryDelay(reply.statusCode, reply.headers, attempts, now) : null;
      logAttempt(logger, attempt, attempts, started, reply, delay);
      if (delay !== null) {
        await sleep(delay, signal);
        continue;
      }
      throw buildError(reply.statusCode, reply.reason, reply.headers, reply.body, attempts, now, path);
    }
  }
}
