import { describe, expect, test } from "bun:test";
import { type BookingCreateAmount, checkBooking } from "../src/index";
import { accounts } from "./accounts";

const line: BookingCreateAmount = {
  bankaccount: 1254,
  costaccount: 2362,
  purchasetaxaccount: 3476,
  amount: "120.00",
  tax_percent: "20.00",
  deductibility_tax_percent: "100.00",
  deductibility_amount_percent: "100.00",
};
const check = (change: Partial<BookingCreateAmount>) =>
  checkBooking({ title: "x", date: "2026-01-15", amounts: [{ ...line, ...change }] }, "2026", accounts);

describe("checkBooking", () => {
  test("accepts a booking that follows the rules", () => {
    expect(check({})).toEqual([]);
    expect(check({ tax_percent: "20" })).toEqual([]);
  });

  test("accepts an open booking", () => {
    expect(checkBooking({ title: "x", amounts: [line] }, "2026", accounts)).toEqual([]);
  });

  test("rejects a date outside of the year", () => {
    const [problem] = checkBooking({ date: "2025-12-31" }, "2026", accounts);
    expect(problem).toEqual({ field: "date", message: "2025-12-31 is not in 2026, the year of this package." });
  });

  test("rejects a tax rate the account does not allow and names the allowed ones", () => {
    expect(check({ tax_percent: "7.00" })).toEqual([
      {
        field: "amounts.0.tax_percent",
        message: '7.00 is not allowed for "Vorsteuer Inland". Allowed: 20.00, 10.00, 13.00, 4.90.',
      },
    ]);
  });

  test("rejects a purchase tax account that does not belong to the cost account", () => {
    expect(check({ purchasetaxaccount: 3475 })).toEqual([
      {
        field: "amounts.0.purchasetaxaccount",
        message: '"Umsatzsteuer Inland" is not allowed for "Büromaterial". Allowed: 3476 (Vorsteuer Inland), 3480 (EU-OSS).',
      },
    ]);
  });

  test("points from the ID of a predefined account to the activated one", () => {
    expect(check({ costaccount: 121 })).toEqual([
      {
        field: "amounts.0.costaccount",
        message: '121 is the ID of the predefined account "Büromaterial". Use the activated account 2362.',
      },
    ]);
  });

  test("rejects unknown and inactive accounts", () => {
    expect(check({ bankaccount: 1 })).toEqual([
      { field: "amounts.0.bankaccount", message: "There is no activated account with the ID 1." },
    ]);
    expect(check({ costaccount: 2399 })[0]!.message).toBe('"Altes Konto" is not active any more.');
  });

  test("rejects deductibility that is fixed to another value by the cost account", () => {
    const income = { costaccount: 2361, purchasetaxaccount: 3475 };
    expect(check(income)).toEqual([]);
    expect(check({ ...income, deductibility_amount_percent: "50.00" })).toEqual([
      { field: "amounts.0.deductibility_amount_percent", message: '"Einnahmen" only allows 100.00.' },
    ]);
  });

  test("allows EU-OSS fields only with a purchase tax account for IOSS/EU-OSS", () => {
    expect(check({ purchasetaxaccount: 3480, tax_percent: "19.00", country_rec: "DE" })).toEqual([]);
    expect(check({ country_rec: "DE", country_dep: "", foreign_business_base: null })).toEqual([
      {
        field: "amounts.0.country_rec",
        message: 'Only allowed with a purchase tax account for IOSS/EU-OSS, not with "Vorsteuer Inland".',
      },
    ]);
  });

  test("reports the problems of every line", () => {
    const amounts = [line, { ...line, tax_percent: "7.00" }, { ...line, bankaccount: 1 }];
    expect(checkBooking({ amounts }, "2026", accounts).map((p) => p.field)).toEqual([
      "amounts.1.tax_percent",
      "amounts.2.bankaccount",
    ]);
  });
});
