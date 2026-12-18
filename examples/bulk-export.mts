/**
 * Export companies with Bulk Collect: run an Elasticsearch DSL query and save every record as one JSON line.
 *
 * Set your API key in the `CORESIGNAL_API_KEY` environment variable, write the query to a file, such as
 * `{"match": {"company_name": "Example"}}` in `query.json`, then run:
 *
 * ```bash
 * node bulk-export.mts query.json companies.jsonl --limit 1000
 * ```
 *
 * The script starts a Bulk Collect request, waits until its files are ready, downloads them and writes each record to
 * the output file as it reads it, so the records never have to fit in memory together. A query that matches no company
 * leaves the output file empty. Bulk Collect charges each company it delivers like a full `collect`, 20 credits, so the
 * default 100 companies cost at most 2,000 credits (https://docs.coresignal.com/pricing). A request can deliver up to
 * 10,000 companies.
 *
 * @module
 */

import { realpathSync } from "node:fs";
import { open, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Coresignal, NoRecordsError } from "coresignal";

const USAGE = "Usage: node bulk-export.mts <query> <output> [--limit <number>]";

const HELP = `${USAGE}

Save the records of a Bulk Collect by query as JSON lines.

Arguments:
  query             a JSON file with the Elasticsearch DSL query
  output            the JSON lines file to write

Options:
  --limit <number>  the most companies to collect, 100 by default and up to 10,000, 20 credits each
  -h, --help        show this help`;

function parse(args: readonly string[]) {
  return parseArgs({
    args,
    allowPositionals: true,
    options: {
      limit: { type: "string", default: "100" },
      help: { type: "boolean", short: "h" },
    },
  });
}

function usageError(message: string): number {
  console.error(`${USAGE}\nerror: ${message}`);
  return 2;
}

/**
 * Start the Bulk Collect request and write its records.
 *
 * @param args - The command-line arguments, without `node` and the script's path.
 * @returns The exit status: 0, or 2 for invalid arguments.
 */
export async function main(args: readonly string[]): Promise<number> {
  let parsed: ReturnType<typeof parse>;
  try {
    parsed = parse(args);
  } catch (error) {
    return usageError(error instanceof Error ? error.message : String(error));
  }
  const { values, positionals } = parsed;
  if (values.help) {
    console.log(HELP);
    return 0;
  }
  const [queryFile, output, ...extra] = positionals;
  if (queryFile === undefined || output === undefined || extra.length > 0) {
    return usageError("pass one query file and one output file");
  }
  if (!/^[-+]?\d+$/.test(values.limit)) {
    return usageError(`--limit must be a whole number, not ${values.limit}`);
  }
  const limit = Number(values.limit);

  const query: Record<string, unknown> = JSON.parse(await readFile(queryFile, "utf8"));
  const client = new Coresignal();
  const target = await open(output, "w");
  let count = 0;
  try {
    for await (const company of client.companyMultiSource.iterBulkCollectEsDsl(query, { limit })) {
      await target.write(`${JSON.stringify(company)}\n`);
      count += 1;
    }
  } catch (error) {
    if (!(error instanceof NoRecordsError)) {
      throw error;
    }
    console.log("The query matched no companies.");
    return 0;
  } finally {
    await target.close();
  }

  console.log(`Wrote ${count} companies to ${output}.`);
  return 0;
}

const script = process.argv[1];
if (import.meta.main ?? (script !== undefined && realpathSync(script) === fileURLToPath(import.meta.url))) {
  process.exitCode = await main(process.argv.slice(2));
}
