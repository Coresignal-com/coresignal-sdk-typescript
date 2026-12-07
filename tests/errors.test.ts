import { describe, expect, expectTypeOf, test } from "vitest";
import {
  APIStatusError,
  AuthenticationError,
  CoresignalError,
  NotFoundError,
  PaymentRequiredError,
  RateLimitError,
  RequestValidationError,
  ServerError,
  TransportError,
} from "../src/index";

const details = {
  statusCode: 404,
  body: { detail: "No company" },
  headers: { "content-type": "application/json" },
  attempts: 1,
  retryAfter: null,
};

describe("error classes", () => {
  test.each([
    [RequestValidationError, "RequestValidationError"],
    [AuthenticationError, "AuthenticationError"],
    [PaymentRequiredError, "PaymentRequiredError"],
    [NotFoundError, "NotFoundError"],
    [RateLimitError, "RateLimitError"],
    [ServerError, "ServerError"],
    [APIStatusError, "APIStatusError"],
  ])("%o is an API status error named %s", (errorClass, name) => {
    const error = new errorClass("No company", details);

    expect(error.name).toBe(name);
    expect(String(error)).toBe(`${name}: No company`);
    expect(error.stack?.split("\n")[0]).toBe(`${name}: No company`);
    expect(error).toBeInstanceOf(APIStatusError);
    expect(error).toBeInstanceOf(CoresignalError);
    expect(error).toBeInstanceOf(Error);
  });

  test("the name is not one of the error's own fields", () => {
    expect(Object.keys(new NotFoundError("No company", details))).not.toContain("name");
  });

  test("a transport error is a Coresignal error but not an API status error", () => {
    const error = new TransportError("fetch failed: other side closed", { attempts: 1 });

    expect(error.name).toBe("TransportError");
    expect(error).toBeInstanceOf(CoresignalError);
    expect(error).not.toBeInstanceOf(APIStatusError);
  });

  test("a Coresignal error is named after its class", () => {
    expect(new CoresignalError("No API key").name).toBe("CoresignalError");
  });
});

describe("error facts", () => {
  test("an API status error keeps the server's message and the facts of the response", () => {
    const error = new RateLimitError("Too many requests", {
      statusCode: 429,
      body: { message: "Too many requests" },
      headers: { "retry-after": "61" },
      attempts: 3,
      retryAfter: 61_000,
    });

    expect(error.message).toBe("Too many requests");
    expect(error.statusCode).toBe(429);
    expect(error.body).toStrictEqual({ message: "Too many requests" });
    expect(error.headers).toStrictEqual({ "retry-after": "61" });
    expect(error.headers["x-not-sent"]).toBeUndefined();
    expectTypeOf(error.headers).toEqualTypeOf<Readonly<Record<string, string | undefined>>>();
    expect(error.attempts).toBe(3);
    expect(error.retryAfter).toBe(61_000);
  });

  test("a transport error keeps the attempts and the error that stopped the request", () => {
    const cause = new TypeError("fetch failed");
    const error = new TransportError("fetch failed", { attempts: 3, cause });

    expect(error.message).toBe("fetch failed");
    expect(error.attempts).toBe(3);
    expect(error.cause).toBe(cause);
  });

  test("a transport error without a cause has none", () => {
    expect(new TransportError("fetch failed", { attempts: 1 }).cause).toBeUndefined();
  });
});
