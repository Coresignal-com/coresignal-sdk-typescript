import { beforeEach, describe, expect, expectTypeOf, test, vi } from "vitest";
import { AgenticSearch } from "../src/agentic-search";
import {
  AuthenticationError,
  type ClientOptions,
  Coresignal,
  CoresignalError,
  type GetQueryByNlQueryParams,
  type NlQueryResult,
  PaymentRequiredError,
  RateLimitError,
  RequestValidationError,
  ServerError,
  TransportError,
} from "../src/index";
import type { SendRequest } from "../src/request";
import type { AgenticSearchEntity, AgenticSearchMode } from "../src/types";
import { connectionRefused, stubAnswers, untyped } from "./helpers";

const clock = vi.hoisted(() => ({ sleeps: [] as number[] }));

vi.mock("../src/timing", () => ({
  sleep: (milliseconds: number): Promise<void> => {
    clock.sleeps.push(milliseconds);
    return Promise.resolve();
  },
  monotonic: (): number => 0,
}));

const HOST = "https://api.example.com";
const FAST = `${HOST}/asapi/v1/fast`;
const ADVANCED = `${HOST}/asapi/v1/advanced`;
const PROMPT = "Software companies in Germany with more than 200 employees";
const QUERY = { bool: { filter: [{ term: { hq_country: "Germany" } }, { range: { employees_count: { gt: 200 } } }] } };
const GENERATED = { entity: "company", query: { query: QUERY, sort: ["employees_count"] } };

function searchUrl(entity: string, itemsPerPage = 1): string {
  return `${HOST}/cdapi/v2/${entity}_multi_source/search/es_dsl?items_per_page=${itemsPerPage}`;
}

function collectUrl(entity: string, id: number): string {
  return `${HOST}/cdapi/v2/${entity}_multi_source/collect/${id}`;
}

function json(body: unknown, headers: Readonly<Record<string, string>> = {}, status = 200): Response {
  return Response.json(body, { status, headers });
}

function refused(status: number, detail: string): Response {
  return json({ detail }, {}, status);
}

function client(options: ClientOptions = {}): Coresignal {
  return new Coresignal({ apiKey: "test-key", baseUrl: HOST, maxRetries: 0, ...options });
}

async function sentBody(request: Request | undefined): Promise<unknown> {
  return request?.json();
}

beforeEach(() => {
  clock.sleeps.length = 0;
});

