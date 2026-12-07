import { describe, expect, test, vi } from "vitest";

vi.mock("node:fs/promises", () => {
  throw new Error("node:fs/promises is not available here.");
});

vi.mock("node:url", () => {
  throw new Error("node:url is not available here.");
});

describe("loading without node:fs or node:url", () => {
  test("the SDK loads and sends requests without them, since only a download to a path needs them", async () => {
    const { Coresignal } = await import("../src/index");
    vi.stubGlobal("fetch", async (): Promise<Response> => Response.json({ id: 1 }));

    const response = await new Coresignal({ apiKey: "test-key" }).companyMultiSource.collect(1);

    expect(response.data).toStrictEqual({ id: 1 });
  });
});
