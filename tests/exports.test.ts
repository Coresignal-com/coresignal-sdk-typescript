import { describe, expect, test } from "vitest";
import * as coresignal from "../src/index";

describe("package exports", () => {
  test("the values are the client, the paginator, the error classes and the version", () => {
    expect(Object.keys(coresignal).sort()).toStrictEqual([
      "APIStatusError",
      "AuthenticationError",
      "Coresignal",
      "CoresignalError",
      "CreditLimitError",
      "NoRecordsError",
      "NotFoundError",
      "Paginator",
      "PaymentRequiredError",
      "RateLimitError",
      "RequestValidationError",
      "ServerError",
      "TransportError",
      "VERSION",
    ]);
  });
});
