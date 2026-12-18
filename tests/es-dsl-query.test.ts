import { describe, expect, test } from "vitest";
import { all, client, stubAnswers, stubFetch, untyped } from "./helpers";

const WRAPPED = { query: { match: { company_name: "Example" } } };
const WHOLE_BODY = { ...WRAPPED, sort: ["id"] };
const NESTED = { nested: { path: "experience", query: { match: { "experience.title": "engineer" } } } };
const REFUSED = /top-level "query" key/;
const GROUPS = ["companyMultiSource", "employeeMultiSource", "jobMultiSource"] as const;
const REQUESTS = ["searchEsDsl", "searchEsDslPreview", "semanticSearchEsDsl", "bulkCollectEsDsl"] as const;
const ITERATORS = ["iterSearchEsDsl", "iterSearchEsDslPreview", "iterSemanticSearchEsDsl"] as const;
const SEARCHES = ["searchEsDsl", "searchEsDslPreview", "semanticSearchEsDsl"] as const;
const TOO_LONG = /bytes as compact UTF-8 JSON, over 15,000\. The API limits a query to 15,000 characters/;
const BY_IDS = /use collectMany, or bulkCollectIds/;

function compactSize(query: unknown): number {
  return new TextEncoder().encode(JSON.stringify(query)).length;
}

function queryOf(size: number, character = "é"): Record<string, unknown> {
  const room = size - compactSize({ match: { company_name: "" } });
  const width = new TextEncoder().encode(character).length;
  const query = { match: { company_name: character.repeat(Math.floor(room / width)) + "a".repeat(room % width) } };
  expect(compactSize(query)).toBe(size);
  return query;
}

type Method = (...args: readonly unknown[]) => unknown;

function call(group: (typeof GROUPS)[number], name: string, ...args: readonly unknown[]): unknown {
  const target = untyped<Record<string, Method>>(client()[group]);
  const method = target[name];
  if (method === undefined) {
    throw new Error(`${group} has no ${name}.`);
  }
  return method.call(target, ...args);
}

async function refusal(outcome: unknown): Promise<unknown> {
  return Promise.resolve(outcome).then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
}

describe("a query wrapped in a query key", () => {
  describe.each(GROUPS)("%s", (group) => {
    test.each(REQUESTS)("%s refuses it before any request", async (name) => {
      const requests = stubAnswers();

      const error = await refusal(call(group, name, WRAPPED));

      expect(error).toBeInstanceOf(RangeError);
      expect(untyped<Error>(error).message).toMatch(REFUSED);
      expect(requests).toHaveLength(0);
    });

    test.each(ITERATORS)("%s refuses it before any request", async (name) => {
      const requests = stubAnswers();

      const error = await refusal(all(untyped<AsyncIterable<unknown>>(call(group, name, WRAPPED))));

      expect(error).toBeInstanceOf(RangeError);
      expect(untyped<Error>(error).message).toMatch(REFUSED);
      expect(requests).toHaveLength(0);
    });

    test("searchAndCollect refuses a whole request body for its query key before any request", async () => {
      const requests = stubAnswers();

      const error = await refusal(call(group, "searchAndCollect", WHOLE_BODY, { sort: "id", maxRecords: 1 }));

      expect(error).toBeInstanceOf(RangeError);
      expect(untyped<Error>(error).message).toMatch(REFUSED);
      expect(requests).toHaveLength(0);
    });
  });

  test("the refusal says where a sort in the body goes", async () => {
    const requests = stubAnswers();

    const error = await refusal(call("companyMultiSource", "searchEsDsl", WHOLE_BODY));

    expect(error).toBeInstanceOf(RangeError);
    expect(untyped<Error>(error).message).toMatch(/sort parameter/);
    expect(requests).toHaveLength(0);
  });

  test("a query key without a value is not a wrapped query", async () => {
    const requests = stubFetch(Response.json([1]));

    const page = await client().companyMultiSource.searchEsDsl({ match_all: {}, query: undefined });

    expect(page.data).toStrictEqual([1]);
    expect(await requests[0]?.json()).toStrictEqual({ query: { match_all: {} } });
  });

  test("a query key below the top level is sent as it is", async () => {
    const requests = stubFetch(Response.json([1]));

    const page = await client().employeeMultiSource.searchEsDsl(NESTED);

    expect(page.data).toStrictEqual([1]);
    expect(await requests[0]?.json()).toStrictEqual({ query: NESTED });
  });
});

