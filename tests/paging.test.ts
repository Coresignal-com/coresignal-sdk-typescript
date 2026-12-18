import { beforeEach, describe, expect, expectTypeOf, test, vi } from "vitest";
import {
  AuthenticationError,
  type CollectManyResult,
  type CompanyCollectManyParams,
  type CompanyCollectParams,
  type CompanySearchAndCollectParams,
  type Coresignal,
  CreditLimitError,
  NotFoundError,
  type Paginator,
  PaymentRequiredError,
  RequestValidationError,
  type SearchAndCollectResult,
  type SearchAndCollectResume,
  ServerError,
  TransportError,
} from "../src/index";
import type { MultiSourceCompanyResponseModel } from "../src/types/company-multi-source";
import { all, client, connectionRefused, stubAnswers, stubFetch, untyped } from "./helpers";

const clock = vi.hoisted(() => ({ now: 0, sleeps: [] as number[] }));

vi.mock("../src/timing", () => ({
  sleep: (milliseconds: number): Promise<void> => {
    clock.sleeps.push(milliseconds);
    clock.now += milliseconds;
    return Promise.resolve();
  },
  monotonic: (): number => clock.now,
}));

const BASE = "https://api.example.com/cdapi/v2/company_multi_source";
const QUERY = { match: { company_name: "Example" } };
const NO_RETRIES = { maxRetries: 0 } as const;

function ids(found: readonly number[], headers: Readonly<Record<string, string>> = {}): Response {
  return Response.json(found, { headers });
}

function record(id: number, headers: Readonly<Record<string, string>> = {}): Response {
  return Response.json({ id }, { headers });
}

function charged(id: number, credits: number): Response {
  return record(id, { "x-credits-charged": String(credits) });
}

function refused(status: number): Response {
  return Response.json({ detail: "The request was refused." }, { status });
}

function resumeFrom(fields: Partial<SearchAndCollectResume>): SearchAndCollectResume {
  return { query: QUERY, sort: "_score", after: null, morePages: true, pending: [], totalResults: null, ...fields };
}

beforeEach(() => {
  clock.now = 0;
  clock.sleeps.length = 0;
});

