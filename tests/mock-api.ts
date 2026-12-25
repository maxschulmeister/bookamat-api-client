/**
 * In-memory stand-in for the Bookamat API that enforces the documented rules:
 * only documented URLs and methods exist, one request at a time per user,
 * lists are paginated with 10 results by default and 100 at most.
 */
const ROUTES: [RegExp, string[]][] = [
  [/^\/preferences\/(bankaccounts|costcentres|foreignbusinessbases|tags)\/$/, ["GET", "POST"]],
  [/^\/preferences\/(bankaccounts|costcentres|foreignbusinessbases|tags)\/\d+\/$/, ["GET", "PUT", "PATCH", "DELETE"]],
  [/^\/preferences\/(costaccounts|purchasetaxaccounts)\/$/, ["GET", "POST"]],
  [/^\/preferences\/(costaccounts|purchasetaxaccounts)\/\d+\/$/, ["GET", "DELETE"]],
  [/^\/configuration\/(costaccounts|purchasetaxaccounts|deductibilitytypes)\/(\d+\/)?$/, ["GET"]],
  [/^\/user\/(settings|exemptions)\/(\d+\/)?$/, ["GET"]],
  [/^\/bookings\/(open|deleted|imported)\/$/, ["GET"]],
  [/^\/bookings\/\d+\/restore\/$/, ["POST"]],
  [/^\/(bookings|inventories)\/((attachments|tags)\/)?$/, ["GET", "POST"]],
  [/^\/(bookings|inventories)\/((attachments|tags)\/)?\d+\/$/, ["GET", "PUT", "PATCH", "DELETE"]],
  [/^\/(bookings|inventories)\/attachments\/\d+\/download\/$/, ["GET"]],
  [/^\/reports\/(uva|u1|zm|e1a)\/$/, ["GET"]],
];

export interface RecordedRequest {
  method: string;
  path: string;
  query: Record<string, string>;
  body: unknown;
  authorization: string | null;
}

export function startMockApi() {
  const requests: RecordedRequest[] = [];
  /** Records by path, e.g. "/bookings/". Paths without records answer with dummies. */
  const records: Record<string, { id: number; [field: string]: unknown }[]> = {};
  const overrides: Response[] = [];
  let total = 3;
  let active = 0;
  let rejected = 0;
  let stopOnRequest = false;

  const server = Bun.serve({
    port: 0,
    async fetch(req) {
      if (active > 0) {
        rejected++;
        return Response.json(
          { detail: "Parallel requests are not allowed." },
          { status: 429, headers: { "Retry-After": "0" } },
        );
      }
      active++;
      try {
        const url = new URL(req.url);
        const text = await req.text();
        const query = Object.fromEntries(url.searchParams);
        const path = url.pathname.replace("/api/v1", "");
        requests.push({
          method: req.method,
          path,
          query,
          body: text ? JSON.parse(text) : undefined,
          authorization: req.headers.get("authorization"),
        });
        await Bun.sleep(1);

        if (stopOnRequest) server.stop(true);
        const override = overrides.shift();
        if (override) return override;

        const isAccounts = /^\/user\/accounts\/(\d+\/)?$/.test(path);
        const resource = path.replace(/^\/at\/202\d/, "");
        const route = isAccounts
          ? ["GET"]
          : /^\/at\/202\d\//.test(path)
            ? ROUTES.find(([pattern]) => pattern.test(resource))?.[1]
            : undefined;
        if (!route) return Response.json({ detail: "Not found." }, { status: 404 });
        if (!route.includes(req.method)) return Response.json({}, { status: 405 });
        const [, collection, id] = resource.match(/^(.*\/)(\d+)\/$/) ?? [];
        const record = records[collection ?? ""]?.find((r) => r.id === Number(id));
        if (req.method === "GET" && record) return Response.json(record);
        if (req.method === "GET" && records[resource]) {
          return Response.json({ next: null, results: records[resource] });
        }
        if (req.method === "DELETE") return new Response(null, { status: 204 });
        if (req.method !== "GET" || /\d+\/(download\/)?$/.test(path) || resource.startsWith("/reports/")) {
          return Response.json({ id: 1, file: "Zm9v" });
        }

        const limit = Math.min(Number(query.limit ?? 10), 100);
        const page = Number(query.page ?? 1);
        const offset = (page - 1) * limit;
        const results = Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => ({
          id: offset + i + 1,
        }));
        return Response.json({
          count: total,
          next: offset + limit < total ? `https://example.invalid/?page=${page + 1}` : null,
          previous: null,
          results,
        });
      } finally {
        active--;
      }
    },
  });

  return {
    baseUrl: `http://localhost:${server.port}/api/v1`,
    requests,
    writes: () => requests.filter((r) => r.method !== "GET"),
    records,
    setTotal: (n: number) => (total = n),
    /** Answers the next request with this response instead. */
    respondOnce: (response: Response) => overrides.push(response),
    /** Number of requests that were rejected because they were sent in parallel. */
    rejectedRequests: () => rejected,
    /** Shuts the server down when it receives the next request, without an answer. */
    stopOnNextRequest: () => (stopOnRequest = true),
    stop: () => server.stop(true),
  };
}
