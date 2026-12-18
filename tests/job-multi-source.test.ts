import { describe, expect, expectTypeOf, test } from "vitest";
import {
  type APIStatusError,
  CreditLimitError,
  type JobMultiSource,
  NotFoundError,
  PaymentRequiredError,
  RequestValidationError,
  ServerError,
} from "../src/index";
import type { SemanticSearchResult } from "../src/types";
import type { MultiSourceJobPreview, MultiSourceJobResponseModel } from "../src/types/job-multi-source";
import { all, client, stubAnswers, stubFetch, untyped } from "./helpers";

const BASE = "https://api.example.com/cdapi/v2/job_multi_source";
const INVALID_JOB_ID = "jobId must be a positive whole number, or a string of its digits.";
const NO_RETRIES = { maxRetries: 0 } as const;

async function expectRefused(jobId: unknown): Promise<void> {
  const requests = stubFetch(Response.json({ id: 1 }));

  const error = await client()
    .jobMultiSource.collect(untyped<number | string>(jobId))
    .catch((thrown: unknown) => thrown);

  expect(error).toBeInstanceOf(RangeError);
  expect((error as RangeError).message).toBe(INVALID_JOB_ID);
  expect(requests).toHaveLength(0);
}

describe("collect", () => {
  test("a job ID returns the record unchanged", async () => {
    const requests = stubFetch(Response.json({ id: 424242, title: "Backend Engineer" }));

    const response = await client().jobMultiSource.collect(424242);

    expect(response.data).toStrictEqual({ id: 424242, title: "Backend Engineer" });
    expect(requests[0]?.method).toBe("GET");
    expect(requests[0]?.url).toBe(`${BASE}/collect/424242`);
  });

  test("fields are sent as repeated parameters", async () => {
    const requests = stubFetch(Response.json({ id: 424242 }));

    await client().jobMultiSource.collect(424242, { fields: ["id", "title"] });

    expect(requests[0]?.url).toBe(`${BASE}/collect/424242?fields=id&fields=title`);
  });

  test.each([424242, "424242", " 424242 ", "0424242"])("the job ID %j is sent as 424242", async (jobId) => {
    const requests = stubFetch(Response.json({ id: 424242 }));

    await client().jobMultiSource.collect(jobId);

    expect(requests[0]?.url).toBe(`${BASE}/collect/424242`);
  });

  test("a job ID longer than a safe integer keeps every digit", async () => {
    const requests = stubFetch(Response.json({ id: 1 }));

    await client().jobMultiSource.collect("90071992547409931");

    expect(requests[0]?.url).toBe(`${BASE}/collect/90071992547409931`);
  });

  test.each([0, -1, 4.2, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 2])(
    "the job ID %s is refused without a request",
    expectRefused,
  );

  test.each(["", "0", "000", "-5", "4.2", "1e3", "backend-engineer", "../enrich", "²", "٤٢"])(
    "the job ID %j is refused without a request",
    expectRefused,
  );

  test.each([true, false, null])("the value %s from JavaScript is refused without a request", expectRefused);

  test("an unknown job throws a not found error", async () => {
    stubFetch(Response.json({ detail: "Job not found" }, { status: 404 }));

    await expect(client().jobMultiSource.collect(999999)).rejects.toThrow(NotFoundError);
  });

  test("the record is typed as a multi-source job", async () => {
    stubFetch(Response.json({ id: 424242 }));

    const response = await client().jobMultiSource.collect(424242);

    expectTypeOf(response.data).toEqualTypeOf<MultiSourceJobResponseModel>();
  });
});

