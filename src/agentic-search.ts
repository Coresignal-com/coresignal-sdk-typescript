import { isCancel, isObject, transportMessage } from "./core";
import { CoresignalError } from "./errors";
import type { SearchEsDslParams } from "./params";
import type { RequestOptions, SendRequest } from "./request";
import type { ApiResponse } from "./response";
import type { AgenticSearchEntity, AgenticSearchMode } from "./types";

const BASE_PATH = "/asapi/v1";
const MODES: ReadonlySet<unknown> = new Set<AgenticSearchMode>(["fast", "advanced"]);
const ENTITIES: ReadonlySet<string> = new Set<AgenticSearchEntity>(["employee", "company", "job"]);
const DEFAULT_SORT = "_score";
const INVALID_MODE = 'mode must be "fast" or "advanced".';
const NO_QUERY = "The API returned no query.";
const NO_ENTITY = "The API returned no entity for the query.";

/** Settings of {@link AgenticSearch.getQueryByNlQuery}. */
export interface GetQueryByNlQueryParams {
  /**
   * `"fast"`, optimized for speed, or `"advanced"`, for more complex prompts and slower. Both take the same parameters
   * and return the same result. Defaults to `"fast"`.
   */
  readonly mode?: AgenticSearchMode | undefined;
  /**
   * The data to search: `"employee"`, `"company"` or `"job"`, or `"auto"` to detect it from the prompt. When the
   * detection is not confident, the API refuses the request and charges no credits. When omitted, employee data is
   * searched.
   */
  readonly entity?: AgenticSearchEntity | "auto" | undefined;
  /**
   * The minimum similarity, from 0 to 1, for a synonym to be added to the search. Higher values keep only closer
   * synonyms. When omitted, the API uses 0.97.
   */
  readonly threshold?: number | undefined;
}

/** The query {@link AgenticSearch.getQueryByNlQuery} generated from a prompt, and how many records it matches. */
export interface NlQueryResult {
  /** The data the query searches: `"employee"`, `"company"` or `"job"`. With `entity: "auto"`, the data detected. */
  readonly entity: AgenticSearchEntity;
  /**
   * The generated query, in Elasticsearch Query DSL, without its sort. Pass it with `sort` to the `searchAndCollect` or
   * `searchEsDsl` function of the same data, such as `client.companyMultiSource.searchAndCollect`.
   */
  readonly query: Readonly<Record<string, unknown>>;
  /** The field the generated query sorts by, or `"_score"` when it names none. */
  readonly sort: string;
  /** How many records the query matches, or `null` when the search that counts them failed or gave no count. */
  readonly totalResults: number | null;
  /** Credits left on the account after generating the query, or `null` when the API did not say. */
  readonly creditsRemaining: number | null;
  /**
   * The error of the search that counts the matches, or `null` when it succeeded. The query is returned even then,
   * because generating it was charged. When a `signal` cancels that search, this is a `CoresignalError` with the
   * signal's `reason` as its `cause`.
   */
  readonly searchError: CoresignalError | null;
}

interface EsDslSearch {
  searchEsDsl(
    query: Readonly<Record<string, unknown>>,
    params?: SearchEsDslParams,
    options?: RequestOptions,
  ): Promise<ApiResponse<number[]>>;
}

interface GeneratedQuery {
  readonly entity: AgenticSearchEntity;
  readonly query: Readonly<Record<string, unknown>>;
  readonly sort: string;
}

/**
 * Agentic Search: describe the records you want in plain words and get a query that finds them.
 *
 * Reach it as `client.agenticSearch`. `getQueryByNlQuery` returns the query and how many records it matches, without
 * collecting any. Check the count, then collect as many records as you need with the `searchAndCollect` function of
 * the data the query searches.
 *
 * @example
 * ```ts
 * const found = await client.agenticSearch.getQueryByNlQuery(
 *   "SaaS companies in Germany with more than 200 employees",
 *   { entity: "company" },
 * );
 * const result = await client.companyMultiSource.searchAndCollect(found.query, {
 *   sort: found.sort,
 *   maxRecords: 100,
 * });
 * ```
 */
