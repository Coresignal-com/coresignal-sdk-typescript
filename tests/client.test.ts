import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, expectTypeOf, test, vi } from "vitest";
import {
  APIStatusError,
  type ClientOptions,
  Coresignal,
  CoresignalError,
  NotFoundError,
  RateLimitError,
  ServerError,
  TransportError,
  VERSION,
} from "../src/index";

const timing = vi.hoisted(() => ({ sleeps: [] as number[] }));

vi.mock("../src/timing", () => ({
  sleep: (milliseconds: number): Promise<void> => {
    timing.sleeps.push(milliseconds);
    return Promise.resolve();
  },
}));

type Answer = Response | Error | ((request: Request) => Response | Promise<Response>);

const COLLECT_URL = "https://api.example.com/cdapi/v2/company_multi_source/collect/1";

function json(body: unknown, init: ResponseInit = {}): Response {
  return Response.json(body, init);
}

function fetchFailure(message: string, details: Readonly<Record<string, string>>): TypeError {
  return new TypeError("fetch failed", { cause: Object.assign(new Error(message), details) });
}

function stubFetch(...answers: Answer[]): Request[] {
  const requests: Request[] = [];
  const queue = [...answers];
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    requests.push(request);
    const answer = queue.shift();
    if (answer === undefined) {
      throw new Error(`no answer left for ${request.method} ${request.url}`);
    }
    if (answer instanceof Error) {
      throw answer;
    }
    return typeof answer === "function" ? answer(request) : answer;
  });
  return requests;
}

function waitForAbort(request: Request): Promise<Response> {
  return new Promise((_resolve, reject) => {
    request.signal.addEventListener("abort", () => reject(request.signal.reason));
  });
}

function client(options: ClientOptions = {}): Coresignal {
  return new Coresignal({ apiKey: "test-key", baseUrl: "https://api.example.com", ...options });
}

