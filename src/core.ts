import {
  APIStatusError,
  AuthenticationError,
  CoresignalError,
  NotFoundError,
  PaymentRequiredError,
  RateLimitError,
  RequestValidationError,
  ServerError,
} from "./errors";
import type { QueryParams, QueryValue } from "./request";
import type { ApiResponse } from "./response";
import { VERSION } from "./version";

export const DEFAULT_BASE_URL: string = "https://api.coresignal.com";
export const DEFAULT_TIMEOUT: number = 60_000;
export const DEFAULT_MAX_RETRIES: number = 2;
export const API_KEY_ENV_VAR: string = "CORESIGNAL_API_KEY";
export const REQUEST_SOURCE: string = "sdk_typescript";
export const MAX_TIMEOUT: number = 2_147_483_647;
export const MISSING_API_KEY: string = `No API key: pass apiKey or set the ${API_KEY_ENV_VAR} environment variable.`;
export const INVALID_API_KEY: string =
  "The API key contains characters an HTTP header cannot carry, such as a space or a line break. " +
  "Check where the key was read from.";
export const INVALID_TIMEOUT: string = `timeout must be greater than 0 and at most ${MAX_TIMEOUT} milliseconds.`;
export const INVALID_MAX_RETRIES: string = "maxRetries must be a whole number, 0 or greater.";
export const DOT_SEGMENT: string = "A profile URL or shorthand name must not have a . or .. path segment.";
export const EMPTY_PATH_SEGMENT: string =
  "A profile URL or shorthand name must not be empty once its # fragment is removed.";
export const INVALID_ID: string = "An ID must be a whole number, 0 or greater.";
export const INVALID_TEXT: string = "A profile URL or shorthand name must be valid Unicode text.";
export const INVALID_REQUEST_ID: string = "requestId must be the request ID a bulk collect function returned.";
export const INVALID_POST_ID: string =
  "postId must be a positive whole number written as a string of its digits, as the searches return it.";
export const WRAPPED_QUERY: string =
  'The query has a top-level "query" key: pass the query inside it, such as query.query, not the whole request ' +
  'body. A "sort" in that body goes in the sort parameter of the search functions.';
export const INVALID_FILE_NAME: string =
  "fileName must be a name from data_request_files, without empty, . or .. path segments.";
export const INVALID_BASE_URL: string =
  "baseUrl must be an http or https URL without credentials, a query or a fragment, " +
  "such as https://api.coresignal.com.";

const FIRST_RETRY_DELAY = 500;
const MAX_RETRY_DELAY = 60_000;
const MAX_BACKOFF_DOUBLINGS = 10;
const RETRYABLE_STATUSES: ReadonlySet<number> = new Set([429, 503]);
const MESSAGE_KEYS = ["detail", "message", "Error", "error"] as const;
const NO_CURSOR_VALUES: ReadonlySet<string> = new Set(["", "None"]);
const CONNECT_SYSCALLS: ReadonlySet<string> = new Set(["connect", "getaddrinfo"]);
const CONNECT_TIMEOUT_CODE = "UND_ERR_CONNECT_TIMEOUT";
const API_KEY_PATTERN = /^[\x21-\x7e]+$/;
const WHOLE_NUMBER = /^[+-]?\d+$/;
const DECIMAL_NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;
const RESERVED_IN_PATH = /[!'()*]/g;
const POSITIVE_WHOLE_NUMBER = /^0*([1-9]\d*)$/;
const UUID_DIGITS = /^[0-9a-f]{32}$/i;
const WEB_PROTOCOLS: ReadonlySet<string> = new Set(["http:", "https:"]);
const MONTHS: readonly string[] = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const IMF_DATE =
  /^(?:[a-z]{3},\s*)?(\d{1,2})\s+([a-z]{3})\s+(\d{4}|\d{2})\s+(\d{2}):(\d{2})(?::(\d{2}))?(?:\s+(gmt|utc|ut|z|[+-]\d{4}))?$/i;
const RFC_850_DATE = /^[a-z]+,\s*(\d{2})-([a-z]{3})-(\d{2})\s+(\d{2}):(\d{2}):(\d{2})\s+(gmt)$/i;
const ASCTIME_DATE = /^[a-z]{3}\s+([a-z]{3})\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})\s+(\d{4})$/i;
const ERRORS_BY_STATUS: ReadonlyMap<number, typeof APIStatusError> = new Map([
  [400, RequestValidationError],
  [401, AuthenticationError],
  [402, PaymentRequiredError],
  [403, AuthenticationError],
  [404, NotFoundError],
  [422, RequestValidationError],
  [429, RateLimitError],
]);
const HINTS_BY_STATUS: ReadonlyMap<number, string> = new Map([
  [401, `Check that the API key passed to the client, or in ${API_KEY_ENV_VAR}, is valid.`],
  [402, "Discuss your credit needs with your account manager or explore available plans in the self-service platform."],
  [403, "This API key cannot use this service. Check that you use the right team's API key."],
]);
const BULK_COLLECT_PATH = "/v2/data_requests/";
const BULK_COLLECT_CREDITS_HINT =
  "Collect fewer records, with limit or fewer IDs, or discuss your credit needs with your account manager or explore " +
  "available plans in the self-service platform.";
