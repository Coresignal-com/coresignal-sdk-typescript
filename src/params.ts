import type { WaitProgress } from "./data-requests";
import type { SearchAndCollectResume } from "./paging";

/** Query parameters of a post's collect, such as `companyPost.collect`. */
export interface PostCollectParams {
  /** Fields to return. All fields are returned when omitted. */
  readonly fields?: readonly string[] | undefined;
}

/** Parameters of a Posts `collectMany`, such as `companyPost.collectMany`: the fields, and the run's credit limit. */
export interface PostCollectManyParams extends PostCollectParams {
  /**
   * The most credits the run may be charged, added up from the `x-credits-charged` header of each collect. The run
   * stops before a collect that would go over it, judged by the charge of the last collect, and returns a
   * `CreditLimitError` as `stoppedBy`. The first collect is always sent. No limit when omitted.
   */
  readonly maxCredits?: number | undefined;
}

/** Parameters of an Elasticsearch Query DSL search that returns IDs, such as `companyMultiSource.searchEsDsl`. */
export interface SearchEsDslParams {
  /** Fields to sort by, for example `["_score"]` or `["id"]`. */
  readonly sort?: string | readonly string[] | undefined;
  /** How many IDs to return per page, from 1 to 1000. */
  readonly items_per_page?: number | undefined;
  /** The cursor for the next page, from `nextPageAfter` of the previous response. */
  readonly after?: string | number | undefined;
}

/** Parameters of a search by field filters that returns IDs, such as `companyMultiSource.searchFilter`. */
export interface SearchFilterParams {
  /** How many IDs to return per page, from 1 to 1000. */
  readonly items_per_page?: number | undefined;
  /** The cursor for the next page, from `nextPageAfter` of the previous response. */
  readonly after?: string | number | undefined;
  /** The field to sort by, `"id"` or `"last_updated"`. */
  readonly sort?: string | undefined;
}

/**
 * Parameters of a search by field filters that returns a preview of each match, such as
 * `companyMultiSource.searchFilterPreview`.
 */
export interface SearchFilterPreviewParams {
  /** The page to return, from 1 to 50. */
  readonly page?: number | undefined;
  /** Set to `true` on page 1 to keep later pages consistent; the response then carries a `snapshotToken`. */
  readonly snapshot?: boolean | undefined;
  /** The token from a previous response, to page through the same results. */
  readonly snapshot_token?: string | undefined;
}

/**
 * The filters of a search by field filters, such as `companyMultiSource.searchFilter`: the generated filter type of
 * the endpoint group, where a list may also be readonly and a filter may also be `undefined`, which is not sent.
 *
 * @typeParam Filters - The generated filter type, such as `MultiSourceCompanyFilters`.
 */
export type SearchFilters<Filters> = {
  readonly [Name in keyof Filters]?: ReadonlyLists<Filters[Name]> | undefined;
};

type ReadonlyLists<Value> = Value extends readonly (infer Item)[] ? readonly Item[] : Value;

/**
 * Parameters of an Elasticsearch Query DSL search that returns a preview of each match, such as
 * `companyMultiSource.searchEsDslPreview`.
 */
export interface SearchEsDslPreviewParams extends SearchFilterPreviewParams {
  /** Fields to sort by, for example `["_score"]` or `["id"]`. */
  readonly sort?: string | readonly string[] | undefined;
}

/**
 * Settings of a paging function over the preview pages of a search by field filters, such as
 * `companyMultiSource.iterSearchFilterPreview`.
 */
export interface IterSearchFilterPreviewParams {
  /** The most pages to request, a whole number from 1 to 50. Up to 50 pages are requested when omitted. */
  readonly maxPages?: number | undefined;
}

/**
 * Parameters of a paging function over the preview pages of an Elasticsearch Query DSL search, such as
 * `companyMultiSource.iterSearchEsDslPreview`.
 */
export interface IterSearchEsDslPreviewParams extends IterSearchFilterPreviewParams {
  /** Fields to sort by, for example `["_score"]` or `["id"]`. */
  readonly sort?: string | readonly string[] | undefined;
}

