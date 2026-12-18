import { describe, expect, expectTypeOf, test, vi } from "vitest";
import { CompanyPost } from "../src/company-post";
import { EmployeePost } from "../src/employee-post";
import {
  type APIStatusError,
  CoresignalError,
  CreditLimitError,
  NotFoundError,
  type PostSearchAndCollectResult,
  type PostSearchAndCollectResume,
  RequestValidationError,
  type SearchAndCollectResult,
  type SearchAndCollectResume,
  ServerError,
} from "../src/index";
import type { CompanyPostRecord, EmployeePostRecord } from "../src/types";
import type { PostCompanyFilters, PostCompanyResponseModel } from "../src/types/company-post";
import type { PostEmployeeFilters, PostEmployeeResponseModel } from "../src/types/employee-post";
import { all, client, stubAnswers, stubFetch, untyped } from "./helpers";

const POST_ID = "7535541960690840123";
const NEXT_POST_ID = "7535541960690840124";
const INVALID_POST_ID =
  "postId must be a positive whole number written as a string of its digits, as the searches return it.";
const NO_RETRIES = { maxRetries: 0 } as const;
const GROUPS = [
  {
    property: "companyPost",
    path: "company_post",
    group: CompanyPost,
    filters: { company_url: "https://social.example.com/company/example", article_body: "hiring" },
  },
  {
    property: "employeePost",
    path: "employee_post",
    group: EmployeePost,
    filters: { author_profile_url: "https://social.example.com/in/jane-doe", comments_body: "congratulations" },
  },
] as const;

type Property = (typeof GROUPS)[number]["property"];
type Posts = CompanyPost | EmployeePost;

function posts(property: Property): Posts {
  return client()[property];
}

function jsonText(text: string, headers: Readonly<Record<string, string>> = {}): Response {
  return new Response(text, { headers: { "content-type": "application/json", ...headers } });
}

function postText(postId: string = POST_ID): string {
  return `{"id":${postId},"url":"https://social.example.com/posts/${postId}","article_body":"Hi","reaction_count":42}`;
}

function post(postId: string = POST_ID): Readonly<Record<string, unknown>> {
  return { id: postId, url: `https://social.example.com/posts/${postId}`, article_body: "Hi", reaction_count: 42 };
}

type Reviver = (this: unknown, key: string, value: unknown) => unknown;

function withoutSourceText(): void {
  const parse = JSON.parse;
  vi.spyOn(JSON, "parse").mockImplementation((text: string, reviver?: Reviver) =>
    parse(
      text,
      reviver &&
        function plain(this: unknown, key: string, value: unknown): unknown {
          return reviver.call(this, key, value);
        },
    ),
  );
}

async function refusal(outcome: Promise<unknown>): Promise<unknown> {
  return outcome.then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
}

