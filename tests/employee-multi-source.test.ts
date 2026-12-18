import { describe, expect, expectTypeOf, test } from "vitest";
import {
  type APIStatusError,
  CreditLimitError,
  type EmployeeEnrichParams,
  type EmployeeMultiSource,
  NotFoundError,
  PaymentRequiredError,
  RequestValidationError,
  ServerError,
} from "../src/index";
import type { SemanticSearchResult } from "../src/types";
import type {
  MultiSourceEmployeeFilters,
  MultiSourceEmployeePreview,
  MultiSourceEmployeeResponseModel,
} from "../src/types/employee-multi-source";
import { all, client, stubAnswers, stubFetch, untyped } from "./helpers";

const BASE = "https://api.example.com/cdapi/v2/employee_multi_source";
const PROFILE_URL = "https://www.example.com/in/jane-doe";
const ENCODED_PROFILE_URL = "https%3A%2F%2Fwww.example.com%2Fin%2Fjane-doe";
const NO_RETRIES = { maxRetries: 0 } as const;

describe("collect", () => {
  test("an employee ID returns the record unchanged", async () => {
    const requests = stubFetch(Response.json({ id: 67890, full_name: "Jane Doe" }));

    const response = await client().employeeMultiSource.collect(67890);

    expect(response.data).toStrictEqual({ id: 67890, full_name: "Jane Doe" });
    expect(requests[0]?.method).toBe("GET");
    expect(requests[0]?.url).toBe(`${BASE}/collect/67890`);
  });

  test("a shorthand name is escaped", async () => {
    const requests = stubFetch(Response.json({ id: 1 }));

    await client().employeeMultiSource.collect("jane doe");

    expect(requests[0]?.url).toBe(`${BASE}/collect/jane%20doe`);
  });

  test("a profile URL keeps its slashes and loses its fragment", async () => {
    const requests = stubFetch(Response.json({ id: 1 }));

    await client().employeeMultiSource.collect(`${PROFILE_URL}#about`);

    expect(requests[0]?.url).toBe(`${BASE}/collect/https%3A//www.example.com/in/jane-doe`);
  });

  test("a shorthand name made only of digits is sent as it is", async () => {
    const requests = stubFetch(Response.json({ id: 1 }));

    await client().employeeMultiSource.collect("12345");

    expect(requests[0]?.url).toBe(`${BASE}/collect/12345`);
  });

  test("fields and bundles are sent as repeated parameters", async () => {
    const requests = stubFetch(Response.json({ id: 1 }));

    await client().employeeMultiSource.collect(1, {
      fields: ["id", "full_name"],
      bundle: ["core_employee_data", "career_intelligence"],
    });

    expect(requests[0]?.url).toBe(
      `${BASE}/collect/1?fields=id&fields=full_name&bundle=core_employee_data&bundle=career_intelligence`,
    );
  });

  test.each(["", "   ", "#about"])("the empty name %j is refused without a request", async (employee) => {
    const requests = stubFetch(Response.json({ id: 1 }));

    await expect(client().employeeMultiSource.collect(employee)).rejects.toBeInstanceOf(RangeError);
    expect(requests).toHaveLength(0);
  });

  test.each([".", "..", "https://www.example.com/../jane-doe"])(
    "the dot segment in %j is refused without a request",
    async (employee) => {
      const requests = stubFetch(Response.json({ id: 1 }));

      await expect(client().employeeMultiSource.collect(employee)).rejects.toBeInstanceOf(RangeError);
      expect(requests).toHaveLength(0);
    },
  );

  test.each([Number.NaN, Number.POSITIVE_INFINITY, -1, 1.5])(
    "the ID %s is refused without a request",
    async (employee) => {
      const requests = stubFetch(Response.json({ id: 1 }));

      await expect(client().employeeMultiSource.collect(employee)).rejects.toBeInstanceOf(RangeError);
      expect(requests).toHaveLength(0);
    },
  );

  test("an unknown employee throws a not found error", async () => {
    stubFetch(Response.json({ detail: "Employee not found" }, { status: 404 }));

    await expect(client().employeeMultiSource.collect(99)).rejects.toThrow(NotFoundError);
  });

  test("the record is typed as a multi-source employee", async () => {
    stubFetch(Response.json({ id: 1 }));

    const response = await client().employeeMultiSource.collect(1);

    expectTypeOf(response.data).toEqualTypeOf<MultiSourceEmployeeResponseModel>();
  });
});

