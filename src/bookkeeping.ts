import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { z } from "zod";
import { checkBooking } from "./booking-rules.js";
import { BookamatClient } from "./client.js";
import { type Credentials, loadCredentials, saveCredentials } from "./credentials.js";
import { CreatableResource, EditableResource, type ReadOnlyResource } from "./resource.js";
import * as s from "./schema.js";

/**
 * What the command line and the MCP server have in common.
 *
 * Neither asks for approval, that is up to the program that runs the agent.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const resources = {
  bookings: (c) => c.bookings,
  "booking-attachments": (c) => c.bookings.attachments,
  "booking-tags": (c) => c.bookings.tags,
  assets: (c) => c.assets,
  "asset-attachments": (c) => c.assets.attachments,
  "asset-tags": (c) => c.assets.tags,
  "bank-accounts": (c) => c.bankAccounts,
  "cost-accounts": (c) => c.costAccounts,
  "purchase-tax-accounts": (c) => c.purchaseTaxAccounts,
  "cost-centres": (c) => c.costCentres,
  "foreign-business-bases": (c) => c.foreignBusinessBases,
  tags: (c) => c.tags,
  "predefined-cost-accounts": (c) => c.predefinedCostAccounts,
  "predefined-purchase-tax-accounts": (c) => c.predefinedPurchaseTaxAccounts,
  "deductibility-types": (c) => c.deductibilityTypes,
  "user-accounts": (c) => c.userAccounts,
  "user-settings": (c) => c.userSettings,
  "user-exemptions": (c) => c.userExemptions,
} satisfies Record<string, (client: BookamatClient) => ReadOnlyResource<any>>;

export type ResourceName = keyof typeof resources;
export const resourceNames = Object.keys(resources) as ResourceName[];

const id = z.int().positive();
const filePath = z.string().min(1).describe("Path of the file on this computer");
/** Attachments are given as a path, so that nobody has to handle the base64 encoded content. */
const attachmentInputs: Partial<Record<ResourceName, { create: z.ZodType; update: z.ZodType }>> = {
  "booking-attachments": {
    create: z.strictObject({ booking: id, path: filePath }),
    update: z.strictObject({ path: filePath }),
  },
  "asset-attachments": {
    create: z.strictObject({ inventory: id, path: filePath }),
    update: z.strictObject({ path: filePath }),
  },
};

const reportParams = {
  uva: s.ReportPeriodSchema,
  u1: s.NoParamsSchema,
  zm: s.ReportPeriodSchema,
  e1a: s.E1aReportParamsSchema,
};
export type ReportName = keyof typeof reportParams;
export const reportNames = Object.keys(reportParams) as ReportName[];

/** @param year defaults to BOOKAMAT_YEAR, the year of the login, or the current year */
export function createClient(year?: string, credentials: Credentials = loadCredentials()): BookamatClient {
  const { BOOKAMAT_YEAR, BOOKAMAT_BASE_URL } = process.env;
  return new BookamatClient({
    year: year ?? (BOOKAMAT_YEAR || credentials.year || currentYear()),
    username: credentials.username,
    apiKey: credentials.apiKey,
    baseUrl: BOOKAMAT_BASE_URL,
  });
}

/** Checks the credentials and saves them. Returns the years with an active package, and the default one if it is fixed. */
export async function login(username: string, apiKey: string): Promise<{ years: number[]; defaultYear?: string }> {
  const packages = await createClient(currentYear(), { username, apiKey }).userAccounts.list();
  const years = packages.map((p) => p.year).sort((a, b) => b - a);
  const defaultYear = years.length === 0 || years.includes(Number(currentYear())) ? undefined : String(years[0]);
  saveCredentials({ username, apiKey, year: defaultYear });
  return { years, defaultYear };
}

const currentYear = () => String(new Date().getFullYear());

export function getResource(client: BookamatClient, name: ResourceName): ReadOnlyResource<any> {
  return resources[name](client);
}

export async function getReport(client: BookamatClient, name: ReportName, params: object): Promise<object> {
  const checked = reportParams[name].parse(params);
  return name === "u1" ? client.reports.u1() : client.reports[name](checked);
}

/** JSON schemas of the filters and fields of a resource. A missing one means that the action is not possible. */
export function describeFields(client: BookamatClient, name: ResourceName) {
  const { filters, create, update } = { ...getResource(client, name).schemas, ...attachmentInputs[name] };
  const toJson = (schema?: z.ZodType) => schema && z.toJSONSchema(schema, { io: "input" });
  return { filters: toJson(filters), create: toJson(create), update: toJson(update) };
}

