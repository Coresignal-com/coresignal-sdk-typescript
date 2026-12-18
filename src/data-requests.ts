import type { FileHandle } from "node:fs/promises";
import { fileNameSegment, isCancel, isObject, MAX_TIMEOUT, positiveWholeNumber, requestIdSegment } from "./core";
import { CoresignalError, NoRecordsError, NotFoundError } from "./errors";
import { checkedIds, checkedIdType } from "./paging";
import type { Destination, DownloadFile, RequestOptions, SendRequest } from "./request";
import type { ApiResponse } from "./response";
import { monotonic, sleep } from "./timing";
import type { DataRequestCreated, DataRequestFiles } from "./types";

const BASE_PATH = "/cdapi/v2/data_requests";
const DEFAULT_POLL_INTERVAL = 10_000;
const DEFAULT_MAX_WAIT = 1_800_000;
const INVALID_POLL_INTERVAL = `pollInterval must be greater than 0 and at most ${MAX_TIMEOUT} milliseconds.`;
const INVALID_MAX_WAIT = "maxWait must be greater than 0 milliseconds.";
const INVALID_DESTINATION = "destination must be a path, a file: URL or a WritableStream.";
const LOCKED_DESTINATION = "destination is locked by a writer; release it before the download.";
const DESTINATION_IS_FOLDER = "destination is a folder; pass the path of the file to save in it.";
const INVALID_BULK_ID = `Every ID must be a positive whole number of at most ${Number.MAX_SAFE_INTEGER}, or a string of its digits;`;
const BULK_IDS_PER_REQUEST = 10_000;
const NO_REQUEST_ID = "The API started the data request without a request_id.";
const STARTED_REQUEST =
  "Data request {requestId} was started, so client.dataRequests can still wait for it and download its files. " +
  "It failed: ";
const NEWLINE = 0x0a;

/** How a wait for a Bulk Collect request's files is going, passed to `onProgress` after each check. */
export interface WaitProgress {
  /** The `request_id` of the request being waited for. */
  readonly requestId: string;
  /** How many times its files have been checked so far, this check included. */
  readonly polls: number;
  /** Milliseconds since the wait for this request began. */
  readonly waited: number;
}

/** Settings of {@link DataRequests.waitForFiles}. */
export interface WaitForFilesParams {
  /** Milliseconds between two checks, at most 2147483647. Defaults to 10000, ten seconds. */
  readonly pollInterval?: number | undefined;
  /** Milliseconds to wait in total before giving up. Defaults to 1800000, half an hour. */
  readonly maxWait?: number | undefined;
  /**
   * Called with a {@link WaitProgress} after each check that finds the files not ready yet. A promise it returns is
   * awaited before the next check, and the time it takes counts toward `maxWait`, which does not interrupt it; a
   * `signal` that aborts meanwhile ends the wait at once. An error it throws, or a promise it returns that rejects,
   * ends the wait and is thrown.
   */
  readonly onProgress?: ((progress: WaitProgress) => unknown) | undefined;
}

/**
 * Bulk Collect requests: check whether their files are ready, wait for them and download them.
 *
 * Reach it as `client.dataRequests`. Start a request with `bulkCollectIds` or `bulkCollectEsDsl` on a dataset, such as
 * `client.companyMultiSource`, and pass the `request_id` it returns to these functions. Every function also takes
 * request options for its requests: `timeout` and `maxRetries` override the client's settings, and `signal` cancels
 * them.
 *
 * @example
 * ```ts
 * const started = await client.companyMultiSource.bulkCollectIds([12345, 12346]);
 * const requestId = started.data.request_id ?? "";
 * for (const fileName of await client.dataRequests.waitForFiles(requestId)) {
 *   await client.dataRequests.download(requestId, fileName, fileName.split("/").at(-1) ?? fileName);
 * }
 * ```
 */
export class DataRequests {
  readonly #send: SendRequest;
  readonly #download: DownloadFile;

  /**
   * Create the endpoint group. The client does this; you do not need to.
   *
   * @param send - The client's request function.
   * @param download - The client's function that saves a response body as it arrives.
   */
  constructor(send: SendRequest, download: DownloadFile) {
    this.#send = send;
    this.#download = download;
  }