describe("enrich", () => {
  test("a profile URL finds the employee record", async () => {
    const requests = stubFetch(Response.json({ id: 67890, full_name: "Jane Doe" }));

    const response = await client().employeeMultiSource.enrich({ social_url: PROFILE_URL });

    expect(requests[0]?.method).toBe("GET");
    expect(requests[0]?.url).toBe(`${BASE}/enrich?social_url=${ENCODED_PROFILE_URL}`);
    expect(response.data).toStrictEqual({ id: 67890, full_name: "Jane Doe" });
    expectTypeOf(response.data).toEqualTypeOf<MultiSourceEmployeeResponseModel>();
  });

  test("the spaces around the profile URL are removed", async () => {
    const requests = stubFetch(Response.json({ id: 1 }));

    await client().employeeMultiSource.enrich({ social_url: `  ${PROFILE_URL} \n` });

    expect(requests[0]?.url).toBe(`${BASE}/enrich?social_url=${ENCODED_PROFILE_URL}`);
  });

  test("fields and bundles are sent as repeated parameters", async () => {
    const requests = stubFetch(Response.json({ id: 1 }));

    await client().employeeMultiSource.enrich({
      social_url: PROFILE_URL,
      fields: ["id", "full_name"],
      bundle: ["core_employee_data"],
    });

    expect(requests[0]?.url).toBe(
      `${BASE}/enrich?social_url=${ENCODED_PROFILE_URL}&fields=id&fields=full_name&bundle=core_employee_data`,
    );
  });

  test.each([
    ["no parameters", undefined],
    ["null parameters", null],
    ["no profile URL", {}],
    ["an empty profile URL", { social_url: "" }],
    ["a blank profile URL", { social_url: " \t " }],
  ])("%s is refused without a request", async (_label, params) => {
    const requests = stubFetch(Response.json({ id: 1 }));

    const error = await client()
      .employeeMultiSource.enrich(untyped<EmployeeEnrichParams>(params))
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(RangeError);
    expect((error as RangeError).message).toBe("Pass a non-empty social_url.");
    expect(requests).toHaveLength(0);
  });

  test("TypeScript requires the profile URL", () => {
    type EnrichParams = Parameters<EmployeeMultiSource["enrich"]>[0];

    expectTypeOf<{ social_url: string }>().toExtend<EnrichParams>();
    expectTypeOf<{ social_url: string; fields: string[] }>().toExtend<EnrichParams>();
    expectTypeOf<{ fields: string[] }>().not.toExtend<EnrichParams>();
  });
});

describe("searchEsDsl", () => {
  test("the query, the sort and the paging are sent", async () => {
    const requests = stubFetch(
      Response.json([3, 4], { headers: { "x-next-page-after": "cursor-2", "x-total-results": "40" } }),
    );

    const response = await client().employeeMultiSource.searchEsDsl(
      { match: { headline: "Data Engineer" } },
      { sort: ["_score", "id"], items_per_page: 2, after: "cursor-1" },
    );

    const [request] = requests;
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe(`${BASE}/search/es_dsl?items_per_page=2&after=cursor-1`);
    expect(await request?.json()).toStrictEqual({
      query: { match: { headline: "Data Engineer" } },
      sort: ["_score", "id"],
    });
    expect(response.data).toStrictEqual([3, 4]);
    expect(response.nextPageAfter).toBe("cursor-2");
    expect(response.totalResults).toBe(40);
  });

  test("one sort field is sent as a list", async () => {
    const requests = stubFetch(Response.json([]));

    await client().employeeMultiSource.searchEsDsl({ match_all: {} }, { sort: "_score" });

    expect(await requests[0]?.json()).toStrictEqual({ query: { match_all: {} }, sort: ["_score"] });
  });

  test("by default only the query is sent", async () => {
    const requests = stubFetch(Response.json([]));

    await client().employeeMultiSource.searchEsDsl({ match_all: {} });

    expect(requests[0]?.url).toBe(`${BASE}/search/es_dsl`);
    expect(await requests[0]?.json()).toStrictEqual({ query: { match_all: {} } });
  });

  test("a numeric cursor is sent as text", async () => {
    const requests = stubFetch(Response.json([]));

    await client().employeeMultiSource.searchEsDsl({ match_all: {} }, { after: 120 });

    expect(requests[0]?.url).toBe(`${BASE}/search/es_dsl?after=120`);
  });
});

