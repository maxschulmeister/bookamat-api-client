import type { BankAccount, BookingPatch, CostAccount, PurchaseTaxAccount } from "./schema.js";

/** All activated accounts a booking can refer to */
export interface AllAccounts {
  costaccounts: CostAccount[];
  bankaccounts: BankAccount[];
  purchasetaxaccounts: PurchaseTaxAccount[];
}

export interface BookingProblem {
  /** Path of the field, e.g. "amounts.0.tax_percent" */
  field: string;
  message: string;
}

const OSS_FIELDS = ["foreign_business_base", "country_dep", "country_rec"] as const;
const DEDUCTIBILITY_FIELDS = ["deductibility_tax_percent", "deductibility_amount_percent"] as const;

/**
 * Checks a new booking, or a change of a booking, against the activated accounts.
 *
 * Nothing is corrected: a guessed account or tax rate ends up in the tax return.
 * Only the given fields are checked. The API checks some more rules, e.g. locked months.
 */
export function checkBooking(booking: BookingPatch, year: string, accounts: AllAccounts): BookingProblem[] {
  const problems: BookingProblem[] = [];

  if (booking.date && !booking.date.startsWith(`${year}-`)) {
    problems.push({ field: "date", message: `${booking.date} is not in ${year}, the year of this package.` });
  }

  booking.amounts?.forEach((line, i) => {
    const report = (field: keyof typeof line, message: string) =>
      problems.push({ field: `amounts.${i}.${field}`, message });

    if (!accounts.bankaccounts.some((a) => a.id === line.bankaccount)) {
      report("bankaccount", unknownAccount(line.bankaccount));
    }

    const costAccount = accounts.costaccounts.find((a) => a.id === line.costaccount);
    if (!costAccount) {
      const activated = accounts.costaccounts.find((a) => a.costaccount === line.costaccount);
      report("costaccount", unknownAccount(line.costaccount, activated));
    } else if (!costAccount.active) {
      report("costaccount", `"${costAccount.name}" is not active any more.`);
    }

    const taxAccount = accounts.purchasetaxaccounts.find((a) => a.id === line.purchasetaxaccount);
    if (!taxAccount) {
      const activated = accounts.purchasetaxaccounts.find((a) => a.purchasetaxaccount === line.purchasetaxaccount);
      report("purchasetaxaccount", unknownAccount(line.purchasetaxaccount, activated));
    } else if (!taxAccount.active) {
      report("purchasetaxaccount", `"${taxAccount.name}" is not active any more.`);
    }

    if (costAccount) {
      for (const field of DEDUCTIBILITY_FIELDS) {
        const fixed = costAccount[field];
        if (fixed !== null && Number(fixed) !== Number(line[field])) {
          report(field, `"${costAccount.name}" only allows ${fixed}.`);
        }
      }
    }

    if (costAccount && taxAccount && !costAccount.purchasetaxaccounts.some((a) => a.id === taxAccount.id)) {
      const allowed = costAccount.purchasetaxaccounts.map((a) => `${a.id} (${a.name})`).join(", ");
      report("purchasetaxaccount", `"${taxAccount.name}" is not allowed for "${costAccount.name}". Allowed: ${allowed}.`);
      return; // the remaining rules depend on the purchase tax account, which has to change
    }

    if (taxAccount) {
      const rates = taxAccount.tax_values;
      if (rates.length > 0 && !rates.some((rate) => Number(rate) === Number(line.tax_percent))) {
        report(
          "tax_percent",
          `${line.tax_percent} is not allowed for "${taxAccount.name}". Allowed: ${rates.join(", ")}.`,
        );
      }
      if (!taxAccount.ioss_report && !taxAccount.eu_oss_report) {
        for (const field of OSS_FIELDS) {
          if (line[field]) {
            report(field, `Only allowed with a purchase tax account for IOSS/EU-OSS, not with "${taxAccount.name}".`);
          }
        }
      }
    }
  });

  return problems;
}

/** @param activated the account that was activated from the predefined account with this ID, if any */
function unknownAccount(id: number, activated?: { id: number; name: string }): string {
  return activated
    ? `${id} is the ID of the predefined account "${activated.name}". Use the activated account ${activated.id}.`
    : `There is no activated account with the ID ${id}.`;
}
