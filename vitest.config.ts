import type { ViteUserConfig } from "vitest/config";

const config: ViteUserConfig = {
  test: {
    include: ["tests/**/*.test.ts", "conformance/**/*.test.ts", "tools/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    unstubGlobals: true,
    unstubEnvs: true,
    restoreMocks: true,
  },
};

export default config;
