import { runInNewContext } from "node:vm";
import { describe, expect, test, vi } from "vitest";
import {
  API_KEY_ENV_VAR,
  backoffDelay,
  buildError,
  buildResponse,
  checkedApiKey,
  checkedBaseUrl,
  checkedMaxRetries,
  checkedTimeout,
  cursorHeader,
  DOT_SEGMENT,
  EMPTY_PATH_SEGMENT,
  environmentApiKey,
  esDslBody,
  fileNameSegment,
  INVALID_API_KEY,
  INVALID_BASE_URL,
  INVALID_FILE_NAME,
  INVALID_ID,
  INVALID_MAX_RETRIES,
  INVALID_REQUEST_ID,
  INVALID_TEXT,
  INVALID_TIMEOUT,
  intHeader,
  isRetryableTransportError,
  jitterSource,
  jsonBody,
  lowercaseHeaders,
  MAX_TIMEOUT,
  MISSING_API_KEY,
  optionalText,
  parseBody,
  pathSegment,
  positiveWholeNumber,
  requestHeaders,
  requestIdSegment,
  requestUrl,
  retryAfterDelay,
  retryDelay,
  serverMessage,
  transportMessage,
  userAgent,
  WRAPPED_QUERY,
} from "../src/core";
import {
  APIStatusError,
  AuthenticationError,
  CoresignalError,
  NotFoundError,
  PaymentRequiredError,
  RateLimitError,
  RequestValidationError,
  ServerError,
} from "../src/errors";
import type { ApiResponse } from "../src/response";
import { VERSION } from "../src/version";

const encoder = new TextEncoder();
const NOW = Date.parse("Wed, 21 Oct 2026 07:28:00 GMT");
const COLLECT_PATH = "/cdapi/v2/company_multi_source/collect/1";

function bytes(text: string): Uint8Array {
  return encoder.encode(text);
}

function fetchFailure(message: string, details: Readonly<Record<string, string>>): TypeError {
  return new TypeError("fetch failed", { cause: Object.assign(new Error(message), details) });
}

describe("settings", () => {
  test.each([1, 0.5, 60_000, MAX_TIMEOUT])("a timeout of %s milliseconds is accepted", (timeout) => {
    expect(checkedTimeout(timeout)).toBe(timeout);
  });

  test.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY, MAX_TIMEOUT + 1])("a timeout of %s is refused", (timeout) => {
    expectThrows(() => checkedTimeout(timeout), RangeError, INVALID_TIMEOUT);
  });

  test.each([0, 1, 10])("%s retries are accepted", (maxRetries) => {
    expect(checkedMaxRetries(maxRetries)).toBe(maxRetries);
  });

  test.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("%s retries are refused", (maxRetries) => {
    expectThrows(() => checkedMaxRetries(maxRetries), RangeError, INVALID_MAX_RETRIES);
  });

  test.each([
    ["https://api.coresignal.com", "https://api.coresignal.com"],
    ["https://gateway.example.com/coresignal/", "https://gateway.example.com/coresignal"],
    ["http://localhost:8080", "http://localhost:8080"],
    [" https://api.coresignal.com/ \n", "https://api.coresignal.com"],
    ["HTTPS://API.Coresignal.com:443", "https://api.coresignal.com"],
  ])("the base URL %j is accepted as %j", (baseUrl, accepted) => {
    expect(checkedBaseUrl(baseUrl)).toBe(accepted);
  });

  test.each([
    "api.coresignal.com/cdapi",
    "",
    "ftp://api.example.com/cdapi",
    "https://user:secret@example.com/cdapi",
    "https://api.example.com/cdapi?version=2",
    "https://api.example.com/cdapi?",
    "https://api.example.com/cdapi#docs",
  ])("the base URL %j is refused", (baseUrl) => {
    expectThrows(() => checkedBaseUrl(baseUrl), RangeError, INVALID_BASE_URL);
  });
});

