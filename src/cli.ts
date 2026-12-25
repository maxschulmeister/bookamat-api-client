#!/usr/bin/env node
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { text as readText } from "node:stream/consumers";
import { z } from "zod";
import {
  createClient,
  createRecord,
  deleteRecord,
  describeFields,
  downloadAttachment,
  getReport,
  getResource,
  login,
  reportNames,
  resourceNames,
  updateRecord,
} from "./bookkeeping.js";
import { credentialsPath, deleteCredentials } from "./credentials.js";

const USAGE = `Usage:
  bookamat login                              save username and API key, also for the MCP server
  bookamat logout
  bookamat <resource> list [--<filter> <value>]...
  bookamat <resource> get <id>
  bookamat <resource> create <json>
  bookamat <resource> update <id> <json>
  bookamat <resource> delete <id>
  bookamat <resource> fields                  JSON schemas of the filters and fields
  bookamat bookings restore <id>
  bookamat <attachments> download <id> <path>
  bookamat report <report> [--month <1-12> | --quarter <1-4> | --costcentre <id> | --tag <id>]
  bookamat mcp                                start the MCP server

Resources: ${resourceNames.join(", ")}
Reports: ${reportNames.join(", ")}

Options:
  --year <year>   defaults to BOOKAMAT_YEAR, the year of the login, or the current year
  --not-duplicate-of <id>,<id>
                  create a booking although these similar ones exist

Agents: changes are made immediately. Before you run one, tell the user in plain words what
it does, with names instead of IDs, because an approval prompt only shows the command.

Use - instead of <json> to read it from stdin.
The environment variables BOOKAMAT_USERNAME and BOOKAMAT_API_KEY can be used instead of a login.`;

class UsageError extends Error {}

/** Splits arguments into positional ones and options, e.g. --date-from 2026-01-01 or --date-from=2026-01-01. */
function parseArguments(args: string[]) {
  const positional: string[] = [];
  const options: Record<string, string> = {};
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    if (arg.startsWith("--")) {
      const [name, value = args[++i]] = arg.slice(2).split(/=(.*)/s);
      if (value === undefined) throw new UsageError(`${arg} needs a value.`);
      options[name!.replaceAll("-", "_")] = value;
    } else positional.push(arg);
  }
  return { positional, options };
}

/** Options are text, but some filters are numbers or booleans. */
function convertOptions(options: Record<string, string>, schema: z.ZodObject): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(options).map(([key, value]) => {
      const field = schema.shape[key] as z.ZodType | undefined;
      const isText = !field || field.safeParse(value).success || !/^(true|false|-?\d+(\.\d+)?)$/.test(value);
      return [key, isText ? value : JSON.parse(value)];
    }),
  );
}

function parseId(value?: string): number {
  if (!/^\d+$/.test(value ?? "")) throw new UsageError("The ID is missing or not a number.");
  return Number(value);
}

/** @param hidden do not show what is typed */
async function ask(question: string, hidden = false): Promise<string> {
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const readline = createInterface({ input: process.stdin, output: hidden ? silent : process.stderr, terminal: true });
  // Only show the question when the terminal does not echo any more, somebody may paste the key right away.
  if (hidden) process.stderr.write(question);
  const answer = await readline.question(question);
  readline.close();
  if (hidden) process.stderr.write("\n");
  return answer.trim();
}

async function runLogin(): Promise<void> {
  // The key should be typed by the user and not pass through an agent.
  if (!process.stdin.isTTY) throw new Error("Login needs a terminal. The user has to run it: npx bookamat login");
  const username = await ask("Username: ");
  const apiKey = await ask('API key (in Bookamat under "Mein Account", not shown here): ', true);
  const { years, defaultYear } = await login(username, apiKey);
  print(`Logged in. Active packages: ${years.join(", ") || "none"}.`);
  if (defaultYear) print(`There is none for the current year, so ${defaultYear} is used by default. Log in again to change that.`);
  print(`Saved in ${credentialsPath}.`);
}

async function parseData(json?: string): Promise<unknown> {
  if (!json) throw new UsageError("The JSON with the fields is missing.");
  return JSON.parse(json === "-" ? await readText(process.stdin) : json);
}

const print = (value: unknown) => console.log(typeof value === "string" ? value : JSON.stringify(value, null, 2));

async function main(args: string[]): Promise<void> {
  if (args.includes("--help")) return print(USAGE);
  if (args[0] === "mcp") return (await import("./mcp.js")).startMcpServer();

  if (args[0] === "login") return runLogin();
  if (args[0] === "logout") {
    deleteCredentials();
    return print("Logged out.");
  }

  const { positional, options } = parseArguments(args);
  const [subject, action, ...rest] = positional;
  const { year, not_duplicate_of: notDuplicateOf, ...params } = options;

  if (subject === "report") {
    const name = reportNames.find((n) => n === action);
    if (!name) throw new UsageError(`There is no report "${action}".`);
    const numbers = Object.fromEntries(Object.entries(params).map(([key, value]) => [key, Number(value)]));
    return print(await getReport(createClient(year), name, numbers));
  }

  const resource = resourceNames.find((name) => name === subject);
  if (!resource) throw new UsageError(subject ? `There is no resource "${subject}".` : "The resource is missing.");
  if (action !== "list" && Object.keys(params).length > 0) {
    throw new UsageError(`Unknown option: --${Object.keys(params)[0]}`);
  }
  const client = createClient(year);

  switch (action) {
    case "list": {
      const records = getResource(client, resource);
      return print(await records.list(convertOptions(params, records.schemas.filters)));
    }
    case "get":
      return print(await getResource(client, resource).get(parseId(rest[0])));
    case "fields":
      return print(describeFields(client, resource));
    case "download":
      if (resource !== "booking-attachments" && resource !== "asset-attachments") break;
      if (!rest[1]) throw new UsageError("The path is missing.");
      return print(await downloadAttachment(client, resource, parseId(rest[0]), rest[1]));
    case "create":
      return print(await createRecord(client, resource, await parseData(rest[0]), notDuplicateOf?.split(",").map(parseId)));
    case "update":
      return print(await updateRecord(client, resource, parseId(rest[0]), await parseData(rest[1])));
    case "delete":
      return print(await deleteRecord(client, resource, parseId(rest[0])));
    case "restore":
      if (resource !== "bookings") break;
      return print(await client.bookings.restore(parseId(rest[0])));
  }
  throw new UsageError(`${resource} has no action "${action ?? ""}".`);
}

main(process.argv.slice(2)).catch((error) => {
  if (error instanceof UsageError) console.error(`${error.message}\n\n${USAGE}`);
  else console.error(error instanceof z.ZodError ? z.prettifyError(error) : String(error));
  process.exitCode = 1;
});
