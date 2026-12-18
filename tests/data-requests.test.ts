import { getEventListeners } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  APIStatusError,
  NotFoundError,
  PaymentRequiredError,
  RequestValidationError,
  TransportError,
  type WaitProgress,
} from "../src/index";
import { client, stubAnswers, stubFetch, untyped } from "./helpers";

const clock = vi.hoisted(() => ({ now: 0, sleeps: [] as number[] }));

vi.mock("../src/timing", () => ({
  sleep: (milliseconds: number): Promise<void> => {
    clock.sleeps.push(milliseconds);
    clock.now += milliseconds;
    return Promise.resolve();
  },
  monotonic: (): number => clock.now,
}));

const API = "https://api.example.com/cdapi/v2/data_requests";
const REQUEST_ID = "433869ec-0a98-4dcd-9b13-db4df58260f5";
const FILES_URL = `${API}/${REQUEST_ID}/files`;
const FILE_NAME = "json/part-1234-example.json.gz";
const FILE_URL = `${FILES_URL}/${FILE_NAME}`;
const CONTENT = new Uint8Array([0x1f, 0x8b, ...new TextEncoder().encode(" made-up gzip bytes")]);
const QUERY = { match: { company_name: "Example" } };
const WEBHOOK = "https://hooks.example.com/coresignal";
const READY = { data_request_files: [FILE_NAME] };
const PREPARING = { message: "still being prepared" };
const DATASETS = [
  ["companyMultiSource", "company_multi_source"],
  ["employeeMultiSource", "employee_multi_source"],
  ["jobMultiSource", "job_multi_source"],
] as const;
const NOT_READY_AFTER = `The files of data request ${REQUEST_ID} were not ready after 25000 milliseconds.`;

const folders: string[] = [];

function folder(): string {
  const path = mkdtempSync(join(tmpdir(), "coresignal-"));
  folders.push(path);
  return path;
}

function created(): Response {
  return Response.json({ request_id: REQUEST_ID }, { status: 201 });
}

function refused(status: number): Response {
  return Response.json({ detail: "The request was refused." }, { status });
}

function brokenFile(): Response {
  let pulls = 0;
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        if (pulls === 1) {
          controller.enqueue(new TextEncoder().encode("half of the file"));
        } else {
          controller.error(new TypeError("terminated", { cause: new Error("other side closed") }));
        }
      },
    }),
  );
}

function collecting(chunks: Uint8Array[]): WritableStream<Uint8Array> {
  return new WritableStream<Uint8Array>({
    write(chunk) {
      chunks.push(chunk);
    },
  });
}

function joined(chunks: readonly Uint8Array[]): Uint8Array {
  return new Uint8Array(chunks.flatMap((chunk) => [...chunk]));
}

beforeEach(() => {
  clock.now = 0;
  clock.sleeps.length = 0;
});

afterEach(() => {
  for (const path of folders.splice(0)) {
    rmSync(path, { recursive: true, force: true });
  }
});

