import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { NotFoundError } from "coresignal";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { main as bulkExport } from "../examples/bulk-export.mjs";
import { main as csvEnrichment } from "../examples/csv-enrichment.mjs";
import { main as listBuilding } from "../examples/list-building.mjs";
import { stubFetch } from "./helpers";

const API = "https://api.coresignal.com/cdapi/v2";
const REQUEST_ID = "433869ec-0a98-4dcd-9b13-db4df58260f5";
const FILE_NAME = "json/part-0001-example.json.gz";
const OTHER_FILE = "json/part-0002-example.json.gz";
const LIST_FIELDS =
  "fields=id&fields=company_name&fields=website&fields=industry&fields=hq_country&fields=employees_count" +
  "&bundle=core_company_data";
const ENRICH_FIELDS =
  "fields=company_name&fields=industry&fields=hq_country&fields=employees_count&bundle=core_company_data";
const COMPANIES = [
  {
    id: 12345,
    company_name: "Example Inc",
    website: "https://www.example.com",
    industry: "Software Development",
    hq_country: "United States",
    employees_count: 120,
  },
  {
    id: 12346,
    company_name: "Example Labs",
    website: "https://www.example.org",
    industry: "Software Development",
    hq_country: "United States",
    employees_count: null,
  },
] as const;
const ACME = "Example Inc,Software Development,United States,120";
const BULK_QUERY = { match: { industry: "Software Development" } };
const STARTED = `POST ${API}/data_requests/company_multi_source/es_dsl`;
const FILES = `GET ${API}/data_requests/${REQUEST_ID}/files`;

const folders: string[] = [];

function folder(): string {
  const path = mkdtempSync(join(tmpdir(), "coresignal-"));
  folders.push(path);
  return path;
}

function stubApi(answers: Readonly<Record<string, () => Response>>): Request[] {
  return stubFetch((request) => {
    const answer = answers[`${request.method} ${request.url}`];
    if (answer === undefined) {
      throw new Error(`The test has no answer for ${request.method} ${request.url}.`);
    }
    return answer();
  });
}

function sent(requests: readonly Request[]): string[] {
  return requests.map((request) => `${request.method} ${request.url}`);
}

function enriched(website: string): string {
  return `GET ${API}/company_multi_source/enrich?website=${website}&${ENRICH_FIELDS}`;
}

function refused(status: number, detail: string): () => Response {
  return () => Response.json({ detail }, { status });
}

function inTurn(...answers: (() => Response)[]): () => Response {
  return () => {
    const answer = answers.shift();
    if (answer === undefined) {
      throw new Error("The test has no answer left for this request.");
    }
    return answer();
  };
}

async function bulkQuery(directory: string): Promise<string> {
  const queryFile = join(directory, "query.json");
  await writeFile(queryFile, JSON.stringify(BULK_QUERY));
  return queryFile;
}

function csv(...lines: readonly string[]): string {
  return lines.map((line) => `${line}\r\n`).join("");
}

beforeEach(() => {
  vi.stubEnv("CORESIGNAL_API_KEY", "test-key");
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  for (const path of folders.splice(0)) {
    rmSync(path, { recursive: true, force: true });
  }
});

describe("every recipe", () => {
  test.each([
    ["list-building", listBuilding],
    ["csv-enrichment", csvEnrichment],
    ["bulk-export", bulkExport],
  ] as const)("%s prints its arguments for --help and exits with 0, before any request", async (_name, main) => {
    const requests = stubApi({});
    const printed = vi.spyOn(console, "log").mockImplementation(() => undefined);

    const status = await main(["--help"]);

    expect(status).toBe(0);
    expect(printed).toHaveBeenCalledWith(expect.stringContaining("Usage: node"));
    expect(requests).toHaveLength(0);
  });
});

