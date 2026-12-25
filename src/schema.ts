import { z } from "zod";

/**
 * Requests are validated against these schemas before they are sent. Unknown keys are rejected,
 * because the API would silently ignore a misspelled field or filter.
 *
 * Responses are typed, but not validated at runtime: a write that succeeded must not look like
 * a failure (and be repeated) only because the response has an unexpected value.
 */

// --- Building blocks ---

export const EUCountrySchema = z.enum([
  "BE", "BG", "DK", "DE", "EE", "FI", "FR", "GR", "IE", "IT", "HR", "LV", "LT", "LU", "MT",
  "NL", "PL", "PT", "RO", "SE", "SK", "SI", "ES", "CZ", "HU", "GB", "CY",
]);

/** Third countries with input tax refund ("Vorsteuer Rückforderung Drittland") */
export const VarRefundCountrySchema = z.enum(["IS", "JP", "CA", "LI", "NO", "CH", "KR", "TR", "XU"]);

export const ThirdPartyCountrySchema = z.enum([
  "AF", "AL", "DZ", "AD", "AO", "AR", "AM", "AZ", "AU", "BH", "BD", "BO", "BA", "BW", "BR",
  "KY", "CL", "CN", "CR", "CI", "CD", "DO", "EC", "SV", "ER", "FO", "GM", "GE", "GH", "GD",
  "GL", "GT", "GN", "HN", "HK", "IN", "ID", "IQ", "IR", "IL", "JM", "YE", "JO", "KH", "CM",
  "KZ", "QA", "KE", "KG", "CO", "CG", "CU", "KW", "LA", "LB", "LR", "LY", "MY", "ML", "MA",
  "MK", "MX", "MD", "MC", "MN", "ME", "MZ", "MM", "NA", "NP", "NZ", "NI", "NE", "NG", "OM",
  "PK", "PA", "PY", "PE", "PH", "PR", "RW", "RU", "ZM", "SM", "SA", "SN", "RS", "ZW", "SG",
  "SO", "LK", "SD", "SR", "SY", "ZA", "SS", "TJ", "TW", "TZ", "TH", "TG", "TD", "TN", "TM",
  "UG", "UA", "UY", "UZ", "VE", "AE", "US", "VN", "BY", "CF", "EG", "ET",
]);

export const CountrySchema = z.union([EUCountrySchema, VarRefundCountrySchema, ThirdPartyCountrySchema]);

/** Countries for IOSS/EU-OSS (country_dep, country_rec) */
export const OssCountrySchema = z.enum([...EUCountrySchema.options, "AT"]);

/** Decimals are strings with at most 9 integer and 2 fraction digits, e.g. "-10.00". */
export const DecimalStringSchema = z.string().regex(/^-?\d{1,9}(\.\d{1,2})?$/, "Expected a decimal like 123.45");

/** "0.00" to "100.00" */
export const PercentStringSchema = z
  .string()
  .regex(/^(100(\.0{1,2})?|\d{1,2}(\.\d{1,2})?)$/, "Expected a percentage from 0.00 to 100.00");

/** 1 = income (Einnahme), 2 = expense (Ausgabe) */
export const AccountGroupSchema = z.enum(["1", "2"]);

/** 1 = booked (gebucht), 2 = open (offen), 3 = deleted (gelöscht), 4 = imported (importiert) */
export const BookingStatusSchema = z.enum(["1", "2", "3", "4"]);

export const NameSchema = z.string().max(40);
export const TitleSchema = z.string().max(50);

const empty = z.literal("");
const id = z.int().positive();
const date = z.iso.date();
const dateTime = z.iso.datetime({ local: true });
const dateOrDateTime = z.union([date, dateTime]);
const ordering = z.string().optional();
const ref = z.object({ id: z.int(), name: z.string() });

/** Builds an object shape in which all keys share one schema. */
function fields<K extends string, S extends z.ZodType>(keys: readonly K[], schema: S) {
  return Object.fromEntries(keys.map((key) => [key, schema])) as Record<K, S>;
}

const bookingCounters = fields(
  ["counter_booked_bookings", "counter_open_bookings", "counter_deleted_bookings", "counter_bookingtemplates"],
  z.int(),
);

// --- Client ---

