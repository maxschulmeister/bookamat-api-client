import type { AllAccounts, CostAccount, PurchaseTaxAccount } from "../src/index";
import examples from "./docs-examples.json";

const costAccount = examples.cost_accounts[0]!.results![1] as CostAccount;
const taxAccount = examples.purchasetax_accounts[0]!.results![1] as PurchaseTaxAccount;
const vorsteuer = { id: 3476, name: "Vorsteuer Inland" };
const oss = { id: 3480, name: "EU-OSS" };

/** The accounts from the official docs, plus an inactive and an EU-OSS account. */
export const accounts: AllAccounts = {
  bankaccounts: examples.bank_accounts[0]!.results as AllAccounts["bankaccounts"],
  costaccounts: [
    examples.cost_accounts[0]!.results![0] as CostAccount,
    { ...costAccount, id: 2362, costaccount: 121, name: "Büromaterial", purchasetaxaccounts: [vorsteuer, oss] },
    { ...costAccount, id: 2399, costaccount: 199, name: "Altes Konto", purchasetaxaccounts: [vorsteuer], active: false },
  ],
  purchasetaxaccounts: [
    examples.purchasetax_accounts[0]!.results![0] as PurchaseTaxAccount,
    taxAccount,
    { ...taxAccount, ...oss, purchasetaxaccount: 230, eu_oss_report: true, tax_values: ["19.00"] },
  ],
};
