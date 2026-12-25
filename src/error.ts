/** The API answered a request with an error status. */
export class BookamatError extends Error {
  override readonly name = "BookamatError";

  constructor(
    request: string,
    readonly status: number,
    /** Parsed JSON body, or the plain text if it is not JSON */
    readonly body: unknown,
    /** Seconds to wait before the next request, only for status 429 */
    readonly retryAfter?: number,
  ) {
    super(`HTTP ${status}: ${typeof body === "string" ? body : JSON.stringify(body)} (${request})`);
  }
}