export const ClientOptionsSchema = z.object({
  year: z.string().regex(/^\d{4}$/, "year must be a 4-digit string"),
  username: z.string().min(1, "username is required"),
  apiKey: z.string().min(1, "apiKey is required"),
  country: z.string().default("at"),
  baseUrl: z.url().default("https://www.bookamat.com/api/v1"),
});
export type ClientOptions = z.input<typeof ClientOptionsSchema>;

export const NoParamsSchema = z.strictObject({});

// --- User ---

export const UserAccountSchema = z.object({
  id: z.int(),
  /** Name of the country, e.g. "Österreich" */
  country: z.string(),
  year: z.int(),
  /** Path of the web application, e.g. "/at/2026/" */
  url: z.string(),
});

export const UserSettingsSchema = z.object({
  id: z.int(),
  /** 1 = entitled to deduct input tax, 2 = not entitled (e.g. Kleinunternehmen) */
  group: z.enum(["1", "2"]),
  purchasetax: z.boolean(),
  /** UVA period: 1 = monthly, 2 = quarterly */
  purchasetax_range: z.enum(["1", "2"]),
  /** cash = IST-Besteuerung, accrual = SOLL-Besteuerung */
  accounting_method: z.enum(["cash", "accrual"]),
  /** ZM period: 1 = monthly, 2 = quarterly */
  ic_report_range: z.enum(["1", "2"]),
  tax_percent: DecimalStringSchema,
  deductibility_tax_percent: DecimalStringSchema,
  deductibility_amount_percent: DecimalStringSchema,
});

export const UserExemptionsSchema = z.object({
  id: z.int(),
  exemption_9221: DecimalStringSchema,
  exemption_9227: DecimalStringSchema,
  exemption_9229: DecimalStringSchema,
  exemption_9276: DecimalStringSchema,
  exemption_9277: DecimalStringSchema,
  exemption_9344: DecimalStringSchema,
  exemption_9345: DecimalStringSchema,
  exemption_9259: DecimalStringSchema,
});

export const UserAccountsParamsSchema = z.strictObject({ year: z.int().optional() });

// --- Configuration: predefined accounts ---
// Their IDs are only valid for activating an account, not for bookings or assets.

export const PredefinedCostAccountSchema = z.object({
  id: z.int(),
  /** Can be longer than the 40 characters in the docs */
  name: z.string(),
  section: z.string(),
  group: AccountGroupSchema,
  inventory: z.boolean(),
  index_incometax: z.array(z.string()),
  /** Only set if no other value is allowed */
  deductibility_tax_percent: DecimalStringSchema.nullable(),
  /** Only set if no other value is allowed */
  deductibility_amount_percent: DecimalStringSchema.nullable(),
  description: z.string(),
  purchasetaxaccounts: z.array(ref),
});

export const PredefinedPurchaseTaxAccountSchema = z.object({
  id: z.int(),
  /** Can be longer than the 40 characters in the docs */
  name: z.string(),
  section: z.string(),
  group: AccountGroupSchema,
  reverse_charge: z.boolean(),
  ic_report: z.boolean(),
  ic_delivery: z.boolean(),
  ic_service: z.boolean(),
  ioss_report: z.boolean(),
  eu_oss_report: z.boolean(),
  tax_values: z.array(z.string()),
  index_purchasetax: z.array(z.string()),
  description: z.string(),
});

/** Depreciation type. The IDs can differ between years. */
export const DeductibilityTypeSchema = z.object({ id: z.int(), name: z.string(), position: z.int() });

export const PredefinedCostAccountsParamsSchema = z.strictObject({
  group: AccountGroupSchema.optional(),
  inventory: z.boolean().optional(),
  index_incometax: z.string().optional(),
  ordering,
});

export const PredefinedPurchaseTaxAccountsParamsSchema = z.strictObject({
  group: AccountGroupSchema.optional(),
  reverse_charge: z.boolean().optional(),
  ic_report: z.boolean().optional(),
  ic_delivery: z.boolean().optional(),
  ic_service: z.boolean().optional(),
  ioss_report: z.boolean().optional(),
  eu_oss_report: z.boolean().optional(),
  tax_values: z.string().optional(),
  index_purchasetax: z.string().optional(),
  ordering,
});

