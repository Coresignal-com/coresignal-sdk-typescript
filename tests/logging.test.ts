import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, expectTypeOf, test, vi } from "vitest";
import { Coresignal, type LogFields, type Logger, TransportError } from "../src/index";
import { connectionRefused, stubAnswers } from "./helpers";

const clock = vi.hoisted(() => ({ readings: [] as number[], sleeps: [] as number[] }));

vi.mock("../src/timing", () => ({
  sleep: (milliseconds: number): Promise<void> => {
    clock.sleeps.push(milliseconds);
    return Promise.resolve();
  },
  monotonic: (): number => (clock.readings.length > 1 ? (clock.readings.shift() ?? 0) : (clock.readings[0] ?? 0)),
}));

const BASE_URL = "https://api.example.com";
const COLLECT_PATH = "/cdapi/v2/company_multi_source/collect/1";
const DATA_REQUEST_ID = "0e8f3a52-3b8f-4d2c-9a51-6f0c2d7e4b19";
const FILES_PATH = `/cdapi/v2/data_requests/${DATA_REQUEST_ID}/files/part-1.json.gz`;
const API_KEY = "test-key-7f3a9c";

interface Line {
  readonly message: string;
  readonly fields: LogFields;
}

function recording(): { readonly logger: Logger; readonly lines: Line[] } {
  const lines: Line[] = [];
  return {
    lines,
    logger: {
      debug: (message, fields) => {
        lines.push({ message, fields });
      },
    },
  };
}

function clientWith(logger?: Logger): Coresignal {
  return new Coresignal({ apiKey: API_KEY, baseUrl: BASE_URL, logger });
}

afterEach(() => {
  clock.readings = [];
  clock.sleeps.length = 0;
});

