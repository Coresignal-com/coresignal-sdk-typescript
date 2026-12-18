import { isCancel, isObject, isRetryableTransportError, jsonBody } from "./core";
import {
  AuthenticationError,
  CoresignalError,
  CreditLimitError,
  PaymentRequiredError,
  RateLimitError,
  RequestValidationError,
  ServerError,
  TransportError,
} from "./errors";
import type { SearchAndCollectParams } from "./params";
import type { ApiResponse } from "./response";
import { monotonic, sleep } from "./timing";

const PREVIEW_LAST_PAGE = 50;
const INVALID_MAX_PAGES = `maxPages must be a whole number from 1 to ${PREVIEW_LAST_PAGE}.`;
const SINGLE_STRING_IDS = "Pass the IDs as an array or another iterable, not as one string.";
const NOT_ITERABLE_IDS =
  "Pass the IDs as an array or another iterable of numbers and strings, not as a Map or a plain object. For a " +
  "semantic search page, pass page.data.results ?? [].";
const INVALID_ID = "Each ID must be a number or a string.";
const MAX_SERVER_ERRORS_IN_A_ROW = 3;
const DEFAULT_REQUESTS_PER_SECOND = 5;
const SEARCH_PAGE_LIMIT = 1000;
const SORT_IN_QUERY = "The query has its own sort. Pass the sort as the sort parameter instead.";
const INVALID_SORT = 'sort must be one field name, such as "_score" or "id".';
const INVALID_MAX_RECORDS = "maxRecords must be a whole number, 1 or greater.";
const INVALID_MAX_CREDITS = "maxCredits must be a whole number, 1 or greater.";
const INVALID_REQUESTS_PER_SECOND = "requestsPerSecond must be greater than 0.";
const FINISHED_RESUME =
  "resume is null: the run it came from tried every match. Leave resume out to start a new search.";
const RESUME_MISMATCH =
  "resume comes from another search. Pass the query or filters and the sort of the run it came from.";

type Cursor = string | number | undefined;
type FetchAfter<Page> = (after: Cursor) => Promise<ApiResponse<Page>>;
type FetchPreviewPage<Item> = (
  page: number,
  snapshot: true | undefined,
  snapshotToken: string | undefined,
) => Promise<ApiResponse<Item[]>>;
type SearchPage<Id> = (after: Cursor, pageSize: number) => Promise<ApiResponse<Id[]>>;
type StoppingError = AuthenticationError | PaymentRequiredError | RateLimitError;

/**
 * What `collectMany` got for the IDs it was given.
 *
 * @typeParam Id - The type of the IDs, as they were given.
 * @typeParam T - The type of a record.
 */
export interface CollectManyResult<Id, T> {
  /** The record of each collected ID, in the order the IDs were given. */
  readonly records: Map<Id, T>;
  /**
   * The error of each ID that failed, such as a `NotFoundError`, or a `RangeError` for an ID that `collect` does not
   * accept.
   */
  readonly errors: Map<Id, CoresignalError | RangeError>;
  /**
   * The IDs that were not tried because the run stopped, in the order they were given. The IDs whose errors stopped it
   * are in `errors`.
   */
  readonly notCollected: Id[];
  /**
   * The error that stopped the run: a `PaymentRequiredError`, an `AuthenticationError`, a `RateLimitError` or the third
   * `ServerError` in a row, which `errors` lists too, or a `CreditLimitError` when the next collect would have gone
   * over `maxCredits`. `null` when the run tried every ID.
   */
  readonly stoppedBy: CoresignalError | null;
}

/**
 * Where a `searchAndCollect` or `searchFilterAndCollect` run stopped. Pass it back as `resume` to carry on from there.
 * It is plain data, so `JSON.stringify` can keep it for a later run.
 *
 * @typeParam Id - The type of the IDs: a number, or a string for Posts.
 */
export interface SearchAndCollectResume<Id extends number | string = number> {
  /** The query or the filters of the run, as they were sent. A resumed run must use the same ones. */
  readonly query: Readonly<Record<string, unknown>>;
  /** The field the run sorted by. A resumed run must use the same sort. */
  readonly sort: string;
  /** The cursor of the next search page, or `null` when no page is left or none was fetched yet. */
  readonly after: string | number | null;
  /** Whether the search has pages left to fetch. */
  readonly morePages: boolean;
  /** The IDs the search found that were not collected yet, in search order. */
  readonly pending: readonly Id[];
  /** How many records the query matched, from the last search page. */
  readonly totalResults: number | null;
}