// --- Settings: activated accounts ---
// Bookings and assets refer to the `id` of these accounts.

export const CostAccountSchema = PredefinedCostAccountSchema.extend({
  /** ID of the predefined cost account */
  costaccount: z.int(),
  active: z.boolean(),
  ...bookingCounters,
});

export const PurchaseTaxAccountSchema = PredefinedPurchaseTaxAccountSchema.extend({
  /** ID of the predefined purchase tax account */
  purchasetaxaccount: z.int(),
  active: z.boolean(),
  ...bookingCounters,
});

export const CostAccountsParamsSchema = PredefinedCostAccountsParamsSchema.extend({
  costaccount: id.optional(),
  active: z.boolean().optional(),
  has_bookings: z.boolean().optional(),
});

export const PurchaseTaxAccountsParamsSchema = PredefinedPurchaseTaxAccountsParamsSchema.extend({
  purchasetaxaccount: id.optional(),
  active: z.boolean().optional(),
  has_bookings: z.boolean().optional(),
});

export const ActivateCostAccountRequestSchema = z.strictObject({
  costaccount: id.describe("ID of the predefined cost account"),
});
export const ActivatePurchaseTaxAccountRequestSchema = z.strictObject({
  purchasetaxaccount: id.describe("ID of the predefined purchase tax account"),
});

// --- Settings: bank accounts, cost centres, foreign business bases, tags ---

export const BankAccountSchema = z.object({
  id: z.int(),
  name: NameSchema,
  position: z.int(),
  flag_balance: z.boolean(),
  opening_balance: DecimalStringSchema,
  ...bookingCounters,
});
export const BankAccountsParamsSchema = z.strictObject({
  flag_balance: z.boolean().optional(),
  has_bookings: z.boolean().optional(),
  ordering,
});
export const CreateBankAccountRequestSchema = z.strictObject({
  name: NameSchema.min(1),
  position: z.int().optional(),
  flag_balance: z.boolean().optional(),
  opening_balance: DecimalStringSchema.optional(),
});
export const UpdateBankAccountRequestSchema = CreateBankAccountRequestSchema.partial();

export const CostCentreSchema = z.object({
  id: z.int(),
  name: NameSchema,
  position: z.int(),
  ...bookingCounters,
  counter_inventories: z.int(),
});
export const CostCentresParamsSchema = z.strictObject({
  has_bookings: z.boolean().optional(),
  has_inventories: z.boolean().optional(),
  ordering,
});
export const CreateCostCentreRequestSchema = z.strictObject({
  name: NameSchema.min(1),
  position: z.int().optional(),
});
export const UpdateCostCentreRequestSchema = CreateCostCentreRequestSchema.partial();

export const ForeignBusinessBaseSchema = z.object({
  id: z.int(),
  vatin: z.string(),
  position: z.int(),
  ...bookingCounters,
});
export const ForeignBusinessBasesParamsSchema = z.strictObject({
  has_bookings: z.boolean().optional(),
  ordering,
});
export const CreateForeignBusinessBaseRequestSchema = z.strictObject({
  vatin: z.string().min(1).max(20),
  position: z.int().optional(),
});
export const UpdateForeignBusinessBaseRequestSchema = CreateForeignBusinessBaseRequestSchema.partial();

export const GlobalTagSchema = z.object({
  id: z.int(),
  name: NameSchema,
  ...bookingCounters,
  counter_inventories: z.int(),
});
export const GlobalTagsParamsSchema = z.strictObject({
  has_bookings: z.boolean().optional(),
  has_inventories: z.boolean().optional(),
  ordering,
});
export const CreateTagRequestSchema = z.strictObject({ name: NameSchema.min(3) });
export const UpdateTagRequestSchema = CreateTagRequestSchema.partial();

// --- Attachments and tags, as embedded in bookings and assets ---

const embeddedAttachment = z.object({ id: z.int(), name: z.string(), size: z.int() });
const embeddedTag = z.object({
  /** ID of the link between the tag and the booking or asset */
  id: z.int(),
  /** ID of the global tag */
  tag: z.int(),
  name: z.string(),
});
const attachmentFile = {
  name: z.string().min(1),
  /** Base64 encoded content */
  file: z.base64().min(1),
};
const downloadedFile = { mimetype: z.string(), file: z.string() };

