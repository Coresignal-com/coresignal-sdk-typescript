import { describe, expect, expectTypeOf, test } from "vitest";
import {
  type APIStatusError,
  type CompanyEnrichParams,
  type CompanyMultiSource,
  NotFoundError,
  PaymentRequiredError,
  RequestValidationError,
  ServerError,
} from "../src/index";
import type { SemanticSearchResult } from "../src/types";
import type {
  MultiSourceCompanyFilters,
  MultiSourceCompanyPreview,
  MultiSourceCompanyResponseModel,
} from "../src/types/company-multi-source";
import { all, client, stubAnswers, stubFetch, untyped } from "./helpers";

const BASE = "https://api.example.com/cdapi/v2/company_multi_source";
const NO_RETRIES = { maxRetries: 0 } as const;

describe("collect", () => {
  test("a company ID returns the record unchanged", async () => {
    const requests = stubFetch(Response.json({ id: 12345, company_name: "Acme" }));

    const response = await client().companyMultiSource.collect(12345);

    expect(response.data).toStrictEqual({ id: 12345, company_name: "Acme" });
    expect(requests[0]?.method).toBe("GET");
    expect(requests[0]?.url).toBe(`${BASE}/collect/12345`);
  });

  test("a shorthand name is escaped", async () => {
    const requests = stubFetch(Response.json({ id: 1 }));

    await client().companyMultiSource.collect("acme inc");

    expect(requests[0]?.url).toBe(`${BASE}/collect/acme%20inc`);
  });

  test("a profile URL keeps its slashes and loses its fragment", async () => {
    const requests = stubFetch(Response.json({ id: 1 }));

    await client().companyMultiSource.collect("https://www.example.com/company/acme#about");

    expect(requests[0]?.url).toBe(`${BASE}/collect/https%3A//www.example.com/company/acme`);
  });

  test("fields and bundles are sent as repeated parameters", async () => {
    const requests = stubFetch(Response.json({ id: 1 }));

    await client().companyMultiSource.collect(1, {
      fields: ["id", "company_name"],
      bundle: ["core_company_data", "growth_signals"],
    });

    expect(requests[0]?.url).toBe(
      `${BASE}/collect/1?fields=id&fields=company_name&bundle=core_company_data&bundle=growth_signals`,
    );
  });

  test.each(["", "   ", "#about"])("the empty name %j is refused without a request", async (company) => {
    const requests = stubFetch(Response.json({ id: 1 }));

    const result = client().companyMultiSource.collect(company);

    expect(result).toBeInstanceOf(Promise);
    await expect(result).rejects.toBeInstanceOf(RangeError);
    expect(requests).toHaveLength(0);
  });

  test.each([".", "..", "https://www.example.com/../acme"])(
    "the dot segment in %j is refused without a request",
    async (company) => {
      const requests = stubFetch(Response.json({ id: 1 }));

      await expect(client().companyMultiSource.collect(company)).rejects.toBeInstanceOf(RangeError);
      expect(requests).toHaveLength(0);
    },
  );

  test.each([Number.NaN, Number.POSITIVE_INFINITY, -1, 1.5])(
    "the ID %s is refused without a request",
    async (company) => {
      const requests = stubFetch(Response.json({ id: 1 }));

      await expect(client().companyMultiSource.collect(company)).rejects.toBeInstanceOf(RangeError);
      expect(requests).toHaveLength(0);
    },
  );

  test("an unknown company throws a not found error", async () => {
    stubFetch(Response.json({ detail: "Company not found" }, { status: 404 }));

    await expect(client().companyMultiSource.collect(99)).rejects.toThrow(NotFoundError);
  });

  test("the record is typed as a multi-source company", async () => {
    stubFetch(Response.json({ id: 1 }));

    const response = await client().companyMultiSource.collect(1);

    expectTypeOf(response.data).toEqualTypeOf<MultiSourceCompanyResponseModel>();
  });
});