/**
 * Settings of a run that searches and collects each match, such as `companyMultiSource.searchAndCollect`.
 *
 * @typeParam Id - The type of the IDs: a number, or a string for Posts.
 */
export interface SearchAndCollectParams<Id extends number | string = number> {
  /**
   * The field to sort by, sent as given: such as `"_score"` for the best matches first or `"id"` for a search with a
   * query, and `"id"` or `"last_updated"` for a search by field filters.
   */
  readonly sort: string;
  /** How many records to collect. */
  readonly maxRecords: number;
  /**
   * The most requests to send per second, searches and collects together. Set it to your plan's rate limit. Defaults
   * to 5.
   */
  readonly requestsPerSecond?: number | undefined;
  /**
   * The most credits the run may be charged, added up from the `x-credits-charged` header of each collect. The run
   * stops before a collect that would go over it, judged by the charge of the last collect, and returns a
   * `CreditLimitError` as `stoppedBy`. The first collect is always sent. No limit when omitted.
   */
  readonly maxCredits?: number | undefined;
  /**
   * The `resume` of an earlier result, to carry on where that run stopped. Pass the same query or filters and the same
   * sort. A finished run's `null` is refused, so the same search is not run and charged again by accident: leave
   * `resume` out to start a new search.
   */
  readonly resume?: SearchAndCollectResume<Id> | undefined;
}

/** Settings of a Posts run that searches and collects each match, such as `companyPost.searchAndCollect`. */
export interface PostSearchAndCollectParams extends SearchAndCollectParams<string> {
  /** Fields to return for each post. All fields are returned when omitted. */
  readonly fields?: readonly string[] | undefined;
}

/** Parameters of a Bulk Collect request by ID, such as `companyMultiSource.bulkCollectIds`. */
export interface BulkCollectIdsParams {
  /** A URL to get notified at when the data request is ready. */
  readonly webhook_url?: string | undefined;
}

/**
 * Parameters of a Bulk Collect request for the matches of an Elasticsearch Query DSL query, such as
 * `companyMultiSource.bulkCollectEsDsl`.
 */
export interface BulkCollectEsDslParams extends BulkCollectIdsParams {
  /** The most records to collect, up to 10,000. Every match is collected when omitted. */
  readonly limit?: number | undefined;
}

/** Settings of a Bulk Collect in one call by ID, such as `companyMultiSource.iterBulkCollectIds`. */
export interface IterBulkCollectIdsParams {
  /** Milliseconds between two checks of a request's files, at most 2147483647. Defaults to 10000, ten seconds. */
  readonly pollInterval?: number | undefined;
  /** Milliseconds to wait for a request's files before giving up. Defaults to 1800000, half an hour. */
  readonly maxWait?: number | undefined;
  /**
   * Called with a {@link WaitProgress} after each check that finds a request's files not ready yet. A promise it
   * returns is awaited before the next check, and the time it takes counts toward `maxWait`, which does not interrupt
   * it; a `signal` that aborts meanwhile ends the wait at once. An error it throws, or a promise it returns that
   * rejects, ends the wait and comes back as the `cause` of a `CoresignalError` with the request's ID in `requestId`.
   */
  readonly onProgress?: ((progress: WaitProgress) => unknown) | undefined;
}

/**
 * Parameters of a Bulk Collect in one call for the matches of an Elasticsearch Query DSL query, such as
 * `companyMultiSource.iterBulkCollectEsDsl`.
 */
export interface IterBulkCollectEsDslParams extends IterBulkCollectIdsParams {
  /** The most records to collect, up to 10,000. Every match is collected when omitted. */
  readonly limit?: number | undefined;
}

/** Parameters of a semantic search, such as `companyMultiSource.semanticSearchEsDsl`. */
export interface SemanticSearchEsDslParams extends SearchEsDslParams {
  /** The minimum confidence score, from 0 to 1, for a synonym to be added. Keep it the same on every page. */
  readonly threshold?: number | undefined;
  /**
   * The score boost, from 0 to 1, added to a synonym's confidence when its seniority level matches the original
   * phrase. Keep it the same on every page.
   */
  readonly boost?: number | undefined;
}