// --- Bookings ---

export const BookingAmountSchema = z.object({
  /** Empty for imported bookings without a cost account */
  group: AccountGroupSchema.or(empty),
  bankaccount: ref,
  /** null for imported bookings without a cost account */
  costaccount: ref.nullable(),
  /** null for imported bookings without a purchase tax account */
  purchasetaxaccount: ref.nullable(),
  /** Gross amount */
  amount: DecimalStringSchema,
  /** Net amount */
  amount_after_tax: DecimalStringSchema,
  tax_percent: DecimalStringSchema,
  tax_value: DecimalStringSchema,
  deductibility_tax_percent: DecimalStringSchema,
  deductibility_tax_value: DecimalStringSchema,
  deductibility_amount_percent: DecimalStringSchema,
  deductibility_amount_value: DecimalStringSchema,
  foreign_business_base: z.object({ id: z.int(), vatin: z.string() }).nullable(),
  country_dep: OssCountrySchema.or(empty),
  country_rec: OssCountrySchema.or(empty),
});

export const BookingSchema = z.object({
  id: z.int(),
  status: BookingStatusSchema,
  title: TitleSchema,
  /** Only set for booked bookings (status "1") */
  document_number: z.string().nullable(),
  /** null for open bookings */
  date: date.nullable(),
  date_invoice: date.nullable(),
  date_delivery: date.nullable(),
  date_order: date.nullable(),
  costcentre: ref.nullable(),
  amounts: z.array(BookingAmountSchema),
  tags: z.array(embeddedTag),
  attachments: z.array(embeddedAttachment),
  vatin: z.string(),
  country: CountrySchema.or(empty),
  description: z.string(),
  create_date: dateTime,
  update_date: dateTime,
});

export const BookingsParamsSchema = z.strictObject({
  /** Defaults to "booked" */
  status: z.enum(["booked", "open", "deleted", "imported"]).optional(),
  group: AccountGroupSchema.optional(),
  title: z.string().optional(),
  title_contains: z.string().optional(),
  date: date.optional(),
  date_from: date.optional(),
  date_until: date.optional(),
  date_invoice: date.optional(),
  date_invoice_from: date.optional(),
  date_invoice_until: date.optional(),
  date_delivery: date.optional(),
  date_delivery_from: date.optional(),
  date_delivery_until: date.optional(),
  date_order: date.optional(),
  date_order_from: date.optional(),
  date_order_until: date.optional(),
  /** Gross amount */
  amount: z.number().optional(),
  amount_min: z.number().optional(),
  amount_max: z.number().optional(),
  /** Net amount */
  amount_after_tax: z.number().optional(),
  amount_after_tax_min: z.number().optional(),
  amount_after_tax_max: z.number().optional(),
  bankaccount: id.optional(),
  costaccount: id.optional(),
  purchasetaxaccount: id.optional(),
  costcentre: id.optional(),
  foreign_business_base: id.optional(),
  country_dep: OssCountrySchema.optional(),
  country_rec: OssCountrySchema.optional(),
  /** ID of the global tag */
  tag: id.optional(),
  vatin: z.string().optional(),
  vatin_contains: z.string().optional(),
  description: z.string().optional(),
  description_contains: z.string().optional(),
  create_date: dateOrDateTime.optional(),
  create_date_from: dateOrDateTime.optional(),
  create_date_until: dateOrDateTime.optional(),
  update_date: dateOrDateTime.optional(),
  update_date_from: dateOrDateTime.optional(),
  update_date_until: dateOrDateTime.optional(),
  has_attachments: z.boolean().optional(),
  ordering,
});

/** All account IDs are those of the activated accounts in the settings. */
export const BookingCreateAmountSchema = z.strictObject({
  bankaccount: id,
  costaccount: id,
  purchasetaxaccount: id,
  amount: DecimalStringSchema.describe("Gross amount"),
  tax_percent: PercentStringSchema,
  deductibility_tax_percent: PercentStringSchema.describe("Business share of the VAT"),
  deductibility_amount_percent: PercentStringSchema.describe("Business share of the net amount"),
  foreign_business_base: id.nullable().optional().describe("Only for IOSS/EU-OSS"),
  country_dep: OssCountrySchema.or(empty).optional().describe("Country of departure, only for IOSS/EU-OSS"),
  country_rec: OssCountrySchema.or(empty).optional().describe("Country of consumption, only for IOSS/EU-OSS"),
});