describe("list building", () => {
  test("writes the collected companies to a CSV file", async () => {
    const requests = stubApi({
      [`POST ${API}/company_multi_source/search/filter?items_per_page=2&sort=id`]: () =>
        Response.json([12345, 12346], { headers: { "x-total-results": "2" } }),
      [`GET ${API}/company_multi_source/collect/12345?${LIST_FIELDS}`]: () => Response.json(COMPANIES[0]),
      [`GET ${API}/company_multi_source/collect/12346?${LIST_FIELDS}`]: () => Response.json(COMPANIES[1]),
    });
    const output = join(folder(), "companies.csv");

    const status = await listBuilding([
      output,
      "--country",
      "US",
      "--industry",
      "Software Development",
      "--max-records",
      "2",
    ]);

    expect(status).toBe(0);
    expect(await readFile(output, "utf8")).toBe(
      csv(
        "id,company_name,website,industry,hq_country,employees_count",
        "12345,Example Inc,https://www.example.com,Software Development,United States,120",
        "12346,Example Labs,https://www.example.org,Software Development,United States,",
      ),
    );
    expect(sent(requests)).toStrictEqual([
      `POST ${API}/company_multi_source/search/filter?items_per_page=2&sort=id`,
      `GET ${API}/company_multi_source/collect/12345?${LIST_FIELDS}`,
      `GET ${API}/company_multi_source/collect/12346?${LIST_FIELDS}`,
    ]);
    expect(await requests[0]?.json()).toStrictEqual({ hq_country_iso2: "US", industry: "Software Development" });
  });

  test("a run stopped by an error keeps what it collected and exits with 1", async () => {
    const requests = stubApi({
      [`POST ${API}/company_multi_source/search/filter?items_per_page=2&sort=id`]: () => Response.json([12345, 12346]),
      [`GET ${API}/company_multi_source/collect/12345?${LIST_FIELDS}`]: () => Response.json(COMPANIES[0]),
      [`GET ${API}/company_multi_source/collect/12346?${LIST_FIELDS}`]: () =>
        Response.json({ detail: "Insufficient credits" }, { status: 402 }),
    });
    const output = join(folder(), "companies.csv");

    const status = await listBuilding([output, "--country", "US", "--max-records", "2"]);

    expect(status).toBe(1);
    expect(await readFile(output, "utf8")).toBe(
      csv(
        "id,company_name,website,industry,hq_country,employees_count",
        "12345,Example Inc,https://www.example.com,Software Development,United States,120",
      ),
    );
    expect(requests).toHaveLength(3);
    expect(await requests[0]?.json()).toStrictEqual({ hq_country_iso2: "US" });
  });

  test("a resume file lets the next run carry on where the last one stopped", async () => {
    const requests = stubApi({
      [`POST ${API}/company_multi_source/search/filter?items_per_page=2&sort=id`]: () => Response.json([12345, 12346]),
      [`GET ${API}/company_multi_source/collect/12345?${LIST_FIELDS}`]: () => Response.json(COMPANIES[0]),
      [`GET ${API}/company_multi_source/collect/12346?${LIST_FIELDS}`]: inTurn(
        refused(402, "Insufficient credits"),
        () => Response.json(COMPANIES[1]),
      ),
    });
    const directory = folder();
    const output = join(directory, "companies.csv");
    const resumeFile = join(directory, "resume.json");
    const args = [output, "--country", "US", "--max-records", "2", "--resume-file", resumeFile];

    const first = await listBuilding(args);
    const saved: { pending?: unknown } = JSON.parse(await readFile(resumeFile, "utf8"));
    const second = await listBuilding(args);

    expect([first, second]).toStrictEqual([1, 0]);
    expect(saved.pending).toStrictEqual([12346]);
    expect(await readFile(output, "utf8")).toBe(
      csv(
        "id,company_name,website,industry,hq_country,employees_count",
        "12345,Example Inc,https://www.example.com,Software Development,United States,120",
        "12346,Example Labs,https://www.example.org,Software Development,United States,",
      ),
    );
    expect(existsSync(resumeFile)).toBe(false);
    expect(requests).toHaveLength(4);
  });
});

