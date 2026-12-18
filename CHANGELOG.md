# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 0.2.0 - 2026-12-18

### Added

- `correlationId` on `ApiResponse` and on every `APIStatusError`: the ID of the request, from the `x-correlation-id`
  header, to include when you contact support about a call. It is `null` when the API did not send the header. The
  debug line of each attempt names that attempt's correlation ID too.
- `client.companyPost` and `client.employeePost` for Posts: `collect`, `searchEsDsl`, `searchFilter`, their `iter`
  versions and `collectMany`, with the types of the posts and their filters in `coresignal/types/company-post` and
  `coresignal/types/employee-post`. Post IDs are longer than a JavaScript number holds exactly: the searches return
  them as strings, as the API sends them, every function takes a post ID as a string of its digits, and a collected
  post's `id` is a string of the digits the API sent, as `CompanyPostRecord` and `EmployeePostRecord` in
  `coresignal/types` type it. A Posts filter does not take `null`. Every field of the filter types carries the API's
  description of that filter.
- `iterBulkCollectIds` and `iterBulkCollectEsDsl` on every dataset do a Bulk Collect in one call: they start the
  request, wait for its files, download each file to a temporary file and give the records one by one in a `for await`
  loop. Each ID is collected once, and more than 10,000 IDs are sent as several requests of up to 10,000, one after
  another, each charged when it starts. When nothing matched, they throw the new `NoRecordsError`, a `NotFoundError`;
  any other 404, such as a file that is not found, stays a plain `NotFoundError`.
- A `logger` option on the client, such as `console`: the client calls its `debug` once for each attempt at a request,
  with a readable line and its parts as `LogFields`: the method, the path without its query string, the status or the
  failure, how long it took, the attempt number and the wait before the next attempt. A line never holds the API key
  or a body, and an error from the logger never stops a request.
- `is_deleted` in `MultiSourceCompanyFilters` and `MultiSourceEmployeeFilters`: 1 finds only deleted records, 0 only
  records that are not deleted. `MultiSourceCompanyResponseModel` types the `processed_at` field.
- `ExperienceItem` in the multi-source employee types has the `city`, `state`, `country`, `latitude`, `longitude`,
  `company_shorthand_name`, `created_at` and `updated_at` fields, and `EducationItem` has
  `institution_shorthand_name`, `created_at` and `updated_at`.
- `APIStatusError.hint` says what to do next for a 401, 402, 403 or 429, such as checking the API key or getting more
  credits. `message` stays the API's own, and Node prints `hint` with the error's other fields. It is `null` for any
  other status.
- A `fetch` option on the client sends the requests through that function, for example one with a proxy. The client
  still sends its own URL, API key, identifying headers and timeout, and asks `fetch` not to follow redirects.
- A `signal` in the options of every call cancels it: the call rejects with the signal's `reason` and is not retried.
  The request in flight and any wait before a retry, between polls of a Bulk Collect request or between the
  requests of `searchAndCollect` stop at once. Iterators and the one-call Bulk Collect pass the signal to every
  request. A `getQueryByNlQuery` call cancelled while it counts the matches returns the query it paid for, with the
  cancel in `searchError`.
- `onProgress` in the settings of `waitForFiles`, `iterBulkCollectIds` and `iterBulkCollectEsDsl` is called with a
  `WaitProgress` after each check that finds a request's files not ready yet: the request's ID, the checks so far and
  the milliseconds waited. A promise it returns is awaited, and an error it throws ends the wait.
- `searchAndCollect` and `searchFilterAndCollect` on `client.companyPost` and `client.employeePost` keep the post IDs
  as strings: they return a `PostSearchAndCollectResult`, whose `resume` is a `PostSearchAndCollectResume`.
  `SearchAndCollectResult`, `SearchAndCollectResume` and `SearchAndCollectParams` take the type of the IDs as a last,
  optional type parameter, `number` when it is left out.
- `maxCredits` on `collectMany`, `searchAndCollect` and `searchFilterAndCollect` of every dataset: the run adds up the
  `x-credits-charged` header of its collects and stops before a collect that would take them over the limit, judged
  by the charge of the last collect. The first collect is always sent. The run returns the new `CreditLimitError` as
  `stoppedBy`, with the IDs it did not collect in `resume` or `notCollected`. `collectMany` takes it in its new
  parameter types, `CompanyCollectManyParams`, `EmployeeCollectManyParams`, `JobCollectManyParams` and
  `PostCollectManyParams`, and `searchAndCollect` in `SearchAndCollectParams`.
- `CollectManyResult.stoppedBy`: the error that stopped a `collectMany` run, or `null`.
- Recipes in `examples/`: list building, CSV enrichment and bulk export, each a complete program that reads the API key
  from `CORESIGNAL_API_KEY` and runs with `node` on Node.js 22.18 or newer. The README links them.

### Changed

- `CollectManyResult` has a required `stoppedBy`, so code that builds one itself, such as a test double, must set it:
  `null` for a run that tried every ID.
- Every function that takes an Elasticsearch DSL query throws a `RangeError` before any request for a query with a
  top-level `query` key. That is a whole request body, which the API does not accept: pass the query inside it, such
  as `query.query`.
- The search functions, their iterators and `searchAndCollect` throw a `RangeError` before any request for a query
  longer than 15,000 bytes as compact UTF-8 JSON, the API's limit of 15,000 characters as the SDK counts it. When most
  of the query is a `terms` list on `id`, the message points to `collectMany` and `bulkCollectIds`. `bulkCollectEsDsl`
  does not check the length.
- Before a retry, the client waits a random time between half and all of its backoff delay, which still starts at
  0.5 seconds and doubles up to 60, so clients that fail together do not retry together. A wait the API asks for
  with `Retry-After` stays exact.

### Fixed

- A `searchAndCollect` or `searchFilterAndCollect` resume whose `pending` lists the same ID twice collects it once.
  For Posts, the same post ID written in two forms, such as with leading zeros, counts as one.

## 0.1.0 - 2026-12-07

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