export const BookingCreateSchema = z.strictObject({
  title: TitleSchema.min(1),
  date: date.nullable().optional().describe("Usually the day of the payment. Without a date the booking is an open booking"),
  amounts: z.array(BookingCreateAmountSchema).min(1).max(10),
  date_invoice: date.nullable().optional(),
  date_delivery: date.nullable().optional(),
  date_order: date.nullable().optional(),
  costcentre: id.nullable().optional(),
  vatin: z.string().max(20).optional(),
  country: CountrySchema.or(empty).optional(),
  description: z.string().max(500).optional(),
});
export const BookingPatchSchema = BookingCreateSchema.partial();

export const AttachmentSchema = embeddedAttachment.extend({ booking: z.int() });
export const AttachmentDownloadResponseSchema = AttachmentSchema.extend(downloadedFile);
export const BookingAttachmentsListParamsSchema = z.strictObject({ booking: id.optional(), ordering });
export const AttachmentCreateSchema = z.strictObject({ booking: id, ...attachmentFile });
/** The API requires name and file together, a file can not be renamed on its own. */
export const AttachmentPatchSchema = z.strictObject(attachmentFile);

export const BookingTagSchema = embeddedTag.extend({ booking: z.int() });
export const BookingTagsParamsSchema = z.strictObject({ booking: id.optional(), tag: id.optional(), ordering });
export const BookingTagCreateSchema = z.strictObject({ booking: id, tag: id });
export const BookingTagUpdateSchema = z.strictObject({ tag: id });

// --- Assets (Anlagen) ---

export const AssetAmountSchema = z.object({
  year: z.int(),
  depreciation_percent: DecimalStringSchema,
  depreciation_amount: DecimalStringSchema,
  cumulated_depreciation: DecimalStringSchema,
  residual_value: DecimalStringSchema,
});

export const AssetSchema = z.object({
  id: z.int(),
  title: TitleSchema,
  date_purchase: date,
  date_commissioning: date,
  date_disposal: date.nullable(),
  /** Net amount */
  amount_after_tax: DecimalStringSchema,
  deductibility_percent: DecimalStringSchema,
  deductibility_amount: DecimalStringSchema,
  deductibility_declining_percent: DecimalStringSchema.nullable(),
  deductibility_switch_year: z.int().nullable(),
  deductibility_years: z.int(),
  deductibility_type: ref,
  costaccount: ref,
  costcentre: ref.nullable(),
  tags: z.array(embeddedTag),
  amounts: z.array(AssetAmountSchema),
  attachments: z.array(embeddedAttachment),
  description: z.string(),
  seller: z.string(),
  create_date: dateTime,
  update_date: dateTime,
});

export const AssetsParamsSchema = z.strictObject({
  title: z.string().optional(),
  title_contains: z.string().optional(),
  date_purchase: date.optional(),
  date_purchase_from: date.optional(),
  date_purchase_until: date.optional(),
  date_commissioning: date.optional(),
  date_commissioning_from: date.optional(),
  date_commissioning_until: date.optional(),
  date_disposal: date.optional(),
  date_disposal_from: date.optional(),
  date_disposal_until: date.optional(),
  amount_after_tax: z.number().optional(),
  amount_after_tax_min: z.number().optional(),
  amount_after_tax_max: z.number().optional(),
  deductibility_percent: z.number().optional(),
  deductibility_percent_min: z.number().optional(),
  deductibility_percent_max: z.number().optional(),
  deductibility_amount: z.number().optional(),
  deductibility_amount_min: z.number().optional(),
  deductibility_amount_max: z.number().optional(),
  deductibility_declining_percent: z.number().optional(),
  deductibility_declining_percent_min: z.number().optional(),
  deductibility_declining_percent_max: z.number().optional(),
  deductibility_switch_year: z.int().optional(),
  deductibility_switch_year_min: z.int().optional(),
  deductibility_switch_year_max: z.int().optional(),
  costaccount: id.optional(),
  costcentre: id.optional(),
  /** ID of the global tag */
  tag: id.optional(),
  description: z.string().optional(),
  description_contains: z.string().optional(),
  seller: z.string().optional(),
  seller_contains: z.string().optional(),
  create_date: dateOrDateTime.optional(),
  create_date_from: dateOrDateTime.optional(),
  create_date_until: dateOrDateTime.optional(),
  update_date: dateOrDateTime.optional(),
  update_date_from: dateOrDateTime.optional(),
  update_date_until: dateOrDateTime.optional(),
  has_attachments: z.boolean().optional(),
  ordering,
});