describe("API key", () => {
  test.each([
    [" key-1 ", "key-1"],
    ["\tkey-1\n", "key-1"],
    ["key-1", "key-1"],
  ])("the spaces around %j are removed", (apiKey, expected) => {
    expect(checkedApiKey(apiKey)).toBe(expected);
  });

  test.each([undefined, "", "  \n"])("%j is no key", (apiKey) => {
    expectThrows(() => checkedApiKey(apiKey), CoresignalError, MISSING_API_KEY);
  });

  test.each(["key one", "key\nmore", "kéy"])("%j cannot go in a header and is refused without quoting it", (apiKey) => {
    expectThrows(() => checkedApiKey(apiKey), CoresignalError, INVALID_API_KEY);
    expect(INVALID_API_KEY).not.toContain(apiKey);
  });

  test("the environment variable holds the key", () => {
    vi.stubEnv(API_KEY_ENV_VAR, "env-key");

    expect(environmentApiKey()).toBe("env-key");
  });

  test("an unset environment variable gives no key", () => {
    vi.stubEnv(API_KEY_ENV_VAR, undefined);

    expect(environmentApiKey()).toBeUndefined();
  });
});

describe("request building", () => {
  test("the base URL keeps its path, with or without a trailing slash", () => {
    expect(requestUrl("https://api.example.com/cdapi", "/v2/x")).toBe("https://api.example.com/cdapi/v2/x");
    expect(requestUrl("https://api.example.com/cdapi//", "/v2/x")).toBe("https://api.example.com/cdapi/v2/x");
  });

  test("a list is sent as the same parameter once per item", () => {
    expect(requestUrl("https://api.example.com", "/x", { fields: ["id", "name"] })).toBe(
      "https://api.example.com/x?fields=id&fields=name",
    );
  });

  test("null and undefined are left out and every other value is sent", () => {
    const url = requestUrl("https://api.example.com", "/x", {
      a: null,
      b: undefined,
      c: "",
      d: 0,
      e: false,
      f: "text with spaces",
    });

    expect(url).toBe("https://api.example.com/x?c=&d=0&e=false&f=text+with+spaces");
  });

  test("no parameters send no query string", () => {
    expect(requestUrl("https://api.example.com", "/x", { a: undefined, b: [] })).toBe("https://api.example.com/x");
  });

  test.each([
    [12345, "12345"],
    ["acme inc", "acme%20inc"],
    ["a!b'c(d)e*f", "a%21b%27c%28d%29e%2Af"],
    ["~a_b-c.d", "~a_b-c.d"],
    ["über", "%C3%BCber"],
    ["https://www.example.com/company/acme", "https%3A//www.example.com/company/acme"],
  ])("the path segment of %j escapes everything but slashes", (value, expected) => {
    expect(pathSegment(value)).toBe(expected);
  });

  test.each([".", "..", "a/./b", "a/../b", "https://www.example.com/../acme"])(
    "the dot segment in %j is refused",
    (value) => {
      expectThrows(() => pathSegment(value), RangeError, DOT_SEGMENT);
    },
  );

  test("dots inside a name are kept", () => {
    expect(pathSegment("acme.inc")).toBe("acme.inc");
    expect(pathSegment("..acme")).toBe("..acme");
  });

  test("an ID of 0 is a path segment", () => {
    expect(pathSegment(0)).toBe("0");
  });

  test.each([Number.NaN, Number.POSITIVE_INFINITY, -1, 1.5, 2 ** 53])("the ID %s is refused", (value) => {
    expectThrows(() => pathSegment(value), RangeError, INVALID_ID);
  });

  test("a name with half of a surrogate pair is refused", () => {
    expectThrows(() => pathSegment("acme\uD800"), RangeError, INVALID_TEXT);
  });

  test.each([
    ["https://www.example.com/company/acme#about", "https%3A//www.example.com/company/acme"],
    [" acme #more", "acme"],
  ])("the fragment of %j is cut", (value, expected) => {
    expect(pathSegment(value)).toBe(expected);
  });

  test.each(["#about", "  #about", "", "   "])("%j has nothing left once the fragment is cut", (value) => {
    expectThrows(() => pathSegment(value), RangeError, EMPTY_PATH_SEGMENT);
  });

  test("a search body without a sort sends only a copy of the query", () => {
    const query = { match_all: {} };
    const body = esDslBody(query, undefined);
    const { query: sent } = body;

    expect(body).toStrictEqual({ query: { match_all: {} } });
    expect(sent).not.toBe(query);
  });

  test("a search body refuses a query wrapped in a query key", () => {
    expect(() => esDslBody({ query: { match_all: {} } }, undefined)).toThrow(new RangeError(WRAPPED_QUERY));
  });

  test.each([
    ["_score", ["_score"]],
    [
      ["id", "_score"],
      ["id", "_score"],
    ],
  ])("the sort %j is sent as a list", (sort, expected) => {
    expect(esDslBody({ match_all: {} }, sort)).toStrictEqual({ query: { match_all: {} }, sort: expected });
  });

  test.each([
    ["example.com", "example.com"],
    ["  example.com \n", "example.com"],
    ["", undefined],
    [" \t ", undefined],
    [undefined, undefined],
  ])("the text %j is sent as %j", (value, expected) => {
    expect(optionalText(value)).toBe(expected);
  });

  test("a JSON body is the JSON of the value, without undefined values", () => {
    expect(jsonBody({ name: "Acme", employees_count_gte: 0, industry: null, website: undefined, ids: [1, 2] })).toBe(
      '{"name":"Acme","employees_count_gte":0,"industry":null,"ids":[1,2]}',
    );
  });

  test.each([
    ["NaN in a field", { employees_count_gte: Number.NaN }, "employees_count_gte is NaN"],
    ["Infinity in a nested field", { range: { revenue: { gte: Number.POSITIVE_INFINITY } } }, "gte is Infinity"],
    ["-Infinity in a list", { ids: [1, Number.NEGATIVE_INFINITY] }, "A value is -Infinity"],
    ["NaN as the whole body", Number.NaN, "A value is NaN"],
  ])("%s is refused in a JSON body", (_label, value, message) => {
    expect(() => jsonBody(value)).toThrow(RangeError);
    expect(() => jsonBody(value)).toThrow(`${message}, but a JSON body can carry only finite numbers.`);
  });

  test("the User-Agent names the SDK and the Node.js major version", () => {
    const major = process.versions.node.split(".")[0];

    expect(userAgent()).toBe(`coresignal-sdk-typescript/${VERSION} node/${major}`);
  });

  test("the headers identify the SDK and carry the key", () => {
    expect(requestHeaders("key-1")).toStrictEqual({
      apikey: "key-1",
      "x-request-source": "sdk_typescript",
      "User-Agent": userAgent(),
      Accept: "application/json",
    });
  });
});

