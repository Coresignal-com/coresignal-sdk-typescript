import { fileURLToPath } from "node:url";
import type { ViteUserConfig } from "vitest/config";

const config: ViteUserConfig = {
  resolve: {
    alias: [{ find: /^coresignal$/, replacement: fileURLToPath(new URL("src/index.ts", import.meta.url)) }],
  },
  test: {
    include: ["tests/**/*.test.ts", "conformance/**/*.test.ts", "tools/**/*.test.ts"],
    setupFiles: ["tests/setup.ts"],
    unstubGlobals: true,
    unstubEnvs: true,
    restoreMocks: true,
  },
};

export default config;
