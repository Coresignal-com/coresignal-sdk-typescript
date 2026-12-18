import { afterEach, describe, expect, test, vi } from "vitest";
import { sleep } from "../src/timing";

afterEach(() => {
  vi.useRealTimers();
});

describe("sleep", () => {
  test("resolves after the wait", async () => {
    vi.useFakeTimers();
    let done = false;
    const pending = sleep(1000).then(() => {
      done = true;
    });

    await vi.advanceTimersByTimeAsync(999);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await pending;

    expect(done).toBe(true);
  });

  test("rejects with the signal's reason as soon as the signal aborts", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const pending = sleep(60_000, controller.signal).catch((caught: unknown) => caught);
    const reason = new Error("stopped by the caller");

    controller.abort(reason);

    expect(await pending).toBe(reason);
  });

  test("rejects at once when the signal has already aborted", async () => {
    const reason = new Error("stopped by the caller");

    await expect(sleep(60_000, AbortSignal.abort(reason))).rejects.toBe(reason);
  });
});