describe("getQueryByNlQuery", () => {
  test("the client has the Agentic Search group", () => {
    expect(client().agenticSearch).toBeInstanceOf(AgenticSearch);
  });

  test("the query, its sort, the count and the credits of the generation come back", async () => {
    stubAnswers(json(GENERATED, { "x-credits-remaining": "980" }), json([12345], { "x-total-results": "1234" }));

    const result = await client().agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" });

    expect(result).toStrictEqual({
      entity: "company",
      query: QUERY,
      sort: "employees_count",
      totalResults: 1234,
      creditsRemaining: 980,
      searchError: null,
    });
    expectTypeOf(result).toEqualTypeOf<NlQueryResult>();
  });

  test("the query is generated without data", async () => {
    const requests = stubAnswers(json(GENERATED), json([]));

    await client().agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" });

    expect(requests[0]?.method).toBe("POST");
    expect(requests[0]?.url).toBe(FAST);
    expect(await sentBody(requests[0])).toStrictEqual({ prompt: PROMPT, return_data: false, entity: "company" });
  });

  test("the count is one search of the query and its sort", async () => {
    const requests = stubAnswers(json(GENERATED), json([12345]));

    await client().agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" });

    expect(requests).toHaveLength(2);
    expect(requests[1]?.method).toBe("POST");
    expect(requests[1]?.url).toBe(searchUrl("company"));
    expect(await sentBody(requests[1])).toStrictEqual({ query: QUERY, sort: ["employees_count"] });
  });

  test("the advanced mode uses the advanced endpoint", async () => {
    const requests = stubAnswers(json(GENERATED), json([]));

    const result = await client().agenticSearch.getQueryByNlQuery(PROMPT, { mode: "advanced", entity: "company" });

    expect(requests[0]?.url).toBe(ADVANCED);
    expect(result.query).toStrictEqual(QUERY);
  });

  test("by default only the prompt is sent and the returned data is searched", async () => {
    const requests = stubAnswers(
      json({ entity: "employee", query: { query: { match_all: {} } } }),
      json([], { "x-total-results": "0" }),
    );

    const result = await client().agenticSearch.getQueryByNlQuery(PROMPT);

    expect(requests[0]?.url).toBe(FAST);
    expect(await sentBody(requests[0])).toStrictEqual({ prompt: PROMPT, return_data: false });
    expect(requests[1]?.url).toBe(searchUrl("employee"));
    expect(result.entity).toBe("employee");
    expect(result.totalResults).toBe(0);
    expect(result.creditsRemaining).toBeNull();
  });

  test("the threshold is sent", async () => {
    const requests = stubAnswers(json(GENERATED), json([]));

    await client().agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company", threshold: 0.9 });

    expect(await sentBody(requests[0])).toStrictEqual({
      prompt: PROMPT,
      return_data: false,
      entity: "company",
      threshold: 0.9,
    });
  });

  test("auto searches the data the API detected", async () => {
    const requests = stubAnswers(
      json({ entity: "job", query: { query: { match: { title: "data engineer" } } } }),
      json([424242], { "x-total-results": "57" }),
    );

    const result = await client().agenticSearch.getQueryByNlQuery("Data engineer jobs in Berlin", { entity: "auto" });

    expect(await sentBody(requests[0])).toMatchObject({ entity: "auto" });
    expect(requests[1]?.url).toBe(searchUrl("job"));
    expect(result.entity).toBe("job");
    expect(result.totalResults).toBe(57);
  });

  test.each(["reasoning", "FAST", "", " fast", 1])("the mode %j is refused without a request", async (mode) => {
    const requests = stubAnswers();

    await expect(
      client().agenticSearch.getQueryByNlQuery(PROMPT, { mode: untyped<AgenticSearchMode>(mode) }),
    ).rejects.toThrow(new RangeError('mode must be "fast" or "advanced".'));
    expect(requests).toHaveLength(0);
  });

  test.each([
    { generatedSort: ["id", "last_updated"], sort: "id" },
    { generatedSort: [{ employees_count: { order: "desc" } }], sort: "_score" },
    { generatedSort: ["id", { last_updated: { order: "desc" } }], sort: "_score" },
    { generatedSort: [], sort: "_score" },
    { generatedSort: "id", sort: "_score" },
    { generatedSort: null, sort: "_score" },
    { generatedSort: undefined, sort: "_score" },
  ])("the generated sort $generatedSort gives the sort $sort", async ({ generatedSort, sort }) => {
    const requests = stubAnswers(json({ entity: "company", query: { query: QUERY, sort: generatedSort } }), json([]));

    const result = await client().agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" });

    expect(result.sort).toBe(sort);
    expect(result.query).toStrictEqual(QUERY);
    expect(await sentBody(requests[1])).toStrictEqual({ query: QUERY, sort: [sort] });
  });

  test("a generated query the SDK refuses to search comes back with the refusal as the search error", async () => {
    const wrapped = { query: { match_all: {} } };
    const requests = stubAnswers(json({ entity: "company", query: { query: wrapped, sort: ["_score"] } }));

    const result = await client().agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" });

    expect(result.query).toStrictEqual(wrapped);
    expect(result.totalResults).toBeNull();
    expect(result.searchError?.constructor).toBe(CoresignalError);
    expect(result.searchError?.message).toMatch(/top-level "query" key/);
    expect(result.searchError?.cause).toBeInstanceOf(RangeError);
    expect(requests).toHaveLength(1);
  });

  test("a generated query over the length limit comes back with the refusal as the search error", async () => {
    const longQuery = { terms: { id: Array.from({ length: 2_000 }, (_, index) => 1_000_000 + index) } };
    const requests = stubAnswers(json({ entity: "company", query: { query: longQuery, sort: ["_score"] } }));

    const result = await client().agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" });

    expect(result.query).toStrictEqual(longQuery);
    expect(result.totalResults).toBeNull();
    expect(result.searchError?.constructor).toBe(CoresignalError);
    expect(result.searchError?.message).toMatch(/over 15,000/);
    expect(result.searchError?.cause).toBeInstanceOf(RangeError);
    expect(requests).toHaveLength(1);
  });

  test("the query comes back when the count search fails", async () => {
    stubAnswers(json(GENERATED), refused(422, "Sort field is not allowed"));

    const result = await client().agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" });

    expect(result.query).toStrictEqual(QUERY);
    expect(result.totalResults).toBeNull();
    expect(result.searchError).toBeInstanceOf(RequestValidationError);
    expect(result.searchError?.message).toBe("Sort field is not allowed");
  });

  test("an API error on the generation is thrown and nothing is searched", async () => {
    const requests = stubAnswers(refused(422, "Could not determine the entity"));

    const error = await client()
      .agenticSearch.getQueryByNlQuery(PROMPT, { entity: "auto" })
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(RequestValidationError);
    expect(error).toHaveProperty("message", "Could not determine the entity");
    expect(requests).toHaveLength(1);
  });

  test.each([
    { entity: "company" },
    { entity: "company", query: { sort: ["id"] } },
    { entity: "company", query: { query: "match everything" } },
    { entity: "company", query: { query: [QUERY] } },
    { entity: "company", query: [QUERY] },
    ["company"],
    "company",
    null,
  ])("the answer %j has no query", async (generated) => {
    const requests = stubAnswers(json(generated));

    const error = await client()
      .agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" })
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(CoresignalError);
    expect(Object.getPrototypeOf(error)).toBe(CoresignalError.prototype);
    expect(error).toHaveProperty("message", "The API returned no query.");
    expect(requests).toHaveLength(1);
  });

  test.each([
    { query: { query: QUERY } },
    { entity: null, query: { query: QUERY } },
    { entity: ["company"], query: { query: QUERY } },
    { entity: { name: "company" }, query: { query: QUERY } },
  ])("the answer %j has no entity", async (generated) => {
    const requests = stubAnswers(json(generated));

    const error = await client()
      .agenticSearch.getQueryByNlQuery(PROMPT, { entity: "auto" })
      .catch((thrown: unknown) => thrown);

    expect(Object.getPrototypeOf(error)).toBe(CoresignalError.prototype);
    expect(error).toHaveProperty("message", "The API returned no entity for the query.");
    expect(requests).toHaveLength(1);
  });

  test.each(["post", "", "Company"])("a query for %j data, which the SDK cannot search, is refused", async (entity) => {
    const requests = stubAnswers(json({ entity, query: { query: QUERY } }));

    const error = await client()
      .agenticSearch.getQueryByNlQuery(PROMPT, { entity: "auto" })
      .catch((thrown: unknown) => thrown);

    expect(Object.getPrototypeOf(error)).toBe(CoresignalError.prototype);
    expect(error).toHaveProperty(
      "message",
      `The API returned a query for ${JSON.stringify(entity)} data, which this version of the SDK cannot search. ` +
        "Update the coresignal package.",
    );
    expect(requests).toHaveLength(1);
  });

  test("the parameters and the result are typed", () => {
    expectTypeOf<GetQueryByNlQueryParams>().toEqualTypeOf<{
      readonly mode?: AgenticSearchMode | undefined;
      readonly entity?: AgenticSearchEntity | "auto" | undefined;
      readonly threshold?: number | undefined;
    }>();
    expectTypeOf<NlQueryResult>().toEqualTypeOf<{
      readonly entity: AgenticSearchEntity;
      readonly query: Readonly<Record<string, unknown>>;
      readonly sort: string;
      readonly totalResults: number | null;
      readonly creditsRemaining: number | null;
      readonly searchError: CoresignalError | null;
    }>();
    expectTypeOf<AgenticSearchMode>().toEqualTypeOf<"fast" | "advanced">();
    expectTypeOf<AgenticSearchEntity>().toEqualTypeOf<"employee" | "company" | "job">();
  });
});