describe("starting a Bulk Collect request", () => {
  test.each(DATASETS)("%s sends the IDs without a webhook when none is given", async (dataset, path) => {
    const requests = stubAnswers(created());

    const response = await client()[dataset].bulkCollectIds([12345, 12346]);

    expect(requests[0]?.method).toBe("POST");
    expect(requests[0]?.url).toBe(`${API}/${path}/ids`);
    expect(await requests[0]?.json()).toStrictEqual({ ids: [12345, 12346] });
    expect(response.statusCode).toBe(201);
    expect(response.data).toStrictEqual({ request_id: REQUEST_ID });
  });

  test.each(DATASETS)("%s sends the webhook URL", async (dataset) => {
    const requests = stubAnswers(created());

    await client()[dataset].bulkCollectIds([12345], { webhook_url: WEBHOOK });

    expect(await requests[0]?.json()).toStrictEqual({ ids: [12345], webhook_url: WEBHOOK });
  });

  test("IDs come from any iterable, and strings of digits are sent as numbers", async () => {
    const requests = stubAnswers(created());

    await client().companyMultiSource.bulkCollectIds(new Set([" 0042 ", 7]));

    expect(await requests[0]?.json()).toStrictEqual({ ids: [42, 7] });
  });

  test.each<[unknown, string]>([
    [0, "0"],
    [-1, "-1"],
    [1.5, "1.5"],
    ["", '""'],
    ["4.2", '"4.2"'],
    ["backend-engineer", '"backend-engineer"'],
    ["90071992547409931", '"90071992547409931"'],
  ])("the ID %j is refused, by name, before any request", async (id, shown) => {
    const requests = stubAnswers();

    await expect(client().companyMultiSource.bulkCollectIds(untyped<number[]>([1, id]))).rejects.toThrow(
      new RangeError(
        `Every ID must be a positive whole number of at most 9007199254740991, or a string of its digits; ${shown} is not.`,
      ),
    );
    expect(requests).toHaveLength(0);
  });

  test.each<[string, unknown]>([
    ["one string", "12345"],
    ["a Map", new Map([[1, 1]])],
    ["a plain object", { ids: [1] }],
    ["an array with an undefined ID", [1, undefined]],
  ])("IDs given as %s are refused before any request", async (_label, ids) => {
    const requests = stubAnswers();

    await expect(client().companyMultiSource.bulkCollectIds(untyped<number[]>(ids))).rejects.toBeInstanceOf(TypeError);
    expect(requests).toHaveLength(0);
  });

  test.each(DATASETS)("%s wraps the query as the search does", async (dataset, path) => {
    const requests = stubAnswers(created());

    await client()[dataset].bulkCollectEsDsl(QUERY);

    expect(requests[0]?.url).toBe(`${API}/${path}/es_dsl`);
    expect(await requests[0]?.json()).toStrictEqual({ es_dsl_query: { query: QUERY } });
  });

  test.each(DATASETS)("%s sends the limit and the webhook URL", async (dataset) => {
    const requests = stubAnswers(created());

    await client()[dataset].bulkCollectEsDsl(QUERY, { limit: 500, webhook_url: WEBHOOK });

    expect(await requests[0]?.json()).toStrictEqual({
      es_dsl_query: { query: QUERY },
      limit: 500,
      webhook_url: WEBHOOK,
    });
  });

  test("not enough credits throws a payment required error", async () => {
    stubAnswers(refused(402));

    await expect(client().companyMultiSource.bulkCollectIds([12345])).rejects.toBeInstanceOf(PaymentRequiredError);
  });

  test("a request short of credits hints to collect fewer records", async () => {
    stubAnswers(refused(402));

    const error = await client()
      .dataRequests.files(REQUEST_ID)
      .catch((thrown: unknown) => thrown);

    expect(error).toHaveProperty(
      "hint",
      "Collect fewer records, with limit or fewer IDs, or discuss your credit needs with your account manager or explore available plans in the self-service platform.",
    );
  });

  test("the same request sent while it is still in progress throws a 409 error", async () => {
    stubAnswers(refused(409));

    const error = await client()
      .companyMultiSource.bulkCollectEsDsl(QUERY)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(APIStatusError);
    expect(error).toMatchObject({ statusCode: 409 });
  });
});

describe("checking a request's files", () => {
  test("ready data lists the file names", async () => {
    const requests = stubAnswers(Response.json(READY));

    const response = await client().dataRequests.files(REQUEST_ID);

    expect(response.data).toStrictEqual(READY);
    expect(response.statusCode).toBe(200);
    expect(requests[0]?.method).toBe("GET");
    expect(requests[0]?.url).toBe(FILES_URL);
  });

  test("data being prepared answers 202 without file names", async () => {
    stubAnswers(Response.json(PREPARING, { status: 202 }));

    const response = await client().dataRequests.files(REQUEST_ID);

    expect(response.statusCode).toBe(202);
    expect(response.data).toStrictEqual(PREPARING);
  });

  test.each([
    ` ${REQUEST_ID.toUpperCase()} `,
    `{${REQUEST_ID}}`,
    `urn:uuid:${REQUEST_ID}`,
    REQUEST_ID.replaceAll("-", ""),
  ])("the request ID %j is sent in its usual form", async (requestId) => {
    const requests = stubAnswers(Response.json(READY));

    await client().dataRequests.files(requestId);

    expect(requests[0]?.url).toBe(FILES_URL);
  });

  test.each(["", "..", "../company_multi_source", "433869ec", `${REQUEST_ID}0`])(
    "%j is refused as a request ID before any request",
    async (requestId) => {
      const requests = stubAnswers();

      await expect(client().dataRequests.files(requestId)).rejects.toThrow(
        new RangeError("requestId must be the request ID a bulk collect function returned."),
      );
      expect(requests).toHaveLength(0);
    },
  );

  test.each([
    [402, PaymentRequiredError],
    [404, NotFoundError],
    [422, RequestValidationError],
  ])("a %i throws its typed error", async (status, ErrorClass) => {
    stubAnswers(refused(status));

    await expect(client().dataRequests.files(REQUEST_ID)).rejects.toBeInstanceOf(ErrorClass);
  });
});