export class AgenticSearch {
  readonly #send: SendRequest;
  readonly #searches: Readonly<Record<AgenticSearchEntity, EsDslSearch>>;

  /**
   * Create the endpoint group. The client does this; you do not need to.
   *
   * @param send - The client's request function.
   * @param searches - The endpoint group of each kind of data, whose search counts the matches.
   */
  constructor(send: SendRequest, searches: Readonly<Record<AgenticSearchEntity, EsDslSearch>>) {
    this.#send = send;
    this.#searches = searches;
  }

  /**
   * Generate an Elasticsearch Query DSL query from a prompt and count the records it matches.
   *
   * Agentic Search generates the query without running it, and that request is charged. The function then sends one
   * Elasticsearch DSL search of the same data to count the matches. That search costs no credits, and when it fails or
   * a `signal` cancels it, the query is still returned, with the error in `searchError`. No record is collected: pass
   * the query and its sort to the `searchAndCollect` function of that data to collect as many records as you choose.
   *
   * @param prompt - The records to find, described in plain words.
   * @param params - The mode, the data to search and the synonym threshold.
   * @param options - Settings that override the client's for each request.
   * @returns The data the query searches, the query without its sort, the sort, how many records the query matches,
   *   and the credits left on the account after generating the query.
   * @throws RangeError When `mode` is not `"fast"` or `"advanced"`, or `threshold` is a number that is not finite.
   * @throws RequestValidationError When the API does not accept the prompt, `entity` or `threshold`, or cannot detect
   *   the data with `entity: "auto"`.
   * @throws CoresignalError When the API returns no query, no entity for it, or a query for data this version of the
   *   SDK cannot search.
   */
  async getQueryByNlQuery(
    prompt: string,
    params: GetQueryByNlQueryParams = {},
    options?: RequestOptions,
  ): Promise<NlQueryResult> {
    const mode = params.mode ?? "fast";
    if (!MODES.has(mode)) {
      throw new RangeError(INVALID_MODE);
    }
    const generated = await this.#send<unknown>("POST", `${BASE_PATH}/${mode}`, {
      body: { prompt, return_data: false, entity: params.entity, threshold: params.threshold },
      options,
    });
    const { entity, query, sort } = generatedQuery(generated.data);
    let totalResults: number | null = null;
    let searchError: CoresignalError | null = null;
    try {
      const page = await this.#searches[entity].searchEsDsl(query, { sort, items_per_page: 1 }, options);
      totalResults = page.totalResults;
    } catch (error) {
      if (error instanceof CoresignalError) {
        searchError = error;
      } else if (error instanceof RangeError) {
        searchError = new CoresignalError(error.message, { cause: error });
      } else if (isCancel(error, options?.signal)) {
        searchError = new CoresignalError(transportMessage(error), { cause: error });
      } else {
        throw error;
      }
    }
    return {
      entity,
      query,
      sort,
      totalResults,
      creditsRemaining: generated.creditsRemaining,
      searchError,
    };
  }
}

function generatedQuery(data: unknown): GeneratedQuery {
  const { query: body, entity }: Readonly<Record<string, unknown>> = isObject(data) ? data : {};
  const { query, sort }: Readonly<Record<string, unknown>> = isObject(body) ? body : {};
  if (!isObject(query)) {
    throw new CoresignalError(NO_QUERY);
  }
  if (typeof entity !== "string") {
    throw new CoresignalError(NO_ENTITY);
  }
  if (!isEntity(entity)) {
    throw new CoresignalError(
      `The API returned a query for ${JSON.stringify(entity)} data, which this version of the SDK cannot search. ` +
        "Update the coresignal package.",
    );
  }
  return { entity, query, sort: generatedSort(sort) };
}

function isEntity(entity: string): entity is AgenticSearchEntity {
  return ENTITIES.has(entity);
}

function generatedSort(sort: unknown): string {
  const fields: readonly unknown[] = Array.isArray(sort) ? sort : [];
  const [first] = fields;
  return typeof first === "string" && fields.every((field) => typeof field === "string") ? first : DEFAULT_SORT;
}