describe("Bulk Collect values", () => {
  test.each<[unknown, string | undefined]>([
    [424242, "424242"],
    ["424242", "424242"],
    [" 0424242 ", "424242"],
    ["90071992547409931", "90071992547409931"],
    [0, undefined],
    ["000", undefined],
    [-1, undefined],
    [1.5, undefined],
    [Number.MAX_SAFE_INTEGER + 2, undefined],
    ["1e3", undefined],
    ["²", undefined],
    [true, undefined],
    [null, undefined],
  ])("%j as a positive whole number is %j", (value, digits) => {
    expect(positiveWholeNumber(value)).toBe(digits);
  });

  test.each([
    "433869ec-0a98-4dcd-9b13-db4df58260f5",
    " 433869EC-0A98-4DCD-9B13-DB4DF58260F5 ",
    "{433869ec-0a98-4dcd-9b13-db4df58260f5}",
    "urn:uuid:433869ec-0a98-4dcd-9b13-db4df58260f5",
    "433869ec0a984dcd9b13db4df58260f5",
  ])("the request ID %j takes its usual form", (requestId) => {
    expect(requestIdSegment(requestId)).toBe("433869ec-0a98-4dcd-9b13-db4df58260f5");
  });

  test.each(["", "433869ec", "433869ec-0a98-4dcd-9b13-db4df58260fz", "../files"])(
    "%j is refused as a request ID",
    (requestId) => {
      expect(() => requestIdSegment(requestId)).toThrow(new RangeError(INVALID_REQUEST_ID));
    },
  );

  test("a file name keeps its folders and each part is escaped", () => {
    expect(fileNameSegment(" json/part 1#a(b).json.gz ")).toBe("json/part%201%23a%28b%29.json.gz");
  });

  test.each(["", "/x", "x/", "json//x", ".", "json/../x", "\ud800"])("the file name %j is refused", (fileName) => {
    expect(() => fileNameSegment(fileName)).toThrow(new RangeError(INVALID_FILE_NAME));
  });
});

