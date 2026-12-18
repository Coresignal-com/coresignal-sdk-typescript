import { checkedQuery, esDslBody, positiveWholeNumber, searchBody, searchedQuery } from "./core";
import { bulkIdBatches, bulkIds, bulkRecords, type DataRequests } from "./data-requests";
import {
  type CollectManyResult,
  checkedSort,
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
  IterBulkCollectEsDslParams,
  IterBulkCollectIdsParams,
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
 * Parameters of {@link JobMultiSource.collectMany}: the fields to return for each record, and the run's credit
 * limit.
 */
export interface JobCollectManyParams extends JobCollectParams {
  /**
   * The most credits the run may be charged, added up from the `x-credits-charged` header of each collect. The run
   * stops before a collect that would go over it, judged by the charge of the last collect, and returns a
   * `CreditLimitError` as `stoppedBy`. The first collect is always sent. No limit when omitted.
   */
  readonly maxCredits?: number | undefined;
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
 * is sent. Every function also takes request options for that one request: `timeout` and `maxRetries` override the
 * client's settings, and `signal` cancels it.
 */
export class JobMultiSource {
  readonly #send: SendRequest;
  readonly #dataRequests: DataRequests;

  /**
   * Create the endpoint group. The client does this; you do not need to.
   *
   * @param send - The client's request function.
   * @param dataRequests - The client's `dataRequests` group, which the `iterBulkCollect` functions use.
   */
  constructor(send: SendRequest, dataRequests: DataRequests) {
    this.#send = send;
    this.#dataRequests = dataRequests;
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
   * @param query - The query, written in Elasticsearch Query DSL: what the API takes as `query`, not the whole body.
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
      body: searchBody(query, params.sort),
      options,
    });
  }

  /**
   * Search jobs with an Elasticsearch Query DSL query and get a short preview of each match.
   *
   * @param query - The query, written in Elasticsearch Query DSL: what the API takes as `query`, not the whole body.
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
      body: searchBody(query, params.sort),
      options,
    });
  }

  /**
   * Search jobs with an Elasticsearch Query DSL query, with synonyms added to some of its phrases.
   *
   * Synonyms are injected only into a `match_phrase` on `title`. Every other part of the query runs unchanged.
   *
   * @param query - The query, written in Elasticsearch Query DSL: what the API takes as `query`, not the whole body.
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
      body: searchBody(query, params.sort),
      options,
    });
  }

  /**
   * Search jobs with an Elasticsearch Query DSL query and go through the IDs of every match, page by page.
   *
   * Each page is one `searchEsDsl` request. The next request continues from the previous page's `nextPageAfter`, until
   * the API sends no more cursor.
   *
   * @param query - The query, written in Elasticsearch Query DSL: what the API takes as `query`, not the whole body.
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
   * @param query - The query, written in Elasticsearch Query DSL: what the API takes as `query`, not the whole body.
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
   * @param query - The query, written in Elasticsearch Query DSL: what the API takes as `query`, not the whole body.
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
   * @param params - The fields to return for each record, and the most credits the run may be charged.
   * @param options - Settings that override the client's for each request.
   * @returns The record of each collected ID, the error of each ID that failed, the IDs not collected, and the error
   *   that stopped the run, if any.
   * @throws TypeError When the IDs are given as one string, or as a Map or a plain object, such as a semantic search
   *   page's data, instead of an iterable, or when an ID is not a number or a string.
   * @throws RangeError When `maxCredits` is not a whole number of 1 or more.
   */
  async collectMany(
    jobIds: Iterable<number | string>,
    params: JobCollectManyParams = {},
    options?: RequestOptions,
  ): Promise<CollectManyResult<number | string, MultiSourceJobResponseModel>> {
    return collectMany(
      (jobId) => this.collect(jobId, { fields: params.fields }, options),
      jobIds,
      checkedJobId,
      params.maxCredits,
      options?.signal,
    );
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
   * @param query - The query, written in Elasticsearch Query DSL, without a sort: what the API takes as `query`, not
   *   the whole body.
   * @param params - The sort and `maxRecords`, which are required, the request rate, the most credits the run may be
   *   charged, a `resume` to carry on from, and the fields to return for each record.
   * @param options - Settings that override the client's for each request.
   * @returns The records in sort order, the errors of records that could not be collected, how many records the query
   *   matched, the credits used, the error that stopped the run, if any, and where to resume.
   * @throws RangeError When the query has a top-level `query` key or its own sort, is longer than 15,000 bytes as
   *   compact UTF-8 JSON, `sort` is empty, `maxRecords` or `maxCredits` is not a whole number of 1 or more,
   *   `requestsPerSecond` is not greater than 0, or `resume` is `null`, from a run that tried every match, or comes
   *   from another query or sort.
   * @throws RequestValidationError When the API does not accept the query, the sort or `fields` before any record was
   *   collected. Later, it stops the run instead.
   */
  async searchAndCollect(
    query: Readonly<Record<string, unknown>>,
    params: JobSearchAndCollectParams,
    options?: RequestOptions,
  ): Promise<SearchAndCollectResult<MultiSourceJobResponseModel>> {
    checkedSort(checkedQuery(query), params.sort);
    searchedQuery(query);
    return searchAndCollect(
      (after, pageSize) => this.searchEsDsl(query, { sort: params.sort, items_per_page: pageSize, after }, options),
      (jobId) => this.collect(jobId, { fields: params.fields }, options),
      query,
      params,
      options?.signal,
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
   * @param query - The query, written in Elasticsearch Query DSL: what the API takes as `query`, not the whole body.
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

  /**
   * Collect job records by ID with Bulk Collect, and go through them one by one in a `for await` loop.
   *
   * It does in one call what `bulkCollectIds` and `client.dataRequests` do in steps: it starts the request, waits for
   * its files, downloads each file to a temporary file, deleted after, and gives the records in it. Each ID is
   * collected once, even when it is given more than once. More than 10,000 IDs are sent as several requests of up to
   * 10,000, one after another: the next starts only once the loop has gone through the records of the one before, so
   * leaving the loop early starts no more requests. Each request is charged when it starts, for the records it matches.
   * A request that matched no records is skipped, and when none matched, it throws a `NoRecordsError`. Once a request
   * has started, its other errors carry its ID in `requestId`, so `client.dataRequests` can still wait for it and
   * download its files. A call that a `signal` cancels rejects with the signal's `reason`, without the ID: to keep a
   * request you may cancel, start it with `bulkCollectIds`, which returns its `request_id`.
   *
   * @param jobIds - The jobs' numeric IDs: numbers, or strings of digits.
   * @param params - Milliseconds between two checks of a request's files and to wait for them before giving up, and a
   *   function to call after each check that finds them not ready yet.
   * @param options - Settings that override the client's for each request.
   * @returns Each record, with the same fields as `collect` returns.
   * @throws RangeError When an ID is not a positive whole number or a string of its digits, `pollInterval` is not
   *   greater than 0 and at most 2147483647, or `maxWait` is not greater than 0, before any request.
   * @throws TypeError When the IDs are given as one string, or as a Map or a plain object, instead of an iterable, or
   *   when an ID is not a number or a string.
   * @throws PaymentRequiredError When the account does not have enough credits. With several requests, the records of
   *   the requests before it have come first.
   * @throws NoRecordsError When none of the requests matched any records, a `NotFoundError` too.
   * @throws NotFoundError When one of a request's files is not found, after the records before it.
   * @throws DOMException A `TimeoutError` when a request's files are not ready after `maxWait` milliseconds. Its
   *   message names the request.
   * @throws CoresignalError When a file of a started request cannot be read, such as a damaged file. Its `cause` is the
   *   error.
   */
  async *iterBulkCollectIds(
    jobIds: Iterable<number | string>,
    params: IterBulkCollectIdsParams = {},
    options?: RequestOptions,
  ): AsyncGenerator<MultiSourceJobResponseModel, void, undefined> {
    const starts = bulkIdBatches(jobIds).map((batch) => () => this.bulkCollectIds(batch, {}, options));
    yield* bulkRecords<MultiSourceJobResponseModel>(this.#dataRequests, starts, params, options);
  }

  /**
   * Collect the jobs an Elasticsearch Query DSL query matches with Bulk Collect, one by one in a `for await` loop.
   *
   * It does in one call what `bulkCollectEsDsl` and `client.dataRequests` do in steps: it starts the request, waits for
   * its files, downloads each file to a temporary file, deleted after, and gives the records in it. The request is
   * charged when it starts, for the records it matches. A request that matches more than 10,000 records fails, so use
   * `limit` for a broad query. A query that matched no records throws a `NoRecordsError`. Once a request has
   * started, its other errors carry its ID in `requestId`, so `client.dataRequests` can still wait for it and download
   * its files. A call that a `signal` cancels rejects with the signal's `reason`, without the ID: to keep a request you
   * may cancel, start it with `bulkCollectEsDsl`, which returns its `request_id`.
   *
   * @param query - The query, written in Elasticsearch Query DSL: what the API takes as `query`, not the whole body.
   * @param params - The most records to collect, milliseconds between two checks of the request's files and to wait
   *   for them before giving up, and a function to call after each check that finds them not ready yet.
   * @param options - Settings that override the client's for each request.
   * @returns Each record, with the same fields as `collect` returns.
   * @throws RangeError When the query has a top-level `query` key, `pollInterval` is not greater than 0 and at most
   *   2147483647, or `maxWait` is not greater than 0, before any request.
   * @throws PaymentRequiredError When the account does not have enough credits.
   * @throws APIStatusError With status 409, while an identical request, with the same query and `limit`, is still in
   *   progress.
   * @throws NoRecordsError When the query matched no records, a `NotFoundError` too.
   * @throws NotFoundError When one of the request's files is not found, after the records before it.
   * @throws RequestValidationError When the query matched more than 10,000 records.
   * @throws DOMException A `TimeoutError` when the files are not ready after `maxWait` milliseconds. Its message names
   *   the request.
   * @throws CoresignalError When a file of the started request cannot be read, such as a damaged file. Its `cause` is
   *   the error.
   */
  async *iterBulkCollectEsDsl(
    query: Readonly<Record<string, unknown>>,
    params: IterBulkCollectEsDslParams = {},
    options?: RequestOptions,
  ): AsyncGenerator<MultiSourceJobResponseModel, void, undefined> {
    const start = () => this.bulkCollectEsDsl(query, { limit: params.limit }, options);
    yield* bulkRecords<MultiSourceJobResponseModel>(this.#dataRequests, [start], params, options);
  }
}

function checkedJobId(jobId: number | string): string {
  const digits = positiveWholeNumber(jobId);
  if (digits === undefined) {
    throw new RangeError(INVALID_JOB_ID);
  }
  return digits;
}
