import { inspect } from "node:util";
import { describe, expect, expectTypeOf, test } from "vitest";
import {
  APIStatusError,
  AuthenticationError,
  CoresignalError,
  CreditLimitError,
  NoRecordsError,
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
    [NoRecordsError, "NoRecordsError"],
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

  test("a no-records error is a not-found error", () => {
    expect(new NoRecordsError("No records found", details)).toBeInstanceOf(NotFoundError);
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

  test("a credit limit error is a Coresignal error but not an API status error", () => {
    const error = new CreditLimitError({ maxCredits: 500, creditsCharged: 498 });

    expect(error.name).toBe("CreditLimitError");
    expect(error.stack?.split("\n")[0]).toBe(`CreditLimitError: ${error.message}`);
    expect(error).toBeInstanceOf(CoresignalError);
    expect(error).not.toBeInstanceOf(APIStatusError);
    expect(Object.keys(error)).not.toContain("name");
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

  test("the hint is its own field, so the message stays the server's", () => {
    const hint = "Check that the API key passed to the client, or in CORESIGNAL_API_KEY, is valid.";
    const error = new AuthenticationError("Invalid API key", { ...details, statusCode: 401, hint });

    expect(error.message).toBe("Invalid API key");
    expect(String(error)).toBe("AuthenticationError: Invalid API key");
    expect(error.hint).toBe(hint);
    expect(inspect(error)).toContain(`hint: '${hint}'`);
  });

  test("an API status error made without a hint has none", () => {
    expect(new NotFoundError("No company", details).hint).toBeNull();
  });

  test("an API status error has the correlation ID of its response, as a field of its own", () => {
    const headers = { ...details.headers, "x-correlation-id": "correlation-1" };
    const error = new NotFoundError("No company", { ...details, headers });

    expect(error.correlationId).toBe("correlation-1");
    expectTypeOf(error.correlationId).toEqualTypeOf<string | null>();
    expect(error.message).toBe("No company");
    expect(String(error)).toBe("NotFoundError: No company");
  });

  test("an API status error whose response has no correlation ID header has none", () => {
    expect(new NotFoundError("No company", details).correlationId).toBeNull();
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

  test("a credit limit error keeps the limit and the credits charged, and says why the run stopped", () => {
    const error = new CreditLimitError({ maxCredits: 500, creditsCharged: 498 });

    expect(error.maxCredits).toBe(500);
    expect(error.creditsCharged).toBe(498);
    expect(error.message).toBe(
      "The run stopped at maxCredits=500: it was charged 498 credits, and the next collect would go over the limit.",
    );
  });
});