const AGENTIC_SEARCH_PATH = "/asapi/v1/";
const AGENTIC_SEARCH_CREDITS_HINT = "Add more credits to continue.";
const RATE_LIMIT_HINT = "The API limits requests per second per API key.";

export function checkedApiKey(apiKey: string | undefined): string {
  const key = (apiKey ?? "").trim();
  if (!key) {
    throw new CoresignalError(MISSING_API_KEY);
  }
  if (!API_KEY_PATTERN.test(key)) {
    throw new CoresignalError(INVALID_API_KEY);
  }
  return key;
}

export function checkedTimeout(timeout: number): number {
  if (!(timeout > 0 && timeout <= MAX_TIMEOUT)) {
    throw new RangeError(INVALID_TIMEOUT);
  }
  return timeout;
}

export function checkedMaxRetries(maxRetries: number): number {
  if (!Number.isInteger(maxRetries) || maxRetries < 0) {
    throw new RangeError(INVALID_MAX_RETRIES);
  }
  return maxRetries;
}

export function checkedBaseUrl(baseUrl: string): string {
  let url: URL;
  try {
    url = new URL(baseUrl);
  } catch {
    throw new RangeError(INVALID_BASE_URL);
  }
  if (!WEB_PROTOCOLS.has(url.protocol) || url.username || url.password || /[?#]/.test(baseUrl)) {
    throw new RangeError(INVALID_BASE_URL);
  }
  return url.href.replace(/\/+$/, "");
}

export function environmentApiKey(): string | undefined {
  return typeof process === "undefined" ? undefined : process.env[API_KEY_ENV_VAR];
}

export function userAgent(): string {
  const node = typeof process === "undefined" ? undefined : process.versions.node;
  return `coresignal-sdk-typescript/${VERSION} node/${node?.split(".")[0] ?? "unknown"}`;
}

export function requestHeaders(apiKey: string): Readonly<Record<string, string>> {
  return {
    apikey: apiKey,
    "x-request-source": REQUEST_SOURCE,
    "User-Agent": userAgent(),
    Accept: "application/json",
  };
}

function queryValues(value: QueryValue): readonly (string | number | boolean)[] {
  if (value === undefined || value === null) {
    return [];
  }
  return typeof value === "object" ? value : [value];
}

export function requestUrl(baseUrl: string, path: string, params: QueryParams = {}): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    for (const item of queryValues(value)) {
      query.append(name, String(item));
    }
  }
  const search = query.toString();
  return `${baseUrl.replace(/\/+$/, "")}${path}${search ? `?${search}` : ""}`;
}

