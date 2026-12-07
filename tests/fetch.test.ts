import { describe, expect, test, vi } from "vitest";

const COLLECT_URL = "https://api.example.com/cdapi/v2/company_multi_source/collect/1";

const requestOutsideATest = fetch(COLLECT_URL).then(
  () => "answered",
  (error: unknown) => (error instanceof Error ? error.message : String(error)),
);

describe("fetch in tests", () => {
  test("a request outside a test fails instead of reaching the network", async () => {
    expect(await requestOutsideATest).toContain("without a mock");
  });

  test("a request without a mock fails instead of reaching the network", async () => {
    await expect(fetch(COLLECT_URL)).rejects.toThrow("without a mock");
  });

  test("a test answers requests with its own mock", async () => {
    const mock = vi.fn<typeof fetch>(() => Promise.resolve(Response.json({ id: 1 })));
    vi.stubGlobal("fetch", mock);

    const response = await fetch(COLLECT_URL);

    expect(await response.json()).toEqual({ id: 1 });
    expect(mock).toHaveBeenCalledWith(COLLECT_URL);
  });
});
