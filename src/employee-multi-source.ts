import { esDslBody, optionalText, pathSegment } from "./core";
import { bulkIds } from "./data-requests";
import {
  type CollectManyResult,
  collectMany,
  iterAfter,
  iterPreview,
  type Paginator,
  type SearchAndCollectResult,
  searchAndCollect,
} from "./paging";
import type {
  BulkCollectEsDslParams,
  BulkCollectIdsParams,
  IterSearchEsDslPreviewParams,
  IterSearchFilterPreviewParams,
  SearchAndCollectParams,
  SearchEsDslParams,
  SearchEsDslPreviewParams,
  SearchFilterParams,
  SearchFilterPreviewParams,
  SearchFilters,
  SemanticSearchEsDslParams,
} from "./params";
import type { RequestOptions, SendRequest } from "./request";
import type { ApiResponse } from "./response";
import type { DataRequestCreated, SemanticSearchResult } from "./types";
import type {
  MultiSourceEmployeeBundle,
  MultiSourceEmployeeFilters,
  MultiSourceEmployeePreview,
  MultiSourceEmployeeResponseModel,
} from "./types/employee-multi-source";

const BASE_PATH = "/cdapi/v2/employee_multi_source";
const DATA_REQUESTS_PATH = "/cdapi/v2/data_requests/employee_multi_source";
const EMPTY_EMPLOYEE = "employee must be an employee ID, a profile URL or a non-empty shorthand name.";
const ENRICH_NEEDS_URL = "Pass a non-empty social_url.";

/** Query parameters of {@link EmployeeMultiSource.collect}. */
export interface EmployeeCollectParams {
  /** Fields to return. All fields are returned when omitted. */
  readonly fields?: readonly string[] | undefined;
  /** Bundles of fields to return and be charged for. The whole record is returned when omitted. */
  readonly bundle?: readonly MultiSourceEmployeeBundle[] | undefined;
}

/** Query parameters of {@link EmployeeMultiSource.enrich}: the profile URL, and the fields or bundles to return. */
export interface EmployeeEnrichParams extends EmployeeCollectParams {
  /** The employee's professional network profile URL. Spaces around it are removed. */
  readonly social_url: string;
}

/**
 * Parameters of {@link EmployeeMultiSource.searchAndCollect} and {@link EmployeeMultiSource.searchFilterAndCollect}:
 * the run's settings, and the fields or bundles to return for each record.
 */
export type EmployeeSearchAndCollectParams = SearchAndCollectParams & EmployeeCollectParams;

/**
 * Multi-source employee data: one function per endpoint.
 *
 * Reach it as `client.employeeMultiSource`. Each endpoint function returns an {@link ApiResponse} whose `data` is the
 * JSON the API sent; the helpers that send several requests, such as `iterSearchEsDsl`, `collectMany` and
 * `searchAndCollect`, return their own results. Parameters left out are not sent, so the API's own defaults apply. A
 * number in a query or a filter must be finite: `NaN` or `Infinity`, which JSON cannot carry, throws a `RangeError`
 * before anything is sent. Every function also takes request options with `timeout` and `maxRetries`, to override the
 * client's settings for that one request.
 */
export class EmployeeMultiSource {
  readonly #send: SendRequest;

  /**
   * Create the endpoint group. The client does this; you do not need to.
   *
   * @param send - The client's request function.
   */
  constructor(send: SendRequest) {
    this.#send = send;
  }