describe("response parsing", () => {
  test.each([
    ["", null],
    ['{"id": 1}', { id: 1 }],
    ["[1, 2]", [1, 2]],
    ["null", null],
    ["not json", "not json"],
    [" ", " "],
  ])("the body %j is read as %j", (body, expected) => {
    expect(parseBody(bytes(body))).toStrictEqual(expected);
  });

  test("bytes that are not UTF-8 are replaced", () => {
    expect(parseBody(new Uint8Array([0x6f, 0x6b, 0xff]))).toBe("ok�");
  });

  test.each([
    ['{"id": 7535541960690840123, "count": 2}', { id: "7535541960690840123", count: 2 }],
    ['{"name": "Acme", "id": 1.50}', { name: "Acme", id: "1.50" }],
    ['{"id": 1, "part": {"id": 2}, "parts": [{"id": 3}]}', { id: "1", part: { id: 2 }, parts: [{ id: 3 }] }],
    ['{"id": "7535541960690840123"}', { id: "7535541960690840123" }],
    ['{"id": null}', { id: null }],
    ['{"count": 2}', { count: 2 }],
    ['[{"id": 1}]', [{ id: 1 }]],
    ["7535541960690840123", Number("7535541960690840123")],
    ["", null],
    ["not json", "not json"],
  ])("with the exact ID, the body %j is read as %j", (body, expected) => {
    expect(parseBody(bytes(body), true)).toStrictEqual(expected);
  });

  test("without the exact ID, a long ID is read as JSON.parse reads it", () => {
    const body = '{"id": 7535541960690840123}';

    expect(parseBody(bytes(body))).toStrictEqual(JSON.parse(body));
    expect(buildResponse(200, {}, bytes(body), 1).data).toStrictEqual(JSON.parse(body));
  });

  test("a response asked for with the exact ID reads it as text", () => {
    expect(buildResponse(200, {}, bytes('{"id": 7535541960690840123}'), 1, true).data).toStrictEqual({
      id: "7535541960690840123",
    });
  });

  test.each([
    ["12", 12],
    [" 7 ", 7],
    ["+5", 5],
    ["-3", -3],
    ["1.5", null],
    ["1e3", null],
    ["unknown", null],
    ["", null],
  ])("the count header %j gives %j", (value, expected) => {
    expect(intHeader({ "x-total-results": value }, "x-total-results")).toBe(expected);
  });

  test("a count of -0 gives 0", () => {
    expect(Object.is(intHeader({ "x-total-results": "-0" }, "x-total-results"), 0)).toBe(true);
  });

  test("a missing count header gives null", () => {
    expect(intHeader({}, "x-total-results")).toBeNull();
  });

  test.each([
    ["cursor-1", "cursor-1"],
    [" cursor-1 ", "cursor-1"],
    ["", null],
    ["None", null],
    [" None ", null],
  ])("the cursor header %j gives %j", (value, expected) => {
    expect(cursorHeader({ "x-next-page-after": value }, "x-next-page-after")).toBe(expected);
  });

  test("a missing cursor header gives null", () => {
    expect(cursorHeader({}, "x-next-page-after")).toBeNull();
  });

  test("header names are lowercase", () => {
    const headers = new Headers({ "X-Credits-Remaining": "5", "Content-Type": "application/json" });

    expect(lowercaseHeaders(headers)).toStrictEqual({ "x-credits-remaining": "5", "content-type": "application/json" });
  });

  test("a response keeps the data unchanged and reads the header facts", () => {
    const headers = {
      "x-credits-remaining": "95",
      "x-credits-charged": "5",
      "x-total-results": "120",
      "x-total-pages": "12",
      "x-next-page-after": "cursor-2",
      "x-snapshot-token": "snapshot-1",
      "x-correlation-id": "correlation-1",
      "x-other": "kept",
    };

    expect(buildResponse(200, headers, bytes('{"id": 1, "name": "Acme"}'), 2)).toStrictEqual({
      data: { id: 1, name: "Acme" },
      statusCode: 200,
      headers,
      attempts: 2,
      creditsRemaining: 95,
      creditsCharged: 5,
      totalResults: 120,
      totalPages: 12,
      nextPageAfter: "cursor-2",
      snapshotToken: "snapshot-1",
      correlationId: "correlation-1",
    });
  });

  test("a response without the headers gives null for each fact", () => {
    expect(buildResponse(200, {}, bytes("[]"), 1)).toStrictEqual({
      data: [],
      statusCode: 200,
      headers: {},
      attempts: 1,
      creditsRemaining: null,
      creditsCharged: null,
      totalResults: null,
      totalPages: null,
      nextPageAfter: null,
      snapshotToken: null,
      correlationId: null,
    });
  });

  test("a response built without correlationId, such as a stub written before it, still type-checks", () => {
    const stub: ApiResponse<number[]> = {
      data: [],
      statusCode: 200,
      headers: {},
      attempts: 1,
      creditsRemaining: null,
      creditsCharged: null,
      totalResults: null,
      totalPages: null,
      nextPageAfter: null,
      snapshotToken: null,
    };

    expect(stub.correlationId).toBeUndefined();
  });
});