/**
 * What `searchAndCollect` or `searchFilterAndCollect` got: the records in the order of the sort, and where to carry on.
 *
 * @typeParam T - The type of a record.
 * @typeParam Id - The type of the IDs: a number, or a string for Posts.
 */
export interface SearchAndCollectResult<T, Id extends number | string = number> {
  /** The record of each collected ID, in the order of the sort. */
  readonly records: Map<Id, T>;
  /**
   * The error of each ID whose record could not be collected, such as a `NotFoundError` for a record removed since the
   * search. These do not count toward `maxRecords`.
   */
  readonly errors: Map<Id, CoresignalError>;
  /** How many records the query matched in all, or `null` when no search page came back. */
  readonly totalResults: number | null;
  /**
   * The credits this run used: the balance the API reported before its first request minus the balance after its last
   * one. `null` when the API sent no balance. Other requests made with the same API key at the same time are counted
   * too.
   */
  readonly creditsUsed: number | null;
  /**
   * The error that stopped the run before `maxRecords`: a `PaymentRequiredError`, an `AuthenticationError`, a
   * `RateLimitError`, a `TransportError`, a `RequestValidationError`, the third `ServerError` in a row, an error from a
   * search request, or a `CreditLimitError` when the next collect would have gone over `maxCredits`. `null` when the
   * run was not stopped.
   */
  readonly stoppedBy: CoresignalError | null;
  /**
   * Pass it as `resume` to carry on from where this run stopped, after an error or to collect more than `maxRecords`.
   * `null` when every match was tried.
   */
  readonly resume: SearchAndCollectResume<Id> | null;
}

/**
 * What a Posts `searchAndCollect` or `searchFilterAndCollect` got: {@link SearchAndCollectResult} with the post IDs
 * as the strings the Posts searches return.
 *
 * @typeParam T - The type of a post.
 */
export type PostSearchAndCollectResult<T> = SearchAndCollectResult<T, string>;

/**
 * Where a Posts `searchAndCollect` or `searchFilterAndCollect` run stopped: {@link SearchAndCollectResume} with the
 * post IDs as strings.
 */
export type PostSearchAndCollectResume = SearchAndCollectResume<string>;

/**
 * Search results, fetched page by page as they are needed.
 *
 * Loop over it with `for await` for each result, or over `pages()` for each page's full {@link ApiResponse}, with its
 * headers. A search paginator starts again from the first page on every loop and sends its requests again. A preview
 * paginator fetches each page only once and reuses it in later loops; when a page request fails, the error is thrown
 * and the next loop asks for that page again.
 *
 * @typeParam Item - The type of one result.
 * @typeParam Page - The type of one page's data.
 */
export class Paginator<Item, Page> implements AsyncIterable<Item> {
  readonly #start: () => AsyncGenerator<ApiResponse<Page>, void, undefined>;
  readonly #items: (page: Page) => readonly Item[];
  readonly #fetched: ApiResponse<Page>[] | undefined;
  #source: AsyncGenerator<ApiResponse<Page>, void, undefined> | undefined;
  #fetching: Promise<boolean> | undefined;

  /**
   * Create the paginator. The search functions do this; you do not need to.
   *
   * @param pages - Starts a new run over the pages.
   * @param items - Takes the results out of one page's data.
   * @param reusePages - Fetch each page once and give the same pages to every later loop.
   */
  constructor(
    pages: () => AsyncGenerator<ApiResponse<Page>, void, undefined>,
    items: (page: Page) => readonly Item[],
    reusePages: boolean = false,
  ) {
    this.#start = pages;
    this.#items = items;
    this.#fetched = reusePages ? [] : undefined;
  }

  /**
   * Go through every result, page by page.
   *
   * @returns An async iterator over the results. Each request is sent when the loop needs the next page.
   */
  async *[Symbol.asyncIterator](): AsyncGenerator<Item, void, undefined> {
    for await (const page of this.pages()) {
      yield* this.#items(page.data);
    }
  }