describe("searchEsDslPreview", () => {
  test("the query, the sort and the snapshot paging are sent", async () => {
    const preview = { id: 7, full_name: "Jane Doe", headline: "Data Engineer" };
    const requests = stubFetch(Response.json([preview], { headers: { "x-snapshot-token": "snapshot-1" } }));

    const response = await client().employeeMultiSource.searchEsDslPreview(
      { match: { headline: "Data Engineer" } },
      { sort: "_score", page: 2, snapshot: true, snapshot_token: "snapshot-0" },
    );

    const [request] = requests;
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe(`${BASE}/search/es_dsl/preview?page=2&snapshot=true&snapshot_token=snapshot-0`);
    expect(await request?.json()).toStrictEqual({ query: { match: { headline: "Data Engineer" } }, sort: ["_score"] });
    expect(response.data).toStrictEqual([preview]);
    expect(response.snapshotToken).toBe("snapshot-1");
    expectTypeOf(response.data).toEqualTypeOf<MultiSourceEmployeePreview[]>();
  });

  test("by default only the query is sent", async () => {
    const requests = stubFetch(Response.json([]));

    await client().employeeMultiSource.searchEsDslPreview({ match_all: {} });

    expect(requests[0]?.url).toBe(`${BASE}/search/es_dsl/preview`);
    expect(await requests[0]?.json()).toStrictEqual({ query: { match_all: {} } });
  });
});

describe("searchFilter", () => {
  test("the filters, the page size, the cursor and the sort are sent", async () => {
    const requests = stubFetch(
      Response.json([11, 12], { headers: { "x-next-page-after": "cursor-2", "x-total-results": "2" } }),
    );

    const response = await client().employeeMultiSource.searchFilter(
      { location_country: "Lithuania", active_experience_title: ["Data Engineer", "Data Scientist"] },
      { items_per_page: 2, after: "cursor-1", sort: "last_updated" },
    );

    const [request] = requests;
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe(`${BASE}/search/filter?items_per_page=2&after=cursor-1&sort=last_updated`);
    expect(await request?.json()).toStrictEqual({
      location_country: "Lithuania",
      active_experience_title: ["Data Engineer", "Data Scientist"],
    });
    expect(response.data).toStrictEqual([11, 12]);
    expect(response.nextPageAfter).toBe("cursor-2");
    expect(response.totalResults).toBe(2);
  });

  test("a filter set to null is sent, to find the employees without a value", async () => {
    const requests = stubFetch(Response.json([]));

    await client().employeeMultiSource.searchFilter({ location_country: "Lithuania", headline: null });

    expect(await requests[0]?.json()).toStrictEqual({ location_country: "Lithuania", headline: null });
  });

  test("a filter that may be undefined is accepted, and is not sent when it is", async () => {
    const requests = stubFetch(Response.json([]));
    const filters: { location_country: string; headline: string | undefined } = {
      location_country: "Lithuania",
      headline: undefined,
    };

    await client().employeeMultiSource.searchFilter(filters);

    expect(await requests[0]?.json()).toStrictEqual({ location_country: "Lithuania" });
  });

  test("a readonly list is accepted and sent as a list", async () => {
    const requests = stubFetch(Response.json([]));
    const countries = ["Lithuania", "Latvia"] as const;

    await client().employeeMultiSource.searchFilter({ location_country: countries });

    expect(await requests[0]?.json()).toStrictEqual({ location_country: ["Lithuania", "Latvia"] });
  });

  test("without filters an empty body is sent", async () => {
    const requests = stubFetch(Response.json([]));

    await client().employeeMultiSource.searchFilter();

    expect(requests[0]?.url).toBe(`${BASE}/search/filter`);
    expect(await requests[0]?.json()).toStrictEqual({});
  });

  test("refusing null on an exclude_ filter is left to the API", async () => {
    const requests = stubFetch(Response.json({ detail: "The request was refused." }, { status: 422 }));

    const error = await client()
      .employeeMultiSource.searchFilter({ exclude_headline: null })
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(RequestValidationError);
    expect(error).toMatchObject({ statusCode: 422, message: "The request was refused." });
    expect(await requests[0]?.json()).toStrictEqual({ exclude_headline: null });
  });

  test("TypeScript accepts the generated filter type", () => {
    expectTypeOf<MultiSourceEmployeeFilters>().toExtend<Parameters<EmployeeMultiSource["searchFilter"]>[0]>();
  });
});