describe("paging through search results", () => {
  test("every ID of every page comes in order, until the API sends no cursor", async () => {
    const requests = stubAnswers(ids([1, 2], { "x-next-page-after": "cursor-1" }), ids([3]));

    const found = await all(client().companyMultiSource.iterSearchEsDsl(QUERY, { items_per_page: 2 }));

    expect(found).toStrictEqual([1, 2, 3]);
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/es_dsl?items_per_page=2`,
      `${BASE}/search/es_dsl?items_per_page=2&after=cursor-1`,
    ]);
    expect(await requests[1]?.json()).toStrictEqual({ query: QUERY });
  });

  test("pages() gives each page's full response", async () => {
    stubAnswers(
      ids([1], { "x-next-page-after": "cursor-1", "x-total-results": "2" }),
      ids([2], { "x-total-results": "2" }),
    );

    const pages = await all(client().companyMultiSource.iterSearchEsDsl(QUERY).pages());

    expect(pages.map((page) => page.data)).toStrictEqual([[1], [2]]);
    expect(pages.map((page) => page.nextPageAfter)).toStrictEqual(["cursor-1", null]);
    expect(pages.map((page) => page.totalResults)).toStrictEqual([2, 2]);
  });

  test("each loop sends its requests again", async () => {
    const requests = stubAnswers(ids([1]), ids([1]));
    const paginator = client().companyMultiSource.iterSearchEsDsl(QUERY);

    expect(await all(paginator)).toStrictEqual([1]);
    expect(await all(paginator)).toStrictEqual([1]);
    expect(requests).toHaveLength(2);
  });

  test("a loop that stops early sends no more requests", async () => {
    const requests = stubAnswers(ids([1, 2], { "x-next-page-after": "cursor-1" }));
    const found: number[] = [];

    for await (const id of client().companyMultiSource.iterSearchEsDsl(QUERY)) {
      found.push(id);
      break;
    }

    expect(found).toStrictEqual([1]);
    expect(requests).toHaveLength(1);
  });

  test("paging starts from the cursor it is given", async () => {
    const requests = stubAnswers(ids([6]));

    await all(client().companyMultiSource.iterSearchEsDsl(QUERY, { after: "cursor-5" }));

    expect(requests[0]?.url).toBe(`${BASE}/search/es_dsl?after=cursor-5`);
  });

  test("a failed page throws after the IDs of the pages before it", async () => {
    stubAnswers(ids([1, 2], { "x-next-page-after": "cursor-1" }), refused(404));
    const found: number[] = [];

    const error = await (async (): Promise<void> => {
      for await (const id of client().companyMultiSource.iterSearchEsDsl(QUERY)) {
        found.push(id);
      }
    })().catch((thrown: unknown) => thrown);

    expect(found).toStrictEqual([1, 2]);
    expect(error).toBeInstanceOf(NotFoundError);
  });

  test("the paginator is typed by its results and its pages", () => {
    expectTypeOf(client().companyMultiSource.iterSearchEsDsl(QUERY)).toEqualTypeOf<Paginator<number, number[]>>();
  });
});

describe("paging through preview pages", () => {
  test("page 1 asks for a snapshot and later pages send its token", async () => {
    const first = [
      { id: 1, company_name: "Acme" },
      { id: 2, company_name: "Example" },
    ];
    const second = [{ id: 3, company_name: "Sample" }];
    const requests = stubAnswers(
      Response.json(first, { headers: { "x-snapshot-token": "snapshot-1", "x-total-results": "3" } }),
      Response.json(second, { headers: { "x-snapshot-token": "snapshot-2", "x-total-results": "3" } }),
    );

    const previews = await all(client().companyMultiSource.iterSearchEsDslPreview(QUERY, { sort: "_score" }));

    expect(previews).toStrictEqual([...first, ...second]);
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/es_dsl/preview?page=1&snapshot=true`,
      `${BASE}/search/es_dsl/preview?page=2&snapshot_token=snapshot-1`,
    ]);
    expect(await requests[1]?.json()).toStrictEqual({ query: QUERY, sort: ["_score"] });
  });

  test("a later loop reuses the pages already fetched", async () => {
    const requests = stubAnswers(Response.json([{ id: 1 }], { headers: { "x-total-results": "1" } }));
    const paginator = client().companyMultiSource.iterSearchEsDslPreview(QUERY);

    expect(await all(paginator)).toStrictEqual([{ id: 1 }]);
    expect(await all(paginator)).toStrictEqual([{ id: 1 }]);
    expect(requests).toHaveLength(1);
  });

  test("a page that failed is asked for again by the next loop", async () => {
    const requests = stubAnswers(
      Response.json([{ id: 1 }], { headers: { "x-snapshot-token": "snapshot-1", "x-total-results": "2" } }),
      refused(500),
      Response.json([{ id: 2 }], { headers: { "x-total-results": "2" } }),
    );
    const paginator = client().companyMultiSource.iterSearchEsDslPreview(QUERY);

    await expect(all(paginator)).rejects.toBeInstanceOf(ServerError);
    expect(await all(paginator)).toStrictEqual([{ id: 1 }, { id: 2 }]);
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/es_dsl/preview?page=1&snapshot=true`,
      `${BASE}/search/es_dsl/preview?page=2&snapshot_token=snapshot-1`,
      `${BASE}/search/es_dsl/preview?page=2&snapshot_token=snapshot-1`,
    ]);
  });

  test("loops running at the same time each get every page, from shared requests", async () => {
    const requests = stubAnswers(
      Response.json([{ id: 1 }], { headers: { "x-snapshot-token": "snapshot-1", "x-total-results": "3" } }),
      Response.json([{ id: 2 }], { headers: { "x-total-results": "3" } }),
      Response.json([{ id: 3 }], { headers: { "x-total-results": "3" } }),
    );
    const paginator = client().companyMultiSource.iterSearchEsDslPreview(QUERY);

    const [first, second] = await Promise.all([all(paginator), all(paginator)]);

    expect(first).toStrictEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
    expect(second).toStrictEqual(first);
    expect(requests).toHaveLength(3);
  });

  test("a page that fails fails every loop waiting for it", async () => {
    stubAnswers(refused(500));
    const paginator = client().companyMultiSource.iterSearchEsDslPreview(QUERY);

    const outcomes = await Promise.allSettled([all(paginator), all(paginator)]);

    expect(outcomes.map((outcome) => outcome.status)).toStrictEqual(["rejected", "rejected"]);
  });

  test("an empty page ends the paging", async () => {
    const requests = stubAnswers(Response.json([{ id: 1 }]), Response.json([]));

    expect(await all(client().companyMultiSource.iterSearchEsDslPreview(QUERY))).toStrictEqual([{ id: 1 }]);
    expect(requests).toHaveLength(2);
  });

  test("maxPages ends the paging, and one page asks for no snapshot", async () => {
    const requests = stubAnswers(Response.json([{ id: 1 }], { headers: { "x-total-results": "5" } }));

    const previews = await all(client().companyMultiSource.iterSearchEsDslPreview(QUERY, { maxPages: 1 }));

    expect(previews).toStrictEqual([{ id: 1 }]);
    expect(requests.map((request) => request.url)).toStrictEqual([`${BASE}/search/es_dsl/preview?page=1`]);
  });

  test.each([0, 51, -1, 1.5, Number.NaN])("maxPages %s is refused before any request", (maxPages) => {
    const requests = stubAnswers();

    expect(() => client().companyMultiSource.iterSearchEsDslPreview(QUERY, { maxPages })).toThrow(
      new RangeError("maxPages must be a whole number from 1 to 50."),
    );
    expect(() => client().companyMultiSource.iterSearchFilterPreview({}, { maxPages })).toThrow(RangeError);
    expect(requests).toHaveLength(0);
  });
});

describe("collecting many records", () => {
  test("each record is collected once, in the order given, under the ID as given", async () => {
    const requests = stubAnswers(record(3), Response.json({ id: 9, company_name: "Acme" }));

    const result = await client().companyMultiSource.collectMany([3, "acme", "3", 3]);

    expect([...result.records.keys()]).toStrictEqual([3, "acme"]);
    expect(result.records.get("acme")).toStrictEqual({ id: 9, company_name: "Acme" });
    expect(result.errors.size).toBe(0);
    expect(result.notCollected).toStrictEqual([]);
    expect(result.stoppedBy).toBeNull();
    expect(requests.map((request) => request.url)).toStrictEqual([`${BASE}/collect/3`, `${BASE}/collect/acme`]);
    expectTypeOf(result).toEqualTypeOf<CollectManyResult<number | string, MultiSourceCompanyResponseModel>>();
  });

  test("IDs come from any iterable, such as a Set", async () => {
    const requests = stubAnswers(record(1), record(2));

    const result = await client().companyMultiSource.collectMany(new Set([1, 2]));

    expect([...result.records.keys()]).toStrictEqual([1, 2]);
    expect(requests).toHaveLength(2);
  });

  test("records of IDs given as numbers can be looked up by any number", async () => {
    stubAnswers(record(1));

    const result = await client().companyMultiSource.collectMany([1]);
    const wanted: number = 1;

    expect(result.records.get(wanted)).toStrictEqual({ id: 1 });
    expectTypeOf(result.records).toEqualTypeOf<Map<number | string, MultiSourceCompanyResponseModel>>();
  });

  test("fields and bundles go with every collect", async () => {
    const requests = stubAnswers(record(1), record(2));

    await client().companyMultiSource.collectMany([1, 2], { fields: ["id"], bundle: ["core_company_data"] });

    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/collect/1?fields=id&bundle=core_company_data`,
      `${BASE}/collect/2?fields=id&bundle=core_company_data`,
    ]);
  });

  test("an ID that fails is listed in errors and the run goes on", async () => {
    stubAnswers(record(1), refused(404), record(3));

    const result = await client().companyMultiSource.collectMany([1, 2, 3]);

    expect([...result.records.keys()]).toStrictEqual([1, 3]);
    expect(result.errors.get(2)).toBeInstanceOf(NotFoundError);
    expect(result.notCollected).toStrictEqual([]);
    expect(result.stoppedBy).toBeNull();
  });

  test("an ID that collect does not accept is listed without a request", async () => {
    const requests = stubAnswers(record(1));

    const result = await client().companyMultiSource.collectMany(["", 1, "../enrich"]);

    expect([...result.records.keys()]).toStrictEqual([1]);
    expect(result.errors.get("")).toBeInstanceOf(RangeError);
    expect(result.errors.get("../enrich")).toBeInstanceOf(RangeError);
    expect(requests).toHaveLength(1);
  });

  test("a blank name gets the same error as collect throws for it", async () => {
    const requests = stubAnswers();

    const result = await client().companyMultiSource.collectMany(["   "]);
    const thrown = await client()
      .companyMultiSource.collect("   ")
      .catch((error: unknown) => error);

    expect(result.errors.get("   ")).toStrictEqual(thrown);
    expect(requests).toHaveLength(0);
  });

  test("a 402 stops the run and lists the IDs not tried, with the error in stoppedBy", async () => {
    stubAnswers(record(1), refused(402));

    const result = await client().companyMultiSource.collectMany([1, 2, 3, 4]);

    expect([...result.records.keys()]).toStrictEqual([1]);
    expect(result.errors.get(2)).toBeInstanceOf(PaymentRequiredError);
    expect(result.notCollected).toStrictEqual([3, 4]);
    expect(result.stoppedBy).toBeInstanceOf(PaymentRequiredError);
    expect(result.stoppedBy).toBe(result.errors.get(2));
  });

  test("a 401 stops the run, with the error in stoppedBy", async () => {
    stubAnswers(refused(401));

    const result = await client().companyMultiSource.collectMany([1, 2]);

    expect(result.errors.get(1)).toBeInstanceOf(AuthenticationError);
    expect(result.notCollected).toStrictEqual([2]);
    expect(result.stoppedBy).toBeInstanceOf(AuthenticationError);
    expect(result.stoppedBy).toBe(result.errors.get(1));
  });

  test("three server errors in a row stop the run, with the third in stoppedBy", async () => {
    stubAnswers(refused(500), refused(500), refused(500));

    const result = await client().companyMultiSource.collectMany([1, 2, 3, 4]);

    expect([...result.errors.keys()]).toStrictEqual([1, 2, 3]);
    expect(result.notCollected).toStrictEqual([4]);
    expect(result.stoppedBy).toBeInstanceOf(ServerError);
    expect(result.stoppedBy).toBe(result.errors.get(3));
  });

  test.each<[string, unknown]>([
    ["undefined", undefined],
    ["null", null],
    ["object", { id: 1 }],
  ])("an ID that is %s is refused with its type before any request", async (type, id) => {
    const requests = stubAnswers();

    await expect(client().companyMultiSource.collectMany(untyped<number[]>([1, id]))).rejects.toThrow(
      new TypeError(`Each ID must be a number or a string. Got ${type}.`),
    );
    expect(requests).toHaveLength(0);
  });

  test("pairs of values, as a Map or URLSearchParams gives them, get the hint about Maps", async () => {
    const requests = stubAnswers();

    await expect(client().companyMultiSource.collectMany(untyped<number[]>([[1, 2]]))).rejects.toThrow("not as a Map");
    expect(requests).toHaveLength(0);
  });

  test.each<[string, unknown]>([
    ["one string", "12345"],
    ["a plain object", { results: [1, 2] }],
    ["a Map", new Map([[1, { id: 1 }]])],
    ["a number", 12345],
    ["a URLSearchParams", new URLSearchParams("a=1")],
    ["pairs of values", [[1, 2]]],
  ])("IDs given as %s are refused before any request", async (_label, companies) => {
    const requests = stubAnswers();

    await expect(client().companyMultiSource.collectMany(untyped<number[]>(companies))).rejects.toBeInstanceOf(
      TypeError,
    );
    expect(requests).toHaveLength(0);
  });
});