  /**
   * Get one employee record by their ID, profile URL or shorthand name.
   *
   * @param employee - The employee's numeric ID, their profile URL, or their shorthand name, the last part of that URL.
   *   A shorthand name made only of digits is read as an employee ID, so pass the profile URL for such a name. A `#`
   *   fragment in the URL is ignored.
   * @param params - The fields or bundles to return.
   * @param options - Settings that override the client's for this request.
   * @returns The employee record.
   * @throws RangeError When `employee` is a number that is not a whole number of 0 or more, or a name that is empty,
   *   is not valid Unicode text, or has a `.` or `..` path segment.
   * @throws NotFoundError When no employee matches.
   */
  async collect(
    employee: number | string,
    params: EmployeeCollectParams = {},
    options?: RequestOptions,
  ): Promise<ApiResponse<MultiSourceEmployeeResponseModel>> {
    return this.#send<MultiSourceEmployeeResponseModel>("GET", `${BASE_PATH}/collect/${employeeSegment(employee)}`, {
      params: { fields: params.fields, bundle: params.bundle },
      options,
    });
  }

  /**
   * Find one employee record by their profile URL.
   *
   * @param params - The profile URL as `social_url`, and the fields or bundles to return.
   * @param options - Settings that override the client's for this request.
   * @returns The employee record.
   * @throws RangeError When `social_url` is blank.
   * @throws RequestValidationError When the API does not accept the URL.
   * @throws NotFoundError When no employee matches.
   */
  async enrich(
    params: EmployeeEnrichParams,
    options?: RequestOptions,
  ): Promise<ApiResponse<MultiSourceEmployeeResponseModel>> {
    const socialUrl = optionalText(params?.social_url);
    if (socialUrl === undefined) {
      throw new RangeError(ENRICH_NEEDS_URL);
    }
    return this.#send<MultiSourceEmployeeResponseModel>("GET", `${BASE_PATH}/enrich`, {
      params: { social_url: socialUrl, fields: params.fields, bundle: params.bundle },
      options,
    });
  }

  /**
   * Search employees with an Elasticsearch Query DSL query and get the IDs of the matches.
   *
   * @param query - The query, written in Elasticsearch Query DSL.
   * @param params - The sort, the page size and the cursor of the page.
   * @param options - Settings that override the client's for this request.
   * @returns The IDs of the matching employees. `nextPageAfter` is the cursor for the next page, or `null` on the last
   *   page, and `totalResults` counts all matches.
   */
  async searchEsDsl(
    query: Readonly<Record<string, unknown>>,
    params: SearchEsDslParams = {},
    options?: RequestOptions,
  ): Promise<ApiResponse<number[]>> {
    return this.#send<number[]>("POST", `${BASE_PATH}/search/es_dsl`, {
      params: { items_per_page: params.items_per_page, after: params.after },
      body: esDslBody(query, params.sort),
      options,
    });
  }

  /**
   * Search employees with an Elasticsearch Query DSL query and get a short preview of each match.
   *
   * @param query - The query, written in Elasticsearch Query DSL.
   * @param params - The sort, the page, and the snapshot to page through.
   * @param options - Settings that override the client's for this request.
   * @returns A short preview of each matching employee.
   */
  async searchEsDslPreview(
    query: Readonly<Record<string, unknown>>,
    params: SearchEsDslPreviewParams = {},
    options?: RequestOptions,
  ): Promise<ApiResponse<MultiSourceEmployeePreview[]>> {
    return this.#send<MultiSourceEmployeePreview[]>("POST", `${BASE_PATH}/search/es_dsl/preview`, {
      params: { page: params.page, snapshot: params.snapshot, snapshot_token: params.snapshot_token },
      body: esDslBody(query, params.sort),
      options,
    });
  }

  /**
   * Search employees by field filters and get the IDs of the matches.
   *
   * @param filters - The filters, such as `{ location_country: "Lithuania", active_experience_title: "Data Engineer" }`.
   *   A filter set to `null` finds the employees that have no value for it; `exclude_` filters do not accept `null`.
   * @param params - The page size, the cursor of the page and the sort.
   * @param options - Settings that override the client's for this request.
   * @returns The IDs of the matching employees. `nextPageAfter` is the cursor for the next page, or `null` on the last
   *   page, and `totalResults` counts all matches.
   * @throws RangeError When a filter is a number that is not finite, such as `NaN`.
   */
  async searchFilter(
    filters: SearchFilters<MultiSourceEmployeeFilters> = {},
    params: SearchFilterParams = {},
    options?: RequestOptions,
  ): Promise<ApiResponse<number[]>> {
    return this.#send<number[]>("POST", `${BASE_PATH}/search/filter`, {
      params: { items_per_page: params.items_per_page, after: params.after, sort: params.sort },
      body: filters,
      options,
    });
  }

  /**
   * Search employees by field filters and get a short preview of each match.
   *
   * @param filters - The filters, such as `{ location_country: "Lithuania" }`. A filter set to `null` finds the
   *   employees that have no value for it; `exclude_` filters do not accept `null`.
   * @param params - The page, and the snapshot to page through.
   * @param options - Settings that override the client's for this request.
   * @returns A short preview of each matching employee.
   * @throws RangeError When a filter is a number that is not finite, such as `NaN`.
   */
  async searchFilterPreview(
    filters: SearchFilters<MultiSourceEmployeeFilters> = {},
    params: SearchFilterPreviewParams = {},
    options?: RequestOptions,
  ): Promise<ApiResponse<MultiSourceEmployeePreview[]>> {
    return this.#send<MultiSourceEmployeePreview[]>("POST", `${BASE_PATH}/search/filter/preview`, {
      params: { page: params.page, snapshot: params.snapshot, snapshot_token: params.snapshot_token },
      body: filters,
      options,
    });
  }

  /**
   * Search employees with an Elasticsearch Query DSL query, with synonyms added to some of its phrases.
   *
   * Synonyms are injected only into a `match_phrase` on `active_experience_title`, `experience.position_title` or
   * `headline`. Every other part of the query runs unchanged.
   *
   * @param query - The query, written in Elasticsearch Query DSL.
   * @param params - The sort, the page size, the cursor of the page, and the synonym threshold and boost.
   * @param options - Settings that override the client's for this request.
   * @returns The IDs of the matching employees under `results`, and the synonyms that were added under `metadata`.
   */
  async semanticSearchEsDsl(
    query: Readonly<Record<string, unknown>>,
    params: SemanticSearchEsDslParams = {},
    options?: RequestOptions,
  ): Promise<ApiResponse<SemanticSearchResult>> {
    return this.#send<SemanticSearchResult>("POST", `${BASE_PATH}/semantic_search/es_dsl`, {
      params: {
        items_per_page: params.items_per_page,
        threshold: params.threshold,
        boost: params.boost,
        after: params.after,
      },
      body: esDslBody(query, params.sort),
      options,
    });
  }

  /**
   * Search employees with an Elasticsearch Query DSL query and go through the IDs of every match, page by page.
   *
   * Each page is one `searchEsDsl` request. The next request continues from the previous page's `nextPageAfter`, until
   * the API sends no more cursor.
   *
   * @param query - The query, written in Elasticsearch Query DSL.
   * @param params - The sort, how many IDs to get per request, and a `nextPageAfter` cursor to continue from as
   *   `after`. Paging starts on the first page when `after` is omitted.
   * @param options - Settings that override the client's for each request.
   * @returns The IDs of the matching employees: loop over it with `for await` for each ID, or over `pages()` for each
   *   page's full response. Each request is sent when the loop needs it.
   */
  iterSearchEsDsl(
    query: Readonly<Record<string, unknown>>,
    params: SearchEsDslParams = {},
    options?: RequestOptions,
  ): Paginator<number, number[]> {
    return iterAfter(
      (after) => this.searchEsDsl(query, { ...params, after }, options),
      (ids) => ids,
      params.after,
    );
  }

  /**
   * Search employees with an Elasticsearch Query DSL query and go through a preview of every match, page by page.
   *
   * Page 1 asks for a snapshot and later pages pass its `snapshot_token`, so every page comes from the same results.
   * Paging stops after the page that reaches `totalResults`, at an empty page, or after page 50.
   *
   * @param query - The query, written in Elasticsearch Query DSL.
   * @param params - The sort, and the most pages to request.
   * @param options - Settings that override the client's for each request.
   * @returns A short preview of each matching employee: loop over it with `for await` for each preview, or over
   *   `pages()` for each page's full response. Each request is sent when the loop needs it.
   * @throws RangeError When `maxPages` is not a whole number from 1 to 50.
   */
  iterSearchEsDslPreview(
    query: Readonly<Record<string, unknown>>,
    params: IterSearchEsDslPreviewParams = {},
    options?: RequestOptions,
  ): Paginator<MultiSourceEmployeePreview, MultiSourceEmployeePreview[]> {
    return iterPreview(
      (page, snapshot, snapshotToken) =>
        this.searchEsDslPreview(query, { sort: params.sort, page, snapshot, snapshot_token: snapshotToken }, options),
      params.maxPages,
    );
  }

  /**
   * Search employees by field filters and go through the IDs of every match, page by page.
   *
   * Each page is one `searchFilter` request. The next request continues from the previous page's `nextPageAfter`,
   * until the API sends no more cursor.
   *
   * @param filters - The filters, as `searchFilter` takes them.
   * @param params - How many IDs to get per request, the sort, and a `nextPageAfter` cursor to continue from as
   *   `after`. Paging starts on the first page when `after` is omitted.
   * @param options - Settings that override the client's for each request.
   * @returns The IDs of the matching employees: loop over it with `for await` for each ID, or over `pages()` for each
   *   page's full response. Each request is sent when the loop needs it.
   */
  iterSearchFilter(
    filters: SearchFilters<MultiSourceEmployeeFilters> = {},
    params: SearchFilterParams = {},
    options?: RequestOptions,
  ): Paginator<number, number[]> {
    return iterAfter(
      (after) => this.searchFilter(filters, { ...params, after }, options),
      (ids) => ids,
      params.after,
    );
  }

  /**
   * Search employees by field filters and go through a preview of every match, page by page.
   *
   * Page 1 asks for a snapshot and later pages pass its `snapshot_token`, so every page comes from the same results.
   * Paging stops after the page that reaches `totalResults`, at an empty page, or after page 50.
   *
   * @param filters - The filters, as `searchFilterPreview` takes them.
   * @param params - The most pages to request.
   * @param options - Settings that override the client's for each request.
   * @returns A short preview of each matching employee: loop over it with `for await` for each preview, or over
   *   `pages()` for each page's full response. Each request is sent when the loop needs it.
   * @throws RangeError When `maxPages` is not a whole number from 1 to 50.
   */
  iterSearchFilterPreview(
    filters: SearchFilters<MultiSourceEmployeeFilters> = {},
    params: IterSearchFilterPreviewParams = {},
    options?: RequestOptions,
  ): Paginator<MultiSourceEmployeePreview, MultiSourceEmployeePreview[]> {
    return iterPreview(
      (page, snapshot, snapshotToken) =>
        this.searchFilterPreview(filters, { page, snapshot, snapshot_token: snapshotToken }, options),
      params.maxPages,
    );
  }

  /**
   * Search employees with synonyms added, as `semanticSearchEsDsl` does, and go through the IDs of every match.
   *
   * Each page is one `semanticSearchEsDsl` request with the same `threshold` and `boost`. The next request continues
   * from the previous page's `nextPageAfter`, until the API sends no more cursor. The synonyms that were added are in
   * each page's `metadata`, through `pages()`.
   *
   * @param query - The query, written in Elasticsearch Query DSL.
   * @param params - The sort, how many IDs to get per request, the synonym threshold and boost, and a `nextPageAfter`
   *   cursor to continue from as `after`. Paging starts on the first page when `after` is omitted.
   * @param options - Settings that override the client's for each request.
   * @returns The IDs of the matching employees: loop over it with `for await` for each ID, or over `pages()` for each
   *   page's full response. Each request is sent when the loop needs it.
   */
  iterSemanticSearchEsDsl(
    query: Readonly<Record<string, unknown>>,
    params: SemanticSearchEsDslParams = {},
    options?: RequestOptions,
  ): Paginator<number, SemanticSearchResult> {
    return iterAfter(
      (after) => this.semanticSearchEsDsl(query, { ...params, after }, options),
      (result) => result.results ?? [],
      params.after,
    );
  }

  /**
   * Collect many employee records, one `collect` request each, in the order given.
   *
   * Each record is collected once, even when its ID is given more than once or in more than one form, such as `1` and
   * `"1"`. An ID that fails does not stop the others, except at a `PaymentRequiredError`, an `AuthenticationError`, a
   * `RateLimitError` or a third `ServerError` in a row: later IDs would fail the same way, so the run stops there and
   * lists the IDs it did not try in `notCollected`. The results come back when the run ends, so an interrupted run
   * returns nothing: send long lists in batches, for example one search page at a time with `pages()`.
   *
   * @param employees - Employee IDs, profile URLs or shorthand names, as `collect` takes them.
   * @param params - The fields or bundles to return for each record.
   * @param options - Settings that override the client's for each request.
   * @returns The record of each collected ID, the error of each ID that failed, and the IDs not collected.
   * @throws TypeError When the IDs are given as one string, or as a Map or a plain object, such as a semantic search
   *   page's data, instead of an iterable, or when an ID is not a number or a string.
   */
  async collectMany(
    employees: Iterable<number | string>,
    params: EmployeeCollectParams = {},
    options?: RequestOptions,
  ): Promise<CollectManyResult<number | string, MultiSourceEmployeeResponseModel>> {
    return collectMany((employee) => this.collect(employee, params, options), employees, employeeSegment);
  }

  /**
   * Search employees with an Elasticsearch Query DSL query and collect each match's full record, in sort order.
   *
   * One call does what `iterSearchEsDsl` and `collectMany` do together: it pages through the IDs of the matches in the
   * order of `sort` and collects them one `collect` request each, until it has `maxRecords` records. Requests are
   * spaced to `requestsPerSecond`. A record that cannot be collected, such as one removed since the search, is listed
   * in `errors` and the next match is taken instead. The run stops at a `PaymentRequiredError`, an
   * `AuthenticationError`, a `RateLimitError`, a `TransportError`, a `RequestValidationError`, a third `ServerError` in
   * a row or an error from a search request, and returns what it collected; pass its `resume` to carry on, from the
   * records that failed last. A record whose request may have reached the API before the connection failed is listed
   * in `errors` instead, so a resume does not send it again. Each collected record is charged like `collect`.
   *
   * @param query - The query, written in Elasticsearch Query DSL, without a sort.
   * @param params - The sort and `maxRecords`, which are required, the request rate, a `resume` to carry on from, and
   *   the fields or bundles to return for each record.
   * @param options - Settings that override the client's for each request.
   * @returns The records in sort order, the errors of records that could not be collected, how many records the query
   *   matched, the credits used, the error that stopped the run, if any, and where to resume.
   * @throws RangeError When the query has its own sort, `sort` is empty, `maxRecords` is not a whole number of 1 or
   *   more, `requestsPerSecond` is not greater than 0, or `resume` is `null`, from a run that tried every match, or
   *   comes from another query or sort.
   * @throws RequestValidationError When the API does not accept the query, the sort, `fields` or `bundle` before any
   *   record was collected. Later, it stops the run instead.
   */
  async searchAndCollect(
    query: Readonly<Record<string, unknown>>,
    params: EmployeeSearchAndCollectParams,
    options?: RequestOptions,
  ): Promise<SearchAndCollectResult<MultiSourceEmployeeResponseModel>> {
    return searchAndCollect(
      (after, pageSize) => this.searchEsDsl(query, { sort: params.sort, items_per_page: pageSize, after }, options),
      (employee) => this.collect(employee, { fields: params.fields, bundle: params.bundle }, options),
      query,
      params,
    );
  }

  /**
   * Search employees by field filters and collect each match's full record, in sort order.
   *
   * It works like `searchAndCollect`, with the filters of `searchFilter` instead of a query: it pages through the IDs
   * of the matches in the order of `sort` and collects them one `collect` request each, until it has `maxRecords`
   * records. As in `searchFilter`, a filter set to `null` finds the employees that have no value for it.
   *
   * @param filters - The filters, such as `{ location_country: "Lithuania" }`.
   * @param params - The sort, `"id"` or `"last_updated"`, and `maxRecords`, which are required, the request rate, a
   *   `resume` to carry on from, and the fields or bundles to return for each record.
   * @param options - Settings that override the client's for each request.
   * @returns The records in sort order, the errors of records that could not be collected, how many records the
   *   filters matched, the credits used, the error that stopped the run, if any, and where to resume.
   * @throws RangeError When `sort` is empty, `maxRecords` is not a whole number of 1 or more, `requestsPerSecond` is
   *   not greater than 0, `resume` is `null` or comes from other filters or another sort, or a filter is a number that
   *   is not finite.
   * @throws RequestValidationError When the API does not accept the filters, the sort, `fields` or `bundle` before any
   *   record was collected. Later, it stops the run instead.
   */
  async searchFilterAndCollect(
    filters: SearchFilters<MultiSourceEmployeeFilters>,
    params: EmployeeSearchAndCollectParams,
    options?: RequestOptions,
  ): Promise<SearchAndCollectResult<MultiSourceEmployeeResponseModel>> {
    return searchAndCollect(
      (after, pageSize) => this.searchFilter(filters, { items_per_page: pageSize, after, sort: params.sort }, options),
      (employee) => this.collect(employee, { fields: params.fields, bundle: params.bundle }, options),
      filters,
      params,
    );
  }

  /**
   * Start a Bulk Collect request for employee records by ID, up to 10,000 in one request.
   *
   * The API prepares the records as files. Pass the `request_id` this returns to `client.dataRequests.waitForFiles`,
   * then save each file with `client.dataRequests.download`. Each call starts a new request, which is charged even when
   * the same IDs were sent before.
   *
   * @param employeeIds - The employees' numeric IDs, each given once: numbers, or strings of digits.
   * @param params - A `webhook_url` to get notified at when the data request is ready.
   * @param options - Settings that override the client's for this request.
   * @returns The `request_id` of the new request, with status 201.
   * @throws RangeError When an ID is not a positive whole number or a string of its digits.
   * @throws TypeError When the IDs are given as one string, or as a Map or a plain object, instead of an iterable, or
   *   when an ID is not a number or a string.
   * @throws PaymentRequiredError When the account does not have enough credits.
   * @throws RequestValidationError When there are more than 10,000 IDs or an ID is given twice.
   */
  async bulkCollectIds(
    employeeIds: Iterable<number | string>,
    params: BulkCollectIdsParams = {},
    options?: RequestOptions,
  ): Promise<ApiResponse<DataRequestCreated>> {
    return this.#send<DataRequestCreated>("POST", `${DATA_REQUESTS_PATH}/ids`, {
      body: { ids: bulkIds(employeeIds), webhook_url: params.webhook_url },
      options,
    });
  }

  /**
   * Start a Bulk Collect request for the employees an Elasticsearch Query DSL query matches.
   *
   * It takes the same `query` as `searchEsDsl`. The API prepares the matching records as files. Pass the `request_id`
   * this returns to `client.dataRequests.waitForFiles`, then save each file with `client.dataRequests.download`. A
   * request that matches more than 10,000 records fails, so use `limit` for a broad query.
   *
   * @param query - The query, written in Elasticsearch Query DSL.
   * @param params - The most records to collect, and a `webhook_url` to get notified at when the data request is ready.
   * @param options - Settings that override the client's for this request.
   * @returns The `request_id` of the new request, with status 201.
   * @throws PaymentRequiredError When the account does not have enough credits.
   * @throws APIStatusError With status 409, while an identical request, with the same query, `limit` and `webhook_url`,
   *   is still in progress. The same request sent after that one has finished starts a new request, which is charged
   *   again.
   */
  async bulkCollectEsDsl(
    query: Readonly<Record<string, unknown>>,
    params: BulkCollectEsDslParams = {},
    options?: RequestOptions,
  ): Promise<ApiResponse<DataRequestCreated>> {
    return this.#send<DataRequestCreated>("POST", `${DATA_REQUESTS_PATH}/es_dsl`, {
      body: { es_dsl_query: esDslBody(query, undefined), limit: params.limit, webhook_url: params.webhook_url },
      options,
    });
  }
}

function employeeSegment(employee: number | string): string {
  if (typeof employee === "string" && !employee.trim()) {
    throw new RangeError(EMPTY_EMPLOYEE);
  }
  return pathSegment(employee);
}