describe("searchFilterPreview", () => {
  test("the filters and the snapshot paging are sent", async () => {
    const preview = { id: 7, full_name: "Jane Doe" };
    const requests = stubFetch(Response.json([preview]));

    const response = await client().employeeMultiSource.searchFilterPreview(
      { location_country: "Lithuania", headline: null },
      { page: 3, snapshot_token: "snapshot-1" },
    );

    const [request] = requests;
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe(`${BASE}/search/filter/preview?page=3&snapshot_token=snapshot-1`);
    expect(await request?.json()).toStrictEqual({ location_country: "Lithuania", headline: null });
    expect(response.data).toStrictEqual([preview]);
    expectTypeOf(response.data).toEqualTypeOf<MultiSourceEmployeePreview[]>();
  });

  test("a snapshot can be started on the first page", async () => {
    const requests = stubFetch(Response.json([]));

    await client().employeeMultiSource.searchFilterPreview({}, { snapshot: true });

    expect(requests[0]?.url).toBe(`${BASE}/search/filter/preview?snapshot=true`);
    expect(await requests[0]?.json()).toStrictEqual({});
  });

  test("TypeScript accepts the generated filter type", () => {
    expectTypeOf<MultiSourceEmployeeFilters>().toExtend<Parameters<EmployeeMultiSource["searchFilterPreview"]>[0]>();
  });
});

describe("semanticSearchEsDsl", () => {
  test("the query, the paging, the threshold and the boost are sent", async () => {
    const result = {
      metadata: {
        threshold: 0.6,
        synonyms_injected: [
          {
            field: "headline",
            original: "data engineer",
            synonym: "data platform engineer",
            score: 0.74,
            boosted: true,
          },
        ],
      },
      results: [21, 22],
    };
    const requests = stubFetch(Response.json(result, { headers: { "x-next-page-after": "cursor-2" } }));

    const response = await client().employeeMultiSource.semanticSearchEsDsl(
      { match_phrase: { headline: "data engineer" } },
      { sort: ["_score"], items_per_page: 2, after: "cursor-1", threshold: 0.6, boost: 0.2 },
    );

    const [request] = requests;
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe(`${BASE}/semantic_search/es_dsl?items_per_page=2&threshold=0.6&boost=0.2&after=cursor-1`);
    expect(await request?.json()).toStrictEqual({
      query: { match_phrase: { headline: "data engineer" } },
      sort: ["_score"],
    });
    expect(response.data).toStrictEqual(result);
    expect(response.nextPageAfter).toBe("cursor-2");
    expectTypeOf(response.data).toEqualTypeOf<SemanticSearchResult>();
  });

  test("by default only the query is sent", async () => {
    const requests = stubFetch(Response.json({ metadata: {}, results: [] }));

    await client().employeeMultiSource.semanticSearchEsDsl({ match_all: {} });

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

    const found = await all(client().employeeMultiSource.iterSearchEsDsl({ match: { headline: "Data Engineer" } }));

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

    const previews = await all(client().employeeMultiSource.iterSearchEsDslPreview({ match_all: {} }));

    expect(previews).toStrictEqual([{ id: 1 }, { id: 2 }]);
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/es_dsl/preview?page=1&snapshot=true`,
      `${BASE}/search/es_dsl/preview?page=2&snapshot_token=snapshot-1`,
    ]);
  });
});

describe("iterSearchFilter", () => {
  test("every page sends the filters and continues from the last cursor", async () => {
    const requests = stubAnswers(
      Response.json([1], { headers: { "x-next-page-after": "cursor-1" } }),
      Response.json([2]),
    );

    const found = await all(client().employeeMultiSource.iterSearchFilter({ location_country: "Lithuania" }));

    expect(found).toStrictEqual([1, 2]);
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/filter`,
      `${BASE}/search/filter?after=cursor-1`,
    ]);
    expect(await requests[1]?.json()).toStrictEqual({ location_country: "Lithuania" });
  });
});