describe("collecting many records within maxCredits", () => {
  test("the run stops before a collect that would go over maxCredits, without sending it", async () => {
    const requests = stubAnswers(charged(1, 2), charged(2, 2), charged(3, 2));

    const result = await client().companyMultiSource.collectMany([1, 2, 3, 4], { maxCredits: 5 });

    expect(requests.map((request) => request.url)).toStrictEqual([`${BASE}/collect/1`, `${BASE}/collect/2`]);
    expect([...result.records.keys()]).toStrictEqual([1, 2]);
    expect(result.errors.size).toBe(0);
    expect(result.notCollected).toStrictEqual([3, 4]);
    expect(result.stoppedBy).toBeInstanceOf(CreditLimitError);
    expect(result.stoppedBy).toMatchObject({ maxCredits: 5, creditsCharged: 4 });
  });

  test("the first collect is sent whatever maxCredits is", async () => {
    const requests = stubAnswers(charged(1, 3), charged(2, 3));

    const result = await client().companyMultiSource.collectMany([1, 2], { maxCredits: 1 });

    expect(requests).toHaveLength(1);
    expect([...result.records.keys()]).toStrictEqual([1]);
    expect(result.notCollected).toStrictEqual([2]);
    expect(result.stoppedBy).toBeInstanceOf(CreditLimitError);
  });

  test("a collect without a charge counts nothing toward maxCredits", async () => {
    const requests = stubAnswers(charged(1, 2), record(2), charged(3, 2), charged(4, 2));

    const result = await client().companyMultiSource.collectMany([1, 2, 3, 4], { maxCredits: 4 });

    expect(requests).toHaveLength(3);
    expect(result.notCollected).toStrictEqual([4]);
    expect(result.stoppedBy).toMatchObject({ creditsCharged: 4 });
  });

  test("a run that ends within maxCredits is not stopped", async () => {
    const requests = stubAnswers(charged(1, 2), charged(2, 2));

    const result = await client().companyMultiSource.collectMany([1, 2], { maxCredits: 4 });

    expect(requests).toHaveLength(2);
    expect(result.notCollected).toStrictEqual([]);
    expect(result.stoppedBy).toBeNull();
  });

  test("without maxCredits, no charge stops the run", async () => {
    const requests = stubAnswers(charged(1, 5000), charged(2, 5000));

    const result = await client().companyMultiSource.collectMany([1, 2]);

    expect(requests).toHaveLength(2);
    expect(result.stoppedBy).toBeNull();
  });

  test.each([0, -1, 1.5, Number.NaN])("maxCredits %s is refused before any request", async (maxCredits) => {
    const requests = stubAnswers(record(1));

    await expect(client().companyMultiSource.collectMany([1], { maxCredits })).rejects.toThrow(
      new RangeError("maxCredits must be a whole number, 1 or greater."),
    );
    expect(requests).toHaveLength(0);
  });

  test("the collect parameters still type a collectMany call", () => {
    expectTypeOf<CompanyCollectParams>().toExtend<CompanyCollectManyParams>();
  });
});

