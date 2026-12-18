import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { describe, expect, test, vi } from "vitest";
import { noRecords } from "../src/data-requests";
import { CoresignalError, NoRecordsError, NotFoundError, PaymentRequiredError, type WaitProgress } from "../src/index";
import { all, client, stubAnswers, untyped } from "./helpers";

const FIRST = "433869ec-0a98-4dcd-9b13-db4df58260f5";
const SECOND = "9a1f2b3c-4d5e-4f60-8a7b-1c2d3e4f5a6b";
const THIRD = "5c6d7e8f-9a0b-4c1d-8e2f-3a4b5c6d7e8f";
const FILE_NAME = "json/part-1234-example.json.gz";
const OTHER_FILE = "json/part-5678-example.json.gz";
const QUERY = { match: { company_name: "Example" } };
const GROUPS = [
  ["companyMultiSource", "company_multi_source"],
  ["employeeMultiSource", "employee_multi_source"],
  ["jobMultiSource", "job_multi_source"],
] as const;
const PER_REQUEST = 10_000;

type BulkIterator = (...args: readonly unknown[]) => AsyncIterable<unknown>;

function iterator(group: (typeof GROUPS)[number][0], name: string): BulkIterator {
  const target = untyped<Record<string, BulkIterator>>(client()[group]);
  const method = target[name];
  if (method === undefined) {
    throw new Error(`${group} has no ${name}.`);
  }
  return (...args) => method.call(target, ...args);
}

function jsonl(...records: readonly Readonly<Record<string, unknown>>[]): Response {
  const lines = `${records.map((record) => JSON.stringify(record)).join("\n")}\n\n`;
  return new Response(gzipSync(Buffer.from(lines)));
}

function started(requestId: string): Response {
  return Response.json({ request_id: requestId }, { status: 201 });
}

function ready(...names: readonly string[]): Response {
  return Response.json({ data_request_files: names });
}

function sent(requests: readonly Request[]): string[] {
  return requests.map((request) => `${request.method} ${new URL(request.url).pathname}`);
}

async function refusal(items: AsyncIterable<unknown>): Promise<unknown> {
  return all(items).then(
    () => undefined,
    (thrown: unknown) => thrown,
  );
}