  /**
   * Check whether a Bulk Collect request's data is ready, and get the names of its files when it is.
   *
   * @param requestId - The `request_id` a bulk collect function returned.
   * @param options - Settings that override the client's for this request.
   * @returns The names of the files under `data_request_files`, with status 200, once the data is ready. While the data
   *   is being prepared, the status is 202 and there is no `data_request_files`.
   * @throws RangeError When `requestId` is not a request ID.
   * @throws PaymentRequiredError When the account does not have enough credits for the request.
   * @throws NotFoundError When the request matched no records, or more than 30 days have passed since the request.
   * @throws RequestValidationError When the request matched more than 10,000 records.
   */
  async files(requestId: string, options?: RequestOptions): Promise<ApiResponse<DataRequestFiles>> {
    return this.#send<DataRequestFiles>("GET", `${BASE_PATH}/${requestIdSegment(requestId)}/files`, { options });
  }

  /**
   * Wait until a Bulk Collect request's data is ready, and get the names of its files.
   *
   * Calls `files` every `pollInterval` milliseconds until the API lists the files, and `onProgress` after each check
   * that finds them not ready yet. An error from `files`, such as a `PaymentRequiredError`, or from `onProgress`, is
   * thrown at once.
   *
   * @param requestId - The `request_id` a bulk collect function returned.
   * @param params - Milliseconds between two checks and in total before giving up, and a function to call after each
   *   check that finds the files not ready yet.
   * @param options - Settings that override the client's for each request.
   * @returns The names of the files, to pass to `download`.
   * @throws RangeError When `requestId` is not a request ID, `pollInterval` is not greater than 0 and at most
   *   2147483647, or `maxWait` is not greater than 0.
   * @throws NotFoundError When the request matched no records, or more than 30 days have passed since the request.
   * @throws DOMException A `TimeoutError` when the files are not ready after `maxWait` milliseconds. The request keeps
   *   running, so calling `waitForFiles` again waits for the same request.
   */
  async waitForFiles(requestId: string, params: WaitForFilesParams = {}, options?: RequestOptions): Promise<string[]> {
    const { pollInterval, maxWait } = checkedWait(params);
    const started = monotonic();
    const deadline = started + maxWait;
    let polls = 0;
    for (;;) {
      const names = fileNames((await this.files(requestId, options)).data);
      if (names.length > 0) {
        return names;
      }
      polls += 1;
      const { onProgress } = params;
      if (onProgress !== undefined) {
        const progress: WaitProgress = { requestId: requestId.trim(), polls, waited: monotonic() - started };
        await untilAborted(() => onProgress(progress), options?.signal);
      }
      const remaining = deadline - monotonic();
      if (remaining <= 0) {
        throw new DOMException(
          `The files of data request ${requestId} were not ready after ${maxWait} milliseconds.`,
          "TimeoutError",
        );
      }
      await sleep(Math.min(pollInterval, remaining), options?.signal);
    }
  }