describe("iterSearchFilterPreview", () => {
  test("pages of previews come from one snapshot of the filtered results", async () => {
    const requests = stubAnswers(
      Response.json([{ id: 1 }], { headers: { "x-snapshot-token": "snapshot-1", "x-total-results": "2" } }),
      Response.json([{ id: 2 }], { headers: { "x-total-results": "2" } }),
    );

    const previews = await all(client().employeeMultiSource.iterSearchFilterPreview({ location_country: "Lithuania" }));

    expect(previews).toStrictEqual([{ id: 1 }, { id: 2 }]);
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/filter/preview?page=1&snapshot=true`,
      `${BASE}/search/filter/preview?page=2&snapshot_token=snapshot-1`,
    ]);
    expect(await requests[1]?.json()).toStrictEqual({ location_country: "Lithuania" });
  });
});

describe("iterSemanticSearchEsDsl", () => {
  test("every page keeps the threshold and boost, and gives the IDs under results", async () => {
    const requests = stubAnswers(
      Response.json({ metadata: {}, results: [1] }, { headers: { "x-next-page-after": "cursor-1" } }),
      Response.json({ metadata: {}, results: [2] }),
    );

    const found = await all(
      client().employeeMultiSource.iterSemanticSearchEsDsl(
        { match_phrase: { headline: "data engineer" } },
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
  test("a blank name gets the same error as collect throws for it", async () => {
    const requests = stubAnswers();

    const result = await client().employeeMultiSource.collectMany(["   "]);
    const thrown = await client()
      .employeeMultiSource.collect("   ")
      .catch((error: unknown) => error);

    expect(result.errors.get("   ")).toStrictEqual(thrown);
    expect(requests).toHaveLength(0);
  });

  test("each employee is collected once, with the fields and bundles", async () => {
    const requests = stubAnswers(Response.json({ id: 67890 }), Response.json({ id: 1, full_name: "Jane Doe" }));

    const result = await client().employeeMultiSource.collectMany([67890, "jane-doe", "67890"], {
      fields: ["id"],
      bundle: ["core_employee_data"],
    });

    expect([...result.records.keys()]).toStrictEqual([67890, "jane-doe"]);
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/collect/67890?fields=id&bundle=core_employee_data`,
      `${BASE}/collect/jane-doe?fields=id&bundle=core_employee_data`,
    ]);
  });

  test("maxCredits stops the run before a collect that would go over it", async () => {
    const requests = stubAnswers(Response.json({ id: 67890 }, { headers: { "x-credits-charged": "2" } }));

    const result = await client().employeeMultiSource.collectMany([67890, 67891], {
      fields: ["id"],
      maxCredits: 3,
    });

    expect(requests.map((request) => request.url)).toStrictEqual([`${BASE}/collect/67890?fields=id`]);
    expect(result.notCollected).toStrictEqual([67891]);
    expect(result.stoppedBy).toBeInstanceOf(CreditLimitError);
  });
});

