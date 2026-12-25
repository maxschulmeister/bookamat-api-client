import type { z } from "zod";
import type { AllAccounts } from "./booking-rules.js";
import { Http } from "./http.js";
import { CreatableResource, EditableResource, ReadOnlyResource } from "./resource.js";
import * as s from "./schema.js";

const bookingSchemas = {
  item: s.BookingSchema,
  filters: s.BookingsParamsSchema,
  create: s.BookingCreateSchema,
  update: s.BookingPatchSchema,
};
const bookingAttachmentSchemas = {
  item: s.AttachmentSchema,
  filters: s.BookingAttachmentsListParamsSchema,
  create: s.AttachmentCreateSchema,
  update: s.AttachmentPatchSchema,
  download: s.AttachmentDownloadResponseSchema,
};
const bookingTagSchemas = {
  item: s.BookingTagSchema,
  filters: s.BookingTagsParamsSchema,
  create: s.BookingTagCreateSchema,
  update: s.BookingTagUpdateSchema,
};
const assetSchemas = {
  item: s.AssetSchema,
  filters: s.AssetsParamsSchema,
  create: s.AssetCreateSchema,
  update: s.AssetPatchSchema,
};
const assetAttachmentSchemas = {
  item: s.AssetAttachmentSchema,
  filters: s.AssetAttachmentsListParamsSchema,
  create: s.AssetAttachmentCreateSchema,
  update: s.AssetAttachmentPatchSchema,
  download: s.AssetAttachmentDownloadResponseSchema,
};
const assetTagSchemas = {
  item: s.AssetTagSchema,
  filters: s.AssetTagsParamsSchema,
  create: s.AssetTagCreateSchema,
  update: s.AssetTagUpdateSchema,
};

/** Files of bookings or assets, at most 3 for each */
export class Attachments<
  S extends typeof bookingAttachmentSchemas | typeof assetAttachmentSchemas,
> extends EditableResource<S> {
  /** Gets an attachment including its base64 encoded content. */
  download(id: number): Promise<z.output<S["download"]>> {
    return this.http.request("GET", `${this.path}${id}/download/`);
  }
}

export class Bookings extends EditableResource<typeof bookingSchemas, s.Booking | undefined> {
  readonly attachments = new Attachments(this.http, `${this.path}attachments/`, bookingAttachmentSchemas);
  /** Links between bookings and tags, at most 3 for each booking. The ID is that of the link, not of the tag. */
  readonly tags = new EditableResource(this.http, `${this.path}tags/`, bookingTagSchemas);

  /** Returns all matching bookings with one status, by default the booked ones. */
  override async list(filters: s.BookingsParams = {}): Promise<s.Booking[]> {
    const { status = "booked", ...query } = this.schemas.filters.parse(filters);
    return this.http.list(status === "booked" ? this.path : `${this.path}${status}/`, query);
  }

  /**
   * Moves a booking to the deleted bookings and returns it.
   * Imported bookings are deleted permanently and nothing is returned.
   */
  override delete(id: number): Promise<s.Booking | undefined> {
    return super.delete(id);
  }

  /** Restores a deleted booking. It has to be valid, as if it was created again. */
  restore(id: number): Promise<s.Booking> {
    return this.http.request("POST", `${this.path}${id}/restore/`);
  }
}

export class Assets extends EditableResource<typeof assetSchemas> {
  readonly attachments = new Attachments(this.http, `${this.path}attachments/`, assetAttachmentSchemas);
  /** Links between assets and tags, at most 3 for each asset. The ID is that of the link, not of the tag. */
  readonly tags = new EditableResource(this.http, `${this.path}tags/`, assetTagSchemas);
}

export class Reports {
  constructor(
    private readonly http: Http,
    private readonly path: string,
  ) {}

  /** Umsatzsteuervoranmeldung for a month, a quarter or the whole year */
  async uva(period: s.ReportPeriod = {}): Promise<s.UvaReport> {
    return this.http.request("GET", `${this.path}uva/`, { query: s.ReportPeriodSchema.parse(period) });
  }

  /** Umsatzsteuererklärung for the whole year */
  u1(): Promise<s.U1Report> {
    return this.http.request("GET", `${this.path}u1/`);
  }

  /** Zusammenfassende Meldung for a month, a quarter or the whole year */
  async zm(period: s.ReportPeriod = {}): Promise<s.ZmReport> {
    return this.http.request("GET", `${this.path}zm/`, { query: s.ReportPeriodSchema.parse(period) });
  }

  /** Einkommensteuererklärung for the whole year, optionally for one cost centre or tag */
  async e1a(params: s.E1aReportParams = {}): Promise<s.E1aReport> {
    return this.http.request("GET", `${this.path}e1a/`, { query: s.E1aReportParamsSchema.parse(params) });
  }
}

/**
 * Client for the Bookamat API.
 *
 * - Lists always return all results.
 * - Requests are sent one after another for each user, because the API rejects parallel requests.
 * - Payloads and filters are validated before they are sent and throw a `ZodError` if invalid.
 * - Error responses throw a `BookamatError`.
 *
 * @see https://www.bookamat.com/dokumentation/api/v1/
 */
export class BookamatClient {
  readonly year: string;
  readonly username: string;
  readonly country: string;
  readonly baseUrl: string;

