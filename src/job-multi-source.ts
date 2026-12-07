import { esDslBody, positiveWholeNumber } from "./core";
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
  SearchAndCollectParams,
  SearchEsDslParams,
  SearchEsDslPreviewParams,
  SemanticSearchEsDslParams,
} from "./params";
import type { RequestOptions, SendRequest } from "./request";
import type { ApiResponse } from "./response";
import type { DataRequestCreated, SemanticSearchResult } from "./types";
import type { MultiSourceJobPreview, MultiSourceJobResponseModel } from "./types/job-multi-source";

const BASE_PATH = "/cdapi/v2/job_multi_source";
const DATA_REQUESTS_PATH = "/cdapi/v2/data_requests/job_multi_source";
const INVALID_JOB_ID = "jobId must be a positive whole number, or a string of its digits.";

/** Query parameters of {@link JobMultiSource.collect}. */
export interface JobCollectParams {
  /** Fields to return. All fields are returned when omitted. */
  readonly fields?: readonly string[] | undefined;
}

/**
 * Parameters of {@link JobMultiSource.searchAndCollect}: the run's settings, and the fields to return for each
 * record.
 */
export type JobSearchAndCollectParams = SearchAndCollectParams & JobCollectParams;

/**
 * Multi-source job data: one function per endpoint.
 *
 * Reach it as `client.jobMultiSource`. Each endpoint function returns an {@link ApiResponse} whose `data` is the JSON
 * the API sent; the helpers that send several requests, such as `iterSearchEsDsl`, `collectMany` and
 * `searchAndCollect`, return their own results. Parameters left out are not sent, so the API's own defaults apply. A
 * number in a query must be finite: `NaN` or `Infinity`, which JSON cannot carry, throws a `RangeError` before anything
 * is sent. Every function also takes request options with `timeout` and `maxRetries`, to override the client's settings
 * for that one request.
 */
