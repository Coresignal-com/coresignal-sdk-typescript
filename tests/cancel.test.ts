import { getEventListeners } from "node:events";
import { afterEach, describe, expect, test, vi } from "vitest";
import { Coresignal, CoresignalError } from "../src/index";
import { all } from "./helpers";

const HOST = "https://api.example.com";
const COLLECT_URL = `${HOST}/cdapi/v2/company_multi_source/collect/1`;
const REQUEST_ID = "433869ec-0a98-4dcd-9b13-db4df58260f5";

type Fetch = typeof globalThis.fetch;

function client(fetch: Fetch): Coresignal {
  return new Coresignal({ apiKey: "test-key", baseUrl: HOST, fetch });
}

function answering(...answers: readonly Response[]): { fetch: Fetch; requests: Request[] } {
  const requests: Request[] = [];
  const queue = [...answers];
  const fetch: Fetch = async (input, init) => {
    requests.push(new Request(input, init));
    const answer = queue.shift();
    if (answer === undefined) {
      throw new Error("The test has no answer left for this request.");
    }
    return answer;
  };
  return { fetch, requests };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the fetch option", () => {
  test("sends every request through the given fetch, with the client's own URL, headers and redirect setting", async () => {
    const globalFetch = vi.fn<Fetch>();
    vi.stubGlobal("fetch", globalFetch);
    const { fetch, requests } = answering(Response.json({ id: 1 }));

    await client(fetch).companyMultiSource.collect(1);

    expect(globalFetch).not.toHaveBeenCalled();
    expect(requests).toHaveLength(1);
    const [request] = requests;
    expect(request?.url).toBe(COLLECT_URL);
    expect(request?.headers.get("apikey")).toBe("test-key");
    expect(request?.headers.get("x-request-source")).toBe("sdk_typescript");
    expect(request?.redirect).toBe("manual");
  });
});