  /**
   * Go through every page's full response: its data and its headers, such as `totalResults`.
   *
   * @returns An async iterator over the pages. Each request is sent when the loop needs the next page.
   */
  pages(): AsyncGenerator<ApiResponse<Page>, void, undefined> {
    return this.#fetched === undefined ? this.#start() : this.#reusedPages(this.#fetched);
  }

  async *#reusedPages(fetched: ApiResponse<Page>[]): AsyncGenerator<ApiResponse<Page>, void, undefined> {
    for (let position = 0; ; position += 1) {
      while (position >= fetched.length) {
        if (!(await this.#fetchNext(fetched))) {
          return;
        }
      }
      const page = fetched[position];
      if (page === undefined) {
        return;
      }
      yield page;
    }
  }

  #fetchNext(fetched: ApiResponse<Page>[]): Promise<boolean> {
    this.#fetching ??= this.#pullPage(fetched).finally(() => {
      this.#fetching = undefined;
    });
    return this.#fetching;
  }

  async #pullPage(fetched: ApiResponse<Page>[]): Promise<boolean> {
    this.#source ??= this.#start();
    let next: IteratorResult<ApiResponse<Page>, void>;
    try {
      next = await this.#source.next();
    } catch (error) {
      this.#source = undefined;
      throw error;
    }
    if (next.done) {
      return false;
    }
    fetched.push(next.value);
    return true;
  }
}

export function iterAfter<Item, Page>(
  fetch: FetchAfter<Page>,
  items: (page: Page) => readonly Item[],
  after: Cursor,
): Paginator<Item, Page> {
  return new Paginator(() => afterPages(fetch, items, after), items);
}

async function* afterPages<Item, Page>(
  fetch: FetchAfter<Page>,
  items: (page: Page) => readonly Item[],
  after: Cursor,
): AsyncGenerator<ApiResponse<Page>, void, undefined> {
  let cursor = after;
  for (;;) {
    const page = await fetch(cursor);
    yield page;
    const next = page.nextPageAfter;
    if (next === null || items(page.data).length === 0 || next === cursor) {
      return;
    }
    cursor = next;
  }
}

export function iterPreview<Item>(
  fetch: FetchPreviewPage<Item>,
  maxPages: number | undefined,
): Paginator<Item, Item[]> {
  if (maxPages !== undefined && !(Number.isInteger(maxPages) && maxPages >= 1 && maxPages <= PREVIEW_LAST_PAGE)) {
    throw new RangeError(INVALID_MAX_PAGES);
  }
  const run = new PreviewRun(fetch, maxPages ?? PREVIEW_LAST_PAGE);
  return new Paginator(
    () => previewPages(run),
    (results) => results,
    true,
  );
}

class PreviewRun<Item> {
  readonly #fetch: FetchPreviewPage<Item>;
  readonly #lastPage: number;
  #pageNumber = 1;
  #snapshotToken: string | undefined;
  #seen = 0;
  #done = false;

  constructor(fetch: FetchPreviewPage<Item>, lastPage: number) {
    this.#fetch = fetch;
    this.#lastPage = lastPage;
  }

  async nextPage(): Promise<ApiResponse<Item[]> | undefined> {
    if (this.#done) {
      return undefined;
    }
    const first = this.#pageNumber === 1;
    const page = await this.#fetch(
      this.#pageNumber,
      first && this.#lastPage > 1 ? true : undefined,
      first ? undefined : this.#snapshotToken,
    );
    if (first) {
      this.#snapshotToken = page.snapshotToken ?? undefined;
    }
    this.#seen += page.data.length;
    this.#pageNumber += 1;
    this.#done =
      page.data.length === 0 ||
      (page.totalResults !== null && this.#seen >= page.totalResults) ||
      this.#pageNumber > this.#lastPage;
    return page;
  }
}

async function* previewPages<Item>(run: PreviewRun<Item>): AsyncGenerator<ApiResponse<Item[]>, void, undefined> {
  for (;;) {
    const page = await run.nextPage();
    if (page === undefined) {
      return;
    }
    yield page;
  }
}