export class JobMultiSource {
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
   * Get one job record by its ID.
   *
   * @param jobId - The job's numeric ID, as a number or as a string of its digits.
   * @param params - The fields to return.
   * @param options - Settings that override the client's for this request.
   * @returns The job record.
   * @throws RangeError When `jobId` is not a positive whole number or a string of its digits.
   * @throws NotFoundError When no job matches.
   */
  async collect(
    jobId: number | string,
    params: JobCollectParams = {},
    options?: RequestOptions,
  ): Promise<ApiResponse<MultiSourceJobResponseModel>> {
    return this.#send<MultiSourceJobResponseModel>("GET", `${BASE_PATH}/collect/${checkedJobId(jobId)}`, {
      params: { fields: params.fields },
      options,
    });
  }

  /**
   * Search jobs with an Elasticsearch Query DSL query and get the IDs of the matches.
   *
   * @param query - The query, written in Elasticsearch Query DSL.
   * @param params - The sort, the page size and the cursor of the page.
   * @param options - Settings that override the client's for this request.
   * @returns The IDs of the matching jobs. `nextPageAfter` is the cursor for the next page, or `null` on the last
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
   * Search jobs with an Elasticsearch Query DSL query and get a short preview of each match.
   *
   * @param query - The query, written in Elasticsearch Query DSL.
   * @param params - The sort, the page, and the snapshot to page through.
   * @param options - Settings that override the client's for this request.
   * @returns A short preview of each matching job.
   */
  async searchEsDslPreview(
    query: Readonly<Record<string, unknown>>,
    params: SearchEsDslPreviewParams = {},
    options?: RequestOptions,
  ): Promise<ApiResponse<MultiSourceJobPreview[]>> {
    return this.#send<MultiSourceJobPreview[]>("POST", `${BASE_PATH}/search/es_dsl/preview`, {
      params: { page: params.page, snapshot: params.snapshot, snapshot_token: params.snapshot_token },
      body: esDslBody(query, params.sort),
      options,
    });
  }

  /**
   * Search jobs with an Elasticsearch Query DSL query, with synonyms added to some of its phrases.
   *
   * Synonyms are injected only into a `match_phrase` on `title`. Every other part of the query runs unchanged.
   *
   * @param query - The query, written in Elasticsearch Query DSL.
   * @param params - The sort, the page size, the cursor of the page, and the synonym threshold and boost.
   * @param options - Settings that override the client's for this request.
   * @returns The IDs of the matching jobs under `results`, and the synonyms that were added under `metadata`.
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
   * Search jobs with an Elasticsearch Query DSL query and go through the IDs of every match, page by page.
   *
   * Each page is one `searchEsDsl` request. The next request continues from the previous page's `nextPageAfter`, until
   * the API sends no more cursor.
   *
   * @param query - The query, written in Elasticsearch Query DSL.
   * @param params - The sort, how many IDs to get per request, and a `nextPageAfter` cursor to continue from as
   *   `after`. Paging starts on the first page when `after` is omitted.
   * @param options - Settings that override the client's for each request.
   * @returns The IDs of the matching jobs: loop over it with `for await` for each ID, or over `pages()` for each page's
   *   full response. Each request is sent when the loop needs it.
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
   * Search jobs with an Elasticsearch Query DSL query and go through a preview of every match, page by page.
   *
   * Page 1 asks for a snapshot and later pages pass its `snapshot_token`, so every page comes from the same results.
   * Paging stops after the page that reaches `totalResults`, at an empty page, or after page 50.
   *
   * @param query - The query, written in Elasticsearch Query DSL.
   * @param params - The sort, and the most pages to request.
   * @param options - Settings that override the client's for each request.
   * @returns A short preview of each matching job: loop over it with `for await` for each preview, or over `pages()`
   *   for each page's full response. Each request is sent when the loop needs it.
   * @throws RangeError When `maxPages` is not a whole number from 1 to 50.
   */
  iterSearchEsDslPreview(
    query: Readonly<Record<string, unknown>>,
    params: IterSearchEsDslPreviewParams = {},
    options?: RequestOptions,
  ): Paginator<MultiSourceJobPreview, MultiSourceJobPreview[]> {
    return iterPreview(
      (page, snapshot, snapshotToken) =>
        this.searchEsDslPreview(query, { sort: params.sort, page, snapshot, snapshot_token: snapshotToken }, options),
      params.maxPages,
    );
  }

  /**
   * Search jobs with synonyms added, as `semanticSearchEsDsl` does, and go through the IDs of every match.
   *
   * Each page is one `semanticSearchEsDsl` request with the same `threshold` and `boost`. The next request continues
   * from the previous page's `nextPageAfter`, until the API sends no more cursor. The synonyms that were added are in
   * each page's `metadata`, through `pages()`.
   *
   * @param query - The query, written in Elasticsearch Query DSL.
   * @param params - The sort, how many IDs to get per request, the synonym threshold and boost, and a `nextPageAfter`
   *   cursor to continue from as `after`. Paging starts on the first page when `after` is omitted.
   * @param options - Settings that override the client's for each request.
   * @returns The IDs of the matching jobs: loop over it with `for await` for each ID, or over `pages()` for each page's
   *   full response. Each request is sent when the loop needs it.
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
   * Collect many job records, one `collect` request each, in the order given.
   *
   * Each record is collected once, even when its ID is given more than once or in more than one form, such as `1` and
   * `"1"`. An ID that fails does not stop the others, except at a `PaymentRequiredError`, an `AuthenticationError`, a
   * `RateLimitError` or a third `ServerError` in a row: later IDs would fail the same way, so the run stops there and
   * lists the IDs it did not try in `notCollected`. The results come back when the run ends, so an interrupted run
   * returns nothing: send long lists in batches, for example one search page at a time with `pages()`.
   *
   * @param jobIds - Job IDs, as `collect` takes them.
   * @param params - The fields to return for each record.
   * @param options - Settings that override the client's for each request.
   * @returns The record of each collected ID, the error of each ID that failed, and the IDs not collected.
   * @throws TypeError When the IDs are given as one string, or as a Map or a plain object, such as a semantic search
   *   page's data, instead of an iterable, or when an ID is not a number or a string.
   */
  async collectMany(
    jobIds: Iterable<number | string>,
    params: JobCollectParams = {},
    options?: RequestOptions,
  ): Promise<CollectManyResult<number | string, MultiSourceJobResponseModel>> {
    return collectMany((jobId) => this.collect(jobId, params, options), jobIds, checkedJobId);
  }

  /**
   * Search jobs with an Elasticsearch Query DSL query and collect each match's full record, in sort order.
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
   *   the fields to return for each record.
   * @param options - Settings that override the client's for each request.
   * @returns The records in sort order, the errors of records that could not be collected, how many records the query
   *   matched, the credits used, the error that stopped the run, if any, and where to resume.
   * @throws RangeError When the query has its own sort, `sort` is empty, `maxRecords` is not a whole number of 1 or
   *   more, `requestsPerSecond` is not greater than 0, or `resume` is `null`, from a run that tried every match, or
   *   comes from another query or sort.
   * @throws RequestValidationError When the API does not accept the query, the sort or `fields` before any record was
   *   collected. Later, it stops the run instead.
   */
  async searchAndCollect(
    query: Readonly<Record<string, unknown>>,
    params: JobSearchAndCollectParams,
    options?: RequestOptions,
  ): Promise<SearchAndCollectResult<MultiSourceJobResponseModel>> {
    return searchAndCollect(
      (after, pageSize) => this.searchEsDsl(query, { sort: params.sort, items_per_page: pageSize, after }, options),
      (jobId) => this.collect(jobId, { fields: params.fields }, options),
      query,
      params,
    );
  }

  /**
   * Start a Bulk Collect request for job records by ID, up to 10,000 in one request.
   *
   * The API prepares the records as files. Pass the `request_id` this returns to `client.dataRequests.waitForFiles`,
   * then save each file with `client.dataRequests.download`. Each call starts a new request, which is charged even when
   * the same IDs were sent before.
   *
   * @param jobIds - The jobs' numeric IDs, each given once: numbers, or strings of digits.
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
    jobIds: Iterable<number | string>,
    params: BulkCollectIdsParams = {},
    options?: RequestOptions,
  ): Promise<ApiResponse<DataRequestCreated>> {
    return this.#send<DataRequestCreated>("POST", `${DATA_REQUESTS_PATH}/ids`, {
      body: { ids: bulkIds(jobIds), webhook_url: params.webhook_url },
      options,
    });
  }

  /**
   * Start a Bulk Collect request for the jobs an Elasticsearch Query DSL query matches.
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

function checkedJobId(jobId: number | string): string {
  const digits = positiveWholeNumber(jobId);
  if (digits === undefined) {
    throw new RangeError(INVALID_JOB_ID);
  }
  return digits;
}
