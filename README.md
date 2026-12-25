# Bookamat

[![npm version](https://badge.fury.io/js/bookamat.svg)](https://badge.fury.io/js/bookamat)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

Unofficial TypeScript client, command line and MCP server for [Bookamat](https://www.bookamat.com/dokumentation/api/v1/). The client covers all documented endpoints of the API v1.

- [Client](#usage) for your own code
- [Command line](#command-line)
- [MCP server](#mcp-server) for bookkeeping with an AI agent

```bash
npm install bookamat
```

## Usage

```typescript
import { BookamatClient } from "bookamat";

const client = new BookamatClient({
  year: "2026",
  username: process.env.BOOKAMAT_USERNAME!,
  apiKey: process.env.BOOKAMAT_API_KEY!, // see "Mein Account" in Bookamat
});

const { bankaccounts, costaccounts, purchasetaxaccounts } = await client.getAllAccounts();

const booking = await client.bookings.create({
  title: "Office supplies",
  date: "2026-01-15", // leave out for an open booking
  amounts: [
    {
      bankaccount: bankaccounts[0]!.id,
      costaccount: costaccounts.find((a) => a.name === "Büromaterial")!.id,
      purchasetaxaccount: purchasetaxaccounts.find((a) => a.name === "Vorsteuer Inland")!.id,
      amount: "120.00", // gross
      tax_percent: "20.00",
      deductibility_tax_percent: "100.00",
      deductibility_amount_percent: "100.00",
    },
  ],
});

await client.bookings.attachments.create({ booking: booking.id, name: "invoice.pdf", file: base64 });

const expenses = await client.bookings.list({ group: "2", date_from: "2026-01-01", ordering: "-date" });
const uva = await client.reports.uva({ quarter: 1 });
```

## Resources

Every resource has the same methods: `list(filters)`, `get(id)`, `create(data)`, `update(id, changes)`, `replace(id, data)` and `delete(id)`.

| Resource                                                                                    |                                              | Methods                                          |
| ------------------------------------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------ |
| `client.bookings`                                                                           | Buchungen                                    | all, and `restore(id)`                           |
| `client.assets`                                                                             | Anlagen                                      | all                                              |
| `client.bookings.attachments`, `client.assets.attachments`                                  | Anhänge                                      | all, and `download(id)`                          |
| `client.bookings.tags`, `client.assets.tags`                                                | links to tags                                | all                                              |
| `client.bankAccounts`                                                                       | Zahlungsmittelkonten                         | all                                              |
| `client.costCentres`                                                                        | Kostenstellen                                | all                                              |
| `client.foreignBusinessBases`                                                               | Betriebsstätten                              | all                                              |
| `client.tags`                                                                               | Tags                                         | all                                              |
| `client.costAccounts`, `client.purchaseTaxAccounts`                                         | activated Steuerkonten, Umsatzsteuerkonten   | `list`, `get`, `create` (activate), `delete` (deactivate) |
| `client.predefinedCostAccounts`, `client.predefinedPurchaseTaxAccounts`                     | accounts that can be activated               | `list`, `get`                                    |
| `client.deductibilityTypes`                                                                 | Abschreibungsarten                           | `list`, `get`                                    |
| `client.userAccounts`, `client.userSettings`, `client.userExemptions`                       | packages, Grundeinstellungen, Freibeträge    | `list`, `get`                                    |

Reports: `client.reports.uva(period)`, `.u1()`, `.zm(period)` and `.e1a(filter)`.

## Good to know

- **Lists return everything.** Pages are fetched automatically, use filters to limit the result.
- **Booking status:** `bookings.list()` returns booked bookings. Use `{ status: "open" }`, `"deleted"` or `"imported"` for the others.
- **Updating:** `update` only changes the given fields. `null` (dates, `costcentre`) or `""` (texts) clears a field. The `amounts` of a booking can only be changed as a whole.
- **Deleting:** a deleted booking can be restored. Everything else is deleted permanently, including imported bookings.
- **Account IDs:** bookings and assets need the IDs of _activated_ accounts. The IDs of predefined accounts are only for activating an account.
- **Requests run one after another** for each user, because Bookamat rejects parallel requests. `Promise.all` is safe, but not faster.
- **Rate limits:** a 429 is retried if the API asks to wait 30 seconds or less. Otherwise you get an error with `retryAfter`.

## Command line

```bash
npx bookamat login

npx bookamat bookings list --group 2 --date-from 2026-01-01
npx bookamat report uva --quarter 1
npx bookamat tags create '{"name": "Dienstreise"}'
npx bookamat booking-attachments create '{"booking": 6790, "path": "invoice.pdf"}'
```

`login` asks for your username and API key, checks them and saves them in `~/.config/bookamat/credentials.json`. The file is not encrypted, but only you can read it. `logout` deletes it. In scripts you can use the environment variables `BOOKAMAT_USERNAME` and `BOOKAMAT_API_KEY` instead, they come before the saved login.

Run `npx bookamat --help` for all commands, and `npx bookamat bookings fields` for the filters and fields of a resource. The year is `--year`, `BOOKAMAT_YEAR` or the current one. If you had no package for the current year when you logged in, it is your newest one.

Changes are made immediately. New and changed bookings are checked against your accounts first.

A booking is not created if there may already be one: same amount, and booked within a week, still open, or imported. If it is a different one, repeat the command with the IDs of the similar bookings, e.g. `--not-duplicate-of 6782,6790`.

## MCP server

Run `npx bookamat login` once, then add the server to the configuration of your agent:

```json
{
  "mcpServers": {
    "bookamat": {
      "command": "npx",
      "args": ["-y", "bookamat", "mcp"]
    }
  }
}
```

The server makes the same checks as the command line and does not ask for approval, that is up to your agent. It asks the agent to describe each change in plain words first, because approval prompts usually only show IDs. The tools are separate and annotated, so that you can set different rules for them:

| Tools                                                                                              |                             |
| -------------------------------------------------------------------------------------------------- | --------------------------- |
| `get_accounts`, `list_records`, `get_record`, `describe_fields`, `get_report`                      | only read                   |
| `download_attachment`                                                                              | saves a new file on your computer |
| `create_record`, `restore_booking`                                                                 | add something               |
| `update_record`, `delete_record`                                                                   | overwrite or delete         |

The server runs on your computer. Bookamat does not allow public applications to store its data on a server.

## Checking a booking

`checkBooking` compares a booking with your accounts before you send it. It corrects nothing, but explains what is wrong:

```typescript
import { checkBooking } from "bookamat";

checkBooking(booking, client.year, await client.getAllAccounts());
// [{ field: "amounts.0.tax_percent", message: '7.00 is not allowed for "Vorsteuer Inland". Allowed: 20.00, 10.00, 13.00, 4.90.' }]
```

## Errors

```typescript
import { BookamatError } from "bookamat";

try {
  await client.bookings.get(999);
} catch (error) {
  if (error instanceof BookamatError) {
    error.status; // 404
    error.body; // the API's explanation, e.g. { costaccount: ["This field may not be null."] }
  }
}
```

Invalid payloads and unknown filters throw a `ZodError` before anything is sent. The [Zod](https://zod.dev) schemas are exported, e.g. `BookingCreateSchema`.

## Upgrading from `bookamat-api-client`

This package replaces `bookamat-api-client` 0.0.10.

- Methods moved to resources: `client.listBookings()` is now `client.bookings.list()`, `client.getBankAccountDetails(1)` is `client.bankAccounts.get(1)`, `client.addBookingAttachment(…)` is `client.bookings.attachments.create(…)`.
- **`update` now always changes only the given fields.** `updateBooking`, `updateAsset` and their attachments used to replace the whole record, this is now `replace`. `partiallyUpdate…` is now `update`.
- Lists always return an array with all results. The `page` and `limit` parameters are gone.
- Booking tags are created with `{ booking, tag }`, their other methods only take the ID of the link.
- Foreign business bases have a `vatin` instead of a `name`.
- Attachments can only be updated with `name` and `file` together.
- `Booking.date` can be `null` (open bookings), as can the accounts of imported bookings.
- Updates send `null` and `""` instead of dropping them.
- The schemas `BookingUpdateSchema`, `AssetUpdateSchema`, `AttachmentUpdateSchema` and `AssetAttachmentUpdateSchema` are gone. Use `…CreateSchema` for replacing and `…PatchSchema` for updating.
- Node.js 20 or newer is required.
- `AllAccountsResponse` from `dist/helpers` is now `AllAccounts`, exported from the package itself.

## Development

```bash
bun install
bun run typecheck
bun test            # against a mock API, including the command line and MCP server
bun run test:live   # read-only check against your account, first: cp .env.example .env.test
bun run release
```

## License

MIT