describe("enrich", () => {
  test("a website finds the company record", async () => {
    const requests = stubFetch(Response.json({ id: 1, company_name: "Acme" }));

    const response = await client().companyMultiSource.enrich({ website: "example.com" });

    expect(requests[0]?.method).toBe("GET");
    expect(requests[0]?.url).toBe(`${BASE}/enrich?website=example.com`);
    expect(response.data).toStrictEqual({ id: 1, company_name: "Acme" });
    expectTypeOf(response.data).toEqualTypeOf<MultiSourceCompanyResponseModel>();
  });

  test("a social media URL finds the company record", async () => {
    const requests = stubFetch(Response.json({ id: 1 }));

    await client().companyMultiSource.enrich({ social_url: "https://social.example.com/company/acme" });

    expect(requests[0]?.url).toBe(`${BASE}/enrich?social_url=https%3A%2F%2Fsocial.example.com%2Fcompany%2Facme`);
  });

  test("the spaces around the identifier are removed", async () => {
    const requests = stubFetch(Response.json({ id: 1 }));

    await client().companyMultiSource.enrich({ website: "  example.com \n" });

    expect(requests[0]?.url).toBe(`${BASE}/enrich?website=example.com`);
  });

  test("fields and bundles are sent as repeated parameters", async () => {
    const requests = stubFetch(Response.json({ id: 1 }));

    await client().companyMultiSource.enrich({
      website: "example.com",
      fields: ["id", "website"],
      bundle: ["core_company_data"],
    });

    expect(requests[0]?.url).toBe(
      `${BASE}/enrich?website=example.com&fields=id&fields=website&bundle=core_company_data`,
    );
  });

  test("a blank identifier next to the other one is left out", async () => {
    const requests = stubFetch(Response.json({ id: 1 }));

    await client().companyMultiSource.enrich(
      untyped<CompanyEnrichParams>({ website: " example.com ", social_url: "  " }),
    );

    expect(requests[0]?.url).toBe(`${BASE}/enrich?website=example.com`);
  });

  test.each([
    ["no parameters", undefined],
    ["null parameters", null],
    ["neither identifier", {}],
    ["both identifiers", { website: "example.com", social_url: "https://social.example.com/company/acme" }],
    ["an empty website", { website: "" }],
    ["a blank website", { website: "   " }],
    ["a blank social media URL", { social_url: "  " }],
    ["two blank identifiers", { website: "", social_url: "  " }],
  ])("%s is refused without a request", async (_label, params) => {
    const requests = stubFetch(Response.json({ id: 1 }));

    const error = await client()
      .companyMultiSource.enrich(untyped<CompanyEnrichParams>(params))
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(RangeError);
    expect((error as RangeError).message).toBe("Pass exactly one of website or social_url.");
    expect(requests).toHaveLength(0);
  });

  test("TypeScript accepts exactly one of website and social_url", () => {
    type EnrichParams = Parameters<CompanyMultiSource["enrich"]>[0];

    expectTypeOf<{ website: string }>().toExtend<EnrichParams>();
    expectTypeOf<{ website: string; social_url: undefined }>().toExtend<EnrichParams>();
    expectTypeOf<{ social_url: string; fields: string[] }>().toExtend<EnrichParams>();
    expectTypeOf<{ website: string; social_url: string }>().not.toExtend<EnrichParams>();
    expectTypeOf<{ fields: string[] }>().not.toExtend<EnrichParams>();
  });
});

describe("searchEsDsl", () => {
  test("the query, the sort and the paging are sent", async () => {
    const requests = stubFetch(
      Response.json([3, 4], { headers: { "x-next-page-after": "cursor-2", "x-total-results": "40" } }),
    );

    const response = await client().companyMultiSource.searchEsDsl(
      { match: { company_name: "Acme" } },
      { sort: ["_score", "id"], items_per_page: 2, after: "cursor-1" },
    );

    const [request] = requests;
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe(`${BASE}/search/es_dsl?items_per_page=2&after=cursor-1`);
    expect(await request?.json()).toStrictEqual({ query: { match: { company_name: "Acme" } }, sort: ["_score", "id"] });
    expect(response.data).toStrictEqual([3, 4]);
    expect(response.nextPageAfter).toBe("cursor-2");
    expect(response.totalResults).toBe(40);
  });

  test("one sort field is sent as a list", async () => {
    const requests = stubFetch(Response.json([]));

    await client().companyMultiSource.searchEsDsl({ match_all: {} }, { sort: "_score" });

    expect(await requests[0]?.json()).toStrictEqual({ query: { match_all: {} }, sort: ["_score"] });
  });

  test("by default only the query is sent", async () => {
    const requests = stubFetch(Response.json([]));

    await client().companyMultiSource.searchEsDsl({ match_all: {} });

    expect(requests[0]?.url).toBe(`${BASE}/search/es_dsl`);
    expect(await requests[0]?.json()).toStrictEqual({ query: { match_all: {} } });
  });

  test("a numeric cursor is sent as text", async () => {
    const requests = stubFetch(Response.json([]));

    await client().companyMultiSource.searchEsDsl({ match_all: {} }, { after: 120 });

    expect(requests[0]?.url).toBe(`${BASE}/search/es_dsl?after=120`);
  });
});