describe("waiting for the files", () => {
  test("ready data gives the names without waiting", async () => {
    stubAnswers(Response.json(READY));

    expect(await client().dataRequests.waitForFiles(REQUEST_ID)).toStrictEqual([FILE_NAME]);
    expect(clock.sleeps).toStrictEqual([]);
  });

  test("it checks every 10 seconds until the files are listed", async () => {
    const requests = stubAnswers(
      Response.json(PREPARING, { status: 202 }),
      Response.json(PREPARING, { status: 202 }),
      Response.json(READY),
    );

    expect(await client().dataRequests.waitForFiles(REQUEST_ID)).toStrictEqual([FILE_NAME]);
    expect(clock.sleeps).toStrictEqual([10_000, 10_000]);
    expect(requests).toHaveLength(3);
  });

  test("an empty list of files counts as not ready", async () => {
    stubAnswers(Response.json({ data_request_files: [] }), Response.json(READY));

    expect(await client().dataRequests.waitForFiles(REQUEST_ID)).toStrictEqual([FILE_NAME]);
    expect(clock.sleeps).toStrictEqual([10_000]);
  });

  test("it gives up after maxWait with a TimeoutError", async () => {
    const requests = stubFetch(() => Response.json(PREPARING, { status: 202 }));

    const error = await client()
      .dataRequests.waitForFiles(REQUEST_ID, { maxWait: 25_000 })
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(DOMException);
    expect(error).toMatchObject({ name: "TimeoutError", message: NOT_READY_AFTER });
    expect(clock.sleeps).toStrictEqual([10_000, 10_000, 5_000]);
    expect(requests).toHaveLength(4);
  });

  test("an error from files is thrown at once", async () => {
    stubAnswers(refused(402));

    await expect(client().dataRequests.waitForFiles(REQUEST_ID)).rejects.toBeInstanceOf(PaymentRequiredError);
    expect(clock.sleeps).toStrictEqual([]);
  });

  test("onProgress hears of each check that finds no files", async () => {
    stubAnswers(
      Response.json(PREPARING, { status: 202 }),
      Response.json(PREPARING, { status: 202 }),
      Response.json(READY),
    );
    const heard: WaitProgress[] = [];

    const names = await client().dataRequests.waitForFiles(REQUEST_ID, {
      onProgress: (progress) => heard.push(progress),
    });

    expect(names).toStrictEqual([FILE_NAME]);
    expect(heard).toStrictEqual([
      { requestId: REQUEST_ID, polls: 1, waited: 0 },
      { requestId: REQUEST_ID, polls: 2, waited: 10_000 },
    ]);
  });

  test("onProgress may return any value, which is ignored", async () => {
    stubAnswers(Response.json(PREPARING, { status: 202 }), Response.json(READY));

    const names = await client().dataRequests.waitForFiles(REQUEST_ID, {
      onProgress: async ({ polls }) => polls,
    });

    expect(names).toStrictEqual([FILE_NAME]);
  });

  test("onProgress leaves no listener on a long-lived signal", async () => {
    stubAnswers(
      Response.json(PREPARING, { status: 202 }),
      Response.json(PREPARING, { status: 202 }),
      Response.json(READY),
    );
    const controller = new AbortController();

    await client().dataRequests.waitForFiles(
      REQUEST_ID,
      { onProgress: () => undefined },
      { signal: controller.signal },
    );

    expect(getEventListeners(controller.signal, "abort")).toHaveLength(0);
  });

  test("onProgress is not called when the files are ready at once", async () => {
    stubAnswers(Response.json(READY));
    const onProgress = vi.fn();

    await client().dataRequests.waitForFiles(REQUEST_ID, { onProgress });

    expect(onProgress).not.toHaveBeenCalled();
  });

  test("onProgress hears of the last check before the TimeoutError", async () => {
    stubFetch(() => Response.json(PREPARING, { status: 202 }));
    const heard: WaitProgress[] = [];

    const error = await client()
      .dataRequests.waitForFiles(REQUEST_ID, {
        maxWait: 15_000,
        onProgress: (progress) => {
          heard.push(progress);
        },
      })
      .catch((thrown: unknown) => thrown);

    expect(error).toMatchObject({ name: "TimeoutError" });
    expect(heard.map(({ polls, waited }) => [polls, waited])).toStrictEqual([
      [1, 0],
      [2, 10_000],
      [3, 15_000],
    ]);
  });

  test("onProgress gets the request ID without surrounding spaces", async () => {
    stubAnswers(Response.json(PREPARING, { status: 202 }), Response.json(READY));
    const heard: WaitProgress[] = [];

    await client().dataRequests.waitForFiles(` ${REQUEST_ID}\n`, {
      onProgress: (progress) => {
        heard.push(progress);
      },
    });

    expect(heard.map(({ requestId }) => requestId)).toStrictEqual([REQUEST_ID]);
  });

  test("aborting the signal while an async onProgress is pending ends the wait at once", async () => {
    stubFetch(() => Response.json(PREPARING, { status: 202 }));
    const controller = new AbortController();
    const reason = new Error("stopped by the caller");

    const error = await client()
      .dataRequests.waitForFiles(
        REQUEST_ID,
        {
          onProgress: () => {
            setImmediate(() => controller.abort(reason));
            return new Promise<void>(() => undefined);
          },
        },
        { signal: controller.signal },
      )
      .catch((thrown: unknown) => thrown);

    expect(error).toBe(reason);
  });

  test("an error thrown in onProgress ends the wait and is thrown", async () => {
    const requests = stubFetch(() => Response.json(PREPARING, { status: 202 }));
    const stop = new Error("stop waiting");

    const error = await client()
      .dataRequests.waitForFiles(REQUEST_ID, {
        onProgress: () => {
          throw stop;
        },
      })
      .catch((thrown: unknown) => thrown);

    expect(error).toBe(stop);
    expect(requests).toHaveLength(1);
    expect(clock.sleeps).toStrictEqual([]);
  });

  test("an async onProgress is awaited before the next check, and its rejection ends the wait", async () => {
    const requests = stubFetch(() => Response.json(PREPARING, { status: 202 }));
    const stop = new Error("stop waiting");
    const finished: number[] = [];

    const error = await client()
      .dataRequests.waitForFiles(REQUEST_ID, {
        onProgress: async ({ polls }) => {
          await new Promise((resolve) => setImmediate(resolve));
          finished.push(polls);
          if (polls === 2) {
            throw stop;
          }
        },
      })
      .catch((thrown: unknown) => thrown);

    expect(error).toBe(stop);
    expect(finished).toStrictEqual([1, 2]);
    expect(requests).toHaveLength(2);
    expect(clock.sleeps).toStrictEqual([10_000]);
  });

  test.each<[Readonly<Record<string, number>>, string]>([
    [{ pollInterval: 0 }, "pollInterval must be greater than 0 and at most 2147483647 milliseconds."],
    [{ pollInterval: -1 }, "pollInterval must be greater than 0 and at most 2147483647 milliseconds."],
    [{ pollInterval: 2_147_483_648 }, "pollInterval must be greater than 0 and at most 2147483647 milliseconds."],
    [{ maxWait: 0 }, "maxWait must be greater than 0 milliseconds."],
    [{ maxWait: Number.NaN }, "maxWait must be greater than 0 milliseconds."],
  ])("%j is refused before any request", async (params, message) => {
    const requests = stubAnswers();

    await expect(client().dataRequests.waitForFiles(REQUEST_ID, params)).rejects.toThrow(new RangeError(message));
    expect(requests).toHaveLength(0);
  });

  test("a maxWait of Infinity waits as long as it takes", async () => {
    stubAnswers(Response.json(PREPARING, { status: 202 }), Response.json(READY));

    expect(await client().dataRequests.waitForFiles(REQUEST_ID, { maxWait: Number.POSITIVE_INFINITY })).toStrictEqual([
      FILE_NAME,
    ]);
    expect(clock.sleeps).toStrictEqual([10_000]);
  });
});

