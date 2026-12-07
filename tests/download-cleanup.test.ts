import { mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { TransportError } from "../src/index";
import { client, stubAnswers } from "./helpers";

vi.mock("node:fs/promises", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:fs/promises")>()),
  rm: (): Promise<void> =>
    Promise.reject(Object.assign(new Error("EPERM: operation not permitted"), { code: "EPERM" })),
}));

const REQUEST_ID = "433869ec-0a98-4dcd-9b13-db4df58260f5";
const FILE_NAME = "json/part-1234-example.json.gz";

const folders: string[] = [];

function brokenFile(): Response {
  let pulls = 0;
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(controller) {
        pulls += 1;
        if (pulls === 1) {
          controller.enqueue(new TextEncoder().encode("half of the file"));
        } else {
          controller.error(new TypeError("terminated", { cause: new Error("other side closed") }));
        }
      },
    }),
  );
}

afterEach(() => {
  for (const path of folders.splice(0)) {
    rmSync(path, { recursive: true, force: true });
  }
});

describe("cleaning up after a failed download", () => {
  test("a part file that cannot be removed does not hide the error of the download", async () => {
    const directory = mkdtempSync(join(tmpdir(), "coresignal-"));
    folders.push(directory);
    stubAnswers(brokenFile());

    const error: unknown = await client()
      .dataRequests.download(REQUEST_ID, FILE_NAME, join(directory, "file.json.gz"))
      .catch((thrown: unknown) => thrown);

    expect(error).toBeInstanceOf(TransportError);
    expect(readdirSync(directory)).toHaveLength(1);
  });
});