export const AssetCreateSchema = z.strictObject({
  title: TitleSchema.min(1),
  date_purchase: date,
  date_commissioning: date,
  date_disposal: date.nullable().optional(),
  amount_after_tax: DecimalStringSchema.describe("Net amount"),
  deductibility_percent: PercentStringSchema.optional().describe("Business share of the net amount, defaults to 100.00"),
  deductibility_declining_percent: PercentStringSchema.nullable().optional().describe("Only for the type \"Degressiv\""),
  deductibility_switch_year: z.int().nullable().optional().describe("Year of the switch to linear, only for the type \"Degressiv\""),
  deductibility_years: z.int().nonnegative().describe("Exactly 1 for \"Sofortabschreibung\", exactly 0 for \"Keine Abnutzung\""),
  deductibility_type: id.describe("ID of a deductibility type of the same year"),
  costaccount: id.describe("ID of an activated cost account with inventory = true"),
  costcentre: id.nullable().optional(),
  description: z.string().max(500).optional(),
  seller: z.string().max(500).optional(),
});
export const AssetPatchSchema = AssetCreateSchema.partial();

export const AssetAttachmentSchema = embeddedAttachment.extend({ inventory: z.int() });
export const AssetAttachmentDownloadResponseSchema = AssetAttachmentSchema.extend(downloadedFile);
export const AssetAttachmentsListParamsSchema = z.strictObject({ inventory: id.optional(), ordering });
export const AssetAttachmentCreateSchema = z.strictObject({ inventory: id, ...attachmentFile });
/** The API requires name and file together, a file can not be renamed on its own. */
export const AssetAttachmentPatchSchema = AttachmentPatchSchema;

export const AssetTagSchema = embeddedTag.extend({ inventory: z.int() });
export const AssetTagsParamsSchema = z.strictObject({ inventory: id.optional(), tag: id.optional(), ordering });
export const AssetTagCreateSchema = z.strictObject({ inventory: id, tag: id });
export const AssetTagUpdateSchema = z.strictObject({ tag: id });

// --- Reports ---
// index_* is the Kennzahl on the official form, index_*_tax the tax belonging to it.

/** Without month or quarter the report covers the whole year. */
export const ReportPeriodSchema = z
  .strictObject({
    month: z.int().min(1).max(12).optional(),
    quarter: z.int().min(1).max(4).optional(),
  })
  .refine((p) => p.month === undefined || p.quarter === undefined, "Use either month or quarter, not both.");

export const E1aReportParamsSchema = z
  .strictObject({ costcentre: id.optional(), tag: id.optional() })
  .refine((p) => p.costcentre === undefined || p.tag === undefined, "Use either costcentre or tag, not both.");

/** Umsatzsteuervoranmeldung */
export const UvaReportSchema = z.object({
  date_from: date,
  date_until: date,
  ...fields(
    [
      "index_000", "index_001", "index_021", "index_income_sum", "index_011", "index_015", "index_017",
      "index_016", "index_020", "index_022", "index_022_tax", "index_029", "index_029_tax", "index_006",
      "index_006_tax", "index_057_tax", "index_048_tax", "index_032_tax", "index_070", "index_072",
      "index_072_tax", "index_073", "index_073_tax", "index_008", "index_008_tax", "index_060_tax",
      "index_061_tax", "index_083_tax", "index_065_tax", "index_066_tax", "index_082_tax", "index_089_tax",
      "index_067_tax", "index_090_tax",
    ],
    DecimalStringSchema,
  ),
  // Only in 2020 and 2021
  ...fields(["index_009", "index_009_tax", "index_010", "index_010_tax"], DecimalStringSchema.optional()),
  // From 2026
  ...fields(["index_124", "index_124_tax", "index_125", "index_125_tax"], DecimalStringSchema.optional()),
  /** Amount payable, negative for a credit */
  index_095_tax: DecimalStringSchema,
});

