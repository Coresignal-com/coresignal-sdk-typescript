import packageJson from "../package.json" with { type: "json" };

/** The version of this package. */
export const VERSION: string = packageJson.version;