describe("searchEsDslPreview", () => {
  test("the query, the sort and the snapshot paging are sent", async () => {
    const preview = { id: 7, company_name: "Acme", website: "https://www.example.com" };
    const requests = stubFetch(Response.json([preview], { headers: { "x-snapshot-token": "snapshot-1" } }));

    const response = await client().companyMultiSource.searchEsDslPreview(
      { match: { company_name: "Acme" } },
      { sort: "_score", page: 2, snapshot: true, snapshot_token: "snapshot-0" },
    );

    const [request] = requests;
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe(`${BASE}/search/es_dsl/preview?page=2&snapshot=true&snapshot_token=snapshot-0`);
    expect(await request?.json()).toStrictEqual({ query: { match: { company_name: "Acme" } }, sort: ["_score"] });
    expect(response.data).toStrictEqual([preview]);
    expect(response.snapshotToken).toBe("snapshot-1");
    expectTypeOf(response.data).toEqualTypeOf<MultiSourceCompanyPreview[]>();
  });

  test("by default only the query is sent", async () => {
    const requests = stubFetch(Response.json([]));

    await client().companyMultiSource.searchEsDslPreview({ match_all: {} });

    expect(requests[0]?.url).toBe(`${BASE}/search/es_dsl/preview`);
    expect(await requests[0]?.json()).toStrictEqual({ query: { match_all: {} } });
  });
});

describe("searchFilter", () => {
  test("the filters, the page size, the cursor and the sort are sent", async () => {
    const requests = stubFetch(
      Response.json([11, 12], { headers: { "x-next-page-after": "cursor-2", "x-total-results": "2" } }),
    );

    const response = await client().companyMultiSource.searchFilter(
      { hq_country_iso2: "US", industry: ["Software", "Internet"] },
      { items_per_page: 2, after: "cursor-1", sort: "last_updated" },
    );

    const [request] = requests;
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe(`${BASE}/search/filter?items_per_page=2&after=cursor-1&sort=last_updated`);
    expect(await request?.json()).toStrictEqual({ hq_country_iso2: "US", industry: ["Software", "Internet"] });
    expect(response.data).toStrictEqual([11, 12]);
    expect(response.nextPageAfter).toBe("cursor-2");
    expect(response.totalResults).toBe(2);
  });

  test("a filter set to null is sent, to find the companies without a value", async () => {
    const requests = stubFetch(Response.json([]));

    await client().companyMultiSource.searchFilter({
      hq_country_iso2: "US",
      industry: null,
      employees_count_gte: null,
    });

    expect(await requests[0]?.json()).toStrictEqual({
      hq_country_iso2: "US",
      industry: null,
      employees_count_gte: null,
    });
  });

  test("a filter that may be undefined is accepted, and is not sent when it is", async () => {
    const requests = stubFetch(Response.json([]));
    const filters: { hq_country_iso2: string; website: string | undefined } = {
      hq_country_iso2: "US",
      website: undefined,
    };

    await client().companyMultiSource.searchFilter(filters);

    expect(await requests[0]?.json()).toStrictEqual({ hq_country_iso2: "US" });
  });

  test("a readonly list is accepted and sent as a list", async () => {
    const requests = stubFetch(Response.json([]));
    const countries = ["US", "GB"] as const;

    await client().companyMultiSource.searchFilter({ hq_country_iso2: countries });

    expect(await requests[0]?.json()).toStrictEqual({ hq_country_iso2: ["US", "GB"] });
  });

  test("without filters an empty body is sent", async () => {
    const requests = stubFetch(Response.json([]));

    await client().companyMultiSource.searchFilter();

    expect(requests[0]?.url).toBe(`${BASE}/search/filter`);
    expect(await requests[0]?.json()).toStrictEqual({});
  });

  test("refusing null on an exclude_ filter is left to the API", async () => {
    const requests = stubFetch(Response.json({ detail: "The request was refused." }, { status: 422 }));

    const error = await client()
      .companyMultiSource.searchFilter({ exclude_name: null })
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(RequestValidationError);
    expect(error).toMatchObject({ statusCode: 422, message: "The request was refused." });
    expect(await requests[0]?.json()).toStrictEqual({ exclude_name: null });
  });

  test("TypeScript accepts the generated filter type", () => {
    expectTypeOf<MultiSourceCompanyFilters>().toExtend<Parameters<CompanyMultiSource["searchFilter"]>[0]>();
  });
});