describe("debug log", () => {
  test("the console is a logger", () => {
    expectTypeOf(console).toExtend<Logger>();
  });

  test("a client without a logger still sends requests", async () => {
    stubAnswers(Response.json({ id: 1 }));

    const response = await clientWith().companyMultiSource.collect(1);

    expect(response.data).toStrictEqual({ id: 1 });
  });

  test("an attempt is one line with its facts", async () => {
    clock.readings = [100, 350];
    stubAnswers(Response.json({ id: 1 }));
    const { logger, lines } = recording();

    await clientWith(logger).companyMultiSource.collect(1);

    expect(lines).toStrictEqual([
      {
        message: `GET ${COLLECT_PATH}: 200 in 250 ms, attempt 1`,
        fields: {
          method: "GET",
          path: COLLECT_PATH,
          attempt: 1,
          statusCode: 200,
          duration: 250,
          retryIn: null,
          error: null,
          correlationId: null,
        },
      },
    ]);
  });

  test("an attempt names the correlation ID of its answer", async () => {
    stubAnswers(Response.json({ id: 1 }, { headers: { "x-correlation-id": "correlation-1" } }));
    const { logger, lines } = recording();

    await clientWith(logger).companyMultiSource.collect(1);

    expect(lines.map(({ message }) => message)).toStrictEqual([
      `GET ${COLLECT_PATH}: 200 in 0 ms, attempt 1, correlation ID correlation-1`,
    ]);
    expect(lines.map(({ fields }) => fields.correlationId)).toStrictEqual(["correlation-1"]);
  });

  test("each attempt logs the correlation ID of its own answer, or none", async () => {
    stubAnswers(
      new Response(null, { status: 429, headers: { "Retry-After": "2", "x-correlation-id": "correlation-1" } }),
      new Response(null, { status: 429, headers: { "Retry-After": "2" } }),
      Response.json({ id: 1 }, { headers: { "x-correlation-id": "correlation-3" } }),
    );
    const { logger, lines } = recording();

    await clientWith(logger).companyMultiSource.collect(1);

    expect(lines.map(({ message }) => message)).toStrictEqual([
      `GET ${COLLECT_PATH}: 429 in 0 ms, attempt 1, correlation ID correlation-1, retrying in 2000 ms`,
      `GET ${COLLECT_PATH}: 429 in 0 ms, attempt 2, retrying in 2000 ms`,
      `GET ${COLLECT_PATH}: 200 in 0 ms, attempt 3, correlation ID correlation-3`,
    ]);
    expect(lines.map(({ fields }) => fields.correlationId)).toStrictEqual(["correlation-1", null, "correlation-3"]);
  });

  test("a retried attempt names the wait", async () => {
    stubAnswers(new Response(null, { status: 429, headers: { "Retry-After": "2" } }), Response.json({ id: 1 }));
    const { logger, lines } = recording();

    await clientWith(logger).companyMultiSource.collect(1);

    expect(lines.map(({ message }) => message)).toStrictEqual([
      `GET ${COLLECT_PATH}: 429 in 0 ms, attempt 1, retrying in 2000 ms`,
      `GET ${COLLECT_PATH}: 200 in 0 ms, attempt 2`,
    ]);
    expect(lines.map(({ fields }) => fields.retryIn)).toStrictEqual([2000, null]);
  });

  test("a failure without a response carries its text", async () => {
    stubAnswers(connectionRefused(), new TypeError("fetch failed", { cause: new Error("other side closed") }));
    const { logger, lines } = recording();

    const error = await clientWith(logger)
      .companyMultiSource.collect(1)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(TransportError);
    expect(lines.map(({ fields }) => [fields.statusCode, fields.retryIn, fields.correlationId])).toStrictEqual([
      [null, 500, null],
      [null, null, null],
    ]);
    expect(lines[0]?.message).toMatch(new RegExp(`^GET ${COLLECT_PATH}: .+ in 0 ms, attempt 1, retrying in 500 ms$`));
    expect(lines[1]?.fields.error).toBe((error as TransportError).message);
  });

  test("an error the logger throws does not stop the request", async () => {
    stubAnswers(Response.json({ id: 1 }));
    const logger: Logger = {
      debug: () => {
        throw new Error("The log is full.");
      },
    };

    const response = await clientWith(logger).companyMultiSource.collect(1);

    expect(response.data).toStrictEqual({ id: 1 });
  });

  test("a promise the logger returns that rejects does not stop the request", async () => {
    stubAnswers(Response.json({ id: 1 }));
    const logger: Logger = {
      debug: async () => {
        throw new Error("The log is full.");
      },
    };

    const response = await clientWith(logger).companyMultiSource.collect(1);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(response.data).toStrictEqual({ id: 1 });
  });

  test("a rejected promise from another realm does not stop the request", async () => {
    stubAnswers(Response.json({ id: 1 }));
    const logger = runInNewContext("({ debug: async () => { throw new Error('The log is full.'); } })") as Logger;

    const response = await clientWith(logger).companyMultiSource.collect(1);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(response.data).toStrictEqual({ id: 1 });
  });

  test.each(["example-inc", "https://www.professional-network.com/company/example-inc"])(
    "a collect by %s logs <profile> in its place",
    async (profile) => {
      stubAnswers(Response.json({ id: 1 }));
      const { logger, lines } = recording();

      await clientWith(logger).companyMultiSource.collect(profile);

      expect(lines.map(({ fields }) => fields.path)).toStrictEqual([
        "/cdapi/v2/company_multi_source/collect/<profile>",
      ]);
      expect(lines[0]?.message).not.toContain("example-inc");
    },
  );

  test("a download is logged like any request", async () => {
    stubAnswers(new Response(new Uint8Array([1, 2, 3])));
    const { logger, lines } = recording();

    await clientWith(logger).dataRequests.download(DATA_REQUEST_ID, "part-1.json.gz", new WritableStream<Uint8Array>());

    expect(lines.map(({ fields }) => [fields.method, fields.path, fields.statusCode])).toStrictEqual([
      ["GET", FILES_PATH, 200],
    ]);
  });

  test("a download whose destination fails is logged with its status", async () => {
    stubAnswers(new Response(new Uint8Array([1, 2, 3])));
    const { logger, lines } = recording();
    const full = new WritableStream<Uint8Array>({
      write: () => {
        throw new Error("No space left on device");
      },
    });

    const error = await clientWith(logger)
      .dataRequests.download(DATA_REQUEST_ID, "part-1.json.gz", full)
      .catch((thrown: unknown) => thrown);

    expect(error).toStrictEqual(new Error("No space left on device"));
    expect(lines.map(({ fields }) => [fields.statusCode, fields.error])).toStrictEqual([[200, null]]);
  });

  test("the API key, the query string and the bodies are never logged", async () => {
    stubAnswers(Response.json(["Response body marker"]));
    const { logger, lines } = recording();

    await clientWith(logger).companyMultiSource.searchEsDsl(
      { match: { company_name: "Request body marker" } },
      { items_per_page: 5 },
    );

    const written = JSON.stringify(lines);
    for (const secret of [API_KEY, "items_per_page", "Request body marker", "Response body marker"]) {
      expect(written).not.toContain(secret);
    }
  });
});
