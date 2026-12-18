import { beforeEach } from "vitest";
import { jitterSource } from "../src/core";

beforeEach(() => {
  jitterSource.random = () => 1;
});

globalThis.fetch = () => Promise.reject(new Error("A test called fetch without a mock: stub it with vi.stubGlobal."));