  /**
   * Save one file of a Bulk Collect request, to a path or into a WritableStream.
   *
   * The file is saved as the API sends it: gzip-compressed JSON. Given a path, the file is written to a `.part` file of
   * its own next to it first and renamed once all of it has arrived, so a failed download leaves no partial file
   * behind, unless the `.part` file cannot be removed. A file already at the path is replaced, and two downloads to the
   * same path do not mix. Given a WritableStream, such as `Writable.toWeb(createWriteStream(path))` from `node:stream`
   * and `node:fs`, the content is written into it as it arrives and the stream stays open for you to close; a failed
   * download leaves in it what had arrived. Each file can be downloaded as often as needed within 30 days of the
   * request.
   *
   * @param requestId - The `request_id` a bulk collect function returned.
   * @param fileName - A name from `data_request_files`, as `files` or `waitForFiles` returns it.
   * @param destination - A path, as a string or a `file:` URL, whose folder must exist, or a WritableStream.
   * @param options - Settings that override the client's for this request.
   * @throws RangeError When `requestId` is not a request ID, `fileName` is not a file name, or `destination` is a
   *   folder.
   * @throws TypeError When `destination` is neither a path nor a WritableStream, or is a WritableStream that a writer
   *   has locked.
   * @throws NotFoundError When the request has no such file, or more than 30 days have passed since the request.
   * @throws TransportError When the connection fails before the whole file has arrived.
   */
  async download(
    requestId: string,
    fileName: string,
    destination: string | URL | WritableStream<Uint8Array>,
    options?: RequestOptions,
  ): Promise<void> {
    const path = `${BASE_PATH}/${requestIdSegment(requestId)}/files/${fileNameSegment(fileName)}`;
    if (isWritableStream(destination)) {
      if (destination.locked) {
        throw new TypeError(LOCKED_DESTINATION);
      }
      await this.#download(path, async () => destination, options);
      return;
    }
    const target = await filePath(destination);
    if (await isFolder(target)) {
      throw new RangeError(DESTINATION_IS_FOLDER);
    }
    await saveFile(target, (partFile) => this.#download(path, partFile, options));
  }
}

function checkedWait(params: WaitForFilesParams): { readonly pollInterval: number; readonly maxWait: number } {
  const pollInterval = params.pollInterval ?? DEFAULT_POLL_INTERVAL;
  const maxWait = params.maxWait ?? DEFAULT_MAX_WAIT;
  if (!(pollInterval > 0 && pollInterval <= MAX_TIMEOUT)) {
    throw new RangeError(INVALID_POLL_INTERVAL);
  }
  if (!(maxWait > 0)) {
    throw new RangeError(INVALID_MAX_WAIT);
  }
  return { pollInterval, maxWait };
}

export function bulkIdBatches(ids: Iterable<number | string>): number[][] {
  const unique = [...new Set(bulkIds(ids))];
  const batches: number[][] = [];
  for (let start = 0; start < unique.length; start += BULK_IDS_PER_REQUEST) {
    batches.push(unique.slice(start, start + BULK_IDS_PER_REQUEST));
  }
  return batches;
}

export async function* bulkRecords<T>(
  dataRequests: DataRequests,
  starts: readonly (() => Promise<ApiResponse<DataRequestCreated>>)[],
  wait: WaitForFilesParams,
  options: RequestOptions | undefined,
): AsyncGenerator<T, void, undefined> {
  checkedWait(wait);
  const { onProgress } = wait;
  const reporting: WaitForFilesParams =
    onProgress === undefined
      ? wait
      : {
          ...wait,
          onProgress: async (progress) => {
            try {
              await onProgress(progress);
            } catch (error) {
              throw isCancel(error, options?.signal) ? error : startedRequestError(error, progress.requestId);
            }
          },
        };
  const { mkdtemp, rm } = await import("node:fs/promises");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const folder = await mkdtemp(join(tmpdir(), "coresignal-"));
  let nothingMatched: NotFoundError | undefined;
  let anythingMatched = false;
  try {
    let fileNumber = 0;
    for (const start of starts) {
      const requestId = startedRequestId((await start()).data);
      try {
        let fileNames: string[];
        try {
          fileNames = await dataRequests.waitForFiles(requestId, reporting, options);
        } catch (error) {
          if (error instanceof NotFoundError && !isCancel(error, options?.signal)) {
            nothingMatched = error;
            continue;
          }
          throw error;
        }
        anythingMatched = true;
        for (const fileName of fileNames) {
          fileNumber += 1;
          const path = join(folder, `${fileNumber}.json.gz`);
          try {
            await dataRequests.download(requestId, fileName, path, options);
            yield* fileRecords<T>(path);
          } finally {
            await rm(path, { force: true }).catch(() => undefined);
          }
        }
      } catch (error) {
        throw isCancel(error, options?.signal) ? error : withRequestId(error, requestId);
      }
    }
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 3 }).catch(() => undefined);
  }
  if (nothingMatched !== undefined && !anythingMatched) {
    throw noRecords(nothingMatched);
  }
}

export function noRecords(error: NotFoundError): NoRecordsError {
  const found = Object.assign(new NoRecordsError(error.message, error), error);
  Object.defineProperty(found, "cause", { value: error, writable: true, configurable: true });
  return found;
}

function withRequestId(error: unknown, requestId: string): unknown {
  if (error instanceof CoresignalError) {
    error.requestId = requestId;
    return error;
  }
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return error;
  }
  return startedRequestError(error, requestId);
}

function startedRequestError(error: unknown, requestId: string): CoresignalError {
  const reason = error instanceof Error ? error.message : String(error);
  const wrapped = new CoresignalError(STARTED_REQUEST.replace("{requestId}", requestId) + reason, { cause: error });
  wrapped.requestId = requestId;
  return wrapped;
}

async function untilAborted(work: () => unknown, signal: AbortSignal | undefined): Promise<void> {
  const running = Promise.resolve(work());
  if (signal === undefined) {
    await running;
    return;
  }
  running.catch(() => undefined);
  signal.throwIfAborted();
  let stop = (): void => undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    stop = (): void => {
      reject(signal.reason);
    };
    signal.addEventListener("abort", stop, { once: true });
  });
  try {
    await Promise.race([running, aborted]);
  } finally {
    signal.removeEventListener("abort", stop);
  }
}

