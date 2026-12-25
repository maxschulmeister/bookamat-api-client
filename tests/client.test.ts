import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { BookamatClient, BookamatError, type EditableResource } from "../src/index";
import { startMockApi } from "./mock-api";

const amount = {
  bankaccount: 1,
  costaccount: 2,
  purchasetaxaccount: 3,
  amount: "120.00",
  tax_percent: "20.00",
  deductibility_tax_percent: "100.00",
  deductibility_amount_percent: "100.00",
};

let api: ReturnType<typeof startMockApi>;
let client: BookamatClient;

beforeEach(() => {
  api = startMockApi();
  client = new BookamatClient({ year: "2026", username: "u", apiKey: "k", baseUrl: api.baseUrl });
});
afterEach(() => api.stop());

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {
      throw new Error("expected a rejection");
    },
    (error) => error,
  );
}

describe("options", () => {
  test("defaults to Austria and the public API", () => {
    const c = new BookamatClient({ year: "2026", username: "u", apiKey: "k" });
    expect(c.baseUrl).toBe("https://www.bookamat.com/api/v1");
    expect(c.country).toBe("at");
  });

  test.each([
    { year: "26", username: "u", apiKey: "k" },
    { year: "2026", username: "", apiKey: "k" },
    { year: "2026", username: "u", apiKey: "" },
  ])("rejects invalid options %#", (options) => {
    expect(() => new BookamatClient(options)).toThrow();
  });
});

describe("requests", () => {
  test("authenticate with username and API key", async () => {
    await client.bookings.get(1);
    expect(api.requests[0]!.authorization).toBe("ApiKey u:k");
  });

  test("are sent one at a time", async () => {
    const accounts = await client.getAllAccounts();
    expect(accounts.costaccounts).toHaveLength(3);
    expect(accounts.bankaccounts).toHaveLength(3);
    expect(accounts.purchasetaxaccounts).toHaveLength(3);
    expect(api.requests).toHaveLength(3);
  });

  test("are sent one at a time across all clients of a user", async () => {
    const years = ["2024", "2025", "2026"].map(
      (year) => new BookamatClient({ year, username: "u", apiKey: "k", baseUrl: api.baseUrl }),
    );
    await Promise.all(years.map((c) => c.userAccounts.list()));
    expect(api.rejectedRequests()).toBe(0);
  });

  test("say that a write without an answer may have been carried out", async () => {
    api.stopOnNextRequest();
    const error = (await rejection(client.bookings.create({ title: "x", amounts: [amount] }))) as Error;
    expect(error.message).toContain("may have been carried out");
    expect(api.requests).toHaveLength(1);
  });

  test("a failed request does not block the next one", async () => {
    api.respondOnce(Response.json({}, { status: 500 }));
    const [first, second] = await Promise.allSettled([client.bookings.get(1), client.bookings.get(2)]);
    expect(first.status).toBe("rejected");
    expect(second.status).toBe("fulfilled");
  });

  test("retry after a 429, including writes", async () => {
    api.respondOnce(Response.json({}, { status: 429, headers: { "Retry-After": "0" } }));
    await client.bookings.create({ title: "x", amounts: [amount] });
    expect(api.requests).toHaveLength(2);
  });

  test("do not wait for an exhausted hourly limit", async () => {
    api.respondOnce(Response.json({}, { status: 429, headers: { "Retry-After": "1800" } }));
    const error = (await rejection(client.bookings.get(1))) as BookamatError;
    expect(error).toBeInstanceOf(BookamatError);
    expect(error.status).toBe(429);
    expect(error.retryAfter).toBe(1800);
    expect(api.requests).toHaveLength(1);
  });

  test("do not retry a write after a server error", async () => {
    api.respondOnce(Response.json({}, { status: 500 }));
    await rejection(client.bookings.create({ title: "x", amounts: [amount] }));
    expect(api.requests).toHaveLength(1);
  });

  test("errors carry the status and the API's explanation", async () => {
    const body = { amounts: { "1": { amount: ["A valid number is required."] } } };
    api.respondOnce(Response.json(body, { status: 400 }));
    const error = (await rejection(client.bookings.get(1))) as BookamatError;
    expect(error.status).toBe(400);
    expect(error.body).toEqual(body);
    expect(error.message).toStartWith("HTTP 400: ");
    expect(error.message).toContain("A valid number is required.");
  });
});

describe("lists", () => {
  test("return all pages using the maximum page size", async () => {
    api.setTotal(250);
    const bookings = await client.bookings.list({ group: "2", has_attachments: true });
    expect(bookings.map((b) => b.id)).toEqual(Array.from({ length: 250 }, (_, i) => i + 1));
    expect(api.requests.map((r) => r.query)).toEqual([
      { group: "2", has_attachments: "true", limit: "100", page: "1" },
      { group: "2", has_attachments: "true", limit: "100", page: "2" },
      { group: "2", has_attachments: "true", limit: "100", page: "3" },
    ]);
  });

  test("predefined accounts are complete", async () => {
    api.setTotal(74);
    expect(await client.predefinedCostAccounts.list()).toHaveLength(74);
  });

  test("a year without a package is an error, not an empty list", async () => {
    const wrongYear = new BookamatClient({ year: "1990", username: "u", apiKey: "k", baseUrl: api.baseUrl });
    expect(((await rejection(wrongYear.bookings.list())) as BookamatError).status).toBe(404);
  });

  test("unknown filters are rejected before a request is sent", async () => {
    // @ts-expect-error misspelled filter
    await rejection(client.bookings.list({ date_form: "2026-01-01" }));
    expect(api.requests).toHaveLength(0);
  });
});