function isStopping(error: unknown): error is StoppingError {
  return (
    error instanceof AuthenticationError || error instanceof PaymentRequiredError || error instanceof RateLimitError
  );
}

export function checkedIds(ids: unknown): void {
  if (typeof ids === "string") {
    throw new TypeError(SINGLE_STRING_IDS);
  }
  if (typeof ids !== "object" || ids === null || ids instanceof Map || !(Symbol.iterator in ids)) {
    throw new TypeError(NOT_ITERABLE_IDS);
  }
}

export function checkedIdType(id: unknown): asserts id is number | string {
  if (typeof id !== "number" && typeof id !== "string") {
    throw new TypeError(
      Array.isArray(id) ? NOT_ITERABLE_IDS : `${INVALID_ID} Got ${id === null ? "null" : typeof id}.`,
    );
  }
}

export async function collectMany<Id, T>(
  collect: (id: Id) => Promise<ApiResponse<T>>,
  ids: Iterable<Id>,
  key: (id: Id) => string,
  maxCredits: number | undefined,
  signal: AbortSignal | undefined,
): Promise<CollectManyResult<Id, T>> {
  checkedIds(ids);
  const limit = new CreditLimit(maxCredits);
  const records = new Map<Id, T>();
  const errors = new Map<Id, CoresignalError | RangeError>();
  const pending = idsToCollect(ids, key, errors);
  let serverErrorsInARow = 0;
  for (const [position, id] of pending.entries()) {
    const reached = limit.reached();
    if (reached !== null) {
      return { records, errors, notCollected: pending.slice(position), stoppedBy: reached };
    }
    let response: ApiResponse<T>;
    try {
      response = await collect(id);
    } catch (error) {
      if (!(error instanceof CoresignalError) || isCancel(error, signal)) {
        throw error;
      }
      errors.set(id, error);
      if (isStopping(error)) {
        return { records, errors, notCollected: pending.slice(position + 1), stoppedBy: error };
      }
      if (error instanceof ServerError) {
        serverErrorsInARow += 1;
        if (serverErrorsInARow === MAX_SERVER_ERRORS_IN_A_ROW) {
          return { records, errors, notCollected: pending.slice(position + 1), stoppedBy: error };
        }
      } else {
        serverErrorsInARow = 0;
      }
      continue;
    }
    limit.observe(response);
    records.set(id, response.data);
    serverErrorsInARow = 0;
  }
  return { records, errors, notCollected: [], stoppedBy: null };
}

function idsToCollect<Id>(
  ids: Iterable<Id>,
  key: (id: Id) => string,
  errors: Map<Id, CoresignalError | RangeError>,
): Id[] {
  const pending: Id[] = [];
  const seen = new Set<string>();
  for (const id of ids) {
    checkedIdType(id);
    let requestKey: string;
    try {
      requestKey = key(id);
    } catch (error) {
      if (!(error instanceof RangeError)) {
        throw error;
      }
      if (!errors.has(id)) {
        errors.set(id, error);
      }
      continue;
    }
    if (!seen.has(requestKey)) {
      seen.add(requestKey);
      pending.push(id);
    }
  }
  return pending;
}

export async function searchAndCollect<T, Id extends number | string = number>(
  search: SearchPage<Id>,
  collect: (id: Id) => Promise<ApiResponse<T>>,
  query: Readonly<Record<string, unknown>>,
  params: SearchAndCollectParams<Id>,
  signal?: AbortSignal,
): Promise<SearchAndCollectResult<T, Id>> {
  const sort = params?.sort;
  const maxRecords = params?.maxRecords;
  const requestsPerSecond = params?.requestsPerSecond ?? DEFAULT_REQUESTS_PER_SECOND;
  const resume = params?.resume;
  checkedSort(query, sort);
  if (!(Number.isInteger(maxRecords) && maxRecords >= 1)) {
    throw new RangeError(INVALID_MAX_RECORDS);
  }
  if (!(requestsPerSecond > 0)) {
    throw new RangeError(INVALID_REQUESTS_PER_SECOND);
  }
  if (isFinishedResume(resume)) {
    throw new RangeError(FINISHED_RESUME);
  }
  const sent: Readonly<Record<string, unknown>> = JSON.parse(jsonBody(query));
  if (resume !== undefined && (!sameJson(resume.query, sent) || resume.sort !== sort)) {
    throw new RangeError(RESUME_MISMATCH);
  }
  const run = new SearchAndCollectRun(
    search,
    collect,
    new Pacer(requestsPerSecond, signal),
    new CreditLimit(params?.maxCredits),
    resume,
    signal,
  );
  await run.run(maxRecords, Math.min(maxRecords, SEARCH_PAGE_LIMIT));
  return {
    records: run.records,
    errors: run.errors,
    totalResults: run.totalResults,
    creditsUsed: run.credits.used,
    stoppedBy: run.stoppedBy,
    resume:
      run.pending.length > 0 || run.morePages
        ? {
            query: sent,
            sort,
            after: run.after,
            morePages: run.morePages,
            pending: [...run.pending],
            totalResults: run.totalResults,
          }
        : null,
  };
}