describe.each(GROUPS)("$property", ({ property, path, group, filters }) => {
  const base = `https://api.example.com/cdapi/v2/${path}`;

  async function expectRefused(postId: unknown): Promise<void> {
    const requests = stubFetch(jsonText(postText()));

    const error = await refusal(posts(property).collect(untyped<string>(postId)));

    expect(error).toBeInstanceOf(RangeError);
    expect((error as RangeError).message).toBe(INVALID_POST_ID);
    expect(requests).toHaveLength(0);
  }

  test("the client has the group", () => {
    expect(client()[property]).toBeInstanceOf(group);
  });

  describe("collect", () => {
    test("the post comes back as the API sent it, with its whole ID as a string", async () => {
      const requests = stubFetch(jsonText(postText(), { "x-credits-remaining": "99" }));

      const response = await posts(property).collect(POST_ID);

      expect(response.data).toStrictEqual(post());
      expect(response.data.id).toBe("7535541960690840123");
      expect(response.creditsRemaining).toBe(99);
      expect(requests[0]?.method).toBe("GET");
      expect(requests[0]?.url).toBe(`${base}/collect/${POST_ID}`);
    });

    test("only the post's own ID is read as text: every other value stays as the API sent it", async () => {
      stubFetch(
        jsonText(
          `{"id":${POST_ID},"reaction_count":42,"comment_count":7,` +
            `"reshared_post":{"id":"${NEXT_POST_ID}","company_id":12345},"comments":[{"reaction_count":3}]}`,
        ),
      );

      const response = await posts(property).collect(POST_ID);

      expect(response.data).toStrictEqual({
        id: POST_ID,
        reaction_count: 42,
        comment_count: 7,
        reshared_post: { id: NEXT_POST_ID, company_id: 12345 },
        comments: [{ reaction_count: 3 }],
      });
    });

    test.each([`"${POST_ID}"`, "null"])("an ID the API sends as %s stays as it is", async (id) => {
      stubFetch(jsonText(`{"id":${id}}`));

      const response = await posts(property).collect(POST_ID);

      expect(response.data).toStrictEqual({ id: JSON.parse(id) });
    });

    test("where JSON.parse gives no source text, an ID a number holds exactly still comes back as a string", async () => {
      withoutSourceText();
      stubFetch(jsonText('{"id":42,"article_body":"Hi"}'));

      const response = await posts(property).collect(POST_ID);

      expect(response.data).toStrictEqual({ id: "42", article_body: "Hi" });
    });

    test("where JSON.parse gives no source text, a longer ID throws instead of coming back rounded", async () => {
      withoutSourceText();
      stubFetch(jsonText(postText()));

      const error = await refusal(posts(property).collect(POST_ID));

      expect(error).toBeInstanceOf(CoresignalError);
      expect((error as CoresignalError).message).toMatch(/Node\.js 22 or newer/);
    });

    test("fields are sent as repeated parameters", async () => {
      const requests = stubFetch(jsonText(`{"id":${POST_ID}}`));

      await posts(property).collect(POST_ID, { fields: ["id", "article_body"] });

      expect(requests[0]?.url).toBe(`${base}/collect/${POST_ID}?fields=id&fields=article_body`);
    });

    test.each([` ${POST_ID} `, `0${POST_ID}`])(`the post ID %j is sent as ${POST_ID}`, async (postId) => {
      const requests = stubFetch(jsonText(postText()));

      await posts(property).collect(postId);

      expect(requests[0]?.url).toBe(`${base}/collect/${POST_ID}`);
    });

    test.each(["", "0", "000", "-5", "4.2", "1e3", "a-post", "../search", "²", "٤٢"])(
      "the post ID %j is refused without a request",
      expectRefused,
    );

    test.each([Number(POST_ID), 42, 0, -1, Number.NaN])(
      "the number %s is refused without a request, since only a string keeps every digit",
      expectRefused,
    );

    test.each([true, null, undefined])("the value %s from JavaScript is refused without a request", expectRefused);

    test("an unknown post throws a not found error with the API's message", async () => {
      stubFetch(Response.json({ detail: "Post not found" }, { status: 404 }));

      const error = await refusal(posts(property).collect(POST_ID));

      expect(error).toBeInstanceOf(NotFoundError);
      expect(error).toMatchObject({ statusCode: 404, message: "Post not found", body: { detail: "Post not found" } });
    });
  });

  describe("searchEsDsl", () => {
    test("the query, the sort and the paging are sent, and the IDs come back as strings", async () => {
      const requests = stubFetch(
        Response.json([POST_ID, NEXT_POST_ID], {
          headers: { "x-next-page-after": "cursor-2", "x-total-results": "40" },
        }),
      );

      const response = await posts(property).searchEsDsl(
        { match: { article_body: "hiring" } },
        { sort: ["id"], items_per_page: 2, after: "cursor-1" },
      );

      const [request] = requests;
      expect(request?.method).toBe("POST");
      expect(request?.url).toBe(`${base}/search/es_dsl?items_per_page=2&after=cursor-1`);
      expect(await request?.json()).toStrictEqual({ query: { match: { article_body: "hiring" } }, sort: ["id"] });
      expect(response.data).toStrictEqual([POST_ID, NEXT_POST_ID]);
      expect(response.nextPageAfter).toBe("cursor-2");
      expect(response.totalResults).toBe(40);
    });

    test("by default only the query is sent", async () => {
      const requests = stubFetch(Response.json([]));

      await posts(property).searchEsDsl({ match_all: {} });

      expect(requests[0]?.url).toBe(`${base}/search/es_dsl`);
      expect(await requests[0]?.json()).toStrictEqual({ query: { match_all: {} } });
    });

    test("a whole request body is refused before any request", async () => {
      const requests = stubAnswers();

      const error = await refusal(posts(property).searchEsDsl({ query: { match_all: {} } }));

      expect(error).toBeInstanceOf(RangeError);
      expect((error as RangeError).message).toMatch(/top-level "query" key/);
      expect(requests).toHaveLength(0);
    });

    test("a query over 15,000 bytes is refused before any request", async () => {
      const requests = stubAnswers();

      const error = await refusal(posts(property).searchEsDsl({ match: { article_body: "x".repeat(15_000) } }));

      expect(error).toBeInstanceOf(RangeError);
      expect((error as RangeError).message).toMatch(/^The query is too long/);
      expect(requests).toHaveLength(0);
    });

    test("a long list of post IDs points to collectMany only", async () => {
      stubAnswers();

      const error = await refusal(posts(property).searchEsDsl({ terms: { id: Array(1000).fill(POST_ID) } }));

      expect((error as RangeError).message).toMatch(/ To get posts by their IDs, use collectMany\.$/);
      expect((error as RangeError).message).not.toMatch(/bulk/i);
    });
  });

  describe("searchFilter", () => {
    test("the filters, the page size, the cursor and the sort are sent, and the IDs come back as strings", async () => {
      const requests = stubFetch(Response.json([POST_ID], { headers: { "x-total-results": "1" } }));

      const response = await posts(property).searchFilter(
        { ...filters, date_published_gte: "2026-01-01" },
        { items_per_page: 5, after: "cursor-1", sort: "last_updated" },
      );

      const [request] = requests;
      expect(request?.method).toBe("POST");
      expect(request?.url).toBe(`${base}/search/filter?items_per_page=5&after=cursor-1&sort=last_updated`);
      expect(await request?.json()).toStrictEqual({ ...filters, date_published_gte: "2026-01-01" });
      expect(response.data).toStrictEqual([POST_ID]);
      expect(response.totalResults).toBe(1);
    });

    test("without filters an empty body is sent", async () => {
      const requests = stubFetch(Response.json([]));

      await posts(property).searchFilter();

      expect(requests[0]?.url).toBe(`${base}/search/filter`);
      expect(await requests[0]?.json()).toStrictEqual({});
    });

    test("a null filter is refused without a request", async () => {
      const requests = stubFetch(Response.json([POST_ID]));

      const error = await refusal(
        posts(property).searchFilter(untyped<never>({ ...filters, comments_profile_url: null })),
      );

      expect(error).toBeInstanceOf(RangeError);
      expect((error as RangeError).message).toBe(
        "comments_profile_url is null, but a Posts filter does not take null: leave it out to search without it.",
      );
      expect(requests).toHaveLength(0);
    });

    test("a filter set to undefined is not sent", async () => {
      const requests = stubFetch(Response.json([POST_ID]));

      await posts(property).searchFilter(untyped<never>({ ...filters, comments_profile_url: undefined }));

      expect(await requests[0]?.json()).toStrictEqual(filters);
    });
  });

  describe("iterSearchEsDsl", () => {
    test("every page continues from the last cursor, to the last page", async () => {
      const requests = stubAnswers(
        Response.json([POST_ID], { headers: { "x-next-page-after": "cursor-1" } }),
        Response.json([NEXT_POST_ID], { headers: { "x-next-page-after": "None" } }),
      );

      const found = await all(posts(property).iterSearchEsDsl({ match_all: {} }, { sort: "id" }));

      expect(found).toStrictEqual([POST_ID, NEXT_POST_ID]);
      expect(requests.map((request) => request.url)).toStrictEqual([
        `${base}/search/es_dsl`,
        `${base}/search/es_dsl?after=cursor-1`,
      ]);
      expect(await requests[1]?.json()).toStrictEqual({ query: { match_all: {} }, sort: ["id"] });
    });
  });

  describe("iterSearchFilter", () => {
    test("every page sends the filters and the sort, and continues from the last cursor", async () => {
      const requests = stubAnswers(
        Response.json([POST_ID], { headers: { "x-next-page-after": "cursor-1" } }),
        Response.json([NEXT_POST_ID]),
      );

      const found = await all(posts(property).iterSearchFilter(filters, { sort: "id" }));

      expect(found).toStrictEqual([POST_ID, NEXT_POST_ID]);
      expect(requests.map((request) => request.url)).toStrictEqual([
        `${base}/search/filter?sort=id`,
        `${base}/search/filter?after=cursor-1&sort=id`,
      ]);
      expect(await Promise.all(requests.map((request) => request.json()))).toStrictEqual([filters, filters]);
    });

    test("a null filter is refused before the first request", async () => {
      const requests = stubFetch(Response.json([POST_ID]));

      const error = await refusal(
        all(posts(property).iterSearchFilter(untyped<never>({ ...filters, date_published_lte: null }))),
      );

      expect(error).toBeInstanceOf(RangeError);
      expect((error as RangeError).message).toMatch(/^date_published_lte is null, /);
      expect(requests).toHaveLength(0);
    });
  });

  describe("collectMany", () => {
    test("each post is collected once, however its ID is written, and a 404 does not stop the others", async () => {
      const requests = stubAnswers(jsonText(postText()), Response.json({ detail: "Post not found" }, { status: 404 }));

      const result = await posts(property).collectMany([POST_ID, `0${POST_ID}`, NEXT_POST_ID, "a-post"], {
        fields: ["id"],
      });

      expect(result.records).toStrictEqual(new Map([[POST_ID, post()]]));
      expect([...result.errors.keys()]).toStrictEqual(["a-post", NEXT_POST_ID]);
      expect(result.errors.get("a-post")).toBeInstanceOf(RangeError);
      expect(result.errors.get(NEXT_POST_ID)).toBeInstanceOf(NotFoundError);
      expect(result.notCollected).toStrictEqual([]);
      expect(requests.map((request) => request.url)).toStrictEqual([
        `${base}/collect/${POST_ID}?fields=id`,
        `${base}/collect/${NEXT_POST_ID}?fields=id`,
      ]);
    });

    test("a number from JavaScript is listed as an error without a request", async () => {
      const requests = stubAnswers();

      const result = await posts(property).collectMany(untyped<string[]>([42]));

      expect(result.records.size).toBe(0);
      expect(result.errors.get(untyped<string>(42))).toStrictEqual(new RangeError(INVALID_POST_ID));
      expect(requests).toHaveLength(0);
    });

    test("one string instead of a list is refused", async () => {
      await expect(posts(property).collectMany(POST_ID)).rejects.toBeInstanceOf(TypeError);
    });

    test("maxCredits stops the run before a collect that would go over it", async () => {
      const requests = stubAnswers(jsonText(postText(), { "x-credits-charged": "1" }));

      const result = await posts(property).collectMany([POST_ID, NEXT_POST_ID], { fields: ["id"], maxCredits: 1 });

      expect([...result.records.keys()]).toStrictEqual([POST_ID]);
      expect(result.notCollected).toStrictEqual([NEXT_POST_ID]);
      expect(result.stoppedBy).toBeInstanceOf(CreditLimitError);
      expect(requests.map((request) => request.url)).toStrictEqual([`${base}/collect/${POST_ID}?fields=id`]);
    });
  });

  describe("searchAndCollect", () => {
    test("the post IDs stay strings in the records and the resume", async () => {
      const requests = stubAnswers(
        Response.json([POST_ID, NEXT_POST_ID], {
          headers: { "x-next-page-after": "cursor-1", "x-total-results": "5" },
        }),
        jsonText(postText()),
        jsonText(postText(NEXT_POST_ID)),
      );

      const result = await posts(property).searchAndCollect({ match_all: {} }, { sort: "id", maxRecords: 2 });

      expect(result.records).toStrictEqual(
        new Map([
          [POST_ID, post()],
          [NEXT_POST_ID, post(NEXT_POST_ID)],
        ]),
      );
      expect(result.resume).toStrictEqual({
        query: { match_all: {} },
        sort: "id",
        after: "cursor-1",
        morePages: true,
        pending: [],
        totalResults: 5,
      });
      expect(await requests[0]?.json()).toStrictEqual({ query: { match_all: {} }, sort: ["id"] });
    });

    test("a resume with string IDs collects them before any search", async () => {
      const requests = stubAnswers(jsonText(postText(NEXT_POST_ID)));
      const resume = {
        query: { match_all: {} },
        sort: "id",
        after: null,
        morePages: false,
        pending: [NEXT_POST_ID],
        totalResults: 2,
      };

      const result = await posts(property).searchAndCollect({ match_all: {} }, { sort: "id", maxRecords: 5, resume });

      expect([...result.records.keys()]).toStrictEqual([NEXT_POST_ID]);
      expect(result.resume).toBeNull();
      expect(requests).toHaveLength(1);
    });

    test("searchFilterAndCollect sends the filters and the sort", async () => {
      const requests = stubAnswers(
        Response.json([POST_ID], { headers: { "x-next-page-after": "cursor-1" } }),
        jsonText(postText()),
      );

      const result = await posts(property).searchFilterAndCollect(filters, { sort: "last_updated", maxRecords: 1 });

      expect(result.records).toStrictEqual(new Map([[POST_ID, post()]]));
      expect(result.resume?.query).toStrictEqual(filters);
      expect(requests[0]?.url).toBe(`${base}/search/filter?items_per_page=1&sort=last_updated`);
      expect(await requests[0]?.json()).toStrictEqual(filters);
    });

    test("maxCredits stops the run before a collect that would go over it, with its ID pending", async () => {
      stubAnswers(Response.json([POST_ID, NEXT_POST_ID]), jsonText(postText(), { "x-credits-charged": "1" }));

      const result = await posts(property).searchAndCollect(
        { match_all: {} },
        { sort: "id", maxRecords: 2, maxCredits: 1, requestsPerSecond: 1000 },
      );

      expect([...result.records.keys()]).toStrictEqual([POST_ID]);
      expect(result.stoppedBy).toBeInstanceOf(CreditLimitError);
      expect(result.resume?.pending).toStrictEqual([NEXT_POST_ID]);
    });

    test("searchFilterAndCollect stops before a collect that would go over maxCredits", async () => {
      const requests = stubAnswers(
        Response.json([POST_ID, NEXT_POST_ID]),
        jsonText(postText(), { "x-credits-charged": "1" }),
      );

      const result = await posts(property).searchFilterAndCollect(filters, {
        sort: "id",
        maxRecords: 2,
        maxCredits: 1,
        requestsPerSecond: 1000,
      });

      expect(result.stoppedBy).toBeInstanceOf(CreditLimitError);
      expect(result.resume?.pending).toStrictEqual([NEXT_POST_ID]);
      expect(requests.map((request) => request.url)).toStrictEqual([
        `${base}/search/filter?items_per_page=2&sort=id`,
        `${base}/collect/${POST_ID}`,
      ]);
    });

    test("a maxCredits below 1 is refused before any request", async () => {
      const requests = stubAnswers();

      const error = await refusal(
        posts(property).searchAndCollect({ match_all: {} }, { sort: "id", maxRecords: 1, maxCredits: 0 }),
      );
      const collectError = await refusal(posts(property).collectMany([POST_ID], { maxCredits: 0 }));

      expect(error).toBeInstanceOf(RangeError);
      expect(collectError).toBeInstanceOf(RangeError);
      expect(requests).toHaveLength(0);
    });

    test("searchFilterAndCollect refuses a null filter before any request", async () => {
      const requests = stubFetch(Response.json([POST_ID]));

      const error = await refusal(
        posts(property).searchFilterAndCollect(untyped<never>({ ...filters, comments_profile_url: null }), {
          sort: "id",
          maxRecords: 1,
        }),
      );

      expect(error).toBeInstanceOf(RangeError);
      expect(requests).toHaveLength(0);
    });

    test.each(["", " ", "7535541960690840123x"])(
      "a resume whose pending holds %j is refused before any request",
      async (pending) => {
        const requests = stubAnswers();
        const resume = {
          query: { match_all: {} },
          sort: "id",
          after: null,
          morePages: false,
          pending: [POST_ID, pending],
          totalResults: 2,
        };

        const error = await refusal(
          posts(property).searchAndCollect({ match_all: {} }, { sort: "id", maxRecords: 5, resume }),
        );

        expect(error).toBeInstanceOf(RangeError);
        expect((error as RangeError).message).toContain("not a post ID");
        expect(requests).toHaveLength(0);
      },
    );

    test("a resume from another query is refused before any request", async () => {
      const requests = stubAnswers();
      const resume = { query: { match_all: {} }, sort: "id", after: null, morePages: false, pending: [POST_ID] };

      const error = await refusal(
        posts(property).searchAndCollect(
          { match: { article_body: "hiring" } },
          { sort: "id", maxRecords: 1, resume: { ...resume, totalResults: 1 } },
        ),
      );

      expect(error).toBeInstanceOf(RangeError);
      expect(requests).toHaveLength(0);
    });
  });

  describe("errors", () => {
    test.each<[string, number, typeof APIStatusError, (group: Posts) => Promise<unknown>]>([
      ["searchEsDsl", 400, RequestValidationError, (group) => group.searchEsDsl({ match_all: {} })],
      ["searchFilter", 422, RequestValidationError, (group) => group.searchFilter({ article_body: "hiring" })],
      ["collect", 500, ServerError, (group) => group.collect(POST_ID)],
    ])("%s throws the API's error with its message", async (_name, statusCode, ErrorClass, call) => {
      stubFetch(Response.json({ detail: "The request was refused." }, { status: statusCode }));

      const error = await refusal(call(posts(property)));

      expect(error).toBeInstanceOf(ErrorClass);
      expect(error).toMatchObject({ statusCode, message: "The request was refused." });
    });
  });

  describe("request options", () => {
    test.each<[string, (group: Posts) => Promise<unknown>]>([
      ["collect", (group) => group.collect(POST_ID, {}, NO_RETRIES)],
      ["searchEsDsl", (group) => group.searchEsDsl({ match_all: {} }, {}, NO_RETRIES)],
      ["searchFilter", (group) => group.searchFilter({}, {}, NO_RETRIES)],
      ["iterSearchEsDsl", (group) => all(group.iterSearchEsDsl({ match_all: {} }, {}, NO_RETRIES))],
      ["iterSearchFilter", (group) => all(group.iterSearchFilter({}, {}, NO_RETRIES))],
      ["collectMany", (group) => group.collectMany([POST_ID], {}, NO_RETRIES)],
    ])("%s passes its request options to the client", async (_name, call) => {
      const requests = stubFetch(() =>
        Response.json({ detail: "Busy" }, { status: 503, headers: { "retry-after": "0" } }),
      );

      await call(posts(property)).catch(() => undefined);

      expect(requests).toHaveLength(1);
    });
  });
});

