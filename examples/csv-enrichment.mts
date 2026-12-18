/**
 * Enrich a CSV file of company websites: look up each website and write a new CSV file with the company's data.
 *
 * Set your API key in the `CORESIGNAL_API_KEY` environment variable, then run:
 *
 * ```bash
 * node csv-enrichment.mts websites.csv enriched.csv
 * ```
 *
 * The input file needs a `website` column; a file saved by Excel as CSV UTF-8 works too. The output file keeps every
 * input column and adds the columns in `ADDED_COLUMNS`. Each different website is one `enrich` request for the Core
 * Company Data bundle, which holds those columns: a company found costs 10 credits, and a website that matches no
 * company costs nothing (https://docs.coresignal.com/pricing). A website on several rows is looked up once. When a
 * company is found, its data fills those columns, replacing any value the input had in them. A row keeps its input
 * values and gets no company data when it has no website, when its website matches no company or more than one, or when
 * the API does not accept it.
 *
 * Any other error, such as running out of credits, stops the lookups: the script still writes every row, prints the
 * row where it stopped and exits with status 1. From that row on, a row gets company data only when its website was
 * found before the stop. A rerun pays again for the rows already enriched, so run it on the rows from that one on.
 *
 * @module
 */

import { realpathSync } from "node:fs";
import { open, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { APIStatusError, Coresignal, CoresignalError, NotFoundError, RequestValidationError } from "coresignal";
import type { MultiSourceCompanyResponseModel } from "coresignal/types/company-multi-source";

const ADDED_COLUMNS = ["company_name", "industry", "hq_country", "employees_count"] as const;
const MORE_THAN_ONE_COMPANY = 409;

const USAGE = "Usage: node csv-enrichment.mts <input> <output>";

const HELP = `${USAGE}

Add company data to a CSV file of company websites.

Arguments:
  input       the CSV file to read, with a website column
  output      the CSV file to write

Options:
  -h, --help  show this help`;

function parse(args: readonly string[]) {
  return parseArgs({ args, allowPositionals: true, options: { help: { type: "boolean", short: "h" } } });
}

function usageError(message: string): number {
  console.error(`${USAGE}\nerror: ${message}`);
  return 2;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text.charAt(index);
    if (quoted && char === '"' && text.charAt(index + 1) === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"' && (quoted || cell === "")) {
      quoted = !quoted;
    } else if (quoted || (char !== "," && char !== "\r" && char !== "\n")) {
      cell += char;
    } else {
      row.push(cell);
      cell = "";
      if (char !== ",") {
        if (char === "\r" && text.charAt(index + 1) === "\n") {
          index += 1;
        }
        if (row.length > 1 || row[0] !== "") {
          rows.push(row);
        }
        row = [];
      }
    }
  }
  if (cell !== "" || row.length > 0) {
    rows.push([...row, cell]);
  }
  return rows;
}

function csvLine(cells: readonly unknown[]): string {
  const quoted = cells.map((cell) => {
    const text = String(cell ?? "");
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  });
  return `${quoted.join(",")}\r\n`;
}

/**
 * Tell whether an error concerns only its row, so the script goes on with the next one.
 *
 * @param error - The error of an `enrich` request.
 * @returns Whether the website matched no company or more than one, or the API did not accept it.
 */
function skipsRow(error: unknown): boolean {
  return (
    error instanceof NotFoundError ||
    error instanceof RequestValidationError ||
    (error instanceof APIStatusError && error.statusCode === MORE_THAN_ONE_COMPANY)
  );
}

async function lookUp(client: Coresignal, website: string): Promise<MultiSourceCompanyResponseModel> {
  const response = await client.companyMultiSource.enrich({
    website,
    fields: ADDED_COLUMNS,
    bundle: ["core_company_data"],
  });
  return response.data;
}

/**
 * Read the input file, enrich each row and write the output file.
 *
 * @param args - The command-line arguments, without `node` and the script's path.
 * @returns The exit status: 0 when every row was looked up, 1 when an error stopped the lookups, 2 for invalid
 *   arguments or an input file without a `website` column.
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
  const [input, output, ...extra] = positionals;
  if (input === undefined || output === undefined || extra.length > 0) {
    return usageError("pass one input file and one output file");
  }

  const [header = [], ...rows] = parseCsv((await readFile(input, "utf8")).replace(/^\uFEFF/, ""));
  if (!header.includes("website")) {
    return usageError(`${input} has no website column`);
  }
  const columns = [...header, ...ADDED_COLUMNS.filter((column) => !header.includes(column))];
  const websiteAt = header.indexOf("website");

  const client = new Coresignal();
  const target = await open(output, "w");
  const lookedUp = new Map<string, MultiSourceCompanyResponseModel | undefined>();
  let stopped: string | undefined;
  let found = 0;
  try {
    await target.write(csvLine(columns));
    for (const [index, row] of rows.entries()) {
      const website = (row[websiteAt] ?? "").trim();
      if (website && stopped === undefined && !lookedUp.has(website)) {
        try {
          lookedUp.set(website, await lookUp(client, website));
        } catch (error) {
          if (!(error instanceof CoresignalError)) {
            throw error;
          }
          if (skipsRow(error)) {
            lookedUp.set(website, undefined);
          } else {
            stopped = `The lookups stopped at row ${index + 1} of ${rows.length}, ${website}: ${error}`;
          }
        }
      }
      const company = website ? lookedUp.get(website) : undefined;
      const cells = new Map<string, unknown>(header.map((column, at) => [column, row[at]]));
      if (company !== undefined) {
        found += 1;
        for (const column of ADDED_COLUMNS) {
          cells.set(column, company[column]);
        }
      }
      await target.write(csvLine(columns.map((column) => cells.get(column))));
    }
  } finally {
    await target.close();
  }

  console.log(`Found ${found} of ${rows.length} companies. Wrote ${output}.`);
  if (stopped !== undefined) {
    console.error(stopped);
    return 1;
  }
  return 0;
}

const script = process.argv[1];
if (import.meta.main ?? (script !== undefined && realpathSync(script) === fileURLToPath(import.meta.url))) {
  process.exitCode = await main(process.argv.slice(2));
}
