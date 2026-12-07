globalThis.fetch = () => Promise.reject(new Error("A test called fetch without a mock: stub it with vi.stubGlobal."));