beforeEach(() => {
  timing.sleeps.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

describe("requests", () => {
  test("every request identifies the SDK and carries the key", async () => {
    const requests = stubFetch(json({ id: 1 }));

    await client().companyMultiSource.collect(1);

    const [request] = requests;
    expect(request?.headers.get("apikey")).toBe("test-key");
    expect(request?.headers.get("x-request-source")).toBe("sdk_typescript");
    expect(request?.headers.get("user-agent")).toBe(
      `coresignal-sdk-typescript/${VERSION} node/${process.versions.node.split(".")[0]}`,
    );
    expect(request?.headers.get("accept")).toBe("application/json");
    expect(request?.headers.has("content-type")).toBe(false);
    expect(request?.redirect).toBe("manual");
  });

  test("the default base URL is the Coresignal API", async () => {
    const requests = stubFetch(json({ id: 1 }));

    await new Coresignal({ apiKey: "test-key" }).companyMultiSource.collect(1);

    expect(requests[0]?.url).toBe("https://api.coresignal.com/cdapi/v2/company_multi_source/collect/1");
  });

  test("a trailing slash on the base URL is dropped", async () => {
    const requests = stubFetch(json({ id: 1 }));

    await client({ baseUrl: "https://api.example.com/" }).companyMultiSource.collect(1);

    expect(requests[0]?.url).toBe(COLLECT_URL);
  });

  test.each([" https://api.example.com ", "https://api.example.com/\n", "\thttps://api.example.com"])(
    "spaces and line breaks around the base URL %j are dropped",
    async (baseUrl) => {
      const requests = stubFetch(json({ id: 1 }));

      await client({ baseUrl }).companyMultiSource.collect(1);

      expect(requests[0]?.url).toBe(COLLECT_URL);
    },
  );

  test("a base URL with a path keeps it before /cdapi", async () => {
    const requests = stubFetch(json({ id: 1 }));

    await client({ baseUrl: "https://gateway.example.com/coresignal/" }).companyMultiSource.collect(1);

    expect(requests[0]?.url).toBe("https://gateway.example.com/coresignal/cdapi/v2/company_multi_source/collect/1");
  });

  test("query parameters and a JSON body are sent", async () => {
    const requests = stubFetch(json([1, 2]));

    await client().companyMultiSource.searchEsDsl({ match_all: {} }, { sort: "_score", items_per_page: 2 });

    const [request] = requests;
    expect(request?.method).toBe("POST");
    expect(request?.url).toBe("https://api.example.com/cdapi/v2/company_multi_source/search/es_dsl?items_per_page=2");
    expect(request?.headers.get("content-type")).toBe("application/json");
    expect(await request?.json()).toStrictEqual({ query: { match_all: {} }, sort: ["_score"] });
  });
});

describe("responses", () => {
  test("a success returns the data unchanged with the facts from its headers", async () => {
    stubFetch(json({ id: 1, name: "Acme" }, { headers: { "X-Credits-Remaining": "99", "X-Credits-Charged": "1" } }));

    const response = await client().companyMultiSource.collect(1);

    expect(response.data).toStrictEqual({ id: 1, name: "Acme" });
    expect(response.statusCode).toBe(200);
    expect(response.attempts).toBe(1);
    expect(response.creditsRemaining).toBe(99);
    expect(response.creditsCharged).toBe(1);
    expect(response.headers["x-credits-remaining"]).toBe("99");
  });

  test("a header the API did not send is missing from headers, and typed as possibly missing", async () => {
    stubFetch(json({ id: 1 }));

    const response = await client().companyMultiSource.collect(1);

    expect(response.headers["x-not-sent"]).toBeUndefined();
    expectTypeOf(response.headers).toEqualTypeOf<Readonly<Record<string, string | undefined>>>();
  });

  test("an empty body gives null data", async () => {
    stubFetch(new Response(null, { status: 200 }));

    expect((await client().companyMultiSource.collect(1)).data).toBeNull();
  });

  test("a redirect is not followed but thrown", async () => {
    const requests = stubFetch(new Response(null, { status: 302, headers: { location: "https://example.com/" } }));

    const error = await client()
      .companyMultiSource.collect(1)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(APIStatusError);
    expect((error as APIStatusError).statusCode).toBe(302);
    expect((error as APIStatusError).headers).toMatchObject({ location: "https://example.com/" });
    expect(requests).toHaveLength(1);
  });
});

describe("retries", () => {
  test.each([429, 503])("a %i is retried after the backoff", async (statusCode) => {
    stubFetch(json({ detail: "busy" }, { status: statusCode }), json({ id: 1 }));

    const response = await client().companyMultiSource.collect(1);

    expect(response.attempts).toBe(2);
    expect(timing.sleeps).toStrictEqual([500]);
  });

  test("a request is sent at most 3 times by default", async () => {
    const requests = stubFetch(...[1, 2, 3].map(() => json({ detail: "busy" }, { status: 503 })));

    const error = await client()
      .companyMultiSource.collect(1)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(ServerError);
    expect((error as ServerError).attempts).toBe(3);
    expect(requests).toHaveLength(3);
    expect(timing.sleeps).toStrictEqual([500, 1000]);
  });

  test("0 retries on the client turns retries off", async () => {
    stubFetch(json({ detail: "slow down" }, { status: 429 }));

    await expect(client({ maxRetries: 0 }).companyMultiSource.collect(1)).rejects.toBeInstanceOf(RateLimitError);
    expect(timing.sleeps).toStrictEqual([]);
  });

  test("retries on a request win over the client's", async () => {
    stubFetch(json({ detail: "busy" }, { status: 503 }), json({ id: 1 }));

    const response = await client({ maxRetries: 0 }).companyMultiSource.collect(1, {}, { maxRetries: 1 });

    expect(response.attempts).toBe(2);
  });

  test("a status that is not retried is thrown at once", async () => {
    const requests = stubFetch(json({ detail: "No company" }, { status: 404 }));

    await expect(client().companyMultiSource.collect(1)).rejects.toBeInstanceOf(NotFoundError);
    expect(requests).toHaveLength(1);
    expect(timing.sleeps).toStrictEqual([]);
  });
});

describe("transport failures", () => {
  test.each([
    [
      "a refused connection",
      fetchFailure("connect ECONNREFUSED 192.0.2.1:443", { code: "ECONNREFUSED", syscall: "connect" }),
    ],
    [
      "a refused connection on every address",
      new TypeError("fetch failed", {
        cause: Object.assign(
          new AggregateError([
            Object.assign(new Error("connect ECONNREFUSED ::1:443"), { code: "ECONNREFUSED", syscall: "connect" }),
            Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:443"), {
              code: "ECONNREFUSED",
              syscall: "connect",
            }),
          ]),
          { code: "ECONNREFUSED" },
        ),
      }),
    ],
    [
      "an unknown host",
      fetchFailure("getaddrinfo ENOTFOUND api.example.com", { code: "ENOTFOUND", syscall: "getaddrinfo" }),
    ],
    ["a connection timeout", fetchFailure("Connect Timeout Error", { code: "UND_ERR_CONNECT_TIMEOUT" })],
  ])("%s is retried", async (_label, failure) => {
    stubFetch(failure, json({ id: 1 }));

    const response = await client().companyMultiSource.collect(1);

    expect(response.attempts).toBe(2);
    expect(timing.sleeps).toStrictEqual([500]);
  });

  test("failures to connect give up after 3 attempts with the last failure as the cause", async () => {
    const last = fetchFailure("connect ECONNREFUSED 192.0.2.1:443", { code: "ECONNREFUSED", syscall: "connect" });
    stubFetch(
      fetchFailure("connect ECONNREFUSED 192.0.2.1:443", { code: "ECONNREFUSED", syscall: "connect" }),
      fetchFailure("Connect Timeout Error", { code: "UND_ERR_CONNECT_TIMEOUT" }),
      last,
    );

    const error = await client()
      .companyMultiSource.collect(1)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(TransportError);
    expect((error as TransportError).attempts).toBe(3);
    expect((error as TransportError).cause).toBe(last);
    expect((error as TransportError).message).toBe("fetch failed: connect ECONNREFUSED 192.0.2.1:443");
  });

  test.each([
    ["a closed connection", fetchFailure("other side closed", { code: "UND_ERR_SOCKET" })],
    ["a reset connection", fetchFailure("read ECONNRESET", { code: "ECONNRESET", syscall: "read" })],
    ["no headers in time", fetchFailure("Headers Timeout Error", { code: "UND_ERR_HEADERS_TIMEOUT" })],
  ])("%s after the request was sent is never retried", async (_label, failure) => {
    const requests = stubFetch(failure);

    const error = await client()
      .companyMultiSource.collect(1)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(TransportError);
    expect((error as TransportError).attempts).toBe(1);
    expect(requests).toHaveLength(1);
  });

  test("a refused connection from another JavaScript context is retried and keeps its detail", async () => {
    const refused = (): unknown =>
      runInNewContext(
        'new TypeError("fetch failed", { cause: Object.assign(new Error("connect ECONNREFUSED 192.0.2.1:443"), ' +
          '{ code: "ECONNREFUSED", syscall: "connect" }) })',
      );
    vi.stubGlobal("fetch", () => Promise.reject(refused()));

    const error = await client()
      .companyMultiSource.collect(1)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(TransportError);
    expect((error as TransportError).attempts).toBe(3);
    expect((error as TransportError).message).toBe("fetch failed: connect ECONNREFUSED 192.0.2.1:443");
    expect(timing.sleeps).toStrictEqual([500, 1000]);
  });

  test("a thrown value that is not an error is a transport error", async () => {
    vi.stubGlobal("fetch", () => Promise.reject("network down"));

    const error = await client()
      .companyMultiSource.collect(1)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(TransportError);
    expect((error as TransportError).message).toBe("network down");
  });

  test("a body that breaks off is a transport error and is not retried", async () => {
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode('{"id"'));
        controller.error(new TypeError("terminated", { cause: new Error("other side closed") }));
      },
    });
    const requests = stubFetch(new Response(body, { status: 200 }));

    const error = await client()
      .companyMultiSource.collect(1)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(TransportError);
    expect((error as TransportError).message).toBe("terminated: other side closed");
    expect(requests).toHaveLength(1);
  });
});