/** Saves the file of an attachment. Existing files are not overwritten. */
export async function downloadAttachment(
  client: BookamatClient,
  name: "booking-attachments" | "asset-attachments",
  attachment: number,
  path: string,
): Promise<string> {
  const { file, size } = await resources[name](client).download(attachment);
  await writeFile(path, file, { encoding: "base64", flag: "wx" });
  return `Saved ${path} (${size} bytes).`;
}

/**
 * Creates a record. Bookings are checked first, and nothing is sent if they break a rule or may be a duplicate.
 *
 * @param notDuplicateOf IDs of similar bookings that are known to be different ones. They have to be named one by
 * one, so that nobody can skip the check without having seen them.
 */
export async function createRecord(
  client: BookamatClient,
  name: ResourceName,
  data: unknown,
  notDuplicateOf: number[] = [],
): Promise<object> {
  const resource = getResource(client, name);
  if (!(resource instanceof CreatableResource)) throw new Error(`Creating is not possible for ${name}.`);
  const input = (attachmentInputs[name] ?? resource.schemas).create.parse(data) as object;
  if (name === "bookings") {
    await checkAccounts(client, input);
    await checkDuplicates(client, input as s.BookingCreate, notDuplicateOf);
  }
  return resource.create(await withFile(input)) as Promise<object>;
}

/** Changes the given fields of a record. The fields of bookings are checked against the accounts first. */
export async function updateRecord(client: BookamatClient, name: ResourceName, recordId: number, data: unknown) {
  const resource = getResource(client, name);
  if (!(resource instanceof EditableResource)) throw new Error(`Updating is not possible for ${name}.`);
  const input = (attachmentInputs[name] ?? resource.schemas).update.parse(data) as object;
  if (Object.keys(input).length === 0) throw new Error("There are no fields to update.");
  if (name === "bookings") await checkAccounts(client, input);
  return (await resource.update(recordId, await withFile(input))) as object;
}

/** Deletes a record and returns it if it can be restored. */
export async function deleteRecord(client: BookamatClient, name: ResourceName, recordId: number) {
  const resource = getResource(client, name);
  if (!(resource instanceof CreatableResource)) throw new Error(`Deleting is not possible for ${name}.`);
  return ((await resource.delete(recordId)) as object | undefined) ?? "Deleted permanently.";
}

async function checkAccounts(client: BookamatClient, booking: s.BookingPatch): Promise<void> {
  const problems = checkBooking(booking, client.year, await client.getAllAccounts());
  if (problems.length > 0) throw new Error(problems.map((p) => `${p.field}: ${p.message}`).join("\n"));
}

/** Looks for bookings with the same amount that were booked within a week, are still open, or were imported. */
async function checkDuplicates(client: BookamatClient, booking: s.BookingCreate, known: number[]): Promise<void> {
  const amount = Number(booking.amounts[0]!.amount);
  const day = (offset: number) => new Date(Date.parse(booking.date!) + offset * DAY_MS).toISOString().slice(0, 10);
  const period = booking.date ? { date_from: day(-7), date_until: day(7) } : {};

  const similar: string[] = [];
  for (const status of ["booked", "open", "imported"] as const) {
    const bookings = await client.bookings.list({ status, amount, ...(status === "booked" && period) });
    for (const b of bookings.filter((b) => !known.includes(b.id))) {
      similar.push(`  ${b.id}: ${status}, "${b.title}", ${b.date ?? "no date"}`);
    }
  }
  if (similar.length === 0) return;
  throw new Error(
    `Not created, because this may be a duplicate. There are bookings with the same amount:
${similar.join("\n")}
If it is one of them, do not create it. To pay an open booking, update its date instead.
If it is a different one, or replaces an imported one, repeat this with their IDs in not_duplicate_of (command line: --not-duplicate-of 1,2). Delete a replaced import afterwards.`,
  );
}

/** Replaces the path of an attachment by the name and content of the file. */
async function withFile(input: { path?: unknown }): Promise<object> {
  if (typeof input.path !== "string") return input;
  const { path, ...rest } = input as { path: string };
  return { ...rest, name: basename(path), file: await readFile(path, "base64") };
}