/** Umsatzsteuererklärung */
export const U1ReportSchema = UvaReportSchema.extend({
  chambercontribution: z.boolean(),
  chambercontribution_paid: DecimalStringSchema.nullable(),
});

/** Zusammenfassende Meldung */
export const ZmReportSchema = z.object({
  date_from: date,
  date_until: date,
  results: z.array(
    z.object({
      vatin: z.string(),
      /** Whole euros */
      amount: DecimalStringSchema,
      /** true = service (sonstige Leistung), false = delivery (innergemeinschaftliche Lieferung) */
      service: z.boolean(),
      purchasetax_account: z.int(),
    }),
  ),
});

/** Einkommensteuererklärung, Beilage E1a */
export const E1aReportSchema = z.object({
  costcentre: z.int().nullable(),
  tag: z.int().nullable(),
  ...fields(
    [
      "index_9040", "index_9050", "index_9060", "index_9090", "index_9100", "index_9110", "index_9120",
      "index_9130", "index_9150", "index_9160", "index_9170", "index_9180", "index_9190", "index_9200",
      "index_9210", "index_9220", "index_9225", "index_9243", "index_9244", "index_9245", "index_9246",
      "index_9230", "index_9259", "index_9221", "index_9227", "index_9229",
    ],
    DecimalStringSchema,
  ),
  // Depends on the year
  ...fields(
    [
      "index_9134", "index_9135", "index_9165", "index_9275", "index_9215", "index_9216", "index_9217",
      "index_9276", "index_9277", "index_9344", "index_9345",
    ],
    DecimalStringSchema.optional(),
  ),
  /** Sum of income */
  income_sum: DecimalStringSchema,
  /** Sum of expenses */
  expense_sum: DecimalStringSchema,
  /** Profit or loss before exemptions */
  profitloss: DecimalStringSchema,
  /** Sum of exemptions */
  exemption_sum: DecimalStringSchema,
  /** Taxable profit or loss */
  total: DecimalStringSchema,
});

// --- Types ---

