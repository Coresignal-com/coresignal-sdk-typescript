import type { FileHandle } from "node:fs/promises";
import { fileNameSegment, isObject, MAX_TIMEOUT, positiveWholeNumber, requestIdSegment } from "./core";
import { checkedIds, checkedIdType } from "./paging";
import type { Destination, DownloadFile, RequestOptions, SendRequest } from "./request";
import type { ApiResponse } from "./response";
import { monotonic, sleep } from "./timing";
import type { DataRequestFiles } from "./types";

const BASE_PATH = "/cdapi/v2/data_requests";
const DEFAULT_POLL_INTERVAL = 10_000;
const DEFAULT_MAX_WAIT = 1_800_000;
const INVALID_POLL_INTERVAL = `pollInterval must be greater than 0 and at most ${MAX_TIMEOUT} milliseconds.`;
const INVALID_MAX_WAIT = "maxWait must be greater than 0 milliseconds.";
const INVALID_DESTINATION = "destination must be a path, a file: URL or a WritableStream.";
const LOCKED_DESTINATION = "destination is locked by a writer; release it before the download.";
const DESTINATION_IS_FOLDER = "destination is a folder; pass the path of the file to save in it.";
const INVALID_BULK_ID = `Every ID must be a positive whole number of at most ${Number.MAX_SAFE_INTEGER}, or a string of its digits;`;

/** Settings of {@link DataRequests.waitForFiles}. */
export interface WaitForFilesParams {
  /** Milliseconds between two checks, at most 2147483647. Defaults to 10000, ten seconds. */
  readonly pollInterval?: number | undefined;
  /** Milliseconds to wait in total before giving up. Defaults to 1800000, half an hour. */
  readonly maxWait?: number | undefined;
}

/**
 * Bulk Collect requests: check whether their files are ready, wait for them and download them.
 *
 * Reach it as `client.dataRequests`. Start a request with `bulkCollectIds` or `bulkCollectEsDsl` on a dataset, such as
 * `client.companyMultiSource`, and pass the `request_id` it returns to these functions. Every function also takes
 * request options with `timeout` and `maxRetries`, to override the client's settings for its requests.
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
   * @throws NotFoundError When the request matched no records.
   * @throws RequestValidationError When the request matched more than 10,000 records.
   */
  async files(requestId: string, options?: RequestOptions): Promise<ApiResponse<DataRequestFiles>> {
    return this.#send<DataRequestFiles>("GET", `${BASE_PATH}/${requestIdSegment(requestId)}/files`, { options });
  }

  /**
   * Wait until a Bulk Collect request's data is ready, and get the names of its files.
   *
   * Calls `files` every `pollInterval` milliseconds until the API lists the files. An error from `files`, such as a
   * `PaymentRequiredError`, is thrown at once.
   *
   * @param requestId - The `request_id` a bulk collect function returned.
   * @param params - Milliseconds between two checks, and in total before giving up.
   * @param options - Settings that override the client's for each request.
   * @returns The names of the files, to pass to `download`.
   * @throws RangeError When `requestId` is not a request ID, `pollInterval` is not greater than 0 and at most
   *   2147483647, or `maxWait` is not greater than 0.
   * @throws DOMException A `TimeoutError` when the files are not ready after `maxWait` milliseconds. The request keeps
   *   running, so calling `waitForFiles` again waits for the same request.
   */
  async waitForFiles(requestId: string, params: WaitForFilesParams = {}, options?: RequestOptions): Promise<string[]> {
    const pollInterval = params.pollInterval ?? DEFAULT_POLL_INTERVAL;
    const maxWait = params.maxWait ?? DEFAULT_MAX_WAIT;
    if (!(pollInterval > 0 && pollInterval <= MAX_TIMEOUT)) {
      throw new RangeError(INVALID_POLL_INTERVAL);
    }
    if (!(maxWait > 0)) {
      throw new RangeError(INVALID_MAX_WAIT);
    }
    const deadline = monotonic() + maxWait;
    for (;;) {
      const names = fileNames((await this.files(requestId, options)).data);
      if (names.length > 0) {
        return names;
      }
      const remaining = deadline - monotonic();
      if (remaining <= 0) {
        throw new DOMException(
          `The files of data request ${requestId} were not ready after ${maxWait} milliseconds.`,
          "TimeoutError",
        );
      }
      await sleep(Math.min(pollInterval, remaining));
    }
  }

  /**
   * Save one file of a Bulk Collect request, to a path or into a WritableStream.
   *
   * The file is saved as the API sends it: gzip-compressed JSON. Given a path, the file is written to a `.part` file of
   * its own next to it first and renamed once all of it has arrived, so a failed download leaves no partial file behind
   * unless the `.part` file cannot be removed, a file already at the path is replaced, and two downloads to the same
   * path do not mix. Given a WritableStream, such as `Writable.toWeb(createWriteStream(path))` from `node:stream` and
   * `node:fs`, the content is written into it as it arrives and the stream stays open for you to close; a failed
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