describe("a signal", () => {
  test("an aborted signal rejects with its reason before any request", async () => {
    const fetch = vi.fn<Fetch>();
    const reason = new Error("stopped by the caller");

    const thrown = await client(fetch)
      .companyMultiSource.collect(1, {}, { signal: AbortSignal.abort(reason) })
      .catch((caught: unknown) => caught);

    expect(thrown).toBe(reason);
    expect(fetch).not.toHaveBeenCalled();
  });

  test("aborting a request in flight rejects with the reason and does not retry it", async () => {
    const controller = new AbortController();
    let calls = 0;
    const fetch: Fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        calls += 1;
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
      });
    const pending = client(fetch)
      .companyMultiSource.collect(1, {}, { signal: controller.signal })
      .catch((caught: unknown) => caught);
    await vi.waitFor(() => expect(calls).toBe(1));
    const reason = new DOMException("Stopped by the caller.", "AbortError");

    controller.abort(reason);

    expect(await pending).toBe(reason);
    expect(calls).toBe(1);
  });

  test("aborting during the wait before a retry rejects at once", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const fetch = vi.fn<Fetch>(async () => new Response(null, { status: 503, headers: { "retry-after": "30" } }));
    const pending = client(fetch)
      .companyMultiSource.collect(1, {}, { signal: controller.signal })
      .catch((caught: unknown) => caught);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(1_000);
    const reason = new Error("stopped by the caller");

    controller.abort(reason);

    expect(await pending).toBe(reason);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("a request aborted in flight still gets its line in the log", async () => {
    const controller = new AbortController();
    const lines: string[] = [];
    const fetch: Fetch = (_input, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
        controller.abort(new Error("stopped by the caller"));
      });
    const logger = {
      debug: (message: string): void => {
        lines.push(message);
      },
    };

    await new Coresignal({ apiKey: "test-key", baseUrl: HOST, fetch, logger }).companyMultiSource
      .collect(1, {}, { signal: controller.signal })
      .catch(() => undefined);

    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(
      /^GET \/cdapi\/v2\/company_multi_source\/collect\/1: stopped by the caller in \d+ ms, attempt 1$/,
    );
  });

  test("an iterator passes the signal to every page request", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped by the caller");
    let calls = 0;
    const fetch: Fetch = async (_input, init) => {
      calls += 1;
      if (calls === 1) {
        return Response.json([1, 2], { headers: { "x-next-page-after": "cursor-1" } });
      }
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
        controller.abort(reason);
      });
    };
    const ids: number[] = [];

    const thrown = await (async () => {
      for await (const id of client(fetch).companyMultiSource.iterSearchEsDsl(
        { match_all: {} },
        {},
        { signal: controller.signal },
      )) {
        ids.push(id);
      }
    })().catch((caught: unknown) => caught);

    expect(ids).toStrictEqual([1, 2]);
    expect(thrown).toBe(reason);
    expect(calls).toBe(2);
  });

  test("aborting a searchAndCollect while it spaces its requests rejects with the reason", async () => {
    const controller = new AbortController();
    const { fetch, requests } = answering(Response.json([1, 2]));
    const pending = client(fetch)
      .companyMultiSource.searchAndCollect(
        { match_all: {} },
        { sort: "id", maxRecords: 2, requestsPerSecond: 0.001 },
        { signal: controller.signal },
      )
      .catch((caught: unknown) => caught);
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    const reason = new Error("stopped by the caller");

    controller.abort(reason);

    expect(await pending).toBe(reason);
    expect(requests).toHaveLength(1);
  });

  test("a long-lived signal keeps no listener once its calls end, retried or not", async () => {
    const controller = new AbortController();
    const { fetch, requests } = answering(
      new Response(null, { status: 503, headers: { "retry-after": "0" } }),
      Response.json({ id: 1 }),
      Response.json({ id: 2 }),
    );
    const coresignal = client(fetch);

    await coresignal.companyMultiSource.collect(1, {}, { signal: controller.signal });
    await coresignal.companyMultiSource.collect(2, {}, { signal: controller.signal });

    expect(requests).toHaveLength(3);
    expect(getEventListeners(controller.signal, "abort")).toHaveLength(0);
  });

  describe("aborted with another call's SDK error as the reason", () => {
    const reason = new CoresignalError("Another call failed.");

    function abortingAfter(
      answers: readonly Response[],
      controller: AbortController,
    ): { fetch: Fetch; calls: () => number } {
      let calls = 0;
      const fetch: Fetch = async (_input, init) => {
        calls += 1;
        const answer = answers[calls - 1];
        if (answer !== undefined) {
          return answer;
        }
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
          controller.abort(reason);
        });
      };
      return { fetch, calls: () => calls };
    }

    test("collectMany rejects with it instead of keeping it as an ID's error", async () => {
      const controller = new AbortController();
      const { fetch, calls } = abortingAfter([], controller);

      const thrown = await client(fetch)
        .companyMultiSource.collectMany([1, 2, 3], {}, { signal: controller.signal })
        .catch((caught: unknown) => caught);

      expect(thrown).toBe(reason);
      expect(calls()).toBe(1);
    });

    test("searchAndCollect rejects with it during a search instead of stopping on it", async () => {
      const controller = new AbortController();
      const { fetch, calls } = abortingAfter([], controller);

      const thrown = await client(fetch)
        .companyMultiSource.searchAndCollect(
          { match_all: {} },
          { sort: "id", maxRecords: 2 },
          { signal: controller.signal },
        )
        .catch((caught: unknown) => caught);

      expect(thrown).toBe(reason);
      expect(calls()).toBe(1);
    });

    test("searchAndCollect rejects with it during a collect instead of keeping it as the ID's error", async () => {
      const controller = new AbortController();
      const { fetch, calls } = abortingAfter([Response.json([1])], controller);

      const thrown = await client(fetch)
        .companyMultiSource.searchAndCollect(
          { match_all: {} },
          { sort: "id", maxRecords: 2 },
          { signal: controller.signal },
        )
        .catch((caught: unknown) => caught);

      expect(thrown).toBe(reason);
      expect(calls()).toBe(2);
    });
  });

  test("getQueryByNlQuery cancelled while it counts the matches still returns the query it paid for", async () => {
    const controller = new AbortController();
    const reason = new Error("stopped by the caller");
    let calls = 0;
    const fetch: Fetch = async (_input, init) => {
      calls += 1;
      if (calls === 1) {
        return Response.json({ entity: "company", query: { query: { match_all: {} }, sort: ["employees_count"] } });
      }
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal?.reason), { once: true });
        controller.abort(reason);
      });
    };

    const found = await client(fetch).agenticSearch.getQueryByNlQuery(
      "Software companies in Germany",
      {},
      { signal: controller.signal },
    );

    expect(found.query).toStrictEqual({ match_all: {} });
    expect(found.totalResults).toBeNull();
    expect(found.searchError).toBeInstanceOf(CoresignalError);
    expect(found.searchError?.cause).toBe(reason);
  });

  test("aborting a Bulk Collect while it waits for files rejects with the reason, not a Coresignal error", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const { fetch, requests } = answering(
      Response.json({ request_id: REQUEST_ID }, { status: 201 }),
      Response.json({ message: "Data request is still being processed" }, { status: 202 }),
    );
    const pending = all(
      client(fetch).companyMultiSource.iterBulkCollectIds([1, 2], {}, { signal: controller.signal }),
    ).catch((caught: unknown) => caught);
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    const reason = new Error("stopped by the caller");

    controller.abort(reason);

    const thrown = await pending;
    expect(thrown).toBe(reason);
    expect(thrown).not.toBeInstanceOf(CoresignalError);
    expect(requests).toHaveLength(2);
  });
});