function encodePathPart(part: string): string {
  let encoded: string;
  try {
    encoded = encodeURIComponent(part);
  } catch {
    throw new RangeError(INVALID_TEXT);
  }
  return encoded.replace(RESERVED_IN_PATH, (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`);
}

export function pathSegment(value: number | string): string {
  if (typeof value === "number" && !(Number.isSafeInteger(value) && value >= 0)) {
    throw new RangeError(INVALID_ID);
  }
  const text = (String(value).split("#", 1)[0] ?? "").trim();
  if (!text) {
    throw new RangeError(EMPTY_PATH_SEGMENT);
  }
  const parts = text.split("/");
  if (parts.some((part) => part === "." || part === "..")) {
    throw new RangeError(DOT_SEGMENT);
  }
  return parts.map(encodePathPart).join("/");
}

export function positiveWholeNumber(value: unknown): string | undefined {
  const text =
    typeof value === "string"
      ? value.trim()
      : typeof value === "number" && Number.isSafeInteger(value)
        ? String(value)
        : "";
  return POSITIVE_WHOLE_NUMBER.exec(text)?.[1];
}

export function checkedPostId(postId: string): string {
  const digits = typeof postId === "string" ? positiveWholeNumber(postId) : undefined;
  if (digits === undefined) {
    throw new RangeError(INVALID_POST_ID);
  }
  return digits;
}

export function checkedPostResume<Resume extends { readonly pending: readonly string[] }>(
  resume: Resume | null | undefined,
): Resume | null | undefined {
  if (resume === null || resume === undefined) {
    return resume;
  }
  const pending = resume.pending.map((postId) => {
    const digits = typeof postId === "string" ? positiveWholeNumber(postId) : undefined;
    if (digits === undefined) {
      throw new RangeError(`resume.pending holds ${JSON.stringify(postId)}, which is not a post ID.`);
    }
    return digits;
  });
  return { ...resume, pending };
}

export function checkedPostFilters<Filters extends object>(filters: Filters): Filters {
  for (const [key, value] of Object.entries(filters)) {
    if (value === null) {
      throw new RangeError(`${key} is null, but a Posts filter does not take null: leave it out to search without it.`);
    }
  }
  return filters;
}

export function requestIdSegment(requestId: string): string {
  const digits = String(requestId)
    .trim()
    .replaceAll("urn:", "")
    .replaceAll("uuid:", "")
    .replace(/^[{}]+|[{}]+$/g, "")
    .replaceAll("-", "");
  if (!UUID_DIGITS.test(digits)) {
    throw new RangeError(INVALID_REQUEST_ID);
  }
  const hex = digits.toLowerCase();
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function fileNameSegment(fileName: string): string {
  const parts = String(fileName).trim().split("/");
  if (parts.some((part) => part === "" || part === "." || part === "..")) {
    throw new RangeError(INVALID_FILE_NAME);
  }
  try {
    return parts.map(encodePathPart).join("/");
  } catch {
    throw new RangeError(INVALID_FILE_NAME);
  }
}

export function checkedQuery(query: Readonly<Record<string, unknown>>): Readonly<Record<string, unknown>> {
  const { query: wrapped } = { ...query };
  if (wrapped !== undefined) {
    throw new RangeError(WRAPPED_QUERY);
  }
  return query;
}

const MAX_QUERY_BYTES = 15_000;
const MIN_PLAIN_NUMBER = 1e-5;
const MIN_JS_PLAIN_NUMBER = 1e-6;
const QUERY_BY_IDS = " To get records by their IDs, use collectMany, or bulkCollectIds for a long list.";
export const POST_QUERY_BY_IDS: string = " To get posts by their IDs, use collectMany.";

function utf8Size(text: string): number {
  return new TextEncoder().encode(text).length;
}

function children(value: unknown): readonly unknown[] {
  if (Array.isArray(value)) {
    return value;
  }
  return typeof value === "object" && value !== null ? Object.values(value) : [];
}

function numberSizeDifference(value: unknown): number {
  if (typeof value === "number") {
    const size = Math.abs(value);
    if (Number.isInteger(value) || size >= MIN_PLAIN_NUMBER || size < MIN_JS_PLAIN_NUMBER) {
      return 0;
    }
    return value.toExponential().length - String(value).length;
  }
  return children(value).reduce<number>((sum, item) => sum + numberSizeDifference(item), 0);
}

function idListSize(value: unknown): number {
  let own = 0;
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const { terms } = value as Readonly<Record<string, unknown>>;
    if (typeof terms === "object" && terms !== null && Object.hasOwn(terms, "id")) {
      const { id } = terms as Readonly<Record<string, unknown>>;
      own = utf8Size(JSON.stringify(id));
    }
  }
  return children(value).reduce<number>((sum, item) => sum + idListSize(item), own);
}

export function searchedQuery(
  query: Readonly<Record<string, unknown>>,
  byIds: string = QUERY_BY_IDS,
): Readonly<Record<string, unknown>> {
  const checked = checkedQuery(query);
  const text = jsonBody(checked);
  const parsed: unknown = JSON.parse(text);
  const size = utf8Size(text) + numberSizeDifference(parsed);
  if (size > MAX_QUERY_BYTES) {
    const limit = MAX_QUERY_BYTES.toLocaleString("en-US");
    const hint = idListSize(parsed) * 2 > size ? byIds : "";
    throw new RangeError(
      `The query is too long: ${size.toLocaleString("en-US")} bytes as compact UTF-8 JSON, over ${limit}. The API ` +
        `limits a query to ${limit} characters, and a character outside ASCII counts as two to four.${hint}`,
    );
  }
  return checked;
}

export function esDslBody(
  query: Readonly<Record<string, unknown>>,
  sort: string | readonly string[] | undefined,
): Readonly<Record<string, unknown>> {
  const checked = checkedQuery(query);
  if (sort === undefined) {
    return { query: { ...checked } };
  }
  return { query: { ...checked }, sort: typeof sort === "string" ? [sort] : [...sort] };
}

export function searchBody(
  query: Readonly<Record<string, unknown>>,
  sort: string | readonly string[] | undefined,
  byIds: string = QUERY_BY_IDS,
): Readonly<Record<string, unknown>> {
  return esDslBody(searchedQuery(query, byIds), sort);
}

export function optionalText(value: string | undefined): string | undefined {
  const text = value?.trim();
  return text ? text : undefined;
}

function finiteNumber(key: string, value: unknown): unknown {
  if (typeof value === "number" && !Number.isFinite(value)) {
    const name = /^\d*$/.test(key) ? "A value" : key;
    throw new RangeError(`${name} is ${value}, but a JSON body can carry only finite numbers.`);
  }
  return value;
}

export function jsonBody(value: unknown): string {
  return JSON.stringify(value, finiteNumber);
}

interface ParseContext {
  readonly source?: string;
}

const NO_SOURCE_TEXT =
  "A collected post's id is longer than a JavaScript number holds exactly, and this runtime's JSON.parse does not " +
  "give the digits the API sent. The SDK needs Node.js 22 or newer.";

type IdSources = WeakMap<object, string | number>;

function idSource(sources: IdSources) {
  return function source(this: object, key: string, value: unknown, context?: ParseContext): unknown {
    if (key === "id" && typeof value === "number") {
      sources.set(this, context?.source ?? value);
    }
    return value;
  };
}

function withExactId(parsed: unknown, sources: IdSources): unknown {
  if (!isObject(parsed)) {
    return parsed;
  }
  const source = sources.get(parsed);
  if (source === undefined) {
    return parsed;
  }
  if (typeof source === "number" && Math.abs(source) > Number.MAX_SAFE_INTEGER) {
    throw new CoresignalError(NO_SOURCE_TEXT);
  }
  return { ...parsed, id: String(source) };
}

export function parseBody(body: Uint8Array, exactId: boolean = false): unknown {
  if (body.length === 0) {
    return null;
  }
  const text = new TextDecoder().decode(body);
  const sources: IdSources = new WeakMap();
  let parsed: unknown;
  try {
    parsed = exactId ? JSON.parse(text, idSource(sources)) : JSON.parse(text);
  } catch {
    return text;
  }
  return exactId ? withExactId(parsed, sources) : parsed;
}

export function lowercaseHeaders(headers: Headers): Readonly<Record<string, string>> {
  return Object.fromEntries(headers);
}

export function intHeader(headers: Readonly<Record<string, string>>, name: string): number | null {
  const value = headers[name];
  if (value === undefined) {
    return null;
  }
  const text = value.trim();
  if (!WHOLE_NUMBER.test(text)) {
    return null;
  }
  const number = Number(text);
  return number === 0 ? 0 : number;
}

export function cursorHeader(headers: Readonly<Record<string, string>>, name: string): string | null {
  const value = headers[name]?.trim();
  return value === undefined || NO_CURSOR_VALUES.has(value) ? null : value;
}

export function buildResponse<T>(
  statusCode: number,
  headers: Readonly<Record<string, string>>,
  body: Uint8Array,
  attempts: number,
  exactId: boolean = false,
): ApiResponse<T> {
  return {
    data: parseBody(body, exactId) as T,
    statusCode,
    headers,
    attempts,
    creditsRemaining: intHeader(headers, "x-credits-remaining"),
    creditsCharged: intHeader(headers, "x-credits-charged"),
    totalResults: intHeader(headers, "x-total-results"),
    totalPages: intHeader(headers, "x-total-pages"),
    nextPageAfter: cursorHeader(headers, "x-next-page-after"),
    snapshotToken: headers["x-snapshot-token"] ?? null,
    correlationId: headers["x-correlation-id"] ?? null,
  };
}

export function isObject(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasContent(value: unknown): boolean {
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  if (isObject(value)) {
    return Object.keys(value).length > 0;
  }
  return Boolean(value);
}

export function serverMessage(body: unknown, reason: string, statusCode: number): string {
  if (isObject(body)) {
    for (const key of MESSAGE_KEYS) {
      const value = body[key];
      if (typeof value === "string" && value) {
        return value;
      }
      if (hasContent(value)) {
        return JSON.stringify(value);
      }
    }
  }
  if (typeof body === "string" && body.trim()) {
    return body.trim();
  }
  return reason || `HTTP ${statusCode}`;
}

interface DateParts {
  readonly day: string;
  readonly month: string;
  readonly year: string;
  readonly hour: string;
  readonly minute: string;
  readonly second: string | undefined;
  readonly zone: string | undefined;
}

function dateParts(text: string): DateParts | null {
  const dayFirst = IMF_DATE.exec(text) ?? RFC_850_DATE.exec(text);
  if (dayFirst) {
    const [, day = "", month = "", year = "", hour = "", minute = "", second, zone] = dayFirst;
    return { day, month, year, hour, minute, second, zone };
  }
  const asctime = ASCTIME_DATE.exec(text);
  if (asctime) {
    const [, month = "", day = "", hour = "", minute = "", second, year = ""] = asctime;
    return { day, month, year, hour, minute, second, zone: undefined };
  }
  return null;
}

function zoneOffsetMinutes(zone: string | undefined): number {
  if (zone === undefined || !/^[+-]/.test(zone)) {
    return 0;
  }
  const minutes = Number(zone.slice(1, 3)) * 60 + Number(zone.slice(3, 5));
  return zone.startsWith("-") ? -minutes : minutes;
}

function fullYear(year: string): number {
  const value = Number(year);
  if (year.length > 2) {
    return value;
  }
  return value > 68 ? 1900 + value : 2000 + value;
}

function httpDate(text: string): number | null {
  const parts = dateParts(text);
  if (parts === null) {
    return null;
  }
  const month = MONTHS.indexOf(parts.month.toLowerCase());
  const day = Number(parts.day);
  const hour = Number(parts.hour);
  const minute = Number(parts.minute);
  const second = Number(parts.second ?? "0");
  if (month < 0 || hour > 23 || minute > 59 || second > 59) {
    return null;
  }
  const date = new Date(0);
  date.setUTCFullYear(fullYear(parts.year), month, day);
  date.setUTCHours(hour, minute, second, 0);
  if (date.getUTCDate() !== day || date.getUTCMonth() !== month) {
    return null;
  }
  return date.getTime() - zoneOffsetMinutes(parts.zone) * 60_000;
}

export function retryAfterDelay(headers: Readonly<Record<string, string>>, now: number): number | null {
  const value = headers["retry-after"];
  if (value === undefined) {
    return null;
  }
  const text = value.trim();
  let milliseconds: number;
  if (DECIMAL_NUMBER.test(text)) {
    milliseconds = Number(text) * 1000;
  } else {
    const moment = httpDate(text);
    if (moment === null) {
      return null;
    }
    milliseconds = moment - now;
  }
  return Number.isFinite(milliseconds) ? Math.max(milliseconds, 0) : null;
}

export const jitterSource: { random: () => number } = { random: Math.random };

export function backoffDelay(attempts: number): number {
  const doublings = Math.min(attempts - 1, MAX_BACKOFF_DOUBLINGS);
  const delay = Math.min(FIRST_RETRY_DELAY * 2 ** doublings, MAX_RETRY_DELAY);
  return delay * (0.5 + jitterSource.random() / 2);
}

export function retryDelay(
  statusCode: number,
  headers: Readonly<Record<string, string>>,
  attempts: number,
  now: number,
): number | null {
  if (!RETRYABLE_STATUSES.has(statusCode)) {
    return null;
  }
  const retryAfter = retryAfterDelay(headers, now);
  if (retryAfter === null) {
    return backoffDelay(attempts);
  }
  return retryAfter <= MAX_RETRY_DELAY ? retryAfter : null;
}

interface ErrorShape {
  readonly message?: unknown;
  readonly name?: unknown;
  readonly cause?: unknown;
  readonly code?: unknown;
  readonly syscall?: unknown;
  readonly errors?: unknown;
}

function errorShape(value: unknown): ErrorShape | null {
  return typeof value === "object" && value !== null ? (value as ErrorShape) : null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function isConnectFailure(cause: unknown): boolean {
  const shape = errorShape(cause);
  if (shape === null) {
    return false;
  }
  if (Array.isArray(shape.errors)) {
    return shape.errors.length > 0 && shape.errors.every(isConnectFailure);
  }
  const { code, syscall } = shape;
  return code === CONNECT_TIMEOUT_CODE || (typeof syscall === "string" && CONNECT_SYSCALLS.has(syscall));
}

export function isRetryableTransportError(error: unknown): boolean {
  return isConnectFailure(errorShape(error)?.cause);
}

function causeMessage(cause: unknown): string {
  const shape = errorShape(cause);
  if (shape === null) {
    return "";
  }
  if (Array.isArray(shape.errors)) {
    return shape.errors.map(causeMessage).filter(Boolean).join("; ") || text(shape.message);
  }
  return text(shape.message);
}

export function isCancel(error: unknown, signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true && error === signal.reason;
}

export function transportMessage(error: unknown): string {
  const shape = errorShape(error);
  if (shape === null) {
    return String(error);
  }
  const message = text(shape.message) || text(shape.name) || String(error);
  const detail = causeMessage(shape.cause);
  return detail && detail !== message ? `${message}: ${detail}` : message;
}

export function buildError(
  statusCode: number,
  reason: string,
  headers: Readonly<Record<string, string>>,
  body: Uint8Array,
  attempts: number,
  now: number,
  path: string,
): APIStatusError {
  const parsed = parseBody(body);
  const ErrorClass = ERRORS_BY_STATUS.get(statusCode) ?? (statusCode >= 500 ? ServerError : APIStatusError);
  const retryAfter = retryAfterDelay(headers, now);
  return new ErrorClass(serverMessage(parsed, reason, statusCode), {
    statusCode,
    body: parsed,
    headers,
    attempts,
    retryAfter,
    hint: errorHint(statusCode, retryAfter, path),
  });
}

export function errorHint(statusCode: number, retryAfter: number | null, path: string): string | null {
  if (statusCode === 429) {
    return `${RATE_LIMIT_HINT} ${waitAdvice(retryAfter)}`;
  }
  if (statusCode === 402 && path.includes(BULK_COLLECT_PATH)) {
    return BULK_COLLECT_CREDITS_HINT;
  }
  if (statusCode === 402 && path.includes(AGENTIC_SEARCH_PATH)) {
    return AGENTIC_SEARCH_CREDITS_HINT;
  }
  return HINTS_BY_STATUS.get(statusCode) ?? null;
}

function waitAdvice(retryAfter: number | null): string {
  if (!retryAfter) {
    return "Wait and retry later.";
  }
  const seconds = Math.ceil(retryAfter / 1000);
  return `Wait ${seconds} second${seconds === 1 ? "" : "s"} and retry.`;
}