describe("CSV enrichment", () => {
  test("adds the company data to each row and keeps its columns", async () => {
    const directory = folder();
    const source = join(directory, "websites.csv");
    await writeFile(source, "account,website\nAcme,example.com\nNobody,example.net\nBlank,\n");
    const requests = stubApi({
      [enriched("example.com")]: () => Response.json(COMPANIES[0]),
      [enriched("example.net")]: refused(404, "Company not found"),
    });
    const output = join(directory, "enriched.csv");

    const status = await csvEnrichment([source, output]);

    expect(status).toBe(0);
    expect(await readFile(output, "utf8")).toBe(
      csv(
        "account,website,company_name,industry,hq_country,employees_count",
        `Acme,example.com,${ACME}`,
        "Nobody,example.net,,,,",
        "Blank,,,,,",
      ),
    );
    expect(sent(requests)).toStrictEqual([enriched("example.com"), enriched("example.net")]);
  });

  test("a row without a match keeps its own value in a column the recipe adds", async () => {
    const directory = folder();
    const source = join(directory, "websites.csv");
    await writeFile(source, "website,industry\nexample.com,Retail\nexample.net,Retail\n");
    stubApi({
      [enriched("example.com")]: () => Response.json(COMPANIES[0]),
      [enriched("example.net")]: refused(404, "Company not found"),
    });
    const output = join(directory, "enriched.csv");

    const status = await csvEnrichment([source, output]);

    expect(status).toBe(0);
    expect(await readFile(output, "utf8")).toBe(
      csv(
        "website,industry,company_name,hq_country,employees_count",
        "example.com,Software Development,Example Inc,United States,120",
        "example.net,Retail,,,",
      ),
    );
  });

  test.each([
    [409, "More than one company has been found"],
    [422, "Invalid website"],
  ] as const)("a website answered with %i leaves its row empty and the run goes on", async (code, detail) => {
    const directory = folder();
    const source = join(directory, "websites.csv");
    await writeFile(source, "website\nN/A\nexample.com\n");
    const requests = stubApi({
      [enriched("N%2FA")]: refused(code, detail),
      [enriched("example.com")]: () => Response.json(COMPANIES[0]),
    });
    const output = join(directory, "enriched.csv");

    const status = await csvEnrichment([source, output]);

    expect(status).toBe(0);
    expect(await readFile(output, "utf8")).toBe(
      csv("website,company_name,industry,hq_country,employees_count", "N/A,,,,", `example.com,${ACME}`),
    );
    expect(sent(requests)).toStrictEqual([enriched("N%2FA"), enriched("example.com")]);
  });

  test("an error about the account stops the lookups and still writes every row", async () => {
    const directory = folder();
    const source = join(directory, "websites.csv");
    await writeFile(source, "account,website\nAcme,example.com\nOther,example.org\n");
    const requests = stubApi({ [enriched("example.com")]: refused(402, "Insufficient credits") });
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const output = join(directory, "enriched.csv");

    const status = await csvEnrichment([source, output]);

    expect(status).toBe(1);
    expect(requests).toHaveLength(1);
    expect(await readFile(output, "utf8")).toBe(
      csv(
        "account,website,company_name,industry,hq_country,employees_count",
        "Acme,example.com,,,,",
        "Other,example.org,,,,",
      ),
    );
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("The lookups stopped at row 1 of 2, example.com: "));
  });

  test("a website on several rows is looked up once", async () => {
    const directory = folder();
    const source = join(directory, "websites.csv");
    await writeFile(source, "website\nexample.com\n example.com\nexample.net\nexample.net\n");
    const requests = stubApi({
      [enriched("example.com")]: () => Response.json(COMPANIES[0]),
      [enriched("example.net")]: refused(404, "Company not found"),
    });
    const output = join(directory, "enriched.csv");

    const status = await csvEnrichment([source, output]);

    expect(status).toBe(0);
    expect(sent(requests)).toStrictEqual([enriched("example.com"), enriched("example.net")]);
    expect(await readFile(output, "utf8")).toBe(
      csv(
        "website,company_name,industry,hq_country,employees_count",
        `example.com,${ACME}`,
        ` example.com,${ACME}`,
        "example.net,,,,",
        "example.net,,,,",
      ),
    );
  });

  test("reads a file saved by Excel and keeps rows with more or fewer cells", async () => {
    const directory = folder();
    const source = join(directory, "websites.csv");
    await writeFile(source, "\ufeffwebsite,account\nexample.com,Acme,extra\nexample.org\n");
    stubApi({
      [enriched("example.com")]: () => Response.json(COMPANIES[0]),
      [enriched("example.org")]: refused(404, "Company not found"),
    });
    const output = join(directory, "enriched.csv");

    const status = await csvEnrichment([source, output]);

    expect(status).toBe(0);
    expect(await readFile(output, "utf8")).toBe(
      csv(
        "website,account,company_name,industry,hq_country,employees_count",
        `example.com,Acme,${ACME}`,
        "example.org,,,,,",
      ),
    );
  });

  test("quoted fields keep their commas, quotes and line breaks, with CRLF or LF line ends", async () => {
    const directory = folder();
    const source = join(directory, "websites.csv");
    await writeFile(source, 'name,website,notes\r\n"Acme, Inc",,"said ""hi""\nand left"\r\nPlain, ,\n\n');
    const requests = stubApi({});
    const output = join(directory, "enriched.csv");

    const status = await csvEnrichment([source, output]);

    expect(status).toBe(0);
    expect(await readFile(output, "utf8")).toBe(
      csv(
        "name,website,notes,company_name,industry,hq_country,employees_count",
        '"Acme, Inc",,"said ""hi""\nand left",,,,',
        "Plain, ,,,,,",
      ),
    );
    expect(requests).toHaveLength(0);
  });

  test("a file without a website column is refused before any request", async () => {
    const directory = folder();
    const source = join(directory, "accounts.csv");
    await writeFile(source, "account,domain\nAcme,example.com\n");
    const requests = stubApi({});
    const output = join(directory, "enriched.csv");

    const status = await csvEnrichment([source, output]);

    expect(status).toBe(2);
    expect(requests).toHaveLength(0);
    await expect(readFile(output, "utf8")).rejects.toThrow();
  });
});

