import {
  checkedPostFilters,
  checkedPostId,
  checkedPostResume,
  checkedQuery,
  POST_QUERY_BY_IDS,
  searchBody,
  searchedQuery,
} from "./core";
import {
  type CollectManyResult,
  checkedSort,
  collectMany,
  iterAfter,
  type Paginator,
  type PostSearchAndCollectResult,
  searchAndCollect,
} from "./paging";
import type {
  PostCollectManyParams,
  PostCollectParams,
  PostSearchAndCollectParams,
  SearchEsDslParams,
  SearchFilterParams,
  SearchFilters,
} from "./params";
import type { RequestOptions, SendRequest } from "./request";
import type { ApiResponse } from "./response";
import type { EmployeePostRecord } from "./types";
import type { PostEmployeeFilters } from "./types/employee-post";

const BASE_PATH = "/cdapi/v2/employee_post";

/**
 * Employee posts: one function per endpoint.
 *
 * Reach it as `client.employeePost`. Each endpoint function returns an {@link ApiResponse} whose `data` is the JSON the
 * API sent; the helpers that send several requests, `iterSearchEsDsl`, `iterSearchFilter` and `collectMany`, return
 * their own results. Post IDs are longer than a JavaScript number holds exactly: the searches return them as strings,
 * every function here takes them as strings, and a collected post's `id` is a string of the digits the API sent.
 * Parameters left out are not sent, so the API's own defaults apply. A number in a query must be finite: `NaN` or
 * `Infinity`, which JSON cannot carry, throws a `RangeError` before anything is sent. Every function also takes request
 * options for that one request: `timeout` and `maxRetries` override the client's settings, and `signal` cancels it.
 */