describe("server message", () => {
  test.each([
    [{ detail: "Bad query" }, "Bad query"],
    [{ message: "No company" }, "No company"],
    [{ Error: "Failed" }, "Failed"],
    [{ error: "Wrong key" }, "Wrong key"],
    [{ detail: "first", message: "second", Error: "third", error: "fourth" }, "first"],
    [{ detail: "", message: "second" }, "second"],
    [{ detail: [], message: {}, error: "fourth" }, "fourth"],
    [{ detail: 0, error: "fourth" }, "fourth"],
    [{ detail: [{ loc: ["query"], msg: "bad" }] }, '[{"loc":["query"],"msg":"bad"}]'],
    [{ detail: { field: "id" } }, '{"field":"id"}'],
    [{ detail: 5 }, "5"],
    ["  plain text  ", "plain text"],
  ])("the body %j gives the message %j", (body, expected) => {
    expect(serverMessage(body, "Reason", 400)).toBe(expected);
  });

  test.each([null, "", "   ", {}, { other: "x" }, [1, 2]])("the body %j falls back to the reason phrase", (body) => {
    expect(serverMessage(body, "Bad Request", 400)).toBe("Bad Request");
  });

  test("without a reason phrase the message names the status", () => {
    expect(serverMessage(null, "", 418)).toBe("HTTP 418");
  });
});