function isFinishedResume(resume: unknown): boolean {
  return resume === null;
}

export function checkedSort(query: Readonly<Record<string, unknown>>, sort: unknown): asserts sort is string {
  if (Object.hasOwn(query, "sort")) {
    throw new RangeError(SORT_IN_QUERY);
  }
  if (typeof sort !== "string" || !sort.trim()) {
    throw new RangeError(INVALID_SORT);
  }
}

function sameJson(left: unknown, right: unknown): boolean {
  if (Array.isArray(left) || Array.isArray(right)) {
    return (
      Array.isArray(left) &&
      Array.isArray(right) &&
      left.length === right.length &&
      left.every((item, index) => sameJson(item, right[index]))
    );
  }
  if (isObject(left) && isObject(right)) {
    const entries = Object.entries(left);
    return (
      entries.length === Object.keys(right).length &&
      entries.every(([name, value]) => Object.hasOwn(right, name) && sameJson(value, right[name]))
    );
  }
  return left === right;
}

class Pacer {
  readonly #interval: number;
  readonly #signal: AbortSignal | undefined;
  #nextAt: number | undefined;

  constructor(perSecond: number, signal: AbortSignal | undefined) {
    this.#interval = 1000 / perSecond;
    this.#signal = signal;
  }

  async wait(): Promise<void> {
    let now = monotonic();
    if (this.#nextAt !== undefined && now < this.#nextAt) {
      await sleep(this.#nextAt - now, this.#signal);
      now = this.#nextAt;
    }
    this.#nextAt = now + this.#interval;
  }
}

class CreditsUsed {
  #before: number | undefined;
  #after: number | undefined;

  observe(response: ApiResponse<unknown>): void {
    if (response.creditsRemaining === null) {
      return;
    }
    this.#before ??= response.creditsRemaining + (response.creditsCharged ?? 0);
    this.#after = response.creditsRemaining;
  }

  get used(): number | null {
    return this.#before === undefined || this.#after === undefined ? null : this.#before - this.#after;
  }
}

class CreditLimit {
  readonly #maxCredits: number | undefined;
  #charged = 0;
  #lastCollect = 0;

  constructor(maxCredits: number | undefined) {
    if (maxCredits !== undefined && !(Number.isInteger(maxCredits) && maxCredits >= 1)) {
      throw new RangeError(INVALID_MAX_CREDITS);
    }
    this.#maxCredits = maxCredits;
  }

  observe(collected: ApiResponse<unknown>): void {
    if (collected.creditsCharged === null) {
      return;
    }
    this.#charged += collected.creditsCharged;
    this.#lastCollect = collected.creditsCharged;
  }