describe("searching and collecting", () => {
  test("the matches are collected in sort order until maxRecords, with where to carry on", async () => {
    const requests = stubAnswers(
      ids([11, 12, 13], { "x-next-page-after": "cursor-1", "x-total-results": "4" }),
      record(11),
      record(12),
    );

    const result = await client().companyMultiSource.searchAndCollect(QUERY, { sort: "_score", maxRecords: 2 });

    expect([...result.records.keys()]).toStrictEqual([11, 12]);
    expect(result.records.get(11)).toStrictEqual({ id: 11 });
    expect(result.totalResults).toBe(4);
    expect(result.stoppedBy).toBeNull();
    expect(result.resume).toStrictEqual(resumeFrom({ after: "cursor-1", pending: [13], totalResults: 4 }));
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/es_dsl?items_per_page=2`,
      `${BASE}/collect/11`,
      `${BASE}/collect/12`,
    ]);
    expect(await requests[0]?.json()).toStrictEqual({ query: QUERY, sort: ["_score"] });
    expectTypeOf(result).toEqualTypeOf<SearchAndCollectResult<MultiSourceCompanyResponseModel>>();
  });

  test("a resume kept as JSON carries on from the pending IDs, then from the cursor", async () => {
    const resume: SearchAndCollectResume = JSON.parse(
      JSON.stringify(resumeFrom({ after: "cursor-1", pending: [13], totalResults: 4 })),
    );
    const requests = stubAnswers(record(13), ids([14], { "x-total-results": "4" }), record(14));

    const result = await client().companyMultiSource.searchAndCollect(QUERY, {
      sort: "_score",
      maxRecords: 5,
      resume,
      fields: ["id"],
    });

    expect([...result.records.keys()]).toStrictEqual([13, 14]);
    expect(result.resume).toBeNull();
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/collect/13?fields=id`,
      `${BASE}/search/es_dsl?items_per_page=5&after=cursor-1`,
      `${BASE}/collect/14?fields=id`,
    ]);
  });

  test("requests are spaced to 5 per second by default, or to requestsPerSecond", async () => {
    stubAnswers(ids([1, 2]), record(1), record(2));
    await client().companyMultiSource.searchAndCollect(QUERY, { sort: "_score", maxRecords: 2 });
    expect(clock.sleeps).toStrictEqual([200, 200]);

    clock.sleeps.length = 0;
    stubAnswers(ids([1, 2]), record(1), record(2));
    await client().companyMultiSource.searchAndCollect(QUERY, { sort: "_score", maxRecords: 2, requestsPerSecond: 4 });
    expect(clock.sleeps).toStrictEqual([250, 250]);
  });

  test("the credits used count from the balance before the first charge", async () => {
    stubAnswers(
      ids([1, 2]),
      record(1, { "x-credits-remaining": "99", "x-credits-charged": "1" }),
      record(2, { "x-credits-remaining": "98", "x-credits-charged": "1" }),
    );

    const result = await client().companyMultiSource.searchAndCollect(QUERY, { sort: "_score", maxRecords: 2 });

    expect(result.creditsUsed).toBe(2);
  });

  test("a record that cannot be collected is listed and the next match is taken", async () => {
    stubAnswers(ids([1, 2, 3]), refused(404), record(2), record(3));

    const result = await client().companyMultiSource.searchAndCollect(QUERY, { sort: "_score", maxRecords: 2 });

    expect([...result.records.keys()]).toStrictEqual([2, 3]);
    expect(result.errors.get(1)).toBeInstanceOf(NotFoundError);
  });

  test("a 402 stops the run with its ID pending", async () => {
    stubAnswers(ids([1, 2, 3]), record(1), refused(402));

    const result = await client().companyMultiSource.searchAndCollect(QUERY, { sort: "_score", maxRecords: 3 });

    expect([...result.records.keys()]).toStrictEqual([1]);
    expect(result.stoppedBy).toBeInstanceOf(PaymentRequiredError);
    expect(result.resume?.pending).toStrictEqual([2, 3]);
  });

  test("a refused connection on a collect stops the run with its ID pending", async () => {
    stubAnswers(ids([1, 2]), connectionRefused());

    const result = await client().companyMultiSource.searchAndCollect(
      QUERY,
      { sort: "_score", maxRecords: 2 },
      NO_RETRIES,
    );

    expect(result.stoppedBy).toBeInstanceOf(TransportError);
    expect(result.errors.size).toBe(0);
    expect(result.resume?.pending).toStrictEqual([1, 2]);
  });

  test("a collect the API refuses before any record is thrown", async () => {
    stubAnswers(ids([1]), refused(400));

    await expect(
      client().companyMultiSource.searchAndCollect(QUERY, { sort: "_score", maxRecords: 1 }),
    ).rejects.toBeInstanceOf(RequestValidationError);
  });

  test.each<[string, Readonly<Record<string, unknown>>, Readonly<Record<string, unknown>>]>([
    ["a query with its own sort", { ...QUERY, sort: ["id"] }, { sort: "_score", maxRecords: 1 }],
    ["a blank sort", QUERY, { sort: " ", maxRecords: 1 }],
    ["no sort", QUERY, { maxRecords: 1 }],
    ["maxRecords of 0", QUERY, { sort: "_score", maxRecords: 0 }],
    ["a maxRecords that is not whole", QUERY, { sort: "_score", maxRecords: 1.5 }],
    ["requestsPerSecond of 0", QUERY, { sort: "_score", maxRecords: 1, requestsPerSecond: 0 }],
    ["maxCredits of 0", QUERY, { sort: "_score", maxRecords: 1, maxCredits: 0 }],
    ["a negative maxCredits", QUERY, { sort: "_score", maxRecords: 1, maxCredits: -1 }],
    ["a maxCredits that is not whole", QUERY, { sort: "_score", maxRecords: 1, maxCredits: 1.5 }],
    ["a resume from another query", QUERY, { sort: "_score", maxRecords: 1, resume: resumeFrom({ query: {} }) }],
    ["a resume from another sort", QUERY, { sort: "_score", maxRecords: 1, resume: resumeFrom({ sort: "id" }) }],
    ["a finished run's null resume", QUERY, { sort: "_score", maxRecords: 1, resume: null }],
  ])("%s is refused before any request", async (_label, query, params) => {
    const requests = stubAnswers();

    await expect(
      client().companyMultiSource.searchAndCollect(query, untyped<CompanySearchAndCollectParams>(params)),
    ).rejects.toBeInstanceOf(RangeError);
    expect(requests).toHaveLength(0);
  });

  test("a finished run's resume, kept as JSON, is refused with what to do instead", async () => {
    const requests = stubAnswers();
    const resume = JSON.parse(JSON.stringify(null));

    await expect(
      client().companyMultiSource.searchAndCollect(QUERY, { sort: "_score", maxRecords: 1, resume }),
    ).rejects.toThrow(
      new RangeError("resume is null: the run it came from tried every match. Leave resume out to start a new search."),
    );
    expect(requests).toHaveLength(0);
  });

  test("TypeScript refuses a null resume", () => {
    expectTypeOf<{ sort: string; maxRecords: number; resume: null }>().not.toExtend<CompanySearchAndCollectParams>();
    expectTypeOf<{ sort: string; maxRecords: number }>().toExtend<CompanySearchAndCollectParams>();
  });
});

