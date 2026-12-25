import { describe, expect, test } from "bun:test";
import type { z } from "zod";
import * as s from "../src/index";
import examples from "./docs-examples.json";

/** Schema for each example in the official docs, in the order they appear on the page. */
const expected: Record<Exclude<keyof typeof examples, "configuration" | "user" | "reports">, z.ZodType[]> = {
  bank_accounts: [
    s.BankAccountSchema,
    s.CreateBankAccountRequestSchema,
    s.BankAccountSchema,
    s.UpdateBankAccountRequestSchema,
    s.CreateBankAccountRequestSchema,
    s.BankAccountSchema,
  ],
  cost_accounts: [s.CostAccountSchema, s.ActivateCostAccountRequestSchema, s.CostAccountSchema],
  purchasetax_accounts: [
    s.PurchaseTaxAccountSchema,
    s.ActivatePurchaseTaxAccountRequestSchema,
    s.PurchaseTaxAccountSchema,
  ],
  cost_centres: [
    s.CostCentreSchema,
    s.CreateCostCentreRequestSchema,
    s.CostCentreSchema,
    s.UpdateCostCentreRequestSchema,
    s.CreateCostCentreRequestSchema,
    s.CostCentreSchema,
  ],
  foreign_business_bases: [
    s.ForeignBusinessBaseSchema,
    s.CreateForeignBusinessBaseRequestSchema,
    s.ForeignBusinessBaseSchema,
    s.UpdateForeignBusinessBaseRequestSchema,
    s.CreateForeignBusinessBaseRequestSchema,
    s.ForeignBusinessBaseSchema,
  ],
  tags: [s.GlobalTagSchema, s.CreateTagRequestSchema, s.GlobalTagSchema, s.UpdateTagRequestSchema, s.GlobalTagSchema],
  bookings: [
    s.BookingSchema,
    s.BookingCreateSchema,
    s.BookingSchema,
    s.BookingPatchSchema,
    s.BookingCreateSchema,
    // last example is an error message
  ],
  attachments_bookings: [
    s.AttachmentSchema,
    s.AttachmentCreateSchema,
    s.AttachmentSchema,
    s.AttachmentPatchSchema,
    s.AttachmentCreateSchema,
    s.AttachmentSchema,
    s.AttachmentDownloadResponseSchema,
  ],
  tags_bookings: [
    s.BookingTagSchema,
    s.BookingTagCreateSchema,
    s.BookingTagSchema,
    s.BookingTagUpdateSchema,
    s.BookingTagSchema,
  ],
  inventories: [s.AssetSchema, s.AssetCreateSchema, s.AssetSchema, s.AssetPatchSchema, s.AssetCreateSchema],
  attachments_inventories: [
    s.AssetAttachmentSchema,
    s.AssetAttachmentCreateSchema,
    s.AssetAttachmentSchema,
    s.AssetAttachmentPatchSchema,
    s.AssetAttachmentCreateSchema,
    s.AssetAttachmentSchema,
    s.AssetAttachmentDownloadResponseSchema,
  ],
  tags_inventories: [
    s.AssetTagSchema,
    s.AssetTagCreateSchema,
    s.AssetTagSchema,
    s.AssetTagUpdateSchema,
    s.AssetTagCreateSchema,
    s.AssetTagSchema,
  ],
};

const cases = [
  ...Object.entries(expected),
  ["configuration", [s.PredefinedCostAccountSchema, s.PredefinedPurchaseTaxAccountSchema, s.DeductibilityTypeSchema]],
  ["user", [s.UserAccountSchema, s.UserSettingsSchema, s.UserExemptionsSchema]],
  ["reports", [s.UvaReportSchema, s.U1ReportSchema, s.ZmReportSchema, s.E1aReportSchema]],
] as [keyof typeof examples, z.ZodType[]][];

describe("schemas describe the documented examples completely", () => {
  for (const [page, schemas] of cases) {
    schemas.forEach((schema, i) => {
      test(`${page} #${i}`, () => {
        const example = examples[page][i] as Record<string, unknown>;
        // The docs shorten the base64 content of files with " ...".
        if (typeof example.file === "string") example.file = example.file.replace(" ...", "");
        const isList = "count" in example;
        for (const item of isList ? (example.results as unknown[]) : [example]) {
          // toEqual: nothing in the example may be unknown to the schema and stripped.
          expect(schema.parse(item)).toEqual(item);
        }
      });
    });
  }
});

test("imported bookings may lack accounts and group", () => {
  const booking = structuredClone(examples.bookings[0]!.results![0]!) as any;
  Object.assign(booking, { status: "4", date: null, document_number: null });
  Object.assign(booking.amounts[0], { costaccount: null, purchasetaxaccount: null, group: "" });
  expect(s.BookingSchema.safeParse(booking).error).toBeUndefined();
});

test("EU-OSS bookings accept Austria as a country", () => {
  expect(s.BookingCreateAmountSchema.shape.country_dep.parse("AT")).toBe("AT");
});

test("date filters accept a date or a local date and time", () => {
  const params = { create_date_from: "2026-01-01", update_date_until: "2026-01-01T17:00:00" };
  expect(s.BookingsParamsSchema.parse(params)).toEqual(params);
});