  reached(): CreditLimitError | null {
    if (this.#maxCredits === undefined || this.#charged + this.#lastCollect <= this.#maxCredits) {
      return null;
    }
    return new CreditLimitError({ maxCredits: this.#maxCredits, creditsCharged: this.#charged });
  }
}

class SearchAndCollectRun<T, Id extends number | string> {
  readonly records: Map<Id, T> = new Map();
  readonly errors: Map<Id, CoresignalError> = new Map();
  readonly credits: CreditsUsed = new CreditsUsed();
  readonly pending: Id[];
  after: string | number | null;
  morePages: boolean;
  totalResults: number | null;
  stoppedBy: CoresignalError | null = null;
  readonly #search: SearchPage<Id>;
  readonly #collect: (id: Id) => Promise<ApiResponse<T>>;
  readonly #pacer: Pacer;
  readonly #limit: CreditLimit;
  readonly #signal: AbortSignal | undefined;
  readonly #seen: Set<Id>;
  #serverErrorsInARow: Id[] = [];

  constructor(
    search: SearchPage<Id>,
    collect: (id: Id) => Promise<ApiResponse<T>>,
    pacer: Pacer,
    limit: CreditLimit,
    resume: SearchAndCollectResume<Id> | undefined,
    signal: AbortSignal | undefined,
  ) {
    this.#search = search;
    this.#collect = collect;
    this.#pacer = pacer;
    this.#limit = limit;
    this.#signal = signal;
    this.pending = [...new Set(resume?.pending ?? [])];
    this.after = resume?.after ?? null;
    this.morePages = resume?.morePages ?? true;
    this.totalResults = resume?.totalResults ?? null;
    this.#seen = new Set(this.pending);
  }

  async run(maxRecords: number, pageSize: number): Promise<void> {
    while (this.records.size < maxRecords && this.stoppedBy === null) {
      if (this.pending.length === 0 && !this.morePages) {
        return;
      }
      this.stoppedBy = this.#limit.reached();
      if (this.stoppedBy !== null) {
        return;
      }
      if (this.pending.length > 0) {
        await this.#collectNext();
      } else {
        await this.#searchNext(pageSize);
      }
    }
  }

  async #searchNext(pageSize: number): Promise<void> {
    await this.#pacer.wait();
    let page: ApiResponse<Id[]>;
    try {
      page = await this.#search(this.after ?? undefined, pageSize);
    } catch (error) {
      if (
        !(error instanceof CoresignalError) ||
        isCancel(error, this.#signal) ||
        (error instanceof RequestValidationError && this.records.size === 0)
      ) {
        throw error;
      }
      this.stoppedBy = error;
      return;
    }
    this.credits.observe(page);
    if (page.totalResults !== null) {
      this.totalResults = page.totalResults;
    }
    const found = page.data.filter((id) => !this.#seen.has(id));
    for (const id of found) {
      this.#seen.add(id);
    }
    this.pending.push(...found);
    const cursor = page.nextPageAfter;
    if (cursor !== null && page.data.length > 0 && cursor !== this.after) {
      this.morePages = true;
      this.after = cursor;
    } else {
      this.morePages = false;
      this.after = null;
    }
  }

  async #collectNext(): Promise<void> {
    const id = this.pending.shift();
    if (id === undefined) {
      return;
    }
    await this.#pacer.wait();
    let response: ApiResponse<T>;
    try {
      response = await this.#collect(id);
    } catch (error) {
      this.#failed(id, error);
      return;
    }
    this.#serverErrorsInARow = [];
    this.credits.observe(response);
    this.#limit.observe(response);
    this.records.set(id, response.data);
  }

  #failed(id: Id, error: unknown): void {
    if (!(error instanceof CoresignalError) || isCancel(error, this.#signal)) {
      throw error;
    }
    if (isStopping(error)) {
      this.pending.unshift(id);
      this.stoppedBy = error;
    } else if (error instanceof TransportError) {
      if (isRetryableTransportError(error.cause)) {
        this.pending.unshift(id);
      } else {
        this.errors.set(id, error);
      }
      this.stoppedBy = error;
    } else if (error instanceof RequestValidationError) {
      if (this.records.size === 0) {
        throw error;
      }
      this.pending.unshift(id);
      this.stoppedBy = error;
    } else if (error instanceof ServerError) {
      this.errors.set(id, error);
      this.#serverErrorsInARow.push(id);
      if (this.#serverErrorsInARow.length === MAX_SERVER_ERRORS_IN_A_ROW) {
        for (const failed of this.#serverErrorsInARow) {
          this.errors.delete(failed);
        }
        this.pending.unshift(...this.#serverErrorsInARow);
        this.stoppedBy = error;
      }
    } else {
      this.errors.set(id, error);
      this.#serverErrorsInARow = [];
    }
  }
}