describe("searching and collecting within maxCredits", () => {
  test("the run stops before a collect that would go over maxCredits, with its ID pending", async () => {
    const requests = stubAnswers(ids([1, 2, 3, 4]), charged(1, 2), charged(2, 2), charged(3, 2));

    const result = await client().companyMultiSource.searchAndCollect(QUERY, {
      sort: "_score",
      maxRecords: 4,
      maxCredits: 5,
    });

    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/es_dsl?items_per_page=4`,
      `${BASE}/collect/1`,
      `${BASE}/collect/2`,
    ]);
    expect(await requests[0]?.json()).toStrictEqual({ query: QUERY, sort: ["_score"] });
    expect([...result.records.keys()]).toStrictEqual([1, 2]);
    expect(result.errors.size).toBe(0);
    expect(result.stoppedBy).toBeInstanceOf(CreditLimitError);
    expect(result.stoppedBy).toMatchObject({ maxCredits: 5, creditsCharged: 4 });
    expect(result.resume).toStrictEqual(resumeFrom({ morePages: false, pending: [3, 4] }));
  });

  test("the first collect is sent whatever maxCredits is", async () => {
    const requests = stubAnswers(ids([1, 2]), charged(1, 3), charged(2, 3));

    const result = await client().companyMultiSource.searchAndCollect(QUERY, {
      sort: "_score",
      maxRecords: 2,
      maxCredits: 1,
    });

    expect(requests).toHaveLength(2);
    expect([...result.records.keys()]).toStrictEqual([1]);
    expect(result.resume?.pending).toStrictEqual([2]);
  });

  test("a resumed run counts only its own credits", async () => {
    const requests = stubAnswers(ids([1, 2, 3]), charged(1, 2), charged(2, 2), charged(3, 2));
    const params = { sort: "_score", maxRecords: 3, maxCredits: 2 };

    const first = await client().companyMultiSource.searchAndCollect(QUERY, params);
    const second = await client().companyMultiSource.searchAndCollect(QUERY, {
      ...params,
      resume: first.resume ?? undefined,
    });

    expect(first.resume?.pending).toStrictEqual([2, 3]);
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/es_dsl?items_per_page=3`,
      `${BASE}/collect/1`,
      `${BASE}/collect/2`,
    ]);
    expect(second.stoppedBy).toBeInstanceOf(CreditLimitError);
    expect(second.resume?.pending).toStrictEqual([3]);
  });

  test("a run that reaches maxRecords within maxCredits is not stopped", async () => {
    const requests = stubAnswers(ids([1, 2, 3]), charged(1, 2), charged(2, 2));

    const result = await client().companyMultiSource.searchAndCollect(QUERY, {
      sort: "_score",
      maxRecords: 2,
      maxCredits: 4,
    });

    expect(requests).toHaveLength(3);
    expect(result.stoppedBy).toBeNull();
    expect(result.resume?.pending).toStrictEqual([3]);
  });

  test("without maxCredits, no charge stops the run", async () => {
    stubAnswers(ids([1, 2]), charged(1, 5000), charged(2, 5000));

    const result = await client().companyMultiSource.searchAndCollect(QUERY, { sort: "_score", maxRecords: 2 });

    expect([...result.records.keys()]).toStrictEqual([1, 2]);
    expect(result.stoppedBy).toBeNull();
  });

  test("maxCredits below 1 is refused with what it must be", async () => {
    const requests = stubAnswers();

    await expect(
      client().companyMultiSource.searchAndCollect(QUERY, { sort: "_score", maxRecords: 1, maxCredits: 0 }),
    ).rejects.toThrow(new RangeError("maxCredits must be a whole number, 1 or greater."));
    expect(requests).toHaveLength(0);
  });
});