describe("searchEsDsl", () => {
  test("the query, the sort and the paging are sent", async () => {
    const requests = stubFetch(
      Response.json([424242, 424243], { headers: { "x-next-page-after": "cursor-2", "x-total-results": "40" } }),
    );

    const response = await client().jobMultiSource.searchEsDsl(
      { match: { title: "Backend Engineer" } },
      { sort: ["_score", "id"], items_per_page: 2, after: "cursor-1" },
    );

    const [request] = requests;
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe(`${BASE}/search/es_dsl?items_per_page=2&after=cursor-1`);
    expect(await request?.json()).toStrictEqual({
      query: { match: { title: "Backend Engineer" } },
      sort: ["_score", "id"],
    });
    expect(response.data).toStrictEqual([424242, 424243]);
    expect(response.nextPageAfter).toBe("cursor-2");
    expect(response.totalResults).toBe(40);
  });

  test("one sort field is sent as a list", async () => {
    const requests = stubFetch(Response.json([]));

    await client().jobMultiSource.searchEsDsl({ match_all: {} }, { sort: "_score" });

    expect(await requests[0]?.json()).toStrictEqual({ query: { match_all: {} }, sort: ["_score"] });
  });

  test("by default only the query is sent", async () => {
    const requests = stubFetch(Response.json([]));

    await client().jobMultiSource.searchEsDsl({ match_all: {} });

    expect(requests[0]?.url).toBe(`${BASE}/search/es_dsl`);
    expect(await requests[0]?.json()).toStrictEqual({ query: { match_all: {} } });
  });

  test("a numeric cursor is sent as text", async () => {
    const requests = stubFetch(Response.json([]));

    await client().jobMultiSource.searchEsDsl({ match_all: {} }, { after: 424241 });

    expect(requests[0]?.url).toBe(`${BASE}/search/es_dsl?after=424241`);
  });
});

describe("searchEsDslPreview", () => {
  test("the query, the sort and the snapshot paging are sent", async () => {
    const preview = { id: 424242, title: "Backend Engineer", company_name: "Acme" };
    const requests = stubFetch(Response.json([preview], { headers: { "x-snapshot-token": "snapshot-1" } }));

    const response = await client().jobMultiSource.searchEsDslPreview(
      { match: { title: "Backend Engineer" } },
      { sort: "_score", page: 2, snapshot: true, snapshot_token: "snapshot-0" },
    );

    const [request] = requests;
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe(`${BASE}/search/es_dsl/preview?page=2&snapshot=true&snapshot_token=snapshot-0`);
    expect(await request?.json()).toStrictEqual({ query: { match: { title: "Backend Engineer" } }, sort: ["_score"] });
    expect(response.data).toStrictEqual([preview]);
    expect(response.snapshotToken).toBe("snapshot-1");
    expectTypeOf(response.data).toEqualTypeOf<MultiSourceJobPreview[]>();
  });

  test("by default only the query is sent", async () => {
    const requests = stubFetch(Response.json([]));

    await client().jobMultiSource.searchEsDslPreview({ match_all: {} });

    expect(requests[0]?.url).toBe(`${BASE}/search/es_dsl/preview`);
    expect(await requests[0]?.json()).toStrictEqual({ query: { match_all: {} } });
  });
});

describe("semanticSearchEsDsl", () => {
  test("the query, the paging, the threshold and the boost are sent", async () => {
    const result = {
      metadata: {
        threshold: 0.6,
        synonyms_injected: [
          {
            field: "title",
            original: "backend engineer",
            synonym: "server side engineer",
            score: 0.71,
            boosted: false,
          },
        ],
      },
      results: [424242, 424243],
    };
    const requests = stubFetch(Response.json(result, { headers: { "x-next-page-after": "cursor-2" } }));

    const response = await client().jobMultiSource.semanticSearchEsDsl(
      { match_phrase: { title: "backend engineer" } },
      { sort: ["_score"], items_per_page: 2, after: "cursor-1", threshold: 0.6, boost: 0.2 },
    );

    const [request] = requests;
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe(`${BASE}/semantic_search/es_dsl?items_per_page=2&threshold=0.6&boost=0.2&after=cursor-1`);
    expect(await request?.json()).toStrictEqual({
      query: { match_phrase: { title: "backend engineer" } },
      sort: ["_score"],
    });
    expect(response.data).toStrictEqual(result);
    expect(response.nextPageAfter).toBe("cursor-2");
    expectTypeOf(response.data).toEqualTypeOf<SemanticSearchResult>();
  });

  test("by default only the query is sent", async () => {
    const requests = stubFetch(Response.json({ metadata: {}, results: [] }));

    await client().jobMultiSource.semanticSearchEsDsl({ match_all: {} });

    expect(requests[0]?.url).toBe(`${BASE}/semantic_search/es_dsl`);
    expect(await requests[0]?.json()).toStrictEqual({ query: { match_all: {} } });
  });
});