describe("retry decisions", () => {
  test.each([
    ["2", 2000],
    [" 3 ", 3000],
    ["1.5", 1500],
    ["0", 0],
    ["-5", 0],
    ["Wed, 21 Oct 2015 07:28:00 GMT", 0],
    ["Wed, 21 Oct 2026 07:29:00 GMT", 60_000],
    ["wed, 21 oct 2026 07:29:00 gmt", 60_000],
    ["Wed, 21 Oct 2026 07:29:00", 60_000],
    ["Wed, 21 Oct 2026 09:29:00 +0200", 60_000],
    ["21 Oct 2026 07:29 UTC", 60_000],
    ["Wed, 21 Oct 26 07:29:00 GMT", 60_000],
    ["Thu, 01 Jan 70 00:00:00 GMT", 0],
    ["Wednesday, 21-Oct-26 07:29:00 GMT", 60_000],
    ["Wed Oct 21 07:29:00 2026", 60_000],
    ["soon", null],
    ["soon 1", null],
    ["", null],
    ["1e400", null],
    ["2026-10-21T07:29:00Z", null],
    ["Wed, 31 Feb 2026 07:29:00 GMT", null],
    ["Wed, 21 Oct 2026 24:00:00 GMT", null],
    ["Wed, 21 Foo 2026 07:29:00 GMT", null],
    ["Wed, 21 Oct 2026 07:29:00 EST", null],
  ])("Retry-After %j asks to wait %j milliseconds", (value, expected) => {
    expect(retryAfterDelay({ "retry-after": value }, NOW)).toBe(expected);
  });

  test("no Retry-After gives null", () => {
    expect(retryAfterDelay({}, NOW)).toBeNull();
  });

  test.each([
    [1, 500],
    [2, 1000],
    [3, 2000],
    [7, 32_000],
    [8, 60_000],
  ])("the backoff after %i attempts is %i milliseconds", (attempts, expected) => {
    expect(backoffDelay(attempts)).toBe(expected);
  });

  test.each([9, 20, 1000])("the backoff after %i attempts stays at a minute", (attempts) => {
    expect(backoffDelay(attempts)).toBe(60_000);
  });

  test.each([
    [1, 250],
    [2, 500],
    [12, 30_000],
  ])("the backoff after %i attempts can be as short as %i milliseconds", (attempts, lowest) => {
    jitterSource.random = () => 0;

    expect(backoffDelay(attempts)).toBe(lowest);
  });

  test("the backoff waits are random, from half to all of the delay", () => {
    jitterSource.random = Math.random;

    const waits = new Set(Array.from({ length: 200 }, () => backoffDelay(2)));

    expect([...waits].every((wait) => wait >= 500 && wait <= 1000)).toBe(true);
    expect(waits.size).toBeGreaterThan(1);
  });

  test("a Retry-After is waited exactly", () => {
    jitterSource.random = () => 0;

    expect(retryDelay(429, { "retry-after": "2" }, 1, NOW)).toBe(2000);
  });

  test.each([429, 503])("a %i without Retry-After is retried after the backoff", (statusCode) => {
    expect(retryDelay(statusCode, {}, 2, NOW)).toBe(1000);
  });

  test("Retry-After wins over the backoff", () => {
    expect(retryDelay(429, { "retry-after": "7" }, 1, NOW)).toBe(7000);
  });

  test("a wait over a minute is not retried", () => {
    expect(retryDelay(503, { "retry-after": "61" }, 1, NOW)).toBeNull();
  });

  test.each([400, 401, 402, 403, 404, 409, 422, 500, 502, 504])("a %i is never retried", (statusCode) => {
    expect(retryDelay(statusCode, { "retry-after": "1" }, 1, NOW)).toBeNull();
  });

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
  ])("%s is retried", (_label, error) => {
    expect(isRetryableTransportError(error)).toBe(true);
  });

  test.each([
    ["a closed connection", fetchFailure("other side closed", { code: "UND_ERR_SOCKET" })],
    ["a reset connection", fetchFailure("read ECONNRESET", { code: "ECONNRESET", syscall: "read" })],
    ["no headers in time", fetchFailure("Headers Timeout Error", { code: "UND_ERR_HEADERS_TIMEOUT" })],
    ["the client's own timeout", new DOMException("No answer from the API for 10 ms.", "TimeoutError")],
    ["an empty set of failures", new TypeError("fetch failed", { cause: new AggregateError([]) })],
    [
      "a refusal mixed with a reset",
      new TypeError("fetch failed", {
        cause: new AggregateError([
          Object.assign(new Error("connect ECONNREFUSED ::1:443"), { syscall: "connect" }),
          Object.assign(new Error("read ECONNRESET"), { syscall: "read" }),
        ]),
      }),
    ],
    ["an error without a cause", new TypeError("fetch failed")],
    ["a value that is not an error", "failed"],
  ])("%s is not retried", (_label, error) => {
    expect(isRetryableTransportError(error)).toBe(false);
  });

  test.each([
    [
      fetchFailure("connect ECONNREFUSED 192.0.2.1:443", { code: "ECONNREFUSED" }),
      "fetch failed: connect ECONNREFUSED 192.0.2.1:443",
    ],
    [
      new TypeError("fetch failed", {
        cause: new AggregateError([
          new Error("connect ECONNREFUSED ::1:443"),
          new Error("connect ECONNREFUSED 127.0.0.1:443"),
        ]),
      }),
      "fetch failed: connect ECONNREFUSED ::1:443; connect ECONNREFUSED 127.0.0.1:443",
    ],
    [new DOMException("No answer from the API for 10 ms.", "TimeoutError"), "No answer from the API for 10 ms."],
    [new TypeError("fetch failed"), "fetch failed"],
    [new Error(""), "Error"],
    ["failed", "failed"],
  ])("the failure %s is described as %j", (error, expected) => {
    expect(transportMessage(error)).toBe(expected);
  });
});