describe("downloading a file", () => {
  test("the file is saved as the API sent it, with no part file left", async () => {
    const directory = folder();
    const path = join(directory, "file.json.gz");
    const requests = stubAnswers(new Response(CONTENT));

    await client().dataRequests.download(REQUEST_ID, FILE_NAME, path);

    expect(new Uint8Array(readFileSync(path))).toStrictEqual(CONTENT);
    expect(readdirSync(directory)).toStrictEqual(["file.json.gz"]);
    expect(requests[0]?.method).toBe("GET");
    expect(requests[0]?.url).toBe(FILE_URL);
  });

  test("a file: URL works as the path, and a file already there is replaced", async () => {
    const path = join(folder(), "file.json.gz");
    writeFileSync(path, "an older file");
    stubAnswers(new Response(CONTENT));

    await client().dataRequests.download(REQUEST_ID, FILE_NAME, pathToFileURL(path));

    expect(new Uint8Array(readFileSync(path))).toStrictEqual(CONTENT);
  });

  test("a file that arrives in several parts is saved in order", async () => {
    const path = join(folder(), "file.json.gz");
    const parts = ["first part, ", "second part, ", "last part"];
    stubAnswers(
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            const part = parts.shift();
            if (part === undefined) {
              controller.close();
            } else {
              controller.enqueue(new TextEncoder().encode(part));
            }
          },
        }),
      ),
    );

    await client().dataRequests.download(REQUEST_ID, FILE_NAME, path);

    expect(readFileSync(path, "utf8")).toBe("first part, second part, last part");
  });

  test("the file is written to a part file of its own while it arrives", async () => {
    const directory = folder();
    const parts = ["first half, ", "second half"];
    let seen: string[] = [];
    stubAnswers(
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            const part = parts.shift();
            if (part === undefined) {
              controller.close();
              return;
            }
            if (part === "second half") {
              seen = readdirSync(directory);
            }
            controller.enqueue(new TextEncoder().encode(part));
          },
        }),
      ),
    );

    await client().dataRequests.download(REQUEST_ID, FILE_NAME, join(directory, "file.json.gz"));

    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatch(/^file\.json\.gz\.[0-9a-f]{32}\.part$/);
    expect(readdirSync(directory)).toStrictEqual(["file.json.gz"]);
  });

  test("a download that fails does not touch another download to the same path", async () => {
    const path = join(folder(), "file.json.gz");
    const parts = ["first half, ", "second half"];
    let second: unknown;
    stubAnswers(
      new Response(
        new ReadableStream<Uint8Array>({
          async pull(controller) {
            const part = parts.shift();
            if (part === undefined) {
              controller.close();
              return;
            }
            if (part === "second half") {
              second = await client()
                .dataRequests.download(REQUEST_ID, FILE_NAME, path)
                .catch((error: unknown) => error);
            }
            controller.enqueue(new TextEncoder().encode(part));
          },
        }),
      ),
      brokenFile(),
    );

    await client().dataRequests.download(REQUEST_ID, FILE_NAME, path);

    expect(second).toBeInstanceOf(TransportError);
    expect(readFileSync(path, "utf8")).toBe("first half, second half");
    expect(readdirSync(dirname(path))).toStrictEqual(["file.json.gz"]);
  });

  test("a successful download leaves alone a part file it did not create", async () => {
    const path = join(folder(), "file.json.gz");
    writeFileSync(`${path}.part`, "someone else's part file");
    stubAnswers(new Response(CONTENT));

    await client().dataRequests.download(REQUEST_ID, FILE_NAME, path);

    expect(new Uint8Array(readFileSync(path))).toStrictEqual(CONTENT);
    expect(readFileSync(`${path}.part`, "utf8")).toBe("someone else's part file");
  });

  test("a file: URL from another JavaScript context works as the path", async () => {
    const path = join(folder(), "file.json.gz");
    stubAnswers(new Response(CONTENT));
    const url = { href: pathToFileURL(path).href, protocol: "file:" };

    await client().dataRequests.download(REQUEST_ID, FILE_NAME, untyped<URL>(url));

    expect(new Uint8Array(readFileSync(path))).toStrictEqual(CONTENT);
  });

  test("a WritableStream gets the file and stays open", async () => {
    stubAnswers(new Response(CONTENT));
    const chunks: Uint8Array[] = [];
    const destination = collecting(chunks);

    await client().dataRequests.download(REQUEST_ID, FILE_NAME, destination);

    expect(joined(chunks)).toStrictEqual(CONTENT);
    expect(destination.locked).toBe(false);
    const writer = destination.getWriter();
    await writer.write(new Uint8Array([1]));
    await writer.close();
    expect(chunks).toHaveLength(2);
  });

  test("a connection lost mid-file throws a TransportError and saves nothing", async () => {
    const directory = folder();
    stubAnswers(brokenFile());

    await expect(
      client().dataRequests.download(REQUEST_ID, FILE_NAME, join(directory, "file.json.gz")),
    ).rejects.toBeInstanceOf(TransportError);
    expect(readdirSync(directory)).toStrictEqual([]);
  });

  test("a failed download leaves a file already at the path as it was", async () => {
    const path = join(folder(), "file.json.gz");
    writeFileSync(path, "an older file");
    stubAnswers(brokenFile());

    await expect(client().dataRequests.download(REQUEST_ID, FILE_NAME, path)).rejects.toBeInstanceOf(TransportError);
    expect(readFileSync(path, "utf8")).toBe("an older file");
  });

  test("a connection lost mid-file leaves what arrived in a WritableStream", async () => {
    stubAnswers(brokenFile());
    const chunks: Uint8Array[] = [];

    await expect(client().dataRequests.download(REQUEST_ID, FILE_NAME, collecting(chunks))).rejects.toBeInstanceOf(
      TransportError,
    );
    expect(new TextDecoder().decode(joined(chunks))).toBe("half of the file");
  });

  test("a failed download leaves alone a part file it did not create", async () => {
    const path = join(folder(), "file.json.gz");
    writeFileSync(`${path}.part`, "someone else's part file");
    stubAnswers(refused(404));

    await expect(client().dataRequests.download(REQUEST_ID, FILE_NAME, path)).rejects.toBeInstanceOf(NotFoundError);
    expect(readFileSync(`${path}.part`, "utf8")).toBe("someone else's part file");
  });

  test("a WritableStream that a writer has locked is refused before any request", async () => {
    const requests = stubAnswers();
    const destination = collecting([]);
    destination.getWriter();

    await expect(client().dataRequests.download(REQUEST_ID, FILE_NAME, destination)).rejects.toThrow(
      new TypeError("destination is locked by a writer; release it before the download."),
    );
    expect(requests).toHaveLength(0);
  });

  test("a missing file throws a NotFoundError and saves nothing", async () => {
    const directory = folder();
    stubAnswers(refused(404));

    await expect(
      client().dataRequests.download(REQUEST_ID, FILE_NAME, join(directory, "file.json.gz")),
    ).rejects.toBeInstanceOf(NotFoundError);
    expect(readdirSync(directory)).toStrictEqual([]);
  });

  test("a path whose folder is missing fails and leaves nothing", async () => {
    const directory = folder();
    stubAnswers(new Response(CONTENT));

    await expect(
      client().dataRequests.download(REQUEST_ID, FILE_NAME, join(directory, "missing", "file.json.gz")),
    ).rejects.toMatchObject({ code: "ENOENT" });
    expect(readdirSync(directory)).toStrictEqual([]);
  });

  test("a rename that fails leaves no part file", async () => {
    const directory = folder();
    const path = join(directory, "file.json.gz");
    let pulls = 0;
    stubAnswers(
      new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            pulls += 1;
            if (pulls === 1) {
              controller.enqueue(CONTENT);
            } else {
              mkdirSync(path);
              controller.close();
            }
          },
        }),
      ),
    );

    await expect(client().dataRequests.download(REQUEST_ID, FILE_NAME, path)).rejects.toBeInstanceOf(Error);
    expect(existsSync(`${path}.part`)).toBe(false);
  });

  test("an unavailable API is retried before the download", async () => {
    const path = join(folder(), "file.json.gz");
    const requests = stubAnswers(refused(503), new Response(CONTENT));

    await client().dataRequests.download(REQUEST_ID, FILE_NAME, path);

    expect(new Uint8Array(readFileSync(path))).toStrictEqual(CONTENT);
    expect(requests).toHaveLength(2);
    expect(clock.sleeps).toStrictEqual([500]);
  });

  test("a file that stops arriving is a TransportError, and nothing is saved", async () => {
    const directory = folder();
    stubFetch(
      (request) =>
        new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              controller.enqueue(CONTENT);
              request.signal.addEventListener("abort", () => controller.error(request.signal.reason));
            },
          }),
        ),
    );

    await expect(
      client().dataRequests.download(REQUEST_ID, FILE_NAME, join(directory, "file.json.gz"), { timeout: 50 }),
    ).rejects.toBeInstanceOf(TransportError);
    expect(readdirSync(directory)).toStrictEqual([]);
  });

  test("time spent writing to the destination does not count toward the timeout", async () => {
    const requests = stubAnswers(new Response(CONTENT));
    const chunks: Uint8Array[] = [];
    const slow = new WritableStream<Uint8Array>({
      async write(chunk) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        chunks.push(chunk);
      },
    });

    await client().dataRequests.download(REQUEST_ID, FILE_NAME, slow, { timeout: 50 });

    expect(joined(chunks)).toStrictEqual(CONTENT);
    expect(requests[0]?.signal.aborted).toBe(false);
  });

  test("an error from the destination is thrown as it is", async () => {
    stubAnswers(new Response(CONTENT));
    const failing = new WritableStream<Uint8Array>({
      write() {
        throw new Error("disk full");
      },
    });

    const error = await client()
      .dataRequests.download(REQUEST_ID, FILE_NAME, failing)
      .catch((thrown: unknown) => thrown);

    expect(error).not.toBeInstanceOf(TransportError);
    expect(error).toMatchObject({ message: "disk full" });
  });

  test("the file name keeps its folder and is escaped", async () => {
    const requests = stubAnswers(new Response(CONTENT));

    await client().dataRequests.download(REQUEST_ID, "json/part 1#a.json.gz", join(folder(), "file.json.gz"));

    expect(requests[0]?.url).toBe(`${FILES_URL}/json/part%201%23a.json.gz`);
  });

  test.each(["", "..", "json/../x", "./x", "/json/x", "json//x"])(
    "the file name %j is refused before any request",
    async (fileName) => {
      const requests = stubAnswers();

      await expect(
        client().dataRequests.download(REQUEST_ID, fileName, join(folder(), "file.json.gz")),
      ).rejects.toThrow(
        new RangeError("fileName must be a name from data_request_files, without empty, . or .. path segments."),
      );
      expect(requests).toHaveLength(0);
    },
  );

  test("a folder as the destination is refused before any request", async () => {
    const requests = stubAnswers();

    await expect(client().dataRequests.download(REQUEST_ID, FILE_NAME, folder())).rejects.toThrow(
      new RangeError("destination is a folder; pass the path of the file to save in it."),
    );
    expect(requests).toHaveLength(0);
  });

  test.each<[string, unknown]>([
    ["a number", 42],
    ["null", null],
    ["a web URL", new URL("https://www.example.com/file.json.gz")],
    ["a plain object", {}],
  ])("%s as the destination is refused before any request", async (_label, destination) => {
    const requests = stubAnswers();

    await expect(
      client().dataRequests.download(REQUEST_ID, FILE_NAME, untyped<string>(destination)),
    ).rejects.toBeInstanceOf(TypeError);
    expect(requests).toHaveLength(0);
  });
});
