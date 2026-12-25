/**
 * Compares the schemas with the real API. Only reads data and prints no contents.
 *
 * Run with `bun run test:live`. Needs BOOKAMAT_YEAR, BOOKAMAT_USERNAME and BOOKAMAT_API_KEY,
 * e.g. in .env.test.
 */
import { expect, setDefaultTimeout, test } from "bun:test";
import type { z } from "zod";
import * as s from "../src/index";

setDefaultTimeout(120_000);

const client = new s.BookamatClient({
  year: process.env.BOOKAMAT_YEAR!,
  username: process.env.BOOKAMAT_USERNAME!,
  apiKey: process.env.BOOKAMAT_API_KEY!,
});

function check(name: string, schema: z.ZodType, read: () => Promise<unknown[]>) {
  test(name, async () => {
    const issues = (await read()).flatMap((record) => schema.safeParse(record).error?.issues ?? []);
    const problems = issues.map((i) => `${i.path.map((p) => (typeof p === "number" ? "[]" : p)).join(".")}: ${i.message}`);
    expect([...new Set(problems)]).toEqual([]);
  });
}

const resources = {
  ...client,
  bookingAttachments: client.bookings.attachments,
  bookingTags: client.bookings.tags,
  assetAttachments: client.assets.attachments,
  assetTags: client.assets.tags,
};
for (const [name, resource] of Object.entries(resources)) {
  if (resource instanceof s.ReadOnlyResource) check(name, resource.schemas.item, () => resource.list());
}
for (const status of ["open", "deleted", "imported"] as const) {
  check(`${status} bookings`, s.BookingSchema, () => client.bookings.list({ status }));
}
check("UVA", s.UvaReportSchema, async () => [await client.reports.uva({ quarter: 1 })]);
check("U1", s.U1ReportSchema, async () => [await client.reports.u1()]);
check("ZM", s.ZmReportSchema, async () => [await client.reports.zm()]);
check("E1a", s.E1aReportSchema, async () => [await client.reports.e1a()]);