describe("failures from another JavaScript context", () => {
  const refused =
    'new TypeError("fetch failed", { cause: Object.assign(new Error("connect ECONNREFUSED 192.0.2.1:443"), ' +
    '{ code: "ECONNREFUSED", syscall: "connect" }) })';
  const refusedEverywhere =
    'new TypeError("fetch failed", { cause: Object.assign(new AggregateError([' +
    'Object.assign(new Error("connect ECONNREFUSED ::1:443"), { code: "ECONNREFUSED", syscall: "connect" }), ' +
    'Object.assign(new Error("connect ECONNREFUSED 127.0.0.1:443"), { code: "ECONNREFUSED", syscall: "connect" })' +
    ']), { code: "ECONNREFUSED" }) })';
  const closed =
    'new TypeError("fetch failed", { cause: Object.assign(new Error("other side closed"), { code: "UND_ERR_SOCKET" }) })';

  test("an error from another context is not an Error of this one", () => {
    expect(runInNewContext(refused)).not.toBeInstanceOf(Error);
  });

  test.each([
    ["a refused connection", refused],
    ["a refused connection on every address", refusedEverywhere],
  ])("%s is retried", (_label, source) => {
    expect(isRetryableTransportError(runInNewContext(source))).toBe(true);
  });

  test("a closed connection is not retried", () => {
    expect(isRetryableTransportError(runInNewContext(closed))).toBe(false);
  });

  test.each([
    [refused, "fetch failed: connect ECONNREFUSED 192.0.2.1:443"],
    [refusedEverywhere, "fetch failed: connect ECONNREFUSED ::1:443; connect ECONNREFUSED 127.0.0.1:443"],
  ])("the failure keeps its detail in the message", (source, expected) => {
    expect(transportMessage(runInNewContext(source))).toBe(expected);
  });
});