describe("Bulk Collect in one call", () => {
  test.each(GROUPS)("%s.iterBulkCollectIds starts, waits, downloads and gives the records", async (group, path) => {
    const requests = stubAnswers(started(FIRST), ready(FILE_NAME), jsonl({ id: 1 }, { id: 2 }));

    const records = await all(iterator(group, "iterBulkCollectIds")([1, 2]));

    expect(records).toStrictEqual([{ id: 1 }, { id: 2 }]);
    expect(sent(requests)).toStrictEqual([
      `POST /cdapi/v2/data_requests/${path}/ids`,
      `GET /cdapi/v2/data_requests/${FIRST}/files`,
      `GET /cdapi/v2/data_requests/${FIRST}/files/${FILE_NAME}`,
    ]);
    expect(await requests[0]?.json()).toStrictEqual({ ids: [1, 2] });
  });

  test.each(GROUPS)("%s passes onProgress to the wait for each request's files", async (group) => {
    for (const [name, first] of [
      ["iterBulkCollectIds", [1]],
      ["iterBulkCollectEsDsl", QUERY],
    ] as const) {
      stubAnswers(
        started(FIRST),
        Response.json({ message: "still being prepared" }, { status: 202 }),
        ready(FILE_NAME),
        jsonl({ id: 1 }),
      );
      const heard: WaitProgress[] = [];
      const onProgress = (progress: WaitProgress): void => {
        heard.push(progress);
      };

      const records = await all(iterator(group, name)(first, { pollInterval: 1, onProgress }));

      expect(records).toStrictEqual([{ id: 1 }]);
      expect(heard.map(({ requestId, polls }) => [requestId, polls])).toStrictEqual([[FIRST, 1]]);
    }
  });

  test("an error thrown in onProgress ends the wait and comes back with the request's ID", async () => {
    stubAnswers(started(FIRST), Response.json({ message: "still being prepared" }, { status: 202 }));
    const stop = new Error("stop waiting");

    const error = await refusal(
      client().companyMultiSource.iterBulkCollectIds([1], {
        onProgress: () => {
          throw stop;
        },
      }),
    );

    expect(error).toBeInstanceOf(CoresignalError);
    expect(untyped<CoresignalError>(error).requestId).toBe(FIRST);
    expect(untyped<Error>(error).cause).toBe(stop);
  });

  test("a cancel whose reason is a NotFoundError ends a split collect instead of skipping its last request", async () => {
    stubAnswers(
      started(FIRST),
      ready(FILE_NAME),
      jsonl({ id: 1 }),
      started(SECOND),
      Response.json({ message: "still being prepared" }, { status: 202 }),
      Response.json({ detail: "No records found" }, { status: 404 }),
    );
    const controller = new AbortController();
    const ids = Array.from({ length: PER_REQUEST + 1 }, (_, index) => index + 1);
    const records: unknown[] = [];

    const error = await (async () => {
      for await (const record of client().companyMultiSource.iterBulkCollectIds(
        ids,
        {
          onProgress: async () => {
            await client()
              .dataRequests.files(THIRD)
              .catch((thrown: unknown) => controller.abort(thrown));
            await new Promise(() => undefined);
          },
        },
        { signal: controller.signal },
      )) {
        records.push(record);
      }
    })().catch((thrown: unknown) => thrown);

    expect(records).toStrictEqual([{ id: 1 }]);
    expect(error).toBeInstanceOf(NotFoundError);
    expect(error).toBe(controller.signal.reason);
  });

  test.each([
    ["a TimeoutError", (): unknown => new DOMException("The webhook did not answer.", "TimeoutError")],
    [
      "an SDK error with a request ID of its own",
      (): unknown => Object.assign(new CoresignalError("Another request failed."), { requestId: SECOND }),
    ],
  ])("%s from onProgress comes back inside an error with the started request's ID", async (_name, failure) => {
    stubAnswers(started(FIRST), Response.json({ message: "still being prepared" }, { status: 202 }));
    const thrown = failure();

    const error = await refusal(
      client().companyMultiSource.iterBulkCollectIds([1], {
        onProgress: () => {
          throw thrown;
        },
      }),
    );

    expect(error).toBeInstanceOf(CoresignalError);
    expect(untyped<CoresignalError>(error).requestId).toBe(FIRST);
    expect(untyped<Error>(error).cause).toBe(thrown);
    expect(untyped<{ requestId?: unknown }>(thrown).requestId).toBe(
      thrown instanceof CoresignalError ? SECOND : undefined,
    );
  });

  test("the records of every file come in order", async () => {
    stubAnswers(started(FIRST), ready(FILE_NAME, OTHER_FILE), jsonl({ id: 1 }), jsonl({ id: 2 }, { id: 3 }));

    const records = await all(client().companyMultiSource.iterBulkCollectIds([1, 2, 3]));

    expect(records).toStrictEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
  });

  test("more than 10,000 IDs are sent as requests one after another", async () => {
    const ids = Array.from({ length: PER_REQUEST + 1 }, (_, index) => index + 1);
    const requests = stubAnswers(
      started(FIRST),
      ready(FILE_NAME),
      jsonl({ id: 1 }),
      started(SECOND),
      ready(FILE_NAME),
      jsonl({ id: PER_REQUEST + 1 }),
    );

    const records = await all(client().jobMultiSource.iterBulkCollectIds(ids));

    expect(records).toStrictEqual([{ id: 1 }, { id: PER_REQUEST + 1 }]);
    expect(sent(requests)[3]).toBe("POST /cdapi/v2/data_requests/job_multi_source/ids");
    expect(await requests[0]?.json()).toStrictEqual({ ids: ids.slice(0, PER_REQUEST) });
    expect(await requests[3]?.json()).toStrictEqual({ ids: [PER_REQUEST + 1] });
  });

  test("leaving the loop early starts no further request", async () => {
    const ids = Array.from({ length: PER_REQUEST + 1 }, (_, index) => index + 1);
    const requests = stubAnswers(started(FIRST), ready(FILE_NAME), jsonl({ id: 1 }, { id: 2 }));

    for await (const record of client().companyMultiSource.iterBulkCollectIds(ids)) {
      expect(record).toStrictEqual({ id: 1 });
      break;
    }

    expect(sent(requests).filter((request) => request.startsWith("POST"))).toHaveLength(1);
  });

  test("an ID given more than once is collected once", async () => {
    const requests = stubAnswers(started(FIRST), ready(FILE_NAME), jsonl({ id: 7 }, { id: 8 }));

    await all(client().employeeMultiSource.iterBulkCollectIds([7, 8, 7, "8"]));

    expect(await requests[0]?.json()).toStrictEqual({ ids: [7, 8] });
  });

  test("no IDs send no request", async () => {
    const requests = stubAnswers();

    expect(await all(client().companyMultiSource.iterBulkCollectIds([]))).toStrictEqual([]);
    expect(requests).toHaveLength(0);
  });

  test.each([
    { ids: ["x"], params: {}, refused: /Every ID must be/ },
    { ids: [1], params: { pollInterval: 0 }, refused: /pollInterval must be/ },
    { ids: [1], params: { maxWait: 0 }, refused: /maxWait must be/ },
  ])("$params with $ids is refused before any request", async ({ ids, params, refused }) => {
    const requests = stubAnswers();

    const error = await refusal(client().companyMultiSource.iterBulkCollectIds(ids, params));

    expect(error).toBeInstanceOf(RangeError);
    expect(untyped<Error>(error).message).toMatch(refused);
    expect(requests).toHaveLength(0);
  });

  test.each(GROUPS)("%s.iterBulkCollectEsDsl sends the query and limit and gives the records", async (group, path) => {
    const requests = stubAnswers(started(FIRST), ready(FILE_NAME), jsonl({ id: 1 }, { id: 2 }));

    const records = await all(iterator(group, "iterBulkCollectEsDsl")(QUERY, { limit: 2 }));

    expect(records).toStrictEqual([{ id: 1 }, { id: 2 }]);
    expect(sent(requests)[0]).toBe(`POST /cdapi/v2/data_requests/${path}/es_dsl`);
    expect(await requests[0]?.json()).toStrictEqual({ es_dsl_query: { query: QUERY }, limit: 2 });
  });

  test("a wrapped query is refused before any request", async () => {
    const requests = stubAnswers();

    const error = await refusal(client().companyMultiSource.iterBulkCollectEsDsl({ query: QUERY }));

    expect(untyped<Error>(error).message).toMatch(/top-level "query" key/);
    expect(requests).toHaveLength(0);
  });

  test("a later request that fails throws after the records before it", async () => {
    const ids = Array.from({ length: PER_REQUEST + 1 }, (_, index) => index + 1);
    stubAnswers(
      started(FIRST),
      ready(FILE_NAME),
      jsonl({ id: 1 }),
      Response.json({ detail: "Insufficient credits" }, { status: 402 }),
    );
    const records: unknown[] = [];

    const error = await refusal(
      (async function* collect() {
        for await (const record of client().companyMultiSource.iterBulkCollectIds(ids)) {
          records.push(record);
          yield record;
        }
      })(),
    );

    expect(error).toBeInstanceOf(PaymentRequiredError);
    expect(records).toStrictEqual([{ id: 1 }]);
  });

  test("a start without a request_id is an error", async () => {
    stubAnswers(Response.json({}, { status: 201 }));

    const error = await refusal(client().companyMultiSource.iterBulkCollectIds([1]));

    expect(error).toBeInstanceOf(CoresignalError);
    expect(untyped<Error>(error).message).toMatch(/request_id/);
  });

  test("a damaged file is a CoresignalError that names the request, not a hang", async () => {
    stubAnswers(started(FIRST), ready(FILE_NAME), new Response("not gzip"));

    const error = await refusal(client().companyMultiSource.iterBulkCollectIds([1]));

    expect(error).toBeInstanceOf(CoresignalError);
    expect(untyped<CoresignalError>(error).requestId).toBe(FIRST);
    expect(untyped<Error>(error).message).toContain(FIRST);
    expect(untyped<Error>(error).cause).toBeInstanceOf(Error);
  });

  test("the temporary files are gone after the loop, also when it ends early", async () => {
    const folder = await mkdtemp(join(tmpdir(), "bulk-records-test-"));
    vi.stubEnv("TMPDIR", folder);
    try {
      stubAnswers(started(FIRST), ready(FILE_NAME), jsonl({ id: 1 }, { id: 2 }));

      for await (const record of client().companyMultiSource.iterBulkCollectIds([1, 2])) {
        expect(record).toStrictEqual({ id: 1 });
        break;
      }

      expect(await readdir(folder)).toStrictEqual([]);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  test("a record with a line separator in its text is one record", async () => {
    stubAnswers(started(FIRST), ready(FILE_NAME), jsonl({ id: 1, description: "a\u2028b\u2029c" }, { id: 2 }));

    const records = await all(client().jobMultiSource.iterBulkCollectIds([1, 2]));

    expect(records).toStrictEqual([{ id: 1, description: "a\u2028b\u2029c" }, { id: 2 }]);
  });

  test("records split across many chunks come out whole", async () => {
    const description = "x".repeat(200_000);
    stubAnswers(started(FIRST), ready(FILE_NAME), jsonl({ id: 1, description }, { id: 2, description }));

    const records = await all(client().jobMultiSource.iterBulkCollectIds([1, 2]));

    expect(records).toStrictEqual([
      { id: 1, description },
      { id: 2, description },
    ]);
  });

  test("a start whose body is not an object is an error", async () => {
    stubAnswers(Response.json(null, { status: 201 }));

    const error = await refusal(client().companyMultiSource.iterBulkCollectIds([1]));

    expect(error).toBeInstanceOf(CoresignalError);
    expect(untyped<Error>(error).message).toMatch(/request_id/);
  });

  test("each file is deleted once its records are read", async () => {
    const folder = await mkdtemp(join(tmpdir(), "bulk-records-test-"));
    vi.stubEnv("TMPDIR", folder);
    try {
      stubAnswers(started(FIRST), ready(FILE_NAME, OTHER_FILE), jsonl({ id: 1 }), jsonl({ id: 2 }));
      const kept: number[] = [];

      for await (const record of client().companyMultiSource.iterBulkCollectIds([1, 2])) {
        const [download] = await readdir(folder);
        kept.push((await readdir(join(folder, download ?? ""))).length);
        expect(record).toHaveProperty("id");
      }

      expect(kept).toStrictEqual([1, 1]);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});

describe("a 404 in a Bulk Collect in one call", () => {
  const nothing = (): Response => Response.json({ detail: "No records found" }, { status: 404 });
  const missingFile = (): Response => Response.json({ detail: "Not found" }, { status: 404 });

  test.each(
    GROUPS.flatMap(([group]) => [
      [group, "iterBulkCollectIds", [1]] as const,
      [group, "iterBulkCollectEsDsl", QUERY] as const,
    ]),
  )(
    "%s.%s throws NoRecordsError, with every fact of the 404, when the request matched no records",
    async (group, name, first) => {
      stubAnswers(started(FIRST), nothing());

      const error = await refusal(iterator(group, name)(first));

      expect(error).toBeInstanceOf(NoRecordsError);
      expect(error).toBeInstanceOf(NotFoundError);
      const { statusCode, message, body, headers, attempts, retryAfter, hint, requestId } =
        untyped<NoRecordsError>(error);
      expect({
        statusCode,
        message,
        body,
        contentType: headers["content-type"],
        attempts,
        retryAfter,
        hint,
      }).toStrictEqual({
        statusCode: 404,
        message: "No records found",
        body: { detail: "No records found" },
        contentType: "application/json",
        attempts: 1,
        retryAfter: null,
        hint: null,
      });
      expect(requestId).toBeUndefined();
      expect(untyped<Error>(error).cause).toBeInstanceOf(NotFoundError);
      expect(untyped<Error>(error).cause).not.toBeInstanceOf(NoRecordsError);
    },
  );

  test("NoRecordsError keeps every fact of the 404 it replaces", () => {
    const error = new NotFoundError("No records found", {
      statusCode: 404,
      body: { detail: "No records found" },
      headers: { "content-type": "application/json" },
      attempts: 2,
      retryAfter: null,
      hint: null,
    });
    Object.assign(error, { addedLater: "kept" });

    const found = noRecords(error);

    expect(found).toBeInstanceOf(NoRecordsError);
    expect(found.message).toBe(error.message);
    expect({ ...found }).toStrictEqual({ ...error });
  });

  test("split requests that all matched no records throw NoRecordsError", async () => {
    const ids = Array.from({ length: PER_REQUEST + 1 }, (_, index) => index + 1);
    stubAnswers(started(FIRST), nothing(), started(SECOND), nothing());

    const error = await refusal(client().companyMultiSource.iterBulkCollectIds(ids));

    expect(error).toBeInstanceOf(NoRecordsError);
    expect(untyped<NoRecordsError>(error).message).toBe("No records found");
    expect(untyped<NoRecordsError>(error).requestId).toBeUndefined();
  });

  test("a split request that matched no records is skipped", async () => {
    const ids = Array.from({ length: 2 * PER_REQUEST + 1 }, (_, index) => index + 1);
    stubAnswers(
      started(FIRST),
      ready(FILE_NAME),
      jsonl({ id: 1 }),
      started(SECOND),
      nothing(),
      started(THIRD),
      ready(FILE_NAME),
      jsonl({ id: 2 * PER_REQUEST + 1 }),
    );

    const records = await all(client().companyMultiSource.iterBulkCollectIds(ids));

    expect(records).toStrictEqual([{ id: 1 }, { id: 2 * PER_REQUEST + 1 }]);
  });

  test("a 404 on the first file is a plain NotFoundError that carries the request ID", async () => {
    stubAnswers(started(FIRST), ready(FILE_NAME), missingFile());

    const error = await refusal(client().companyMultiSource.iterBulkCollectIds([1]));

    expect(error).toBeInstanceOf(NotFoundError);
    expect(error).not.toBeInstanceOf(NoRecordsError);
    expect(untyped<CoresignalError>(error).requestId).toBe(FIRST);
  });

  test("a 404 on a later file is a plain NotFoundError after the records before it", async () => {
    stubAnswers(started(FIRST), ready(FILE_NAME, OTHER_FILE), jsonl({ id: 1 }), missingFile());
    const records: unknown[] = [];

    const error = await refusal(
      (async function* collect() {
        for await (const record of client().companyMultiSource.iterBulkCollectEsDsl(QUERY)) {
          records.push(record);
          yield record;
        }
      })(),
    );

    expect(error).toBeInstanceOf(NotFoundError);
    expect(error).not.toBeInstanceOf(NoRecordsError);
    expect(untyped<CoresignalError>(error).requestId).toBe(FIRST);
    expect(records).toStrictEqual([{ id: 1 }]);
  });

  test("a 404 on a file of a later split request is not skipped", async () => {
    const ids = Array.from({ length: PER_REQUEST + 1 }, (_, index) => index + 1);
    stubAnswers(started(FIRST), ready(FILE_NAME), jsonl({ id: 1 }), started(SECOND), ready(FILE_NAME), missingFile());
    const records: unknown[] = [];

    const error = await refusal(
      (async function* collect() {
        for await (const record of client().companyMultiSource.iterBulkCollectIds(ids)) {
          records.push(record);
          yield record;
        }
      })(),
    );

    expect(error).toBeInstanceOf(NotFoundError);
    expect(error).not.toBeInstanceOf(NoRecordsError);
    expect(untyped<CoresignalError>(error).requestId).toBe(SECOND);
    expect(records).toStrictEqual([{ id: 1 }]);
  });

  test.each([
    ["one request", 1],
    ["split requests", PER_REQUEST + 1],
  ])("a NotFoundError from onProgress ends the collect of %s instead of skipping the request", async (_name, count) => {
    const requests = stubAnswers(
      started(FIRST),
      Response.json({ message: "still being prepared" }, { status: 202 }),
      nothing(),
    );
    const ids = Array.from({ length: count }, (_, index) => index + 1);

    const error = await refusal(
      client().companyMultiSource.iterBulkCollectIds(ids, {
        onProgress: async () => {
          await client().dataRequests.files(SECOND);
        },
      }),
    );

    expect(error).toBeInstanceOf(CoresignalError);
    expect(error).not.toBeInstanceOf(NotFoundError);
    expect(untyped<CoresignalError>(error).requestId).toBe(FIRST);
    expect(untyped<Error>(error).cause).toBeInstanceOf(NotFoundError);
    expect(untyped<Error>(error).cause).not.toBeInstanceOf(NoRecordsError);
    expect(sent(requests)).toStrictEqual([
      "POST /cdapi/v2/data_requests/company_multi_source/ids",
      `GET /cdapi/v2/data_requests/${FIRST}/files`,
      `GET /cdapi/v2/data_requests/${SECOND}/files`,
    ]);
  });
});