describe("iterSearchEsDsl", () => {
  test("every page continues from the last cursor", async () => {
    const requests = stubAnswers(
      Response.json([1], { headers: { "x-next-page-after": "cursor-1" } }),
      Response.json([2]),
    );

    const found = await all(client().jobMultiSource.iterSearchEsDsl({ match: { title: "Backend Engineer" } }));

    expect(found).toStrictEqual([1, 2]);
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/es_dsl`,
      `${BASE}/search/es_dsl?after=cursor-1`,
    ]);
  });
});

describe("iterSearchEsDslPreview", () => {
  test("pages of previews come from one snapshot", async () => {
    const requests = stubAnswers(
      Response.json([{ id: 1 }], { headers: { "x-snapshot-token": "snapshot-1", "x-total-results": "2" } }),
      Response.json([{ id: 2 }], { headers: { "x-total-results": "2" } }),
    );

    const previews = await all(client().jobMultiSource.iterSearchEsDslPreview({ match_all: {} }));

    expect(previews).toStrictEqual([{ id: 1 }, { id: 2 }]);
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/es_dsl/preview?page=1&snapshot=true`,
      `${BASE}/search/es_dsl/preview?page=2&snapshot_token=snapshot-1`,
    ]);
  });
});

describe("iterSemanticSearchEsDsl", () => {
  test("every page keeps the threshold and boost, and gives the IDs under results", async () => {
    const requests = stubAnswers(
      Response.json({ metadata: {}, results: [1] }, { headers: { "x-next-page-after": "cursor-1" } }),
      Response.json({ metadata: {}, results: [2] }),
    );

    const found = await all(
      client().jobMultiSource.iterSemanticSearchEsDsl(
        { match_phrase: { title: "backend engineer" } },
        { threshold: 0.6, boost: 0.2 },
      ),
    );

    expect(found).toStrictEqual([1, 2]);
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/semantic_search/es_dsl?threshold=0.6&boost=0.2`,
      `${BASE}/semantic_search/es_dsl?threshold=0.6&boost=0.2&after=cursor-1`,
    ]);
  });
});

describe("collectMany", () => {
  test("each job is collected once, however its ID is written", async () => {
    const requests = stubAnswers(Response.json({ id: 424242 }));

    const result = await client().jobMultiSource.collectMany([424242, "0424242", " 424242 ", "backend-engineer"], {
      fields: ["id"],
    });

    expect([...result.records.keys()]).toStrictEqual([424242]);
    expect(result.errors.get("backend-engineer")).toBeInstanceOf(RangeError);
    expect(requests.map((request) => request.url)).toStrictEqual([`${BASE}/collect/424242?fields=id`]);
  });

  test("maxCredits stops the run before a collect that would go over it", async () => {
    const requests = stubAnswers(Response.json({ id: 424242 }, { headers: { "x-credits-charged": "1" } }));

    const result = await client().jobMultiSource.collectMany([424242, 424243], { fields: ["id"], maxCredits: 1 });

    expect(requests.map((request) => request.url)).toStrictEqual([`${BASE}/collect/424242?fields=id`]);
    expect(result.notCollected).toStrictEqual([424243]);
    expect(result.stoppedBy).toBeInstanceOf(CreditLimitError);
  });
});

describe("searchAndCollect", () => {
  test("the matches of the query are collected in sort order", async () => {
    const requests = stubAnswers(
      Response.json([424242, 424243]),
      Response.json({ id: 424242 }),
      Response.json({ id: 424243 }),
    );

    const result = await client().jobMultiSource.searchAndCollect(
      { match: { title: "Backend Engineer" } },
      { sort: "_score", maxRecords: 2, requestsPerSecond: 1000, fields: ["id"] },
    );

    expect([...result.records.keys()]).toStrictEqual([424242, 424243]);
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/es_dsl?items_per_page=2`,
      `${BASE}/collect/424242?fields=id`,
      `${BASE}/collect/424243?fields=id`,
    ]);
  });

  test("maxCredits stops the run before a collect that would go over it, with its ID pending", async () => {
    stubAnswers(
      Response.json([424242, 424243]),
      Response.json({ id: 424242 }, { headers: { "x-credits-charged": "1" } }),
    );

    const result = await client().jobMultiSource.searchAndCollect(
      { match_all: {} },
      { sort: "id", maxRecords: 2, maxCredits: 1, requestsPerSecond: 1000 },
    );

    expect(result.stoppedBy).toBeInstanceOf(CreditLimitError);
    expect(result.resume?.pending).toStrictEqual([424243]);
  });
});