describe("bulk export", () => {
  test("saves every record as one JSON line", async () => {
    const directory = folder();
    const queryFile = await bulkQuery(directory);
    const lines = COMPANIES.map((company) => `${JSON.stringify(company)}\n`).join("");
    const requests = stubApi({
      [STARTED]: () => Response.json({ request_id: REQUEST_ID }, { status: 201 }),
      [FILES]: () => Response.json({ data_request_files: [FILE_NAME] }),
      [`GET ${API}/data_requests/${REQUEST_ID}/files/${FILE_NAME}`]: () => new Response(gzipSync(lines)),
    });
    const output = join(directory, "companies.jsonl");

    const status = await bulkExport([queryFile, output, "--limit", "2"]);

    expect(status).toBe(0);
    expect(await readFile(output, "utf8")).toBe(lines);
    expect(sent(requests)).toStrictEqual([STARTED, FILES, `GET ${API}/data_requests/${REQUEST_ID}/files/${FILE_NAME}`]);
    expect(await requests[0]?.json()).toStrictEqual({ es_dsl_query: { query: BULK_QUERY }, limit: 2 });
  });

  test("a file missing after some records were written stops the run", async () => {
    const directory = folder();
    const queryFile = await bulkQuery(directory);
    const first = `${JSON.stringify(COMPANIES[0])}\n`;
    stubApi({
      [STARTED]: () => Response.json({ request_id: REQUEST_ID }, { status: 201 }),
      [FILES]: () => Response.json({ data_request_files: [FILE_NAME, OTHER_FILE] }),
      [`GET ${API}/data_requests/${REQUEST_ID}/files/${FILE_NAME}`]: () => new Response(gzipSync(first)),
      [`GET ${API}/data_requests/${REQUEST_ID}/files/${OTHER_FILE}`]: refused(404, "Not found"),
    });
    const output = join(directory, "companies.jsonl");

    await expect(bulkExport([queryFile, output, "--limit", "2"])).rejects.toBeInstanceOf(NotFoundError);
    expect(await readFile(output, "utf8")).toBe(first);
  });

  test("a file missing before any record was written stops the run", async () => {
    const directory = folder();
    const queryFile = await bulkQuery(directory);
    stubApi({
      [STARTED]: () => Response.json({ request_id: REQUEST_ID }, { status: 201 }),
      [FILES]: () => Response.json({ data_request_files: [FILE_NAME] }),
      [`GET ${API}/data_requests/${REQUEST_ID}/files/${FILE_NAME}`]: refused(404, "Not found"),
    });
    const output = join(directory, "companies.jsonl");

    await expect(bulkExport([queryFile, output, "--limit", "2"])).rejects.toBeInstanceOf(NotFoundError);
    expect(await readFile(output, "utf8")).toBe("");
  });

  test("collects at most 100 companies by default", async () => {
    const directory = folder();
    const queryFile = await bulkQuery(directory);
    const requests = stubApi({
      [STARTED]: () => Response.json({ request_id: REQUEST_ID }, { status: 201 }),
      [FILES]: refused(404, "No records found"),
    });

    const status = await bulkExport([queryFile, join(directory, "companies.jsonl")]);

    expect(status).toBe(0);
    expect(await requests[0]?.json()).toStrictEqual({ es_dsl_query: { query: BULK_QUERY }, limit: 100 });
  });

  test("a query that matches nothing leaves an empty file", async () => {
    const directory = folder();
    const queryFile = await bulkQuery(directory);
    const requests = stubApi({
      [STARTED]: () => Response.json({ request_id: REQUEST_ID }, { status: 201 }),
      [FILES]: refused(404, "No records found"),
    });
    const output = join(directory, "companies.jsonl");

    const status = await bulkExport([queryFile, output, "--limit", "2"]);

    expect(status).toBe(0);
    expect(await readFile(output, "utf8")).toBe("");
    expect(sent(requests)).toStrictEqual([STARTED, FILES]);
  });
});
