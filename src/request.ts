import type { ApiResponse } from "./response";

/** Settings that override the client's for one request. */
export interface RequestOptions {
  /** Milliseconds to wait at each step of this request, instead of the client's `timeout`, with the same limits. */
  readonly timeout?: number | undefined;
  /** Retries for this request, instead of the client's setting. */
  readonly maxRetries?: number | undefined;
}

export type QueryValue = string | number | boolean | readonly (string | number | boolean)[] | null | undefined;

export type QueryParams = Readonly<Record<string, QueryValue>>;

export interface SendInit {
  readonly params?: QueryParams | undefined;
  readonly body?: unknown;
  readonly options?: RequestOptions | undefined;
}

export type SendRequest = <T>(method: string, path: string, init?: SendInit) => Promise<ApiResponse<T>>;

export type Destination = () => Promise<WritableStream<Uint8Array>>;

export type DownloadFile = (path: string, destination: Destination, options?: RequestOptions) => Promise<void>;