export class EmployeePost {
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
   * Get one employee post by its ID.
   *
   * @param postId - The post's ID, as a string of its digits, as the searches return it.
   * @param params - The fields to return.
   * @param options - Settings that override the client's for this request.
   * @returns The employee post, with its `id` as a string of the digits the API sent.
   * @throws RangeError When `postId` is not a positive whole number written as a string of its digits.
   * @throws NotFoundError When no post matches.
   */
  async collect(
    postId: string,
    params: PostCollectParams = {},
    options?: RequestOptions,
  ): Promise<ApiResponse<EmployeePostRecord>> {
    return this.#send<EmployeePostRecord>("GET", `${BASE_PATH}/collect/${checkedPostId(postId)}`, {
      params: { fields: params.fields },
      options,
      exactId: true,
    });
  }

  /**
   * Search employee posts with an Elasticsearch Query DSL query and get the IDs of the matches.
   *
   * @param query - The query, written in Elasticsearch Query DSL: what the API takes as `query`, not the whole body.
   * @param params - The sort, the page size and the cursor of the page.
   * @param options - Settings that override the client's for this request.
   * @returns The IDs of the matching posts, as strings. `nextPageAfter` is the cursor for the next page, or `null` on
   *   the last page, and `totalResults` counts all matches.
   * @throws RangeError When the query has a top-level `query` key or is longer than 15,000 bytes as compact UTF-8 JSON.
   */
  async searchEsDsl(
    query: Readonly<Record<string, unknown>>,
    params: SearchEsDslParams = {},
    options?: RequestOptions,
  ): Promise<ApiResponse<string[]>> {
    return this.#send<string[]>("POST", `${BASE_PATH}/search/es_dsl`, {
      params: { items_per_page: params.items_per_page, after: params.after },
      body: searchBody(query, params.sort, POST_QUERY_BY_IDS),
      options,
    });
  }

  /**
   * Search employee posts by field filters and get the IDs of the matches.
   *
   * @param filters - The filters, such as `{ article_body: "hiring", date_published_gte: "2026-01-01" }`.
   * @param params - The page size, the cursor of the page and the sort.
   * @param options - Settings that override the client's for this request.
   * @returns The IDs of the matching posts, as strings. `nextPageAfter` is the cursor for the next page, or `null` on
   *   the last page, and `totalResults` counts all matches.
   * @throws RangeError When a filter is `null`. Leave a filter out to search without it.
   */
  async searchFilter(
    filters: SearchFilters<PostEmployeeFilters> = {},
    params: SearchFilterParams = {},
    options?: RequestOptions,
  ): Promise<ApiResponse<string[]>> {
    return this.#send<string[]>("POST", `${BASE_PATH}/search/filter`, {
      params: { items_per_page: params.items_per_page, after: params.after, sort: params.sort },
      body: checkedPostFilters(filters),
      options,
    });
  }

  /**
   * Search employee posts with an Elasticsearch Query DSL query and go through the IDs of every match, page by page.
   *
   * Each page is one `searchEsDsl` request. The next request continues from the previous page's `nextPageAfter`, until
   * the API sends no more cursor.
   *
   * @param query - The query, written in Elasticsearch Query DSL: what the API takes as `query`, not the whole body.
   * @param params - The sort, how many IDs to get per request, and a `nextPageAfter` cursor to continue from as
   *   `after`. Paging starts on the first page when `after` is omitted.
   * @param options - Settings that override the client's for each request.
   * @returns The IDs of the matching posts, as strings: loop over it with `for await` for each ID, or over `pages()`
   *   for each page's full response. Each request is sent when the loop needs it.
   */
  iterSearchEsDsl(
    query: Readonly<Record<string, unknown>>,
    params: SearchEsDslParams = {},
    options?: RequestOptions,
  ): Paginator<string, string[]> {
    return iterAfter(
      (after) => this.searchEsDsl(query, { ...params, after }, options),
      (ids) => ids,
      params.after,
    );
  }

  /**
   * Search employee posts by field filters and go through the IDs of every match, page by page.
   *
   * Each page is one `searchFilter` request with the same filters. The next request continues from the previous page's
   * `nextPageAfter`, until the API sends no more cursor.
   *
   * @param filters - The filters, as `searchFilter` takes them.
   * @param params - How many IDs to get per request, the sort, and a `nextPageAfter` cursor to continue from as
   *   `after`. Paging starts on the first page when `after` is omitted.
   * @param options - Settings that override the client's for each request.
   * @returns The IDs of the matching posts, as strings: loop over it with `for await` for each ID, or over `pages()`
   *   for each page's full response. Each request is sent when the loop needs it.
   */
  iterSearchFilter(
    filters: SearchFilters<PostEmployeeFilters> = {},
    params: SearchFilterParams = {},
    options?: RequestOptions,
  ): Paginator<string, string[]> {
    return iterAfter(
      (after) => this.searchFilter(filters, { ...params, after }, options),
      (ids) => ids,
      params.after,
    );
  }

  /**
   * Collect many employee posts, one `collect` request each, in the order given.
   *
   * Each post is collected once, even when its ID is given more than once or in more than one form, such as with and
   * without leading zeros. An ID that fails does not stop the others, except at a `PaymentRequiredError`, an
   * `AuthenticationError`, a `RateLimitError` or a third `ServerError` in a row: later IDs would fail the same way, so
   * the run stops there and lists the IDs it did not try in `notCollected`. The results come back when the run ends, so
   * an interrupted run returns nothing: send long lists in batches, for example one search page at a time with
   * `pages()`.
   *
   * @param postIds - Post IDs, as `collect` takes them, such as a search page's data.
   * @param params - The fields to return for each post, and the most credits the run may be charged.
   * @param options - Settings that override the client's for each request.
   * @returns The post of each collected ID, the error of each ID that failed, such as a `RangeError` for an ID that is
   *   not a string of digits, the IDs not collected, and the error that stopped the run, if any.
   * @throws TypeError When the IDs are given as one string, or as a Map or a plain object, instead of an iterable, or
   *   when an ID is neither a string nor a number.
   * @throws RangeError When `maxCredits` is not a whole number of 1 or more.
   */
  async collectMany(
    postIds: Iterable<string>,
    params: PostCollectManyParams = {},
    options?: RequestOptions,
  ): Promise<CollectManyResult<string, EmployeePostRecord>> {
    return collectMany(
      (postId) => this.collect(postId, { fields: params.fields }, options),
      postIds,
      checkedPostId,
      params.maxCredits,
      options?.signal,
    );
  }
  /**
   * Search employee posts with an Elasticsearch Query DSL query and collect each matching post, in sort order.
   *
   * One call does what `iterSearchEsDsl` and `collectMany` do together: it pages through the IDs of the matches in the
   * order of `sort` and collects them one `collect` request each, until it has `maxRecords` posts. Requests are spaced
   * to `requestsPerSecond`. A post that cannot be collected, such as one removed since the search, is listed in
   * `errors` and the next match is taken instead. The run stops at a `PaymentRequiredError`, an `AuthenticationError`,
   * a `RateLimitError`, a `TransportError`, a `RequestValidationError`, a third `ServerError` in a row or an error from
   * a search request, and returns what it collected; pass its `resume` to carry on, from the posts that failed last. A
   * post whose request may have reached the API before the connection failed is listed in `errors` instead, so a resume
   * does not send it again. Each collected post is charged like `collect`. The post IDs stay the strings the search
   * returns.
   *
   * @param query - The query, written in Elasticsearch Query DSL, without a sort: what the API takes as `query`, not
   *   the whole body.
   * @param params - The sort and `maxRecords`, which are required, the request rate, the most credits the run may be
   *   charged, a `resume` to carry on from, and the fields to return for each post.
   * @param options - Settings that override the client's for each request.
   * @returns The posts in sort order, the errors of posts that could not be collected, how many posts the query
   *   matched, the credits used, the error that stopped the run, if any, and where to resume.
   * @throws RangeError When the query has a top-level `query` key or its own sort, is longer than 15,000 bytes as
   *   compact UTF-8 JSON, `sort` is empty, `maxRecords` or `maxCredits` is not a whole number of 1 or more,
   *   `requestsPerSecond` is not greater than 0, or `resume` is `null`, from a run that tried every match, comes from
   *   another query or sort, or holds a pending ID that is not a post ID.
   * @throws RequestValidationError When the API does not accept the query, the sort or `fields` before any post was
   *   collected. Later, it stops the run instead.
   */
  async searchAndCollect(
    query: Readonly<Record<string, unknown>>,
    params: PostSearchAndCollectParams,
    options?: RequestOptions,
  ): Promise<PostSearchAndCollectResult<EmployeePostRecord>> {
    checkedSort(checkedQuery(query), params.sort);
    searchedQuery(query, POST_QUERY_BY_IDS);
    return searchAndCollect(
      (after, pageSize) => this.searchEsDsl(query, { sort: params.sort, items_per_page: pageSize, after }, options),
      (postId: string) => this.collect(postId, { fields: params.fields }, options),
      query,
      { ...params, resume: checkedPostResume(params.resume) as PostSearchAndCollectParams["resume"] },
      options?.signal,
    );
  }

  /**
   * Search employee posts by field filters and collect each matching post, in sort order.
   *
   * It works like `searchAndCollect`, with the filters of `searchFilter` instead of a query: it pages through the IDs
   * of the matches in the order of `sort` and collects them one `collect` request each, until it has `maxRecords`
   * posts. As in `searchFilter`, a filter does not take `null`.
   *
   * @param filters - The filters, such as `{ article_body: "hiring" }`.
   * @param params - The sort, `"id"` or `"last_updated"`, and `maxRecords`, which are required, the request rate, the
   *   most credits the run may be charged, a `resume` to carry on from, and the fields to return for each post.
   * @param options - Settings that override the client's for each request.
   * @returns The posts in sort order, the errors of posts that could not be collected, how many posts the filters
   *   matched, the credits used, the error that stopped the run, if any, and where to resume.
   * @throws RangeError When a filter is `null`, `sort` is empty, `maxRecords` or `maxCredits` is not a whole number of
   *   1 or more, `requestsPerSecond` is not greater than 0, or `resume` is `null`, comes from other filters or another
   *   sort, or holds a pending ID that is not a post ID.
   * @throws RequestValidationError When the API does not accept the filters, the sort or `fields` before any post was
   *   collected. Later, it stops the run instead.
   */
  async searchFilterAndCollect(
    filters: SearchFilters<PostEmployeeFilters>,
    params: PostSearchAndCollectParams,
    options?: RequestOptions,
  ): Promise<PostSearchAndCollectResult<EmployeePostRecord>> {
    checkedPostFilters(filters);
    return searchAndCollect(
      (after, pageSize) => this.searchFilter(filters, { items_per_page: pageSize, after, sort: params.sort }, options),
      (postId: string) => this.collect(postId, { fields: params.fields }, options),
      filters,
      { ...params, resume: checkedPostResume(params.resume) as PostSearchAndCollectParams["resume"] },
      options?.signal,
    );
  }
}
