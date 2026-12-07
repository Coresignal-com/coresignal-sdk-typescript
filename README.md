# Coresignal TypeScript SDK

[![npm](https://img.shields.io/npm/v/coresignal)](https://www.npmjs.com/package/coresignal)
[![Node.js version](https://img.shields.io/node/v/coresignal)](https://www.npmjs.com/package/coresignal)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/Coresignal-com/coresignal-sdk-typescript/blob/main/LICENSE)

[![20% off Coresignal's B2B Data and Agentic Search APIs with promo code SDK20](https://cdn.prod.website-files.com/65cdf74a7bd27bfabec90175/6b111a5d554109b643a04de7_Python%20SDK_GitHub%20banner_F2%20midnight%20navy%20%282%29.png)](https://dashboard.coresignal.com/sign-up?utm_source=sdk_readme&utm_medium=referral&utm_campaign=sdk_launch_typescript&utm_content=promo_banner)

The official TypeScript SDK for the
[Coresignal API](https://docs.coresignal.com/?utm_source=sdk_readme&utm_medium=referral&utm_campaign=sdk_launch_typescript&utm_content=docs).
Access multi-source company, employee, and jobs data, plus Agentic Search, without writing the plumbing yourself.

- One simple function for every API request
- Responses in JSON, with TypeScript types
- Automatic retries and clear error messages
- Big searches and bulk record collection handled for you

## Table of contents

- [Installation](#installation)
- [Authentication](#authentication)
- [Quick start](#quick-start)
- [Datasets](#datasets)
- [Responses](#responses)
- [Paging](#paging)
- [Searching and collecting](#searching-and-collecting)
- [Agentic Search](#agentic-search)
- [Collecting many records](#collecting-many-records)
- [Bulk Collect](#bulk-collect)
- [Errors and retries](#errors-and-retries)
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

## Datasets

Each dataset has its own group on the client, with one function per endpoint. A function takes the record's ID or the
query first, then an object of the API's parameters, named as in the API, then the request options. A parameter you
leave out is not sent, so the API's default applies. The request options, `timeout` and `maxRetries`, apply to that one
request.

Each endpoint function returns an `ApiResponse`: `data` is the response body, and its other fields hold what came with
it, such as `totalResults` or `creditsRemaining` (see [Responses](#responses)). The helpers that send several requests,
such as `iterSearchEsDsl`, `collectMany` and `searchAndCollect`, return their own results.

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
```

## Responses

A function that sends one request and returns its data, such as `collect` or `searchEsDsl`, returns an `ApiResponse`:

| Field                               | What it holds                                                            |
| ----------------------------------- | ------------------------------------------------------------------------ |
| `data`                              | The response body, exactly as the API sent it.                           |
| `creditsRemaining`                  | Remaining credit balance after this request.                             |
| `creditsCharged`                    | Credits this request deducted, or `null` when the API did not send them. |
| `totalResults`, `totalPages`        | Total number of matching results and pages.                              |
| `nextPageAfter`                     | The cursor for the next page of a search, or `null` on the last page.    |
| `snapshotToken`                     | The token that keeps preview pages on one snapshot of the results.       |
| `headers`, `statusCode`, `attempts` | All headers, the status code, and how many times the request was sent.   |

A header the API did not send gives `null` in these fields and is missing from `headers`, which has every header
with a lowercase name. `data` holds plain objects and arrays. The types in `coresignal/types/company-multi-source`,
`coresignal/types/employee-multi-source` and `coresignal/types/job-multi-source` give editors and the compiler the
field names, and `coresignal/types` holds the types every dataset shares. Every field is optional. Fields named after
the professional network are left out of the types, but `data` still holds them: read them after casting `data` to
`Record<string, unknown>`.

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
  matches is not. If that search fails, the query is still returned, with the error in `found.searchError` and
  `found.totalResults` set to `null`.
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
```

- Each record is collected once, even when its ID is given twice or in two forms, such as `1` and `"1"`.
- Pass the IDs themselves. A semantic search page's `data` holds them in `results`, which may be missing, so pass
  `page.data.results ?? []`. A single string, a `Map` or an object that is not iterable throws a `TypeError`.
- An ID that fails does not stop the others. A `PaymentRequiredError`, `AuthenticationError` or `RateLimitError` does,
  and so does a third `ServerError` in a row: later IDs would fail the same way, so they are listed in `notCollected`.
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

## Bulk Collect

Bulk Collect gets many records in one request: up to 10,000 records by ID, or the records an Elasticsearch DSL query
matches. The API prepares them as files. Start a request on a dataset, wait for its files, then save them:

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

| Error                    | Status                 |
| ------------------------ | ---------------------- |
| `RequestValidationError` | 400, 422               |
| `AuthenticationError`    | 401, 403               |
| `PaymentRequiredError`   | 402                    |
| `NotFoundError`          | 404                    |
| `RateLimitError`         | 429                    |
| `ServerError`            | 500 and above          |
| `APIStatusError`         | Any other error status |

A `TransportError` means no answer came back, for example because the connection failed.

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
connection timeout. The client waits 0.5 seconds before the first retry and doubles the wait each time, up to 60
seconds. When the API says how long to wait, the client waits that long instead; when that is more than 60 seconds,
the request is not retried and the error is thrown at once, with the wait in milliseconds in `retryAfter`. Any other
failure is thrown at once, so your code decides whether to send the request again.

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

## Versioning

The SDK follows [Semantic Versioning](https://semver.org/):

- While the version is 0.x, a release that breaks the SDK's interface raises the minor version. From 1.0.0 on, it
  raises the major version.
- The interface is the client, its endpoint groups (`CompanyMultiSource`, `EmployeeMultiSource`, `JobMultiSource`,
  `DataRequests` and `AgenticSearch`), their functions and parameters, `ApiResponse`, `Paginator`, `CollectManyResult`,
  `SearchAndCollectResult`, `SearchAndCollectResume`, `NlQueryResult`, the types in `coresignal/types` and the error
  classes.
- What the SDK generates from the API's specification follows the API: the fields in responses, the filters, the
  `bundle` values and the type names in `coresignal/types/company-multi-source`,
  `coresignal/types/employee-multi-source` and `coresignal/types/job-multi-source`. When the API adds, removes or
  renames one of these, the SDK changes with it without a major release.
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