describe("bookings", () => {
  test("can be created without a date (open booking)", async () => {
    await client.bookings.create({ title: "x", amounts: [amount] });
    expect(api.requests[0]!.body).toEqual({ title: "x", amounts: [amount] });
  });

  test("creating ignores empty values", async () => {
    await client.bookings.create({
      title: "x",
      date: null,
      vatin: "",
      country: "",
      amounts: [{ ...amount, foreign_business_base: null, country_dep: "" }],
    });
    expect(api.requests[0]!.body).toEqual({ title: "x", amounts: [amount] });
  });

  test("updating can clear values", async () => {
    await client.bookings.update(5, { date: null, costcentre: null, description: "" });
    expect(api.requests[0]).toMatchObject({
      method: "PATCH",
      path: "/at/2026/bookings/5/",
      body: { date: null, costcentre: null, description: "" },
    });
  });

  test("are listed by status", async () => {
    await client.bookings.list({ status: "booked" });
    await client.bookings.list({ status: "open", group: "1" });
    expect(api.requests.map((r) => r.path)).toEqual(["/at/2026/bookings/", "/at/2026/bookings/open/"]);
    expect(api.requests[1]!.query).toEqual({ group: "1", limit: "100", page: "1" });
  });

  test("invalid payloads are not sent", async () => {
    await rejection(client.bookings.create({ title: "x", amounts: [{ ...amount, tax_percent: "999.00" }] }));
    await rejection(client.bookings.create({ title: "x", amounts: Array(11).fill(amount) }));
    await rejection(client.bookings.create({ title: "x", date: "2026-02-30", amounts: [amount] }));
    expect(api.requests).toHaveLength(0);
  });
});

describe("reports", () => {
  test("pass the period", async () => {
    await client.reports.uva({ quarter: 1 });
    expect(api.requests[0]).toMatchObject({ path: "/at/2026/reports/uva/", query: { quarter: "1" } });
  });

  test("reject contradicting filters", async () => {
    await rejection(client.reports.uva({ quarter: 1, month: 1 }));
    await rejection(client.reports.e1a({ costcentre: 1, tag: 1 }));
    expect(api.requests).toHaveLength(0);
  });
});

describe("every method calls a documented URL with an allowed HTTP method", () => {
  const file = { name: "a.pdf", file: "Zm9v" };
  const asset = {
    title: "x",
    date_purchase: "2026-01-01",
    date_commissioning: "2026-01-02",
    amount_after_tax: "100.00",
    deductibility_years: 0,
    deductibility_type: 4,
    costaccount: 1,
  };

  test("read-only resources", async () => {
    for (const resource of [
      client.userAccounts,
      client.userSettings,
      client.userExemptions,
      client.predefinedCostAccounts,
      client.predefinedPurchaseTaxAccounts,
      client.deductibilityTypes,
    ]) {
      await resource.list();
      await resource.get(1);
    }
  });

  test("accounts that are activated and deactivated", async () => {
    await client.costAccounts.list({ active: true });
    await client.costAccounts.get(1);
    await client.costAccounts.create({ costaccount: 1 });
    await client.costAccounts.delete(1);
    await client.purchaseTaxAccounts.list({ eu_oss_report: true });
    await client.purchaseTaxAccounts.get(1);
    await client.purchaseTaxAccounts.create({ purchasetaxaccount: 1 });
    await client.purchaseTaxAccounts.delete(1);
  });

  const editable = (c: BookamatClient) =>
    [
      [c.bankAccounts, { name: "x" }, { position: 0 }],
      [c.costCentres, { name: "x" }, { position: -1 }],
      [c.foreignBusinessBases, { vatin: "DE1" }, { position: 0 }],
      [c.tags, { name: "tag" }, { name: "tag" }],
      [c.bookings, { title: "x", amounts: [amount] }, { title: "x" }],
      [c.bookings.attachments, { booking: 1, ...file }, file],
      [c.bookings.tags, { booking: 1, tag: 1 }, { tag: 2 }],
      [c.assets, asset, { date_disposal: null }],
      [c.assets.attachments, { inventory: 1, ...file }, file],
      [c.assets.tags, { inventory: 1, tag: 1 }, { tag: 2 }],
    ] as [EditableResource<any>, object, object][];

  test("editable resources", async () => {
    for (const [resource, created, changes] of editable(client)) {
      await resource.list();
      await resource.get(1);
      await resource.create(created);
      await resource.update(1, changes);
      await resource.replace(1, created);
      await resource.delete(1);
    }
    expect(api.requests.slice(0, 6).map((r) => r.method)).toEqual(["GET", "GET", "POST", "PATCH", "PUT", "DELETE"]);
  });

  test("everything else", async () => {
    await client.bookings.list({ status: "deleted" });
    await client.bookings.list({ status: "imported" });
    await client.bookings.restore(1);
    await client.bookings.attachments.download(1);
    await client.assets.attachments.download(1);
    await client.reports.uva({ month: 12 });
    await client.reports.u1();
    await client.reports.zm({ quarter: 4 });
    await client.reports.e1a({ costcentre: 1 });
    await client.getAllAccounts();
  });
});