describe("searching by filters and collecting", () => {
  test("the filters are searched with the sort, and each match is collected", async () => {
    const requests = stubAnswers(ids([5], { "x-total-results": "1" }), record(5));

    const result = await client().companyMultiSource.searchFilterAndCollect(
      { hq_country_iso2: "US" },
      { sort: "last_updated", maxRecords: 3, fields: ["id"] },
    );

    expect([...result.records.keys()]).toStrictEqual([5]);
    expect(result.resume).toBeNull();
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/filter?items_per_page=3&sort=last_updated`,
      `${BASE}/collect/5?fields=id`,
    ]);
    expect(await requests[0]?.json()).toStrictEqual({ hq_country_iso2: "US" });
  });

  test("a resume matches the same filters in any key order, without the undefined ones", async () => {
    const resume = resumeFrom({
      query: { industry: "Software", hq_country_iso2: "US" },
      sort: "id",
      after: "cursor-1",
    });
    const requests = stubAnswers(ids([]));

    const result = await client().companyMultiSource.searchFilterAndCollect(
      { hq_country_iso2: "US", industry: "Software", website: undefined },
      { sort: "id", maxRecords: 1, resume },
    );

    expect(result.stoppedBy).toBeNull();
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/filter?items_per_page=1&after=cursor-1&sort=id`,
    ]);
  });

  test("maxCredits stops the run before a collect that would go over it", async () => {
    const requests = stubAnswers(ids([5, 6]), charged(5, 2), charged(6, 2));

    const result = await client().companyMultiSource.searchFilterAndCollect(
      { hq_country_iso2: "US" },
      { sort: "id", maxRecords: 2, maxCredits: 3 },
    );

    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/filter?items_per_page=2&sort=id`,
      `${BASE}/collect/5`,
    ]);
    expect(await requests[0]?.json()).toStrictEqual({ hq_country_iso2: "US" });
    expect(result.stoppedBy).toBeInstanceOf(CreditLimitError);
    expect(result.resume?.pending).toStrictEqual([6]);
  });

  test("a resume from other filters is refused before any request", async () => {
    const requests = stubAnswers();

    await expect(
      client().companyMultiSource.searchFilterAndCollect(
        { hq_country_iso2: "US" },
        { sort: "id", maxRecords: 1, resume: resumeFrom({ query: { hq_country_iso2: "DE" }, sort: "id" }) },
      ),
    ).rejects.toThrow(
      new RangeError(
        "resume comes from another search. Pass the query or filters and the sort of the run it came from.",
      ),
    );
    expect(requests).toHaveLength(0);
  });
});

describe("request options", () => {
  test.each<[string, (sdk: Coresignal) => Promise<unknown>]>([
    ["companyMultiSource.iterSearchEsDsl", (sdk) => all(sdk.companyMultiSource.iterSearchEsDsl(QUERY, {}, NO_RETRIES))],
    [
      "companyMultiSource.iterSearchEsDslPreview",
      (sdk) => all(sdk.companyMultiSource.iterSearchEsDslPreview(QUERY, {}, NO_RETRIES)),
    ],
    ["companyMultiSource.iterSearchFilter", (sdk) => all(sdk.companyMultiSource.iterSearchFilter({}, {}, NO_RETRIES))],
    [
      "companyMultiSource.iterSearchFilterPreview",
      (sdk) => all(sdk.companyMultiSource.iterSearchFilterPreview({}, {}, NO_RETRIES)),
    ],
    [
      "companyMultiSource.iterSemanticSearchEsDsl",
      (sdk) => all(sdk.companyMultiSource.iterSemanticSearchEsDsl(QUERY, {}, NO_RETRIES)),
    ],
    ["companyMultiSource.collectMany", (sdk) => sdk.companyMultiSource.collectMany([1], {}, NO_RETRIES)],
    [
      "companyMultiSource.searchAndCollect",
      (sdk) => sdk.companyMultiSource.searchAndCollect(QUERY, { sort: "_score", maxRecords: 1 }, NO_RETRIES),
    ],
    [
      "companyMultiSource.searchFilterAndCollect",
      (sdk) => sdk.companyMultiSource.searchFilterAndCollect({}, { sort: "id", maxRecords: 1 }, NO_RETRIES),
    ],
    [
      "employeeMultiSource.iterSearchEsDsl",
      (sdk) => all(sdk.employeeMultiSource.iterSearchEsDsl(QUERY, {}, NO_RETRIES)),
    ],
    [
      "employeeMultiSource.iterSearchEsDslPreview",
      (sdk) => all(sdk.employeeMultiSource.iterSearchEsDslPreview(QUERY, {}, NO_RETRIES)),
    ],
    [
      "employeeMultiSource.iterSearchFilter",
      (sdk) => all(sdk.employeeMultiSource.iterSearchFilter({}, {}, NO_RETRIES)),
    ],
    [
      "employeeMultiSource.iterSearchFilterPreview",
      (sdk) => all(sdk.employeeMultiSource.iterSearchFilterPreview({}, {}, NO_RETRIES)),
    ],
    [
      "employeeMultiSource.iterSemanticSearchEsDsl",
      (sdk) => all(sdk.employeeMultiSource.iterSemanticSearchEsDsl(QUERY, {}, NO_RETRIES)),
    ],
    ["employeeMultiSource.collectMany", (sdk) => sdk.employeeMultiSource.collectMany([1], {}, NO_RETRIES)],
    [
      "employeeMultiSource.searchAndCollect",
      (sdk) => sdk.employeeMultiSource.searchAndCollect(QUERY, { sort: "_score", maxRecords: 1 }, NO_RETRIES),
    ],
    [
      "employeeMultiSource.searchFilterAndCollect",
      (sdk) => sdk.employeeMultiSource.searchFilterAndCollect({}, { sort: "id", maxRecords: 1 }, NO_RETRIES),
    ],
    ["jobMultiSource.iterSearchEsDsl", (sdk) => all(sdk.jobMultiSource.iterSearchEsDsl(QUERY, {}, NO_RETRIES))],
    [
      "jobMultiSource.iterSearchEsDslPreview",
      (sdk) => all(sdk.jobMultiSource.iterSearchEsDslPreview(QUERY, {}, NO_RETRIES)),
    ],
    [
      "jobMultiSource.iterSemanticSearchEsDsl",
      (sdk) => all(sdk.jobMultiSource.iterSemanticSearchEsDsl(QUERY, {}, NO_RETRIES)),
    ],
    ["jobMultiSource.collectMany", (sdk) => sdk.jobMultiSource.collectMany([1], {}, NO_RETRIES)],
    [
      "jobMultiSource.searchAndCollect",
      (sdk) => sdk.jobMultiSource.searchAndCollect(QUERY, { sort: "_score", maxRecords: 1 }, NO_RETRIES),
    ],
  ])("%s passes its request options to every request", async (_name, call) => {
    const requests = stubFetch(() =>
      Response.json({ detail: "Busy" }, { status: 503, headers: { "retry-after": "0" } }),
    );

    await call(client()).catch(() => undefined);

    expect(requests).toHaveLength(1);
  });
});