describe("errors", () => {
  test.each<[string, number, typeof APIStatusError, (jobs: JobMultiSource) => Promise<unknown>]>([
    ["collect", 404, NotFoundError, (jobs) => jobs.collect(424242)],
    ["searchEsDsl", 400, RequestValidationError, (jobs) => jobs.searchEsDsl({ match_all: {} })],
    ["searchEsDslPreview", 402, PaymentRequiredError, (jobs) => jobs.searchEsDslPreview({ match_all: {} })],
    ["semanticSearchEsDsl", 422, RequestValidationError, (jobs) => jobs.semanticSearchEsDsl({})],
  ])("%s throws the API's error with its message", async (_name, statusCode, ErrorClass, call) => {
    stubFetch(Response.json({ detail: "The request was refused." }, { status: statusCode }));

    const error = await call(client().jobMultiSource).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ErrorClass);
    expect(error).toMatchObject({ statusCode, message: "The request was refused." });
  });
});

describe("numbers that are not finite", () => {
  test.each<[string, string, (jobs: JobMultiSource) => Promise<unknown>]>([
    ["searchEsDsl", "gte is NaN", (jobs) => jobs.searchEsDsl({ range: { id: { gte: Number.NaN } } })],
    [
      "searchEsDslPreview",
      "lte is Infinity",
      (jobs) => jobs.searchEsDslPreview({ range: { id: { lte: Number.POSITIVE_INFINITY } } }),
    ],
    [
      "semanticSearchEsDsl",
      "gte is -Infinity",
      (jobs) => jobs.semanticSearchEsDsl({ range: { id: { gte: Number.NEGATIVE_INFINITY } } }),
    ],
  ])("%s refuses them without a request", async (_name, message, call) => {
    const requests = stubFetch(Response.json([]));

    const error = await call(client().jobMultiSource).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(RangeError);
    expect((error as RangeError).message).toBe(`${message}, but a JSON body can carry only finite numbers.`);
    expect(requests).toHaveLength(0);
  });
});

describe("request options", () => {
  test.each<[string, (jobs: JobMultiSource) => Promise<unknown>]>([
    ["collect", (jobs) => jobs.collect(424242, {}, NO_RETRIES)],
    ["searchEsDsl", (jobs) => jobs.searchEsDsl({ match_all: {} }, {}, NO_RETRIES)],
    ["searchEsDslPreview", (jobs) => jobs.searchEsDslPreview({ match_all: {} }, {}, NO_RETRIES)],
    ["semanticSearchEsDsl", (jobs) => jobs.semanticSearchEsDsl({ match_all: {} }, {}, NO_RETRIES)],
  ])("%s passes its request options to the client", async (_name, call) => {
    const requests = stubFetch(() =>
      Response.json({ detail: "Busy" }, { status: 503, headers: { "retry-after": "0" } }),
    );

    await expect(call(client().jobMultiSource)).rejects.toBeInstanceOf(ServerError);
    expect(requests).toHaveLength(1);
  });
});
