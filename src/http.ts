import { BookamatError } from "./error.js";

const PAGE_SIZE = 100; // maximum of the API
const REQUEST_TIMEOUT_MS = 120_000;
const MAX_ATTEMPTS = 4;
/** Longer waits mean that the hourly or daily limit is reached, which is up to the caller. */
const MAX_RETRY_WAIT_SECONDS = 30;

export type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type Query = Record<string, string | number | boolean | undefined>;

interface Page<T> {
  next: string | null;
  results: T[];
}

/** The last request of each user. Shared by all clients, because the API rejects parallel requests of a user. */
const lastRequests = new Map<string, Promise<void>>();

/** Sends requests of a user one after another, retries them if the API is busy, and reports errors. */
export class Http {
  readonly #baseUrl: string;
  readonly #username: string;
  readonly #apiKey: string;

  constructor(baseUrl: string, username: string, apiKey: string) {
    this.#baseUrl = baseUrl;
    this.#username = username;
    this.#apiKey = apiKey;
  }

  /** Fetches all pages of a list. */
  async list<T>(path: string, query: Query = {}): Promise<T[]> {
    const items: T[] = [];
    for (let page = 1; ; page++) {
      const { results, next } = await this.request<Page<T>>("GET", path, { query: { ...query, limit: PAGE_SIZE, page } });
      items.push(...results);
      if (next === null) return items;
    }
  }

  request<T>(method: Method, path: string, options: { query?: Query; body?: unknown } = {}): Promise<T> {
    const url = new URL(this.#baseUrl + path);
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const user = `${this.#username}@${this.#baseUrl}`;
    const previous = lastRequests.get(user) ?? Promise.resolve();
    const result = previous.then(() => this.#send<T>(method, url, options.body));
    const done = () => {};
    lastRequests.set(user, result.then(done, done));
    return result;
  }

  async #send<T>(method: Method, url: URL, body: unknown): Promise<T> {
    const name = `${method} ${url.pathname}`;
    for (let attempt = 1; ; attempt++) {
      const { response, text } = await this.#fetch(method, url, body).catch((cause) => {
        const hint = method === "GET" ? "" : " It may have been carried out, check that before repeating it.";
        throw new Error(`No answer to ${name}.${hint}`, { cause });
      });
      if (response.ok) return (text ? JSON.parse(text) : undefined) as T;

      const retryAfter = response.status === 429 ? Number(response.headers.get("Retry-After") ?? 1) : undefined;
      // A request answered with 429 was not processed, so repeating it is safe for writes as well.
      if (retryAfter !== undefined && retryAfter <= MAX_RETRY_WAIT_SECONDS && attempt < MAX_ATTEMPTS) {
        await new Promise((resolve) => setTimeout(resolve, retryAfter * 1000));
        continue;
      }
      const isJson = response.headers.get("Content-Type")?.includes("json");
      throw new BookamatError(name, response.status, isJson ? JSON.parse(text) : text, retryAfter);
    }
  }

  async #fetch(method: Method, url: URL, body: unknown) {
    const response = await fetch(url, {
      method,
      headers: {
        Authorization: `ApiKey ${this.#username}:${this.#apiKey}`,
        Accept: "application/json",
        ...(body !== undefined && { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    return { response, text: await response.text() };
  }
}