  /** Buchungen */
  readonly bookings: Bookings;
  /** Anlagen */
  readonly assets: Assets;
  readonly reports: Reports;

  /** Zahlungsmittelkonten */
  readonly bankAccounts;
  /** Activated Steuerkonten. Creating activates a predefined account, deleting deactivates it. */
  readonly costAccounts;
  /** Activated Umsatzsteuerkonten. Creating activates a predefined account, deleting deactivates it. */
  readonly purchaseTaxAccounts;
  /** Kostenstellen */
  readonly costCentres;
  /** Ausländische Betriebsstätten */
  readonly foreignBusinessBases;
  /** Tags that bookings and assets can be linked to */
  readonly tags;

  /** All Steuerkonten that can be activated. Bookings need the IDs from `costAccounts`. */
  readonly predefinedCostAccounts;
  /** All Umsatzsteuerkonten that can be activated. Bookings need the IDs from `purchaseTaxAccounts`. */
  readonly predefinedPurchaseTaxAccounts;
  /** Abschreibungsarten for assets. The IDs can differ between years. */
  readonly deductibilityTypes;

  /** Active packages (years) of the user, independent of the year of this client */
  readonly userAccounts;
  /** Grundeinstellungen */
  readonly userSettings;
  /** Freibeträge */
  readonly userExemptions;

  constructor(options: s.ClientOptions) {
    const { year, username, apiKey, country, baseUrl } = s.ClientOptionsSchema.parse(options);
    this.year = year;
    this.username = username;
    this.country = country;
    this.baseUrl = baseUrl;

    const http = new Http(baseUrl, username, apiKey);
    const root = `/${country}/${year}`;

    this.bookings = new Bookings(http, `${root}/bookings/`, bookingSchemas);
    this.assets = new Assets(http, `${root}/inventories/`, assetSchemas);
    this.reports = new Reports(http, `${root}/reports/`);

    this.bankAccounts = new EditableResource(http, `${root}/preferences/bankaccounts/`, {
      item: s.BankAccountSchema,
      filters: s.BankAccountsParamsSchema,
      create: s.CreateBankAccountRequestSchema,
      update: s.UpdateBankAccountRequestSchema,
    });
    this.costAccounts = new CreatableResource(http, `${root}/preferences/costaccounts/`, {
      item: s.CostAccountSchema,
      filters: s.CostAccountsParamsSchema,
      create: s.ActivateCostAccountRequestSchema,
    });
    this.purchaseTaxAccounts = new CreatableResource(http, `${root}/preferences/purchasetaxaccounts/`, {
      item: s.PurchaseTaxAccountSchema,
      filters: s.PurchaseTaxAccountsParamsSchema,
      create: s.ActivatePurchaseTaxAccountRequestSchema,
    });
    this.costCentres = new EditableResource(http, `${root}/preferences/costcentres/`, {
      item: s.CostCentreSchema,
      filters: s.CostCentresParamsSchema,
      create: s.CreateCostCentreRequestSchema,
      update: s.UpdateCostCentreRequestSchema,
    });
    this.foreignBusinessBases = new EditableResource(http, `${root}/preferences/foreignbusinessbases/`, {
      item: s.ForeignBusinessBaseSchema,
      filters: s.ForeignBusinessBasesParamsSchema,
      create: s.CreateForeignBusinessBaseRequestSchema,
      update: s.UpdateForeignBusinessBaseRequestSchema,
    });
    this.tags = new EditableResource(http, `${root}/preferences/tags/`, {
      item: s.GlobalTagSchema,
      filters: s.GlobalTagsParamsSchema,
      create: s.CreateTagRequestSchema,
      update: s.UpdateTagRequestSchema,
    });

    this.predefinedCostAccounts = new ReadOnlyResource(http, `${root}/configuration/costaccounts/`, {
      item: s.PredefinedCostAccountSchema,
      filters: s.PredefinedCostAccountsParamsSchema,
    });
    this.predefinedPurchaseTaxAccounts = new ReadOnlyResource(http, `${root}/configuration/purchasetaxaccounts/`, {
      item: s.PredefinedPurchaseTaxAccountSchema,
      filters: s.PredefinedPurchaseTaxAccountsParamsSchema,
    });
    this.deductibilityTypes = new ReadOnlyResource(http, `${root}/configuration/deductibilitytypes/`, {
      item: s.DeductibilityTypeSchema,
      filters: s.NoParamsSchema,
    });

    this.userAccounts = new ReadOnlyResource(http, "/user/accounts/", {
      item: s.UserAccountSchema,
      filters: s.UserAccountsParamsSchema,
    });
    this.userSettings = new ReadOnlyResource(http, `${root}/user/settings/`, {
      item: s.UserSettingsSchema,
      filters: s.NoParamsSchema,
    });
    this.userExemptions = new ReadOnlyResource(http, `${root}/user/exemptions/`, {
      item: s.UserExemptionsSchema,
      filters: s.NoParamsSchema,
    });
  }

  /** Fetches all activated accounts a booking can refer to. */
  async getAllAccounts(): Promise<AllAccounts> {
    return {
      costaccounts: await this.costAccounts.list(),
      bankaccounts: await this.bankAccounts.list(),
      purchasetaxaccounts: await this.purchaseTaxAccounts.list(),
    };
  }
}