describe("searchAndCollect", () => {
  test("the matches of the query are collected in sort order", async () => {
    const requests = stubAnswers(Response.json([7, 8]), Response.json({ id: 7 }), Response.json({ id: 8 }));

    const result = await client().employeeMultiSource.searchAndCollect(
      { match_all: {} },
      { sort: "id", maxRecords: 2, requestsPerSecond: 1000, bundle: ["core_employee_data"] },
    );

    expect([...result.records.keys()]).toStrictEqual([7, 8]);
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/es_dsl?items_per_page=2`,
      `${BASE}/collect/7?bundle=core_employee_data`,
      `${BASE}/collect/8?bundle=core_employee_data`,
    ]);
    expect(await requests[0]?.json()).toStrictEqual({ query: { match_all: {} }, sort: ["id"] });
  });

  test("maxCredits stops the run before a collect that would go over it, with its ID pending", async () => {
    stubAnswers(Response.json([67890, 67891]), Response.json({ id: 67890 }, { headers: { "x-credits-charged": "2" } }));

    const result = await client().employeeMultiSource.searchAndCollect(
      { match_all: {} },
      { sort: "id", maxRecords: 2, maxCredits: 3, requestsPerSecond: 1000 },
    );

    expect(result.stoppedBy).toBeInstanceOf(CreditLimitError);
    expect(result.resume?.pending).toStrictEqual([67891]);
  });
});

describe("searchFilterAndCollect", () => {
  test("the matches of the filters are collected in sort order", async () => {
    const requests = stubAnswers(Response.json([7]), Response.json({ id: 7 }));

    const result = await client().employeeMultiSource.searchFilterAndCollect(
      { location_country: "Lithuania" },
      { sort: "last_updated", maxRecords: 5, requestsPerSecond: 1000 },
    );

    expect([...result.records.keys()]).toStrictEqual([7]);
    expect(requests.map((request) => request.url)).toStrictEqual([
      `${BASE}/search/filter?items_per_page=5&sort=last_updated`,
      `${BASE}/collect/7`,
    ]);
    expect(await requests[0]?.json()).toStrictEqual({ location_country: "Lithuania" });
  });

  test("maxCredits stops the run before a collect that would go over it, with its ID pending", async () => {
    stubAnswers(Response.json([67890, 67891]), Response.json({ id: 67890 }, { headers: { "x-credits-charged": "2" } }));

    const result = await client().employeeMultiSource.searchFilterAndCollect(
      { location_country: "Lithuania" },
      { sort: "id", maxRecords: 2, maxCredits: 3, requestsPerSecond: 1000 },
    );

    expect(result.stoppedBy).toBeInstanceOf(CreditLimitError);
    expect(result.resume?.pending).toStrictEqual([67891]);
  });
});

describe("errors", () => {
  test.each<[string, number, typeof APIStatusError, (employees: EmployeeMultiSource) => Promise<unknown>]>([
    ["enrich", 404, NotFoundError, (employees) => employees.enrich({ social_url: PROFILE_URL })],
    [
      "enrich with a URL the API refuses",
      422,
      RequestValidationError,
      (employees) => employees.enrich({ social_url: "https://www.example.com/company/acme" }),
    ],
    ["searchEsDsl", 400, RequestValidationError, (employees) => employees.searchEsDsl({ match_all: {} })],
    ["searchEsDslPreview", 402, PaymentRequiredError, (employees) => employees.searchEsDslPreview({ match_all: {} })],
    [
      "searchFilter",
      422,
      RequestValidationError,
      (employees) => employees.searchFilter({ location_country: "Lithuania" }),
    ],
    ["searchFilterPreview", 402, PaymentRequiredError, (employees) => employees.searchFilterPreview({})],
    ["semanticSearchEsDsl", 422, RequestValidationError, (employees) => employees.semanticSearchEsDsl({})],
  ])("%s throws the API's error with its message", async (_name, statusCode, ErrorClass, call) => {
    stubFetch(Response.json({ detail: "The request was refused." }, { status: statusCode }));

    const error = await call(client().employeeMultiSource).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ErrorClass);
    expect(error).toMatchObject({ statusCode, message: "The request was refused." });
  });
});

describe("numbers that are not finite", () => {
  test.each<[string, string, (employees: EmployeeMultiSource) => Promise<unknown>]>([
    [
      "searchFilter",
      "total_experience_duration_months_gte is NaN",
      (employees) => employees.searchFilter({ total_experience_duration_months_gte: Number.parseInt("", 10) }),
    ],
    [
      "searchFilterPreview",
      "projected_total_salary_median_gte is Infinity",
      (employees) => employees.searchFilterPreview({ projected_total_salary_median_gte: Number.POSITIVE_INFINITY }),
    ],
    [
      "semanticSearchEsDsl",
      "gte is -Infinity",
      (employees) =>
        employees.semanticSearchEsDsl({
          range: { total_experience_duration_months: { gte: Number.NEGATIVE_INFINITY } },
        }),
    ],
  ])("%s refuses them without a request", async (_name, message, call) => {
    const requests = stubFetch(Response.json([]));

    const error = await call(client().employeeMultiSource).catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(RangeError);
    expect((error as RangeError).message).toBe(`${message}, but a JSON body can carry only finite numbers.`);
    expect(requests).toHaveLength(0);
  });
});

describe("request options", () => {
  test.each<[string, (employees: EmployeeMultiSource) => Promise<unknown>]>([
    ["collect", (employees) => employees.collect(1, {}, NO_RETRIES)],
    ["enrich", (employees) => employees.enrich({ social_url: PROFILE_URL }, NO_RETRIES)],
    ["searchEsDsl", (employees) => employees.searchEsDsl({ match_all: {} }, {}, NO_RETRIES)],
    ["searchEsDslPreview", (employees) => employees.searchEsDslPreview({ match_all: {} }, {}, NO_RETRIES)],
    ["searchFilter", (employees) => employees.searchFilter({}, {}, NO_RETRIES)],
    ["searchFilterPreview", (employees) => employees.searchFilterPreview({}, {}, NO_RETRIES)],
    ["semanticSearchEsDsl", (employees) => employees.semanticSearchEsDsl({ match_all: {} }, {}, NO_RETRIES)],
  ])("%s passes its request options to the client", async (_name, call) => {
    const requests = stubFetch(() =>
      Response.json({ detail: "Busy" }, { status: 503, headers: { "retry-after": "0" } }),
    );

    await expect(call(client().employeeMultiSource)).rejects.toBeInstanceOf(ServerError);
    expect(requests).toHaveLength(1);
  });
});
