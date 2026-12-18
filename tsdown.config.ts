import type { UserConfig } from "tsdown";

const config: UserConfig = {
  entry: {
    index: "src/index.ts",
    types: "src/types.ts",
    "types/company-multi-source": "src/types/company-multi-source.ts",
    "types/employee-multi-source": "src/types/employee-multi-source.ts",
    "types/job-multi-source": "src/types/job-multi-source.ts",
    "types/company-post": "src/types/company-post.ts",
    "types/employee-post": "src/types/employee-post.ts",
  },
  format: ["esm", "cjs"],
  platform: "node",
  target: "node22",
  dts: true,
  clean: true,
  publint: { strict: true },
  attw: { profile: "strict", level: "error" },
};

export default config;