describe("searchFilterPreview", () => {
  test("the filters and the snapshot paging are sent", async () => {
    const preview = { id: 7, company_name: "Acme" };
    const requests = stubFetch(Response.json([preview]));

    const response = await client().companyMultiSource.searchFilterPreview(
      { hq_country_iso2: "US", industry: null },
      { page: 3, snapshot_token: "snapshot-1" },
    );

    const [request] = requests;
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe(`${BASE}/search/filter/preview?page=3&snapshot_token=snapshot-1`);
    expect(await request?.json()).toStrictEqual({ hq_country_iso2: "US", industry: null });
    expect(response.data).toStrictEqual([preview]);
    expectTypeOf(response.data).toEqualTypeOf<MultiSourceCompanyPreview[]>();
  });

  test("a snapshot can be started on the first page", async () => {
    const requests = stubFetch(Response.json([]));

    await client().companyMultiSource.searchFilterPreview({}, { snapshot: true });

    expect(requests[0]?.url).toBe(`${BASE}/search/filter/preview?snapshot=true`);
    expect(await requests[0]?.json()).toStrictEqual({});
  });

  test("TypeScript accepts the generated filter type", () => {
    expectTypeOf<MultiSourceCompanyFilters>().toExtend<Parameters<CompanyMultiSource["searchFilterPreview"]>[0]>();
  });
});

describe("semanticSearchEsDsl", () => {
  test("the query, the paging, the threshold and the boost are sent", async () => {
    const result = {
      metadata: {
        threshold: 0.6,
        synonyms_injected: [
          { field: "offerings", original: "payroll", synonym: "salary processing", score: 0.71, boosted: false },
        ],
      },
      results: [21, 22],
    };
    const requests = stubFetch(Response.json(result, { headers: { "x-next-page-after": "cursor-2" } }));

    const response = await client().companyMultiSource.semanticSearchEsDsl(
      { match_phrase: { offerings: "payroll" } },
      { sort: ["_score"], items_per_page: 2, after: "cursor-1", threshold: 0.6, boost: 0.2 },
    );

    const [request] = requests;
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe(`${BASE}/semantic_search/es_dsl?items_per_page=2&threshold=0.6&boost=0.2&after=cursor-1`);
    expect(await request?.json()).toStrictEqual({
      query: { match_phrase: { offerings: "payroll" } },
      sort: ["_score"],
    });
    expect(response.data).toStrictEqual(result);
    expect(response.nextPageAfter).toBe("cursor-2");
    expectTypeOf(response.data).toEqualTypeOf<SemanticSearchResult>();
  });

  test("by default only the query is sent", async () => {
    const requests = stubFetch(Response.json({ metadata: {}, results: [] }));

    await client().companyMultiSource.semanticSearchEsDsl({ match_all: {} });

    expect(requests[0]?.url).toBe(`${BASE}/semantic_search/es_dsl`);
    expect(await requests[0]?.json()).toStrictEqual({ query: { match_all: {} } });
  });
});

describe("iterSearchFilter", () => {
  test("every page sends the filters and continues from the last cursor", async () => {
    const requests = stubAnswers(
      Response.json([1], { headers: { "x-next-page-after": "cursor-1" } }),
      Response.json([2]),
    );

    const found = await all(
      client().companyMultiSource.iterSearchFilter({ hq_country_iso2: "US" }, { items_per_page: 1, sort: "id" }),
    );

    expect(found).toStrictEqual([1, 2]);
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/filter?items_per_page=1&sort=id`,
      `${BASE}/search/filter?items_per_page=1&after=cursor-1&sort=id`,
    ]);
    expect(await requests[1]?.json()).toStrictEqual({ hq_country_iso2: "US" });
  });
});

describe("iterSearchFilterPreview", () => {
  test("pages of previews come from one snapshot of the filtered results", async () => {
    const requests = stubAnswers(
      Response.json([{ id: 1 }], { headers: { "x-snapshot-token": "snapshot-1", "x-total-results": "2" } }),
      Response.json([{ id: 2 }], { headers: { "x-total-results": "2" } }),
    );

    const previews = await all(client().companyMultiSource.iterSearchFilterPreview({ hq_country_iso2: "US" }));

    expect(previews).toStrictEqual([{ id: 1 }, { id: 2 }]);
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/filter/preview?page=1&snapshot=true`,
      `${BASE}/search/filter/preview?page=2&snapshot_token=snapshot-1`,
    ]);
    expect(await requests[1]?.json()).toStrictEqual({ hq_country_iso2: "US" });
  });
});