export type EUCountry = z.infer<typeof EUCountrySchema>;
export type VarRefundCountry = z.infer<typeof VarRefundCountrySchema>;
export type ThirdPartyCountry = z.infer<typeof ThirdPartyCountrySchema>;
export type Country = z.infer<typeof CountrySchema>;
export type OssCountry = z.infer<typeof OssCountrySchema>;
export type AccountGroup = z.infer<typeof AccountGroupSchema>;
export type BookingStatus = z.infer<typeof BookingStatusSchema>;
export type NoParams = z.infer<typeof NoParamsSchema>;
export type UserAccount = z.infer<typeof UserAccountSchema>;
export type UserSettings = z.infer<typeof UserSettingsSchema>;
export type UserExemptions = z.infer<typeof UserExemptionsSchema>;
export type UserAccountsParams = z.infer<typeof UserAccountsParamsSchema>;
export type PredefinedCostAccount = z.infer<typeof PredefinedCostAccountSchema>;
export type PredefinedPurchaseTaxAccount = z.infer<typeof PredefinedPurchaseTaxAccountSchema>;
export type DeductibilityType = z.infer<typeof DeductibilityTypeSchema>;
export type PredefinedCostAccountsParams = z.infer<typeof PredefinedCostAccountsParamsSchema>;
export type PredefinedPurchaseTaxAccountsParams = z.infer<typeof PredefinedPurchaseTaxAccountsParamsSchema>;
export type CostAccount = z.infer<typeof CostAccountSchema>;
export type PurchaseTaxAccount = z.infer<typeof PurchaseTaxAccountSchema>;
export type CostAccountsParams = z.infer<typeof CostAccountsParamsSchema>;
export type PurchaseTaxAccountsParams = z.infer<typeof PurchaseTaxAccountsParamsSchema>;
export type ActivateCostAccountRequest = z.infer<typeof ActivateCostAccountRequestSchema>;
export type ActivatePurchaseTaxAccountRequest = z.infer<typeof ActivatePurchaseTaxAccountRequestSchema>;
export type BankAccount = z.infer<typeof BankAccountSchema>;
export type BankAccountsParams = z.infer<typeof BankAccountsParamsSchema>;
export type CreateBankAccountRequest = z.infer<typeof CreateBankAccountRequestSchema>;
export type UpdateBankAccountRequest = z.infer<typeof UpdateBankAccountRequestSchema>;
export type CostCentre = z.infer<typeof CostCentreSchema>;
export type CostCentresParams = z.infer<typeof CostCentresParamsSchema>;
export type CreateCostCentreRequest = z.infer<typeof CreateCostCentreRequestSchema>;
export type UpdateCostCentreRequest = z.infer<typeof UpdateCostCentreRequestSchema>;
export type ForeignBusinessBase = z.infer<typeof ForeignBusinessBaseSchema>;
export type ForeignBusinessBasesParams = z.infer<typeof ForeignBusinessBasesParamsSchema>;
export type CreateForeignBusinessBaseRequest = z.infer<typeof CreateForeignBusinessBaseRequestSchema>;
export type UpdateForeignBusinessBaseRequest = z.infer<typeof UpdateForeignBusinessBaseRequestSchema>;
export type GlobalTag = z.infer<typeof GlobalTagSchema>;
export type GlobalTagsParams = z.infer<typeof GlobalTagsParamsSchema>;
export type CreateTagRequest = z.infer<typeof CreateTagRequestSchema>;
export type UpdateTagRequest = z.infer<typeof UpdateTagRequestSchema>;
export type BookingAmount = z.infer<typeof BookingAmountSchema>;
export type Booking = z.infer<typeof BookingSchema>;
export type BookingsParams = z.infer<typeof BookingsParamsSchema>;
export type BookingCreateAmount = z.infer<typeof BookingCreateAmountSchema>;
export type BookingCreate = z.infer<typeof BookingCreateSchema>;
export type BookingPatch = z.infer<typeof BookingPatchSchema>;
export type Attachment = z.infer<typeof AttachmentSchema>;
export type AttachmentDownloadResponse = z.infer<typeof AttachmentDownloadResponseSchema>;
export type BookingAttachmentsListParams = z.infer<typeof BookingAttachmentsListParamsSchema>;
export type AttachmentCreate = z.infer<typeof AttachmentCreateSchema>;
export type AttachmentPatch = z.infer<typeof AttachmentPatchSchema>;
export type BookingTag = z.infer<typeof BookingTagSchema>;
export type BookingTagsParams = z.infer<typeof BookingTagsParamsSchema>;
export type BookingTagCreate = z.infer<typeof BookingTagCreateSchema>;
export type BookingTagUpdate = z.infer<typeof BookingTagUpdateSchema>;
export type AssetAmount = z.infer<typeof AssetAmountSchema>;
export type Asset = z.infer<typeof AssetSchema>;
export type AssetsParams = z.infer<typeof AssetsParamsSchema>;
export type AssetCreate = z.infer<typeof AssetCreateSchema>;
export type AssetPatch = z.infer<typeof AssetPatchSchema>;
export type AssetAttachment = z.infer<typeof AssetAttachmentSchema>;
export type AssetAttachmentDownloadResponse = z.infer<typeof AssetAttachmentDownloadResponseSchema>;
export type AssetAttachmentsListParams = z.infer<typeof AssetAttachmentsListParamsSchema>;
export type AssetAttachmentCreate = z.infer<typeof AssetAttachmentCreateSchema>;
export type AssetAttachmentPatch = z.infer<typeof AssetAttachmentPatchSchema>;
export type AssetTag = z.infer<typeof AssetTagSchema>;
export type AssetTagsParams = z.infer<typeof AssetTagsParamsSchema>;
export type AssetTagCreate = z.infer<typeof AssetTagCreateSchema>;
export type AssetTagUpdate = z.infer<typeof AssetTagUpdateSchema>;
export type ReportPeriod = z.infer<typeof ReportPeriodSchema>;
export type E1aReportParams = z.infer<typeof E1aReportParamsSchema>;
export type UvaReport = z.infer<typeof UvaReportSchema>;
export type U1Report = z.infer<typeof U1ReportSchema>;
export type ZmReport = z.infer<typeof ZmReportSchema>;
export type E1aReport = z.infer<typeof E1aReportSchema>;