describe("timeouts", () => {
  test("no answer within the timeout is a transport error and is not retried", async () => {
    vi.useFakeTimers();
    const requests = stubFetch(waitForAbort);

    const outcome = client({ timeout: 1000 })
      .companyMultiSource.collect(1)
      .catch((thrown: unknown) => thrown);
    await vi.advanceTimersByTimeAsync(1000);
    const error = await outcome;

    expect(error).toBeInstanceOf(TransportError);
    expect((error as TransportError).message).toBe("No answer from the API for 1000 ms.");
    expect((error as TransportError).attempts).toBe(1);
    expect(requests).toHaveLength(1);
  });

  test("the timeout of a request wins over the client's", async () => {
    vi.useFakeTimers();
    stubFetch(waitForAbort);

    const outcome = client({ timeout: 60_000 })
      .companyMultiSource.collect(1, {}, { timeout: 500 })
      .catch((thrown: unknown) => thrown);
    await vi.advanceTimersByTimeAsync(500);

    expect(await outcome).toBeInstanceOf(TransportError);
  });

  test("a body that stops arriving is a transport error", async () => {
    vi.useFakeTimers();
    stubFetch((request) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('{"id"'));
          request.signal.addEventListener("abort", () => controller.error(request.signal.reason));
        },
      });
      return new Response(body, { status: 200 });
    });

    const outcome = client({ timeout: 1000 })
      .companyMultiSource.collect(1)
      .catch((thrown: unknown) => thrown);
    await vi.advanceTimersByTimeAsync(1000);

    expect(await outcome).toBeInstanceOf(TransportError);
  });

  test("the timeout starts again with each part of the body", async () => {
    vi.useFakeTimers();
    const parts = ['{"id"', ": 1", "}"];
    stubFetch((request) => {
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          request.signal.addEventListener("abort", () => controller.error(request.signal.reason));
        },
        async pull(controller) {
          await new Promise((resolve) => setTimeout(resolve, 800));
          const part = parts.shift();
          if (part === undefined) {
            controller.close();
          } else {
            controller.enqueue(new TextEncoder().encode(part));
          }
        },
      });
      return new Response(body, { status: 200 });
    });

    const outcome = client({ timeout: 1000 }).companyMultiSource.collect(1);
    await vi.advanceTimersByTimeAsync(4 * 800);

    expect((await outcome).data).toStrictEqual({ id: 1 });
  });
});