describe("the default address", () => {
  test("Agentic Search and the count search share the default host", async () => {
    const requests = stubAnswers(json(GENERATED), json([]));

    await new Coresignal({ apiKey: "test-key", maxRetries: 0 }).agenticSearch.getQueryByNlQuery(PROMPT, {
      entity: "company",
    });

    expect(requests.map((request) => request.url)).toStrictEqual([
      "https://api.coresignal.com/asapi/v1/fast",
      "https://api.coresignal.com/cdapi/v2/company_multi_source/search/es_dsl?items_per_page=1",
    ]);
  });
});

describe("the generation request", () => {
  test.each([
    { status: 401, error: AuthenticationError },
    { status: 402, error: PaymentRequiredError },
    { status: 429, error: RateLimitError },
  ])("a $status stops the generation with its error", async ({ status, error }) => {
    const requests = stubAnswers(refused(status, "Refused"));

    const thrown = await client()
      .agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" })
      .catch((caught: unknown) => caught);

    expect(thrown).toBeInstanceOf(error);
    expect(thrown).toHaveProperty("message", "Refused");
    expect(requests).toHaveLength(1);
  });

  test("a 402 hints to add credits", async () => {
    stubAnswers(refused(402, "Insufficient credits"));

    const thrown = await client()
      .agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" })
      .catch((caught: unknown) => caught);

    expect(thrown).toHaveProperty("hint", "Add more credits to continue.");
  });

  test("a threshold of 0 is sent", async () => {
    const requests = stubAnswers(json(GENERATED), json([]));

    await client().agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company", threshold: 0 });

    expect(await sentBody(requests[0])).toMatchObject({ threshold: 0 });
  });

  test.each([Number.NaN, Number.POSITIVE_INFINITY])("a threshold of %d is refused without a request", async (value) => {
    const requests = stubAnswers();

    await expect(
      client().agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company", threshold: value }),
    ).rejects.toThrow(RangeError);
    expect(requests).toHaveLength(0);
  });

  test("the prompt is sent unchanged", async () => {
    const prompt = '  Inžinieriai Vilniuje, 10+ metų patirtis, "Python"  ';
    const requests = stubAnswers(json(GENERATED), json([]));

    await client().agenticSearch.getQueryByNlQuery(prompt, { entity: "company" });

    expect(await sentBody(requests[0])).toMatchObject({ prompt });
  });

  test("a 503 on the generation is retried with maxRetries", async () => {
    const requests = stubAnswers(
      refused(503, "Unavailable"),
      json(GENERATED),
      json([12345], { "x-total-results": "8" }),
    );

    const result = await client().agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" }, { maxRetries: 1 });

    expect(result.totalResults).toBe(8);
    expect(clock.sleeps).toStrictEqual([500]);
    expect(requests.map((request) => request.url)).toStrictEqual([FAST, FAST, searchUrl("company")]);
  });
});