describe("error responses", () => {
  test.each([
    [400, RequestValidationError],
    [401, AuthenticationError],
    [402, PaymentRequiredError],
    [403, AuthenticationError],
    [404, NotFoundError],
    [422, RequestValidationError],
    [429, RateLimitError],
    [500, ServerError],
    [502, ServerError],
    [503, ServerError],
    [504, ServerError],
    [599, ServerError],
    [302, APIStatusError],
    [409, APIStatusError],
    [418, APIStatusError],
  ])("a %i gives exactly its class", (statusCode, errorClass) => {
    expect(buildError(statusCode, "Reason", {}, bytes(""), 1, NOW, COLLECT_PATH).constructor).toBe(errorClass);
  });

  test("the error keeps every fact of the response", () => {
    const headers = {
      "content-type": "application/json",
      "x-credits-remaining": "0",
      "x-correlation-id": "correlation-1",
    };
    const error = buildError(
      402,
      "Payment Required",
      headers,
      bytes('{"detail": "Not enough credits"}'),
      1,
      NOW,
      COLLECT_PATH,
    );

    expect(error.message).toBe("Not enough credits");
    expect(error.statusCode).toBe(402);
    expect(error.body).toStrictEqual({ detail: "Not enough credits" });
    expect(error.headers).toStrictEqual(headers);
    expect(error.attempts).toBe(1);
    expect(error.retryAfter).toBeNull();
    expect(error.correlationId).toBe("correlation-1");
  });

  test("an error without a correlation ID header has none", () => {
    expect(
      buildError(401, "Unauthorized", {}, bytes('{"message": "Unauthorized"}'), 1, NOW, COLLECT_PATH).correlationId,
    ).toBeNull();
  });

  test("the error says how long the API asked to wait, in milliseconds", () => {
    expect(
      buildError(429, "Too Many Requests", { "retry-after": "61" }, bytes(""), 3, NOW, COLLECT_PATH).retryAfter,
    ).toBe(61_000);
    expect(
      buildError(500, "Internal Server Error", { "retry-after": "5" }, bytes(""), 1, NOW, COLLECT_PATH).retryAfter,
    ).toBe(5000);
  });

  test.each([
    [401, "Check that the API key passed to the client, or in CORESIGNAL_API_KEY, is valid."],
    [
      402,
      "Discuss your credit needs with your account manager or explore available plans in the self-service platform.",
    ],
    [403, "This API key cannot use this service. Check that you use the right team's API key."],
    [404, null],
    [500, null],
  ])("a %i carries the hint %o", (statusCode, hint) => {
    expect(buildError(statusCode, "Reason", {}, bytes(""), 1, NOW, COLLECT_PATH).hint).toBe(hint);
  });

  test.each([
    ["1.5", "Wait 2 seconds and retry."],
    ["0.2", "Wait 1 second and retry."],
    ["0", "Wait and retry later."],
    [undefined, "Wait and retry later."],
  ])("a 429 with Retry-After %o hints: %s", (retryAfter, wait) => {
    const headers: Record<string, string> = retryAfter === undefined ? {} : { "retry-after": retryAfter };

    expect(buildError(429, "Too Many Requests", headers, bytes(""), 1, NOW, COLLECT_PATH).hint).toBe(
      `The API limits requests per second per API key. ${wait}`,
    );
  });

  test.each([
    "/cdapi/v2/data_requests/company_multi_source/es_dsl",
    "/cdapi/v2/data_requests/433869ec-0a98-4dcd-9b13-db4df58260f5/files",
  ])("a Bulk Collect 402 at %s hints to collect fewer records", (path) => {
    expect(buildError(402, "Payment Required", {}, bytes(""), 1, NOW, path).hint).toBe(
      "Collect fewer records, with limit or fewer IDs, or discuss your credit needs with your account manager or explore available plans in the self-service platform.",
    );
  });

  test("an Agentic Search 402 hints to add credits", () => {
    expect(buildError(402, "Payment Required", {}, bytes(""), 1, NOW, "/asapi/v1/fast").hint).toBe(
      "Add more credits to continue.",
    );
  });
});

function expectThrows(run: () => unknown, errorClass: new (message: string) => Error, message: string): void {
  let thrown: unknown;
  try {
    run();
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(errorClass);
  expect((thrown as Error).message).toBe(message);
}