describe("API key", () => {
  test("the key comes from the environment when none is passed", async () => {
    vi.stubEnv("CORESIGNAL_API_KEY", "env-key");
    const requests = stubFetch(json({ id: 1 }));

    await new Coresignal({ baseUrl: "https://api.example.com" }).companyMultiSource.collect(1);

    expect(requests[0]?.headers.get("apikey")).toBe("env-key");
  });

  test("a key passed to the client wins over the environment", async () => {
    vi.stubEnv("CORESIGNAL_API_KEY", "env-key");
    const requests = stubFetch(json({ id: 1 }));

    await client({ apiKey: "argument-key" }).companyMultiSource.collect(1);

    expect(requests[0]?.headers.get("apikey")).toBe("argument-key");
  });

  test("the spaces around the key are removed before sending", async () => {
    const requests = stubFetch(json({ id: 1 }));

    await client({ apiKey: "  test-key\n" }).companyMultiSource.collect(1);

    expect(requests[0]?.headers.get("apikey")).toBe("test-key");
  });

  test.each([undefined, "", "   "])("no key in the environment and %j passed is an error", (apiKey) => {
    vi.stubEnv("CORESIGNAL_API_KEY", undefined);

    expect(() => new Coresignal({ apiKey })).toThrow(CoresignalError);
  });

  test("a key a header cannot carry is refused without quoting it", () => {
    const create = (): Coresignal => new Coresignal({ apiKey: "secret key" });

    expect(create).toThrow(CoresignalError);
    expect(create).not.toThrow(/secret/);
  });
});

describe("settings", () => {
  test.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])("a timeout of %s is refused", (timeout) => {
    expect(() => client({ timeout })).toThrow(RangeError);
  });

  test.each([-1, 0.5])("%s retries are refused", (maxRetries) => {
    expect(() => client({ maxRetries })).toThrow(RangeError);
  });

  test.each(["api.coresignal.com", "ftp://api.example.com"])(
    "the base URL %j is refused when the client is created",
    (baseUrl) => {
      expect(() => client({ baseUrl })).toThrow(RangeError);
    },
  );

  test.each([
    [{ timeout: 0 }, "timeout"],
    [{ maxRetries: -1 }, "maxRetries"],
  ])("a request with %j is refused before it is sent", async (options, name) => {
    const requests = stubFetch(json({ id: 1 }));

    const error = await client()
      .companyMultiSource.collect(1, {}, options)
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(RangeError);
    expect((error as RangeError).message).toContain(name);
    expect(requests).toHaveLength(0);
  });
});