describe("a query over the length limit", () => {
  describe.each(GROUPS)("%s", (group) => {
    test.each(SEARCHES)("%s refuses it before any request", async (name) => {
      const requests = stubAnswers();

      const error = await refusal(call(group, name, queryOf(15_001)));

      expect(error).toBeInstanceOf(RangeError);
      expect(untyped<Error>(error).message).toMatch(TOO_LONG);
      expect(requests).toHaveLength(0);
    });

    test.each(ITERATORS)("%s refuses it before any request", async (name) => {
      const requests = stubAnswers();

      const error = await refusal(all(untyped<AsyncIterable<unknown>>(call(group, name, queryOf(15_001)))));

      expect(error).toBeInstanceOf(RangeError);
      expect(untyped<Error>(error).message).toMatch(TOO_LONG);
      expect(requests).toHaveLength(0);
    });

    test("searchAndCollect refuses it before any request", async () => {
      const requests = stubAnswers();

      const error = await refusal(call(group, "searchAndCollect", queryOf(15_001), { sort: "id", maxRecords: 1 }));

      expect(error).toBeInstanceOf(RangeError);
      expect(untyped<Error>(error).message).toMatch(TOO_LONG);
      expect(requests).toHaveLength(0);
    });

    test("bulkCollectEsDsl sends it", async () => {
      const query = queryOf(15_001);
      const requests = stubFetch(Response.json({ request_id: "request-1" }, { status: 201 }));

      await call(group, "bulkCollectEsDsl", query);

      expect(await requests[0]?.json()).toStrictEqual({ es_dsl_query: { query } });
    });
  });

  test("the message names the size of the query", async () => {
    stubAnswers();

    const error = await refusal(client().companyMultiSource.searchEsDsl(queryOf(15_001)));

    expect(untyped<Error>(error).message).toMatch(/15,001 bytes as compact UTF-8 JSON/);
    expect(untyped<Error>(error).message).not.toMatch(BY_IDS);
  });

  test("a terms query on id is pointed to collecting by ID", async () => {
    const requests = stubAnswers();
    const ids = Array.from({ length: 2_000 }, (_, index) => 1_000_000 + index);
    const query = { bool: { filter: [{ terms: { id: ids } }] } };
    expect(compactSize(query)).toBeGreaterThan(15_000);

    const error = await refusal(client().jobMultiSource.searchEsDsl(query));

    expect(untyped<Error>(error).message).toMatch(BY_IDS);
    expect(requests).toHaveLength(0);
  });

  test("searchAndCollect names the query's own sort before its length", async () => {
    const requests = stubAnswers();

    const error = await refusal(
      client().companyMultiSource.searchAndCollect({ ...queryOf(15_001), sort: ["id"] }, { sort: "id", maxRecords: 1 }),
    );

    expect(untyped<Error>(error).message).toMatch(/its own sort/);
    expect(requests).toHaveLength(0);
  });

  test("a long query with a short ID list gets no pointer to collecting by ID", async () => {
    stubAnswers();
    const query = { bool: { filter: [{ terms: { id: [1, 2] } }], must: [queryOf(15_001)] } };

    const error = await refusal(client().jobMultiSource.searchEsDsl(query));

    expect(untyped<Error>(error).message).toMatch(TOO_LONG);
    expect(untyped<Error>(error).message).not.toMatch(BY_IDS);
  });

  test("the sort is not counted", async () => {
    const query = queryOf(15_000);
    const requests = stubFetch(Response.json([1]));

    const page = await client().companyMultiSource.searchEsDsl(query, { sort: ["_score"] });

    expect(page.data).toStrictEqual([1]);
    expect(await requests[0]?.json()).toStrictEqual({ query, sort: ["_score"] });
  });

  test("a line separator counts as its three UTF-8 bytes", async () => {
    const query = queryOf(15_000, "\u2028");
    const requests = stubFetch(Response.json([]));

    const page = await client().companyMultiSource.searchEsDslPreview(query);

    expect(page.data).toStrictEqual([]);
    expect(await requests[0]?.json()).toStrictEqual({ query });
  });
});