function startedRequestId(data: unknown): string {
  if (isObject(data)) {
    const { request_id: requestId } = data;
    if (typeof requestId === "string") {
      return requestId;
    }
  }
  throw new CoresignalError(NO_REQUEST_ID);
}

async function* fileRecords<T>(path: string): AsyncGenerator<T, void, undefined> {
  const { createReadStream } = await import("node:fs");
  const { createGunzip } = await import("node:zlib");
  const { finished } = await import("node:stream/promises");
  const file = createReadStream(path);
  const unpacked = createGunzip();
  file.on("error", (error) => unpacked.destroy(error));
  file.pipe(unpacked);
  const decoder = new TextDecoder();
  let rest = new Uint8Array(0);
  try {
    for await (const chunk of unpacked) {
      const data = Buffer.concat([rest, chunk]);
      let lineStart = 0;
      for (let lineEnd = data.indexOf(NEWLINE); lineEnd !== -1; lineEnd = data.indexOf(NEWLINE, lineStart)) {
        const line = decoder.decode(data.subarray(lineStart, lineEnd));
        lineStart = lineEnd + 1;
        if (line.trim()) {
          yield JSON.parse(line);
        }
      }
      rest = data.subarray(lineStart);
    }
    const last = decoder.decode(rest);
    if (last.trim()) {
      yield JSON.parse(last);
    }
  } finally {
    unpacked.destroy();
    file.destroy();
    await finished(file).catch(() => undefined);
  }
}

export function bulkIds(ids: Iterable<number | string>): number[] {
  checkedIds(ids);
  const numbers: number[] = [];
  for (const value of ids) {
    checkedIdType(value);
    const digits = positiveWholeNumber(value);
    const id = digits === undefined ? Number.NaN : Number(digits);
    if (!Number.isSafeInteger(id)) {
      throw new RangeError(`${INVALID_BULK_ID} ${typeof value === "string" ? JSON.stringify(value) : value} is not.`);
    }
    numbers.push(id);
  }
  return numbers;
}

function fileNames(data: unknown): string[] {
  if (!isObject(data)) {
    return [];
  }
  const { data_request_files: names } = data;
  return Array.isArray(names) ? names.filter((name): name is string => typeof name === "string") : [];
}

function isWritableStream(value: unknown): value is WritableStream<Uint8Array> {
  return typeof value === "object" && value !== null && "getWriter" in value && typeof value.getWriter === "function";
}

function isFileUrl(value: unknown): value is { readonly href: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "href" in value &&
    typeof value.href === "string" &&
    "protocol" in value &&
    value.protocol === "file:"
  );
}

async function filePath(destination: unknown): Promise<string> {
  if (typeof destination === "string") {
    return destination;
  }
  if (isFileUrl(destination)) {
    const { fileURLToPath } = await import("node:url");
    return fileURLToPath(destination.href);
  }
  throw new TypeError(INVALID_DESTINATION);
}

async function isFolder(path: string): Promise<boolean> {
  const files = await import("node:fs/promises");
  try {
    return (await files.stat(path || ".")).isDirectory();
  } catch {
    return false;
  }
}

class PartFile {
  readonly #path: string;
  #handle: FileHandle | undefined;
  #created = false;

  constructor(path: string) {
    this.#path = path;
  }

  readonly open: Destination = async () => {
    const files = await import("node:fs/promises");
    const handle = await files.open(this.#path, "wx");
    this.#handle = handle;
    this.#created = true;
    return new WritableStream<Uint8Array>({
      write: async (chunk) => {
        await handle.writeFile(chunk);
      },
    });
  };

  async keepAs(target: string): Promise<void> {
    const files = await import("node:fs/promises");
    await this.#close();
    await files.rename(this.#path, target);
  }

  async discard(): Promise<void> {
    await this.#close().catch(() => undefined);
    if (this.#created) {
      const files = await import("node:fs/promises");
      await files.rm(this.#path, { force: true }).catch(() => undefined);
    }
  }

  async #close(): Promise<void> {
    const handle = this.#handle;
    this.#handle = undefined;
    await handle?.close();
  }
}

async function saveFile(target: string, download: (destination: Destination) => Promise<void>): Promise<void> {
  const partFile = new PartFile(`${target}.${crypto.randomUUID().replaceAll("-", "")}.part`);
  try {
    await download(partFile.open);
    await partFile.keepAs(target);
  } catch (error) {
    await partFile.discard();
    throw error;
  }
}
