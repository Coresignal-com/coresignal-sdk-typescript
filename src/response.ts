/**
 * A successful API response: the data exactly as the API sent it, plus the facts from its headers.
 *
 * A header the API did not send gives `null`.
 *
 * @typeParam T - The type of the response body.
 */
export interface ApiResponse<T> {
  /** The response body, unchanged. */
  readonly data: T;
  /** The HTTP status code. */
  readonly statusCode: number;
  /** All response headers, with lowercase names. A header the API did not send is `undefined`. */
  readonly headers: Readonly<Record<string, string | undefined>>;
  /** How many times the request was sent, retries included. */
  readonly attempts: number;
  /** Credits left on the account after this request. */
  readonly creditsRemaining: number | null;
  /**
   * Credits this request deducted from the account, or `null` when the API did not send them. A request that is not
   * charged, such as a search other than a preview, gives `null`.
   */
  readonly creditsCharged: number | null;
  /** How many results the query matched in total. */
  readonly totalResults: number | null;
  /** How many pages of results the query has in total. */
  readonly totalPages: number | null;
  /** The cursor to pass as `after` to get the next page of results, or `null` on the last page. */
  readonly nextPageAfter: string | null;
  /** The token that keeps paging on the same snapshot of results. */
  readonly snapshotToken: string | null;
  /**
   * The ID of this request, from the `x-correlation-id` header, or `null` when the API did not send it. Include it
   * when you contact support about this call. Every response the SDK returns has it; it is optional so that an
   * `ApiResponse` your own code builds, such as a test stub, does not need it.
   */
  readonly correlationId?: string | null;
}
