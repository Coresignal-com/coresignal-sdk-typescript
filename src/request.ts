import type { ApiResponse } from "./response";

/** Settings that override the client's for one request. */
export interface RequestOptions {
  /** Milliseconds to wait at each step of this request, instead of the client's `timeout`, with the same limits. */
  readonly timeout?: number | undefined;
  /** Retries for this request, instead of the client's setting. */
  readonly maxRetries?: number | undefined;
  /**
   * Cancels the call when it aborts: the call rejects with the signal's `reason`, as `fetch` does, and is not retried.
   * The request in flight stops, and so does any wait before a retry, between polls of a Bulk Collect request or
   * between the requests of `searchAndCollect`.
   */
  readonly signal?: AbortSignal | undefined;
}

export type QueryValue = string | number | boolean | readonly (string | number | boolean)[] | null | undefined;

export type QueryParams = Readonly<Record<string, QueryValue>>;

export interface SendInit {
  readonly params?: QueryParams | undefined;
  readonly body?: unknown;
  readonly options?: RequestOptions | undefined;
  readonly exactId?: boolean | undefined;
}

export type SendRequest = <T>(method: string, path: string, init?: SendInit) => Promise<ApiResponse<T>>;

export type Destination = () => Promise<WritableStream<Uint8Array>>;

export type DownloadFile = (path: string, destination: Destination, options?: RequestOptions) => Promise<void>;
