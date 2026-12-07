# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 0.1.0-rc.1 - 2026-12-07

### Added

- A README with installation, authentication, examples of every function of each dataset, responses, paging,
  searching and collecting, Agentic Search, collecting many records, Bulk Collect, errors and retries, and the
  versioning policy.
- `Coresignal` client for Node.js 22 or newer, with ESM and CommonJS builds and their type declarations, and no
  runtime dependencies: requests go through the global `fetch`. The API key is taken from `apiKey` or the
  `CORESIGNAL_API_KEY` environment variable. `baseUrl` is the address of the API without `/cdapi`,
  `https://api.coresignal.com` by default; spaces and line breaks around it are removed. `timeout` is 60,000
  milliseconds for each step of a request by default, and `maxRetries` is 2. The package exports the client,
  `Paginator`, the error classes and `VERSION` as values, and the client's endpoint groups, such as
  `CompanyMultiSource`, as types.
- Automatic retries only for requests that cannot have run: 429 and 503 responses, refused connections and connection
  timeouts. The wait starts at 0.5 seconds and doubles up to 60 seconds, and the API's `Retry-After` is followed for
  up to 60 seconds. Other failures are thrown at once.
- Typed errors that keep the server's message unchanged, with the status, body, headers, number of attempts and the
  wait the API asked for, in milliseconds. An invalid argument throws a `RangeError`. In `collectMany` and
  `bulkCollectIds`, IDs that are not numbers or strings, or not in an array or another iterable, throw a `TypeError`,
  and so does a `download` destination that is neither a path nor a `WritableStream`, or is a `WritableStream` that a
  writer has locked.
- `client.companyMultiSource` with one function per multi-source company endpoint: `collect` (by ID, profile URL or
  shorthand name), `enrich` (by `website` or `social_url`), `searchEsDsl`, `searchEsDslPreview`, `searchFilter`,
  `searchFilterPreview` and `semanticSearchEsDsl`. Each takes the API's parameters as the API spells them, and request
  options with `timeout` and `maxRetries` for that one request. A filter set to `null` finds the companies without a
  value for it.
- `client.employeeMultiSource` with one function per multi-source employee endpoint: `collect` (by ID, profile URL or
  shorthand name), `enrich` (by `social_url`), `searchEsDsl`, `searchEsDslPreview`, `searchFilter`,
  `searchFilterPreview` and `semanticSearchEsDsl`. A filter set to `null` finds the employees without a value for it.
- `client.jobMultiSource` with one function per multi-source job endpoint: `collect` (by job ID), `searchEsDsl`,
  `searchEsDslPreview` and `semanticSearchEsDsl`.
- An `iter` version of every search function, returning a `Paginator`. Looping over it with `for await` gives each
  result, and `pages()` gives each page's full response with its headers. The search iterators follow
  `nextPageAfter` from page to page; the preview iterators page on one snapshot, stop after the last result, at an
  empty page, after page 50 or after `maxPages`, and fetch each page only once. Requests are sent only as the loop
  needs them.
- `collectMany` on every dataset: it collects each record once, in the order given, also when its ID comes in more
  than one form such as `1` and `"1"`, and returns a `CollectManyResult` with the records and the errors by ID, in
  `Map`s. It stops at the first `PaymentRequiredError`, `AuthenticationError` or `RateLimitError`, or at a third
  `ServerError` in a row, and lists the IDs it did not try. A single string, a `Map` or an object that is not
  iterable throws a `TypeError`.
- `searchAndCollect` on every dataset: it searches with an Elasticsearch DSL query and collects the full record of
  each match in the order of the required `sort`, until it has the required `maxRecords` records, spacing its
  requests to `requestsPerSecond` (5 by default). It returns a `SearchAndCollectResult` with the records, the errors
  by ID, the number of matches, the credits used and the error that stopped the run, if any, and a
  `SearchAndCollectResume` to carry on from where it stopped. A query with its own sort throws a `RangeError`, and so
  does a `resume` of `null`, from a run that tried every match. `searchFilterAndCollect` on company and employee data
  does the same with the filters of `searchFilter`.
- `client.agenticSearch.getQueryByNlQuery`: Agentic Search generates an Elasticsearch DSL query from a prompt, with
  the `fast` or the `advanced` mode, and a free search counts its matches. No record is collected. It returns an
  `NlQueryResult` with the data the query searches, the query, its sort, the count and the credits remaining, ready
  for that dataset's `searchAndCollect`. `AgenticSearchMode` and `AgenticSearchEntity` are in `coresignal/types`.
- Bulk Collect on every dataset: `bulkCollectIds` for up to 10,000 IDs, and `bulkCollectEsDsl` for the records a
  query matches, with an optional `limit`. Both take an optional `webhook_url` and return the `request_id`.
  `client.dataRequests` checks a request's files with `files`, waits for them with `waitForFiles` (every 10 seconds,
  for up to half an hour by default) and saves each one with `download`, to a path, which gets the whole file or none
  of it, even when two downloads go to the same path at once, or into a `WritableStream`. The response types are
  `DataRequestCreated` and `DataRequestFiles` in `coresignal/types`.
- `coresignal/types/company-multi-source` with types for the company records, previews and filters, every field
  optional, so new or missing fields never break a call, and the allowed `bundle` values as `MultiSourceCompanyBundle`.
  `coresignal/types` itself holds the semantic search types every dataset shares.
- `coresignal/types/employee-multi-source` with types for the employee records, previews and filters, every field
  optional, and the allowed `bundle` values as `MultiSourceEmployeeBundle`.
- `coresignal/types/job-multi-source` with types for the job records and previews, every field optional.
- `ApiResponse` with the response data exactly as the API sent it, all response headers with lowercase names, and
  typed fields for the credits remaining, credits charged, total results, total pages, next page cursor and snapshot
  token. A header the API did not send gives `null` in the typed fields and is missing from `headers`, whose values
  are typed `string | undefined`.
- `VERSION`, the version of the installed package.