describe("types", () => {
  test("a collected post is the generated type with its ID as a string", () => {
    expectTypeOf<Awaited<ReturnType<CompanyPost["collect"]>>["data"]>().toEqualTypeOf<CompanyPostRecord>();
    expectTypeOf<Awaited<ReturnType<EmployeePost["collect"]>>["data"]>().toEqualTypeOf<EmployeePostRecord>();
    expectTypeOf<CompanyPostRecord["id"]>().toEqualTypeOf<string | null | undefined>();
    expectTypeOf<EmployeePostRecord["id"]>().toEqualTypeOf<string | null | undefined>();
    expectTypeOf<Omit<CompanyPostRecord, "id">>().toEqualTypeOf<Omit<PostCompanyResponseModel, "id">>();
    expectTypeOf<Omit<EmployeePostRecord, "id">>().toEqualTypeOf<Omit<PostEmployeeResponseModel, "id">>();
  });

  test("a post ID is taken and given as a string", () => {
    expectTypeOf<Parameters<CompanyPost["collect"]>[0]>().toEqualTypeOf<string>();
    expectTypeOf<Parameters<EmployeePost["collect"]>[0]>().toEqualTypeOf<string>();
    expectTypeOf<Parameters<CompanyPost["collectMany"]>[0]>().toEqualTypeOf<Iterable<string>>();
    expectTypeOf<Awaited<ReturnType<CompanyPost["searchEsDsl"]>>["data"]>().toEqualTypeOf<string[]>();
    expectTypeOf<Awaited<ReturnType<EmployeePost["searchFilter"]>>["data"]>().toEqualTypeOf<string[]>();
  });

  test("TypeScript accepts the generated filter types", () => {
    expectTypeOf<PostCompanyFilters>().toExtend<Parameters<CompanyPost["searchFilter"]>[0]>();
    expectTypeOf<PostEmployeeFilters>().toExtend<Parameters<EmployeePost["iterSearchFilter"]>[0]>();
  });

  test("a post run keeps its IDs as strings, and the multi-source result types still take numbers", () => {
    type PostRun = Awaited<ReturnType<CompanyPost["searchAndCollect"]>>;
    expectTypeOf<PostRun>().toEqualTypeOf<PostSearchAndCollectResult<CompanyPostRecord>>();
    expectTypeOf<PostRun["records"]>().toEqualTypeOf<Map<string, CompanyPostRecord>>();
    expectTypeOf<PostSearchAndCollectResume["pending"]>().toEqualTypeOf<readonly string[]>();
    expectTypeOf<SearchAndCollectResult<CompanyPostRecord>["records"]>().toEqualTypeOf<
      Map<number, CompanyPostRecord>
    >();
    expectTypeOf<SearchAndCollectResume["pending"]>().toEqualTypeOf<readonly number[]>();
  });
});

describe("other datasets", () => {
  test("a multi-source record's ID is read as JSON.parse reads it", async () => {
    const text = `{"id":${POST_ID},"company_name":"Acme"}`;
    stubFetch(jsonText(text));

    const response = await client().companyMultiSource.collect(12345);

    expect(response.data).toStrictEqual(JSON.parse(text));
    expect(typeof response.data.id).toBe("number");
  });
});