describe("iterSemanticSearchEsDsl", () => {
  test("every page keeps the threshold and boost, and gives the IDs under results", async () => {
    const requests = stubAnswers(
      Response.json({ metadata: {}, results: [1] }, { headers: { "x-next-page-after": "cursor-1" } }),
      Response.json({ metadata: {}, results: [2] }),
    );

    const found = await all(
      client().companyMultiSource.iterSemanticSearchEsDsl(
        { match_phrase: { offerings: "cloud hosting" } },
        { threshold: 0.6, boost: 0.2 },
      ),
    );

    expect(found).toStrictEqual([1, 2]);
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/semantic_search/es_dsl?threshold=0.6&boost=0.2`,
      `${BASE}/semantic_search/es_dsl?threshold=0.6&boost=0.2&after=cursor-1`,
    ]);
  });

  test("a page without results ends the paging", async () => {
    const requests = stubAnswers(Response.json({ metadata: {} }, { headers: { "x-next-page-after": "cursor-1" } }));

    expect(await all(client().companyMultiSource.iterSemanticSearchEsDsl({ match_all: {} }))).toStrictEqual([]);
    expect(requests).toHaveLength(1);
  });
});

describe("errors", () => {
  test.each<[string, number, typeof APIStatusError, (companies: CompanyMultiSource) => Promise<unknown>]>([
    ["enrich", 404, NotFoundError, (companies) => companies.enrich({ website: "example.com" })],
    ["searchEsDsl", 400, RequestValidationError, (companies) => companies.searchEsDsl({ match_all: {} })],
    ["searchEsDslPreview", 402, PaymentRequiredError, (companies) => companies.searchEsDslPreview({ match_all: {} })],
    ["searchFilter", 422, RequestValidationError, (companies) => companies.searchFilter({ hq_country_iso2: "US" })],
    ["searchFilterPreview", 402, PaymentRequiredError, (companies) => companies.searchFilterPreview({})],
    ["semanticSearchEsDsl", 422, RequestValidationError, (companies) => companies.semanticSearchEsDsl({})],
  ])("%s throws the API's error with its message", async (_name, statusCode, ErrorClass, call) => {
    stubFetch(Response.json({ detail: "The request was refused." }, { status: statusCode }));

    const error = await call(client().companyMultiSource).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ErrorClass);
    expect(error).toMatchObject({ statusCode, message: "The request was refused." });
  });
});

describe("numbers that are not finite", () => {
  test.each<[string, string, (companies: CompanyMultiSource) => Promise<unknown>]>([
    [
      "searchFilter",
      "employees_count_gte is NaN",
      (companies) => companies.searchFilter({ employees_count_gte: Number.parseInt("", 10) }),
    ],
    [
      "searchFilterPreview",
      "revenue_gte is Infinity",
      (companies) => companies.searchFilterPreview({ revenue_gte: Number.POSITIVE_INFINITY }),
    ],
    [
      "searchEsDsl",
      "gte is -Infinity",
      (companies) => companies.searchEsDsl({ range: { employees_count: { gte: Number.NEGATIVE_INFINITY } } }),
    ],
  ])("%s refuses them without a request", async (_name, message, call) => {
    const requests = stubFetch(Response.json([]));

    const error = await call(client().companyMultiSource).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(RangeError);
    expect((error as RangeError).message).toBe(`${message}, but a JSON body can carry only finite numbers.`);
    expect(requests).toHaveLength(0);
  });
});

describe("request options", () => {
  test.each<[string, (companies: CompanyMultiSource) => Promise<unknown>]>([
    ["collect", (companies) => companies.collect(1, {}, NO_RETRIES)],
    ["enrich", (companies) => companies.enrich({ website: "example.com" }, NO_RETRIES)],
    ["searchEsDsl", (companies) => companies.searchEsDsl({ match_all: {} }, {}, NO_RETRIES)],
    ["searchEsDslPreview", (companies) => companies.searchEsDslPreview({ match_all: {} }, {}, NO_RETRIES)],
    ["searchFilter", (companies) => companies.searchFilter({}, {}, NO_RETRIES)],
    ["searchFilterPreview", (companies) => companies.searchFilterPreview({}, {}, NO_RETRIES)],
    ["semanticSearchEsDsl", (companies) => companies.semanticSearchEsDsl({ match_all: {} }, {}, NO_RETRIES)],
  ])("%s passes its request options to the client", async (_name, call) => {
    const requests = stubFetch(() =>
      Response.json({ detail: "Busy" }, { status: 503, headers: { "retry-after": "0" } }),
    );

    await expect(call(client().companyMultiSource)).rejects.toBeInstanceOf(ServerError);
    expect(requests).toHaveLength(1);
  });
});
