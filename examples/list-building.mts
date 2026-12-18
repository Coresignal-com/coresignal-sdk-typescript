/**
 * Build a list of companies: search by filters, collect each match and write the list to a CSV file.
 *
 * Set your API key in the `CORESIGNAL_API_KEY` environment variable, then run:
 *
 * ```bash
 * node list-building.mts companies.csv --country US --industry "Software Development" --max-records 100
 * ```
 *
 * The file gets one row per company, with the columns in `COLUMNS`. The search is free. Each company is one `collect`
 * request for the Core Company Data bundle, which holds every column of the file and costs 10 credits a company, so the
 * default 100 companies cost 1,000 credits (https://docs.coresignal.com/pricing). When the run stops early, such as
 * when the account runs out of credits, the file keeps the companies collected so far and the script exits with status
 * 1.
 *
 * A plain rerun searches again and pays again for the companies already written. With `--resume-file`, the script saves
 * where the run ended to that JSON file, and the next run given the same file carries on from there and adds the next
 * companies to the output file. The script removes the file once every match was collected.
 *
 * @module
 */

import { existsSync, realpathSync } from "node:fs";
import { appendFile, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { Coresignal, type SearchAndCollectResume } from "coresignal";

const COLUMNS = ["id", "company_name", "website", "industry", "hq_country", "employees_count"] as const;

const USAGE = `Usage: node list-building.mts <output> --country <code> [--industry <name>] [--max-records <number>]
         [--resume-file <path>]`;

const HELP = `${USAGE}

Build a CSV list of companies from a search by filters.

Arguments:
  output                  the CSV file to write

Options:
  --country <code>        the two-letter code of the headquarters country, such as US
  --industry <name>       the industry, such as Software Development
  --max-records <number>  how many companies to collect, 100 by default, 10 credits each
  --resume-file <path>    a JSON file that saves where the run ended, so the next run carries on
  -h, --help              show this help`;

function parse(args: readonly string[]) {
  return parseArgs({
    args,
    allowPositionals: true,
    options: {
      country: { type: "string" },
      industry: { type: "string" },
      "max-records": { type: "string", default: "100" },
      "resume-file": { type: "string" },
      help: { type: "boolean", short: "h" },
    },
  });
}

function usageError(message: string): number {
  console.error(`${USAGE}\nerror: ${message}`);
  return 2;
}

async function readResume(path: string | undefined): Promise<SearchAndCollectResume | undefined> {
  if (path === undefined || !existsSync(path)) {
    return undefined;
  }
  return JSON.parse(await readFile(path, "utf8"));
}

function csvLine(cells: readonly unknown[]): string {
  const quoted = cells.map((cell) => {
    const text = String(cell ?? "");
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  });
  return `${quoted.join(",")}\r\n`;
}

/**
 * Search, collect and write the CSV file.
 *
 * @param args - The command-line arguments, without `node` and the script's path.
 * @returns The exit status: 0 when the run was not stopped, 1 when an error stopped it, 2 for invalid arguments.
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
  const [output, ...extra] = positionals;
  if (output === undefined || extra.length > 0) {
    return usageError("pass one output file");
  }
  if (values.country === undefined) {
    return usageError("--country is required");
  }
  const maxRecords = values["max-records"];
  if (!/^[-+]?\d+$/.test(maxRecords)) {
    return usageError(`--max-records must be a whole number, not ${maxRecords}`);
  }

  const resumeFile = values["resume-file"] || undefined;
  const resume = await readResume(resumeFile);

  const client = new Coresignal();
  const result = await client.companyMultiSource.searchFilterAndCollect(
    { hq_country_iso2: values.country, industry: values.industry || undefined },
    { sort: "id", maxRecords: Number(maxRecords), fields: COLUMNS, bundle: ["core_company_data"], resume },
  );

  const rows = [...result.records.values()].map((company) => csvLine(COLUMNS.map((column) => company[column])));
  if (resume !== undefined && existsSync(output)) {
    await appendFile(output, rows.join(""));
  } else {
    await writeFile(output, csvLine(COLUMNS) + rows.join(""));
  }

  if (resumeFile !== undefined) {
    if (result.resume === null) {
      await rm(resumeFile, { force: true });
    } else {
      await writeFile(resumeFile, JSON.stringify(result.resume));
    }
  }

  const matched = result.totalResults === null ? "" : ` The search matched ${result.totalResults}.`;
  console.log(`Wrote ${result.records.size} companies to ${output}.${matched}`);
  if (result.stoppedBy !== null) {
    console.error(`The run stopped early: ${result.stoppedBy}`);
    return 1;
  }
  return 0;
}

const script = process.argv[1];
if (import.meta.main ?? (script !== undefined && realpathSync(script) === fileURLToPath(import.meta.url))) {
  process.exitCode = await main(process.argv.slice(2));
}