describe("the count search", () => {
  test.each(["employee", "company", "job"])("it counts on the dataset of the %s data", async (entity) => {
    const requests = stubAnswers(
      json({ entity, query: { query: { match_all: {} } } }),
      json([1], { "x-total-results": "3" }),
    );

    const result = await client().agenticSearch.getQueryByNlQuery(PROMPT, { entity: "auto" });

    expect(requests[1]?.url).toBe(searchUrl(entity));
    expect(result.entity).toBe(entity);
    expect(result.totalResults).toBe(3);
  });

  test("a server error of the count search comes back in the result", async () => {
    stubAnswers(json(GENERATED), refused(500, "Internal error"));

    const result = await client().agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" });

    expect(result.searchError).toBeInstanceOf(ServerError);
    expect(result.totalResults).toBeNull();
    expect(result.query).toStrictEqual(QUERY);
  });

  test("a connection error of the count search comes back in the result", async () => {
    stubAnswers(json(GENERATED), connectionRefused());

    const result = await client().agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" });

    expect(result.searchError).toBeInstanceOf(TransportError);
    expect(result.totalResults).toBeNull();
    expect(result.sort).toBe("employees_count");
  });

  test("there is no count when the search sends none", async () => {
    stubAnswers(json(GENERATED), json([12345]));

    const result = await client().agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" });

    expect(result.totalResults).toBeNull();
    expect(result.searchError).toBeNull();
  });

  test("a 503 on the count search is retried with maxRetries", async () => {
    stubAnswers(json(GENERATED), refused(503, "Unavailable"), json([12345], { "x-total-results": "5" }));

    const result = await client().agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" }, { maxRetries: 1 });

    expect(result.totalResults).toBe(5);
    expect(result.searchError).toBeNull();
    expect(clock.sleeps).toStrictEqual([500]);
  });

  test("an error that does not come from the API is thrown", async () => {
    const send = untyped<SendRequest>(async () => ({ data: GENERATED, creditsRemaining: 980 }));
    const failure = new TypeError("Not an API error");
    const search = { searchEsDsl: () => Promise.reject(failure) };
    const agenticSearch = new AgenticSearch(send, { company: search, employee: search, job: search });

    await expect(agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" })).rejects.toBe(failure);
  });
});

describe("the two-step flow", () => {
  test("the query and the sort go into searchAndCollect unchanged", async () => {
    const requests = stubAnswers(
      json(GENERATED),
      json([12345], { "x-total-results": "2" }),
      json([12345, 12346], { "x-total-results": "2" }),
      json({ id: 12345 }),
      json({ id: 12346 }),
    );
    const coresignal = client();

    const found = await coresignal.agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" });
    const result = await coresignal.companyMultiSource.searchAndCollect(found.query, {
      sort: found.sort,
      maxRecords: 2,
      requestsPerSecond: 1000,
    });

    const searches = requests.filter((request) => request.url.includes("/search/es_dsl"));
    expect(await Promise.all(searches.map(sentBody))).toStrictEqual([
      { query: QUERY, sort: ["employees_count"] },
      { query: QUERY, sort: ["employees_count"] },
    ]);
    expect(searches.map((request) => request.url)).toStrictEqual([searchUrl("company"), searchUrl("company", 2)]);
    expect(result.records).toStrictEqual(
      new Map([
        [12345, { id: 12345 }],
        [12346, { id: 12346 }],
      ]),
    );
    expect(result.totalResults).toBe(found.totalResults);
    expect(result.totalResults).toBe(2);
  });

  test("resume after a 402 collects each record once, from the dataset auto detected", async () => {
    const requests = stubAnswers(
      json({ entity: "job", query: { query: { match: { title: "data engineer" } } } }),
      json([7], { "x-total-results": "2" }),
      json([7, 8], { "x-total-results": "2" }),
      json({ id: 7 }),
      refused(402, "Insufficient credits"),
      json({ id: 8 }),
    );
    const coresignal = client();

    const found = await coresignal.agenticSearch.getQueryByNlQuery("Data engineers in Berlin", { entity: "auto" });
    const dataset = {
      company: coresignal.companyMultiSource,
      employee: coresignal.employeeMultiSource,
      job: coresignal.jobMultiSource,
    }[found.entity];
    const result = await dataset.searchAndCollect(found.query, {
      sort: found.sort,
      maxRecords: 2,
      requestsPerSecond: 1000,
    });

    expect(result.stoppedBy).toBeInstanceOf(PaymentRequiredError);
    expect(result.records).toStrictEqual(new Map([[7, { id: 7 }]]));
    expect(result.resume).not.toBeNull();

    const rest = await dataset.searchAndCollect(found.query, {
      sort: found.sort,
      maxRecords: 2 - result.records.size,
      requestsPerSecond: 1000,
      resume: result.resume ?? undefined,
    });

    expect(rest.records).toStrictEqual(new Map([[8, { id: 8 }]]));
    expect(requests.map((request) => request.url).filter((url) => url.includes("/collect/"))).toStrictEqual([
      collectUrl("job", 7),
      collectUrl("job", 8),
      collectUrl("job", 8),
    ]);
  });
});

describe("the base URL", () => {
  test.each([
    { baseUrl: "https://api.example.com/", host: "https://api.example.com" },
    { baseUrl: "https://gateway.example.com/coresignal", host: "https://gateway.example.com/coresignal" },
  ])("both APIs are reached under $baseUrl", async ({ baseUrl, host }) => {
    const requests = stubAnswers(json(GENERATED), json([]));

    await client({ baseUrl }).agenticSearch.getQueryByNlQuery(PROMPT, { entity: "company" });

    expect(requests.map((request) => request.url)).toStrictEqual([
      `${host}/asapi/v1/fast`,
      `${host}/cdapi/v2/company_multi_source/search/es_dsl?items_per_page=1`,
    ]);
  });
});
