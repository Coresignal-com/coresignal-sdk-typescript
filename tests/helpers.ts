import { vi } from "vitest";
import { Coresignal } from "../src/index";

export function stubFetch(answer: Response | ((request: Request) => Response)): Request[] {
  const requests: Request[] = [];
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    requests.push(request);
    return typeof answer === "function" ? answer(request) : answer;
  });
  return requests;
}

export function stubAnswers(...answers: readonly (Response | Error)[]): Request[] {
  const queue = [...answers];
  const requests: Request[] = [];
  vi.stubGlobal("fetch", async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    requests.push(new Request(input, init));
    const answer = queue.shift();
    if (answer === undefined) {
      throw new Error("The test has no answer left for this request.");
    }
    if (answer instanceof Error) {
      throw answer;
    }
    return answer;
  });
  return requests;
}

export function connectionRefused(): TypeError {
  return new TypeError("fetch failed", {
    cause: Object.assign(new Error("connect ECONNREFUSED 192.0.2.1:443"), { code: "ECONNREFUSED", syscall: "connect" }),
  });
}

export async function all<T>(items: AsyncIterable<T>): Promise<T[]> {
  const found: T[] = [];
  for await (const item of items) {
    found.push(item);
  }
  return found;
}

export function client(): Coresignal {
  return new Coresignal({ apiKey: "test-key", baseUrl: "https://api.example.com" });
}

export function untyped<T>(value: unknown): T {
  return value as T;
}
