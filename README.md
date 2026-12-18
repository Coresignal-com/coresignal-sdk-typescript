# Coresignal TypeScript SDK

[![npm](https://img.shields.io/npm/v/coresignal)](https://www.npmjs.com/package/coresignal)
[![Node.js version](https://img.shields.io/node/v/coresignal)](https://www.npmjs.com/package/coresignal)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/Coresignal-com/coresignal-sdk-typescript/blob/main/LICENSE)

[![20% off Coresignal's B2B Data and Agentic Search APIs with promo code SDK20](https://cdn.prod.website-files.com/65cdf74a7bd27bfabec90175/6b111a5d554109b643a04de7_Python%20SDK_GitHub%20banner_F2%20midnight%20navy%20%282%29.png)](https://dashboard.coresignal.com/sign-up?utm_source=sdk_readme&utm_medium=referral&utm_campaign=sdk_launch_typescript&utm_content=promo_banner)

The official TypeScript SDK for the
[Coresignal API](https://docs.coresignal.com/?utm_source=sdk_readme&utm_medium=referral&utm_campaign=sdk_launch_typescript&utm_content=docs).
Access multi-source company, employee, and jobs data, company and employee posts, plus Agentic Search, without
writing the plumbing yourself.

- One simple function for every API request
- Responses in JSON, with TypeScript types
- Automatic retries and clear error messages
- Big searches and bulk record collection handled for you

## Table of contents

- [Installation](#installation)
- [Authentication](#authentication)
- [Quick start](#quick-start)
- [Recipes](#recipes)
- [Datasets](#datasets)
- [Responses](#responses)
- [Paging](#paging)
- [Searching and collecting](#searching-and-collecting)
- [Agentic Search](#agentic-search)
- [Collecting many records](#collecting-many-records)
- [Credit limit](#credit-limit)
- [Bulk Collect](#bulk-collect)
- [Errors and retries](#errors-and-retries)
- [Debug log](#debug-log)
- [Versioning](#versioning)
- [Support](#support)
- [About Coresignal](#about-coresignal)
- [License](#license)

## Installation

```bash
npm install coresignal
```

The SDK needs Node.js 22 or newer, and nothing outside it: requests go through Node.js's own `fetch`. It works with
both `import` and `require`, and ships its own type declarations.

## Authentication

You need a Coresignal API key.
[Sign up](https://dashboard.coresignal.com/sign-up?utm_source=sdk_readme&utm_medium=referral&utm_campaign=sdk_launch_typescript&utm_content=auth_signup)
for free to get one, or find it in
[your dashboard](https://dashboard.coresignal.com/?utm_source=sdk_readme&utm_medium=referral&utm_campaign=sdk_launch_typescript&utm_content=auth_dashboard).

Pass your Coresignal API key as `apiKey`, or set the `CORESIGNAL_API_KEY` environment variable:

```ts
import { Coresignal } from "coresignal";

const client = new Coresignal({ apiKey: "your-api-key" });
const clientFromEnvironment = new Coresignal(); // reads CORESIGNAL_API_KEY
```

Create one client and reuse it for all requests.

## Quick start

```ts
import { Coresignal } from "coresignal";

const client = new Coresignal();
const company = await client.companyMultiSource.collect("example-inc", { fields: ["id", "company_name", "website"] });
console.log(company.data.company_name);
console.log(company.creditsRemaining);
```

## Recipes

Complete programs for common tasks, in [`examples/`][examples]:

- [List building][list-building]: search companies by filters, collect each match and write the list to a CSV file.
- [CSV enrichment][csv-enrichment]: read a CSV file of company websites, add each company's data and write a new CSV
  file.
- [Bulk export][bulk-export]: run a Bulk Collect with an Elasticsearch DSL query and save every record as a JSON line.

Each one reads the API key from `CORESIGNAL_API_KEY`. Node.js 22.18 or newer runs a TypeScript file as it is: save a
recipe in a project that has `coresignal` installed, such as in its `examples/` folder, and run it with `--help` to see
its arguments:

```bash
node examples/list-building.mts --help
```

The searches are free. List building and CSV enrichment collect the Core Company Data bundle, 10 credits a company.
CSV enrichment makes one request for each row with a website, and a website that matches no company costs nothing.
Bulk export collects full records, 20 credits a company, and at most 100 companies unless `--limit` says otherwise.
See [Pricing][pricing]. CSV enrichment looks each website up once, and list building with `--resume-file` carries on
where the last run stopped instead of paying again for the companies already written.

[examples]: https://github.com/Coresignal-com/coresignal-sdk-typescript/tree/main/examples
[list-building]: https://github.com/Coresignal-com/coresignal-sdk-typescript/blob/main/examples/list-building.mts
[csv-enrichment]: https://github.com/Coresignal-com/coresignal-sdk-typescript/blob/main/examples/csv-enrichment.mts
[bulk-export]: https://github.com/Coresignal-com/coresignal-sdk-typescript/blob/main/examples/bulk-export.mts
[pricing]: https://docs.coresignal.com/pricing

## Datasets

Each dataset has its own group on the client, with one function per endpoint. A function takes the record's ID or the
query first, then an object of the API's parameters, named as in the API, then the request options. A parameter you
leave out is not sent, so the API's default applies. The request options apply to that one request: `timeout` and
`maxRetries` override the client's settings, and `signal` cancels it.

Each endpoint function returns an `ApiResponse`: `data` is the response body, and its other fields hold what came with
it, such as `totalResults` or `creditsRemaining` (see [Responses](#responses)). The helpers that send several requests,
such as `iterSearchEsDsl`, `collectMany` and `searchAndCollect`, return their own results.

An Elasticsearch DSL query is the query itself, such as `{ match: { company_name: "Example" } }`, not the whole
request body: a query with a top-level `query` key throws a `RangeError` before any request.

The API limits a query to 15,000 characters. The search functions, their iterators and `searchAndCollect` count the
query as compact JSON in UTF-8 bytes, so a character outside ASCII counts as two to four, and throw a `RangeError`
before any request for a longer one; `bulkCollectEsDsl` does not check the length. To get records by ID, use
`collectMany`, or `bulkCollectIds` for a long list, not a `terms` query on `id`.

### Multi-source Company Data

```ts
import type { MultiSourceCompanyFilters } from "coresignal/types/company-multi-source";

const companies = client.companyMultiSource;

// Collect one record
await companies.collect(12345); // by ID
await companies.collect("example-inc"); // by shorthand name or profile URL
await companies.collect(12345, { fields: ["id", "company_name", "website"] });
await companies.collect(12345, { bundle: ["core_company_data", "financial_information"] });
await companies.enrich({ website: "example.com" });
await companies.enrich({ social_url: "https://social.example.com/example-inc" });

// Search with an Elasticsearch DSL query
const query = { match: { company_name: "Example" } };
await companies.searchEsDsl(query); // the IDs of the matches, a page at a time
await companies.searchEsDsl(query, { items_per_page: 100, sort: ["id"] });
await companies.searchEsDslPreview(query); // a short preview of each match

// Search with filters
const filters: MultiSourceCompanyFilters = { hq_country_iso2: "US", industry: "Software Development" };
await companies.searchFilter(filters);
await companies.searchFilterPreview(filters);
await companies.searchFilter({ hq_country_iso2: "US", industry: null }); // US companies without an industry

// Semantic search: synonyms are added to a match_phrase on the fields the docs list
const semanticQuery = { match_phrase: { "active_job_postings.job_posting_title": "data engineer" } };
const found = await companies.semanticSearchEsDsl(semanticQuery, { threshold: 0.8 });
found.data.results; // the IDs of the matches
found.data.metadata?.synonyms_injected; // the synonyms that were added

// Every search, page after page (see Paging)
for await (const companyId of companies.iterSearchEsDsl(query)) {
  // ...
}
for await (const companyId of companies.iterSearchFilter(filters)) {
  // ...
}
for await (const companyId of companies.iterSemanticSearchEsDsl(semanticQuery)) {
  // ...
}
for await (const preview of companies.iterSearchEsDslPreview(query, { maxPages: 2 })) {
  // ...
}
for await (const preview of companies.iterSearchFilterPreview(filters, { maxPages: 2 })) {
  // ...
}

// Search and collect the full records in one call (see Searching and collecting)
await companies.searchAndCollect(query, { sort: "_score", maxRecords: 10 });
await companies.searchFilterAndCollect(filters, { sort: "last_updated", maxRecords: 10 });

// Collect many records (see Collecting many records)
await companies.collectMany([12345, 12346, 12347]);

// Bulk Collect: the API prepares the records as files (see Bulk Collect)
await companies.bulkCollectIds([12345, 12346, 12347]);
await companies.bulkCollectEsDsl(query, { limit: 1000 });

// Bulk Collect in one call: the records, one by one (see Bulk Collect)
for await (const company of companies.iterBulkCollectIds([12345, 12346, 12347])) {
  // ...
}
for await (const company of companies.iterBulkCollectEsDsl(query, { limit: 1000 })) {
  // ...
}
```

### Multi-source Employee Data

```ts
import type { MultiSourceEmployeeFilters } from "coresignal/types/employee-multi-source";

const employees = client.employeeMultiSource;

// Collect one record
await employees.collect(67890); // by ID
await employees.collect("jane-doe"); // by shorthand name or profile URL
await employees.collect(67890, { fields: ["id", "full_name", "headline"] });
await employees.collect(67890, { bundle: ["core_employee_data", "career_intelligence"] });
await employees.enrich({ social_url: "https://www.example.com/in/jane-doe" });

// Search with an Elasticsearch DSL query
const query = { match_phrase: { headline: "data engineer" } };
await employees.searchEsDsl(query);
await employees.searchEsDslPreview(query);

// Search with filters
const filters: MultiSourceEmployeeFilters = { location_country: "Lithuania", active_experience_title: "Data Engineer" };
await employees.searchFilter(filters);
await employees.searchFilterPreview(filters);

// Semantic search
const semanticQuery = { match_phrase: { active_experience_title: "data engineer" } };
await employees.semanticSearchEsDsl(semanticQuery);

// Every search, page after page
for await (const employeeId of employees.iterSearchEsDsl(query)) {
  // ...
}
for await (const employeeId of employees.iterSearchFilter(filters)) {
  // ...
}
for await (const employeeId of employees.iterSemanticSearchEsDsl(semanticQuery)) {
  // ...
}
for await (const preview of employees.iterSearchEsDslPreview(query, { maxPages: 2 })) {
  // ...
}
for await (const preview of employees.iterSearchFilterPreview(filters, { maxPages: 2 })) {
  // ...
}

// Search and collect the full records in one call
await employees.searchAndCollect(query, { sort: "_score", maxRecords: 10 });
await employees.searchFilterAndCollect(filters, { sort: "last_updated", maxRecords: 10 });

// Collect many records
await employees.collectMany([67890, 67891, "jane-doe"]);

// Bulk Collect
await employees.bulkCollectIds([67890, 67891]);
await employees.bulkCollectEsDsl(query, { limit: 1000 });

// Bulk Collect in one call
for await (const employee of employees.iterBulkCollectIds([67890, 67891])) {
  // ...
}
for await (const employee of employees.iterBulkCollectEsDsl(query, { limit: 1000 })) {
  // ...
}
```

### Multi-source Jobs Data

```ts
const jobs = client.jobMultiSource;

// Collect one record
await jobs.collect(424242); // by ID, also as a string of digits
await jobs.collect(424242, { fields: ["id", "title", "company_name"] });

// Search with an Elasticsearch DSL query
const query = { match_phrase: { title: "product manager" } };
await jobs.searchEsDsl(query);
await jobs.searchEsDslPreview(query);

// Semantic search
await jobs.semanticSearchEsDsl(query);

// Every search, page after page
for await (const jobId of jobs.iterSearchEsDsl(query)) {
  // ...
}
for await (const jobId of jobs.iterSemanticSearchEsDsl(query)) {
  // ...
}
for await (const preview of jobs.iterSearchEsDslPreview(query, { maxPages: 2 })) {
  // ...
}

// Search and collect the full records in one call
await jobs.searchAndCollect(query, { sort: "_score", maxRecords: 10 });

// Collect many records
await jobs.collectMany([424242, 424243]);

// Bulk Collect
await jobs.bulkCollectIds([424242, 424243]);
await jobs.bulkCollectEsDsl(query, { limit: 1000 });

// Bulk Collect in one call
for await (const job of jobs.iterBulkCollectIds([424242, 424243])) {
  // ...
}
for await (const job of jobs.iterBulkCollectEsDsl(query, { limit: 1000 })) {
  // ...
}
```

### Company Posts

Post IDs are longer than a JavaScript number holds exactly. The searches return them as strings, every Posts function
takes them as strings, and a collected post's `id` is a string of the digits the API sent. Collecting a post costs 1
credit; the searches are free. Posts have no preview and no Bulk Collect. The Posts filters do not take `null`:
`searchFilter` and `iterSearchFilter` throw a `RangeError` for one before any request, so leave a filter out to search
without it. `searchAndCollect` and `searchFilterAndCollect` work as on the multi-source datasets (see
[Searching and collecting](#searching-and-collecting)) and keep the post IDs as strings, in a
`PostSearchAndCollectResult` whose `resume` is a `PostSearchAndCollectResume`.

```ts
import type { PostCompanyFilters } from "coresignal/types/company-post";

const companyPosts = client.companyPost;

// Collect one post
const post = await companyPosts.collect("7535541960690840123"); // by ID, as the searches return it
post.data.id; // "7535541960690840123"
await companyPosts.collect("7535541960690840123", { fields: ["id", "article_body", "date_published"] });

// Search with an Elasticsearch DSL query
const query = { match: { article_body: "hiring" } };
const found = await companyPosts.searchEsDsl(query, { sort: ["id"] });
found.data; // the IDs of the matches, as strings

// Search with filters
const filters: PostCompanyFilters = { article_body: "hiring", date_published_gte: "2026-01-01" };
await companyPosts.searchFilter(filters);

// Every search, page after page
for await (const postId of companyPosts.iterSearchEsDsl(query)) {
  // ...
}
for await (const postId of companyPosts.iterSearchFilter(filters, { sort: "id" })) {
  // ...
}

// Collect many posts
await companyPosts.collectMany(found.data);

// Search and collect in one call
const run = await companyPosts.searchAndCollect(query, { sort: "id", maxRecords: 100 });
run.records; // each post under its ID, as a string
await companyPosts.searchFilterAndCollect(filters, { sort: "last_updated", maxRecords: 100 });
```

### Employee Posts

The same functions as Company Posts, with the employee posts filters.

```ts
import type { PostEmployeeFilters } from "coresignal/types/employee-post";

const employeePosts = client.employeePost;

// Collect one post
await employeePosts.collect("7535547851901280123");
await employeePosts.collect("7535547851901280123", { fields: ["id", "author_name", "article_body"] });

// Search with an Elasticsearch DSL query
const query = { match: { article_body: "product launch" } };
const found = await employeePosts.searchEsDsl(query);

// Search with filters
const filters: PostEmployeeFilters = { comments_body: "congratulations", date_published_gte: "2026-01-01" };
await employeePosts.searchFilter(filters);

// Every search, page after page
for await (const postId of employeePosts.iterSearchEsDsl(query)) {
  // ...
}
for await (const postId of employeePosts.iterSearchFilter(filters)) {
  // ...
}

// Collect many posts
await employeePosts.collectMany(found.data);

// Search and collect in one call
await employeePosts.searchAndCollect(query, { sort: "id", maxRecords: 100 });
await employeePosts.searchFilterAndCollect(filters, { sort: "last_updated", maxRecords: 100 });
```

## Responses

A function that sends one request and returns its data, such as `collect` or `searchEsDsl`, returns an `ApiResponse`:

| Field                               | What it holds                                                              |
| ----------------------------------- | -------------------------------------------------------------------------- |
| `data`                              | The response body, exactly as the API sent it.                             |
| `creditsRemaining`                  | Remaining credit balance after this request.                               |
| `creditsCharged`                    | Credits this request deducted, or `null` when the API did not send them.   |
| `totalResults`, `totalPages`        | Total number of matching results and pages.                                |
| `nextPageAfter`                     | The cursor for the next page of a search, or `null` on the last page.      |
| `snapshotToken`                     | The token that keeps preview pages on one snapshot of the results.         |
| `correlationId`                     | The ID of this request, to give support, or `null` when the API sent none. |
| `headers`, `statusCode`, `attempts` | All headers, the status code, and how many times the request was sent.     |

A header the API did not send gives `null` in these fields and is missing from `headers`, which has every header
with a lowercase name. `data` holds plain objects and arrays, with one exception: a collected post's `id` is a string,
so it keeps every digit (see [Company Posts](#company-posts)). The types in `coresignal/types/company-multi-source`,
`coresignal/types/employee-multi-source`, `coresignal/types/job-multi-source`, `coresignal/types/company-post` and
`coresignal/types/employee-post` give editors and the compiler the field names, and `coresignal/types` holds the types
every dataset shares and the types of a collected post, `CompanyPostRecord` and `EmployeePostRecord`. Every field is
optional. Fields named after the professional network are left out of the types, but `data` still holds them: read
them after casting `data` to `Record<string, unknown>`.

A value read from `headers` is typed `string | undefined`, as in Node.js's own header types. Every header that
`headers` lists has a value, so cast it to pass them all on:

```ts
const response = await client.companyMultiSource.collect(12345);

response.headers["x-total-pages"]; // undefined: a collect response has no pages
const forwarded = new Headers(response.headers as Record<string, string>);
```

## Paging

A search returns up to 1,000 IDs per page. Each search function has an `iter` version that follows the API's
`nextPageAfter` cursor for you:

```ts
const query = { match: { industry: "Software Development" } };

for await (const companyId of client.companyMultiSource.iterSearchEsDsl(query)) {
  console.log(companyId); // one ID at a time; each page is requested when the loop needs it
}
```

Use `pages()` to work one page at a time, with each page's headers:

```ts
for await (const page of client.companyMultiSource.iterSearchEsDsl(query).pages()) {
  console.log(page.data.length, page.totalResults, page.creditsRemaining);
}
```

Preview iterators page through one snapshot of the results, up to page 50. Each preview page is charged
([Credits](https://docs.coresignal.com/api-introduction/credits)), and without `maxPages` a preview iterator requests
up to 50 pages. `maxPages` limits how many pages are requested:

```ts
for await (const preview of client.companyMultiSource.iterSearchEsDslPreview(query, { maxPages: 2 })) {
  console.log(preview.company_name);
}
```

## Searching and collecting

`searchAndCollect` searches with an Elasticsearch DSL query and collects the full record of each match, in the order
of `sort`, until it has `maxRecords` records:

```ts
const query = { match: { company_name: "Example" } };

// The 10 best matches
const result = await client.companyMultiSource.searchAndCollect(query, { sort: "_score", maxRecords: 10 });

for (const [companyId, company] of result.records) {
  console.log(companyId, company.company_name);
}

result.totalResults; // how many companies the query matched
result.creditsUsed; // the credits this call used
```

- `sort` and `maxRecords` are required. `sort` is one field name, sent as given, such as `"_score"` for the best
  matches first or `"id"`. A query with its own `sort` throws a `RangeError`.
- Each record uses one `collect` request, charged like any other. A record that cannot be collected, such as one
  removed since the search, is listed in `result.errors`, and the next match is taken instead.
- Requests are spaced to `requestsPerSecond`, 5 by default. Set it to your plan's rate limit.
- A `PaymentRequiredError`, `AuthenticationError`, `RateLimitError`, `TransportError`, `RequestValidationError`, a
  third `ServerError` in a row or an error from a search request stops the run. It returns the records collected so
  far, with the error in `result.stoppedBy`, and the records that failed last are tried first when it is resumed. A
  record whose request may have reached the API before the connection failed is listed in `result.errors` instead,
  so a resume does not send it again.
- A `RequestValidationError` before any record was collected, such as for a misspelled field in `fields`, is thrown.
- `result.resume` carries on where the run stopped, after an error or to collect the next `maxRecords` records. Pass
  it with the same query and sort. It is `null` when every match was tried:

```ts
import type { MultiSourceCompanyResponseModel } from "coresignal/types/company-multi-source";

const companies = client.companyMultiSource;
const collected = new Map<number, MultiSourceCompanyResponseModel>();

let result = await companies.searchAndCollect(query, { sort: "id", maxRecords: 500 });
for (const [id, company] of result.records) collected.set(id, company);
while (result.stoppedBy === null && result.resume !== null) {
  // the next 500
  result = await companies.searchAndCollect(query, { sort: "id", maxRecords: 500, resume: result.resume });
  for (const [id, company] of result.records) collected.set(id, company);
}
```

For company and employee data, `searchFilterAndCollect` does the same with the filters of `searchFilter` instead of a
query. Supported `sort` values are `"id"` and `"last_updated"`:

```ts
const result = await client.companyMultiSource.searchFilterAndCollect(
  { hq_country_iso2: "US", industry: "Software Development" },
  { sort: "last_updated", maxRecords: 100 },
);
```

## Agentic Search

`client.agenticSearch.getQueryByNlQuery` turns a plain-English prompt into an Elasticsearch DSL query and counts the
records it matches, before collecting any. Check the count, then collect as many records as you need:

```ts
const found = await client.agenticSearch.getQueryByNlQuery(
  "Software companies in Germany with more than 200 employees",
  { entity: "company" },
);
console.log(found.totalResults); // how many companies the query matches

const result = await client.companyMultiSource.searchAndCollect(found.query, { sort: found.sort, maxRecords: 100 });
```

- `mode` is `"fast"`, optimized for speed and the default, or `"advanced"`, for more complex prompts and slower. Both
  take the same parameters and return the same result.
- `entity` is `"employee"`, `"company"` or `"job"`, or `"auto"` to detect it from the prompt. Without it, employee
  data is searched. `threshold`, from 0 to 1, is the minimum similarity for a synonym to be added to the search.
- Generating the query is charged ([Pricing](https://docs.coresignal.com/pricing)). The search that counts its
  matches is not. If that search fails or is cancelled, the query is still returned, with the error in
  `found.searchError` and `found.totalResults` set to `null`.
- `found.query` has no sort. The field the query sorts by is in `found.sort`, or `"_score"` when it names none.
- `maxRecords: 100` collects the first 100 matches in the order of `found.sort`. They are the top 100 by a field only
  when the prompt asks for that order, such as "the 100 largest software companies in Germany by employee count".
  Otherwise the sort is `"_score"`, which ranks records by how well they match the query, not by size, date or any
  other field.
- Every sort field except `id` sorts in descending order, and `id` in ascending order. A prompt that asks for the
  smallest, fewest or oldest records still gets the largest, most or newest first, or the `"_score"` order.

`found.entity` names the data the query searches. With `entity: "auto"`, collect from the dataset it names. When the
account runs out of credits, top up and carry on with `resume`: running the query again would pay again for the
records already collected.

```ts
import { PaymentRequiredError } from "coresignal";

const found = await client.agenticSearch.getQueryByNlQuery("Data engineers in Berlin", { entity: "auto" });
const dataset = {
  company: client.companyMultiSource,
  employee: client.employeeMultiSource,
  job: client.jobMultiSource,
}[found.entity];

const result = await dataset.searchAndCollect(found.query, { sort: found.sort, maxRecords: 500 });
if (result.stoppedBy instanceof PaymentRequiredError && result.resume !== null) {
  // top up the account, then collect the rest
  const rest = await dataset.searchAndCollect(found.query, {
    sort: found.sort,
    maxRecords: 500 - result.records.size,
    resume: result.resume,
  });
}
```

## Collecting many records

`collectMany` collects a list of records in the order given. Each ID is one `collect` request, charged like any
other:

```ts
const result = await client.companyMultiSource.collectMany([12345, 12346, 12347], { fields: ["id", "company_name"] });

result.records; // Map { 12345 => {...}, 12347 => {...} }
result.errors; // Map { 12346 => NotFoundError }
result.notCollected; // the IDs not tried after the run stopped
result.stoppedBy; // the error that stopped the run, or null
```

- Each record is collected once, even when its ID is given twice or in two forms, such as `1` and `"1"`.
- Pass the IDs themselves. A semantic search page's `data` holds them in `results`, which may be missing, so pass
  `page.data.results ?? []`. A single string, a `Map` or an object that is not iterable throws a `TypeError`.
- An ID that fails does not stop the others. A `PaymentRequiredError`, `AuthenticationError` or `RateLimitError` does,
  and so does a third `ServerError` in a row: later IDs would fail the same way, so they are listed in `notCollected`.
  The error that stopped the run is in `result.stoppedBy` too.
- The results come back when the run ends. Collect long lists in batches, for example, one search page at a time,
  and keep each batch's records before the next page:

```ts
import type { MultiSourceCompanyResponseModel } from "coresignal/types/company-multi-source";

const collected = new Map<number | string, MultiSourceCompanyResponseModel>();
let pages = 0;
for await (const page of client.companyMultiSource.iterSearchEsDsl(query).pages()) {
  const result = await client.companyMultiSource.collectMany(page.data);
  for (const [id, company] of result.records) collected.set(id, company);
  pages += 1;
  if (pages === 3) break; // the first 3 pages
}
```

## Credit limit

`collectMany`, `searchAndCollect` and `searchFilterAndCollect` take `maxCredits`, the most credits the run may be
charged:

```ts
import { CreditLimitError } from "coresignal";

const query = { match: { company_name: "Example" } };
const result = await client.companyMultiSource.searchAndCollect(query, {
  sort: "_score",
  maxRecords: 1000,
  maxCredits: 500,
});

if (result.stoppedBy instanceof CreditLimitError) {
  console.log(result.stoppedBy.creditsCharged); // the credits the run was charged
}
```

- The run adds up the `x-credits-charged` header of its collects. Before each request, it checks whether the credits
  charged so far plus the charge of the last collect would go over `maxCredits`, and stops without sending it if so.
- The first collect is always sent, since its charge is not known before. With a `maxCredits` lower than the charge
  of one record, the run stops after the first record.
- A stopped run returns a `CreditLimitError` in `result.stoppedBy`. `searchAndCollect` keeps the IDs it did not
  collect in `result.resume`, and `collectMany` lists them in `result.notCollected`.
- A collect that fails without a response, such as after a read timeout, may still have been charged but is not
  counted. `searchAndCollect` stops there; `collectMany` goes on with the next ID.
- Each run counts only its own charges: a resumed run starts again from 0.
- Without `maxCredits`, the run has no limit. A `maxCredits` that is not a whole number of 1 or more throws a
  `RangeError`.

## Bulk Collect

Bulk Collect gets many records in one request: up to 10,000 records by ID, or the records an Elasticsearch DSL query
matches. The API prepares them as files. `iterBulkCollectIds` and `iterBulkCollectEsDsl` do every step in one call and
give the records one by one, each with the same fields as `collect` returns:

```ts
import { appendFile } from "node:fs/promises";

for await (const company of client.companyMultiSource.iterBulkCollectEsDsl(query, { limit: 1000 })) {
  await appendFile("companies.jsonl", `${JSON.stringify(company)}\n`);
}
```

- They start the request, wait for its files, download each file to a temporary file, deleted after, and read the
  records out of it, so a large export is never in memory at once.
- `iterBulkCollectIds` collects each ID once. More than 10,000 IDs are sent as several requests of up to 10,000, one
  after another: the next starts only once the loop has gone through the records of the one before, so leaving the
  loop early starts no more requests. Each request is charged when it starts.
- A request that fails, such as one the account does not have enough credits for, throws after the records of the
  requests before it; with several requests, one that matched no records is skipped. When no request matched any
  records, they throw `NoRecordsError`, a `NotFoundError`, so you can tell an empty result from a failure: any other
  404, such as a file that is not found, is a plain `NotFoundError`. Once a request has started, its other errors keep
  their type and carry its ID in `requestId`, so `client.dataRequests` can still wait for it and download its files;
  `NoRecordsError` has none, since there are no files to download. A file that cannot be read throws a
  `CoresignalError` with the error as its `cause`.

```ts
import { NoRecordsError } from "coresignal";

const companies: unknown[] = [];
try {
  for await (const company of client.companyMultiSource.iterBulkCollectEsDsl(query, { limit: 100 })) {
    companies.push(company);
  }
} catch (error) {
  if (!(error instanceof NoRecordsError)) {
    throw error;
  }
}
```

Pass `onProgress` to see how a wait is going. It is called with a `WaitProgress` after each check that finds a
request's files not ready yet: the request's `requestId`, the number of checks so far as `polls`, and the milliseconds
waited as `waited`. A promise it returns is awaited before the next check, and an error it throws ends the wait.
`waitForFiles` throws that error as it is; here, it comes back as the `cause` of a `CoresignalError` with the request's
ID in `requestId`. `waitForFiles` takes `onProgress` too:

```ts
const companies = client.companyMultiSource.iterBulkCollectIds([12345, 12346], {
  onProgress: ({ requestId, waited }) => {
    console.log(`Request ${requestId}: not ready after ${Math.round(waited / 1000)} seconds`);
  },
});

for await (const company of companies) {
  console.log(company.id);
}
```

To keep the files as the API sends them, run the steps yourself: start a request on a dataset, wait for its files,
then save them:

```ts
import { basename } from "node:path";

const started = await client.companyMultiSource.bulkCollectEsDsl(query, { limit: 1000 });
const requestId = started.data.request_id ?? "";

for (const fileName of await client.dataRequests.waitForFiles(requestId)) {
  await client.dataRequests.download(requestId, fileName, basename(fileName));
}
```

- `bulkCollectIds` takes up to 10,000 IDs, each given once. `bulkCollectEsDsl` takes the same `query` as
  `searchEsDsl`. A request that matches more than 10,000 records fails, so set a `limit` for a broad query.
- Credits are deducted for the records a request matches, as the
  [Bulk Collect](https://docs.coresignal.com/api-introduction/requests/bulk-collect) page describes.
- Pass `webhook_url` to get notified when the data request is ready.
- A `bulkCollectEsDsl` request identical to one still in progress, with the same query, `limit` and `webhook_url`,
  throws an `APIStatusError` with status 409. Any other repeat, a repeated `bulkCollectIds` included, starts a new
  request that is charged again, so a request sent again after a `TransportError` may be charged twice.
- `waitForFiles` checks every 10 seconds and throws a `DOMException` named `TimeoutError` after half an hour. Change
  that with `pollInterval` and `maxWait`, in milliseconds.
- `download` saves a file as the API sends it, gzip-compressed JSON, to a path, as a string or a `file:` URL, or into
  a `WritableStream`. A path gets the file only once all of it has arrived. A `WritableStream` stays open for you to
  close. Each file can be downloaded for 30 days.

`files` checks once, without waiting. Its `data` lists the files in `data_request_files` once the data is ready, and
has no `data_request_files` before that:

```ts
const check = await client.dataRequests.files(requestId);
check.data.data_request_files; // undefined until the data is ready
```

## Errors and retries

Every error from the API or the connection is a `CoresignalError`, and so is a missing or invalid API key when the
client is created. An invalid argument throws a `RangeError`. IDs of the wrong type in `collectMany` and
`bulkCollectIds`, a `download` destination of the wrong type, and a `WritableStream` destination that a writer has
locked, throw a `TypeError`. When the API answers with an error status, the error is an `APIStatusError`, with the
API's own message in `message`, and its `statusCode`, `body` and `headers`:

| Error                               | Status                                                                  |
| ----------------------------------- | ----------------------------------------------------------------------- |
| `RequestValidationError`            | 400, 422                                                                |
| `AuthenticationError`               | 401, 403                                                                |
| `PaymentRequiredError`              | 402                                                                     |
| `NotFoundError`                     | 404                                                                     |
| `NoRecordsError`, a `NotFoundError` | 404 when `iterBulkCollectIds` or `iterBulkCollectEsDsl` matched nothing |
| `RateLimitError`                    | 429                                                                     |
| `ServerError`                       | 500 and above                                                           |
| `APIStatusError`                    | Any other error status                                                  |

A `TransportError` means no answer came back, for example because the connection failed.

A 401, 402, 403 or 429 error also has a `hint` that says what to do next, such as checking the API key or getting
more credits. It is a field of its own, so `message` stays the API's, and Node prints it with the error's other fields.
Any other error has `hint` set to `null`.

An `APIStatusError` also has `correlationId`, the ID of the request, or `null` when the response did not carry one.
Include it when you contact support about the call.

```ts
import { NotFoundError, PaymentRequiredError } from "coresignal";

try {
  await client.companyMultiSource.collect(12345);
} catch (error) {
  if (error instanceof NotFoundError) {
    console.log("No such company");
  } else if (error instanceof PaymentRequiredError) {
    console.log(error.message);
  } else {
    throw error;
  }
}
```

A request is retried automatically only when it cannot have run: a 429 or 503 response, a refused connection, or a
connection timeout. Before each retry the client waits a random time between half and all of a delay that starts at 0.5
seconds and doubles each time, up to 60 seconds, so clients that fail together do not all retry at once. When the API
says how long to wait, the client waits exactly that long instead; when that is more than 60 seconds, the request is not
retried and the error is thrown at once, with the wait in milliseconds in `retryAfter`. Any other failure is thrown at
once, so your code decides whether to send the request again.

By default a request is retried up to 2 times, and each step of a request may take up to 60 seconds: waiting for the
response to start, and each wait for more of it. Change the defaults on the client, or for one request. Durations are
in milliseconds:

```ts
import { Coresignal } from "coresignal";

const client = new Coresignal({ timeout: 30_000, maxRetries: 5 });
await client.companyMultiSource.collect(12345, {}, { timeout: 120_000, maxRetries: 0 });
```

Node.js's `fetch` gives up connecting after 10 seconds, and the client retries a request that could not connect. A
`timeout` of 10 seconds or less can also stop a request while it is still connecting, and such a request is not
retried, because the client cannot tell whether it reached the API.

## Cancelling a call

Pass an `AbortSignal` as `signal` to cancel a call. An aborted call rejects with the signal's `reason`, as `fetch`
does, and is not retried. The request in flight stops, and so does any wait before a retry, between polls of a Bulk
Collect request or between the requests of `searchAndCollect`. Iterators and the one-call Bulk Collect pass the signal
to every request they send:

```ts
await client.companyMultiSource.collect(12345, {}, { signal: AbortSignal.timeout(5_000) });
```

A cancelled `searchAndCollect` or `collectMany` call returns none of the records it collected, though each `collect`
request was charged. To stop a `searchAndCollect` run early and keep its records, set `maxRecords`, and carry on later
with `resume`. A `getQueryByNlQuery` call cancelled while it counts the matches still returns the query it paid for,
with the cancel in `searchError`.

A Bulk Collect request cancelled after it started keeps running in the API, but the one-call Bulk Collect does not
return its `request_id`. To keep a request you may cancel, start it with `bulkCollectIds` or `bulkCollectEsDsl`, which
return its `request_id`, and wait for it with `client.dataRequests`.

## Your own fetch

Pass a `fetch` function as `fetch` to send the requests through it, for example one that goes through a proxy. Only
that client uses it. The client still sends its own URL, API key, identifying headers and timeout with every request,
and asks `fetch` not to follow redirects, so the API key never goes to another host.

Your function must pass on everything in `init`, adding its own settings to it if it needs any, such as a proxy
`dispatcher`: `(input, init) => fetch(input, { ...init, dispatcher })`. The timeout, the call's `signal` and the
redirect setting reach the request only through `init`, so a function that builds a new `init` loses them, and a
redirect could then take the API key to another host. It must also return a standard `Response` whose `body` is a web
`ReadableStream`, as the global `fetch` does.

## Debug log

Give the client a `logger`, such as `console`, and it writes one line for each attempt at a request. Without one,
nothing is written:

```ts
import { Coresignal } from "coresignal";

const client = new Coresignal({ logger: console });
await client.companyMultiSource.collect(12345);
// GET /cdapi/v2/company_multi_source/collect/12345: 429 in 84 ms, attempt 1, retrying in 372 ms { method: 'GET', ... }
// GET /cdapi/v2/company_multi_source/collect/12345: 200 in 212 ms, attempt 2 { method: 'GET', ... }
```

When the attempt's answer carries a correlation ID, the line names it after the attempt number, such as
`attempt 1, correlation ID 8f14e45fceea167a5a36dedd4bea2543`, so the ID of every attempt is in the log, not only the
last one's.

The client calls the logger's `debug` with the line and its parts, a `LogFields` object: `method`, `path`, `attempt`,
`statusCode`, `duration` and `retryIn` in milliseconds, `error`, the text of a failure that got no response, and
`correlationId`. A part that does not apply is `null`. The path is written without its query string, and a collect by
profile URL or shorthand name shows `<profile>` in its place, so a line never holds what you searched or collected by,
the API key, or a request or response body. An error the logger throws, or a promise it returns that rejects, is
ignored, so logging never stops a request.

## Versioning

The SDK follows [Semantic Versioning](https://semver.org/):

- While the version is 0.x, a release that breaks the SDK's interface raises the minor version. From 1.0.0 on, it
  raises the major version.
- The interface is the client, its endpoint groups (`CompanyMultiSource`, `EmployeeMultiSource`, `JobMultiSource`,
  `CompanyPost`, `EmployeePost`, `DataRequests` and `AgenticSearch`), their functions and parameters, `ApiResponse`,
  `Paginator`, `CollectManyResult`, `SearchAndCollectResult`, `SearchAndCollectResume`, `NlQueryResult`, the types in
  `coresignal/types` and the error classes.
- What the SDK generates from the API's specification follows the API: the fields in responses, the filters, the
  `bundle` values and the type names in `coresignal/types/company-multi-source`,
  `coresignal/types/employee-multi-source`, `coresignal/types/job-multi-source`, `coresignal/types/company-post` and
  `coresignal/types/employee-post`. When the API adds, removes or renames one of these, the SDK changes with it without
  a major release.
- A function or parameter is removed only after it has been marked `@deprecated`, naming its replacement, and has
  emitted a `DeprecationWarning` for at least one minor release.
- A Node.js version is dropped only in a minor release, after its end of life.

`VERSION`, exported by the package, is the version you have installed. Every release is listed in the
[changelog](https://github.com/Coresignal-com/coresignal-sdk-typescript/blob/main/CHANGELOG.md).

## Support

Do you have questions about setting the SDK up or about our pricing?
[Contact us](https://coresignal.com/contact-us/?utm_source=sdk_readme&utm_medium=referral&utm_campaign=sdk_launch_typescript&utm_content=contact_us).

## About Coresignal

[Coresignal](https://coresignal.com/?utm_source=sdk_readme&utm_medium=referral&utm_campaign=sdk_launch_typescript&utm_content=homepage)
is a public web data provider that offers multi-source data on companies, jobs, and employees for organizations
worldwide in investment, sales tech, HR tech, market research, and beyond.

## License

MIT. See [LICENSE](https://github.com/Coresignal-com/coresignal-sdk-typescript/blob/main/LICENSE).
