import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRecord, deleteRecord, updateRecord } from "../src/bookkeeping";
import { BookamatClient, type Booking } from "../src/index";
import { accounts } from "./accounts";
import examples from "./docs-examples.json";
import { startMockApi } from "./mock-api";

const booking = {
  title: "Druckerpapier",
  date: "2026-01-15",
  amounts: [
    {
      bankaccount: 1254,
      costaccount: 2362,
      purchasetaxaccount: 3476,
      amount: "120.00",
      tax_percent: "20.00",
      deductibility_tax_percent: "100.00",
      deductibility_amount_percent: "100.00",
    },
  ],
};
const existing = { ...examples.bookings[0]!.results![0], date: "2026-01-14", title: "Büromiete" } as unknown as Booking;

let api: ReturnType<typeof startMockApi>;
let client: BookamatClient;

beforeEach(() => {
  api = startMockApi();
  client = new BookamatClient({ year: "2026", username: "u", apiKey: "k", baseUrl: api.baseUrl });
  Object.assign(api.records, {
    "/preferences/bankaccounts/": accounts.bankaccounts,
    "/preferences/costaccounts/": accounts.costaccounts,
    "/preferences/purchasetaxaccounts/": accounts.purchasetaxaccounts,
    "/bookings/": [],
    "/bookings/open/": [],
    "/bookings/imported/": [],
  });
});
afterEach(() => api.stop());

describe("createRecord", () => {
  test("creates a booking that follows the rules", async () => {
    expect(await createRecord(client, "bookings", booking)).toMatchObject({ id: 1 });
    expect(api.writes()).toMatchObject([{ method: "POST", path: "/at/2026/bookings/", body: booking }]);
  });

  test("does not send a booking that breaks a rule, and gives all reasons", async () => {
    const data = { ...booking, date: "2025-12-31", amounts: [{ ...booking.amounts[0], tax_percent: "7.00" }] };
    const promise = createRecord(client, "bookings", data);
    await expect(promise).rejects.toThrow("date: 2025-12-31 is not in 2026");
    await expect(promise).rejects.toThrow('amounts.0.tax_percent: 7.00 is not allowed for "Vorsteuer Inland"');
    expect(api.writes()).toEqual([]);
  });

  test("does not create a booking if there are similar ones, unless all of them are ruled out", async () => {
    api.records["/bookings/"] = [{ ...existing, id: 1 }];
    api.records["/bookings/open/"] = [{ ...existing, id: 2, date: null } as Booking];
    api.records["/bookings/imported/"] = [{ ...existing, id: 3 }];

    const error = await createRecord(client, "bookings", booking).catch((e) => e);
    expect(error.message).toContain('1: booked, "Büromiete", 2026-01-14');
    expect(error.message).toContain('2: open, "Büromiete", no date');
    expect(error.message).toContain('3: imported, "Büromiete", 2026-01-14');
    const query = api.requests.find((r) => r.path === "/at/2026/bookings/")!.query;
    expect(query).toMatchObject({ amount: "120", date_from: "2026-01-08", date_until: "2026-01-22" });

    const incomplete = await createRecord(client, "bookings", booking, [1, 3]).catch((e) => e);
    expect(incomplete.message).toContain("2: open");
    expect(incomplete.message).not.toContain("1: booked");
    expect(api.writes()).toEqual([]);

    await createRecord(client, "bookings", booking, [1, 2, 3]);
    expect(api.writes()).toHaveLength(1);
  });

  test("attaches a file from disk", async () => {
    const path = join(await mkdtemp(join(tmpdir(), "bookamat-")), "beleg.pdf");
    await writeFile(path, "foo");
    await createRecord(client, "booking-attachments", { booking: 6782, path });
    expect(api.writes()[0]!.body).toEqual({ booking: 6782, name: "beleg.pdf", file: "Zm9v" });
  });

  test("rejects resources and fields that do not exist", async () => {
    await expect(createRecord(client, "user-settings", {})).rejects.toThrow("not possible");
    await expect(createRecord(client, "tags", { nam: "x" })).rejects.toThrow("nam");
    expect(api.requests).toEqual([]);
  });
});

describe("updateRecord", () => {
  test("sends only the given fields", async () => {
    await updateRecord(client, "bookings", 6782, { title: "Miete Jänner", costcentre: null });
    expect(api.writes()).toMatchObject([
      { method: "PATCH", path: "/at/2026/bookings/6782/", body: { title: "Miete Jänner", costcentre: null } },
    ]);
  });

  test("checks the changed fields of a booking", async () => {
    await expect(updateRecord(client, "bookings", 6782, { date: "2025-12-31" })).rejects.toThrow("not in 2026");
    expect(api.writes()).toEqual([]);
  });

  test("rejects resources that can not be edited, and empty changes", async () => {
    await expect(updateRecord(client, "cost-accounts", 1, { name: "x" })).rejects.toThrow("not possible");
    await expect(updateRecord(client, "tags", 1, {})).rejects.toThrow("no fields");
    expect(api.requests).toEqual([]);
  });
});

test("deleteRecord rejects resources that can not be deleted", async () => {
  await deleteRecord(client, "tags", 5);
  expect(api.writes()).toMatchObject([{ method: "DELETE", path: "/at/2026/preferences/tags/5/" }]);
  await expect(deleteRecord(client, "user-settings", 1)).rejects.toThrow("not possible");
});
