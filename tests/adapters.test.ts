import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/client";
import { StdioClientTransport } from "@modelcontextprotocol/client/stdio";
import { accounts } from "./accounts";
import { startMockApi } from "./mock-api";

const booking = {
  title: "Druckerpapier",
  date: "2026-01-15",
  amounts: [
    {
      bankaccount: 1254,
      costaccount: 2362,
      purchasetaxaccount: 3476,
      amount: "120.00",
      tax_percent: "20.00",
      deductibility_tax_percent: "100.00",
      deductibility_amount_percent: "100.00",
    },
  ],
};
const cli = join(import.meta.dir, "../src/cli.ts");
let api: ReturnType<typeof startMockApi>;
let env: Record<string, string>;

beforeEach(async () => {
  api = startMockApi();
  env = {
    PATH: process.env.PATH!,
    XDG_CONFIG_HOME: await mkdtemp(join(tmpdir(), "bookamat-")), // never touch the login of the developer
    BOOKAMAT_USERNAME: "u",
    BOOKAMAT_API_KEY: "k",
    BOOKAMAT_YEAR: "2026",
    BOOKAMAT_BASE_URL: api.baseUrl,
  };
  const tags = [
    { id: 5, name: "Server" },
    { id: 6, name: "Reise" },
  ];
  Object.assign(api.records, {
    "/preferences/tags/": tags,
    "/preferences/bankaccounts/": accounts.bankaccounts,
    "/preferences/costaccounts/": accounts.costaccounts,
    "/preferences/purchasetaxaccounts/": accounts.purchasetaxaccounts,
    "/bookings/": [{ id: 7, title: "Papier", date: "2026-01-14" }],
    "/bookings/open/": [{ id: 8, title: "Papier", date: null }],
    "/bookings/imported/": [],
  });
});
afterEach(() => api.stop());

describe("command line", () => {
  async function run(...args: string[]) {
    const child = Bun.spawn([process.execPath, cli, ...args], { env, stdin: "ignore", stdout: "pipe", stderr: "pipe" });
    const [out, err] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()]);
    return { code: await child.exited, out, err };
  }

  test("lists records with filters", async () => {
    const { code, out } = await run("tags", "list", "--has-bookings", "true", "--ordering=-name");
    expect(code).toBe(0);
    expect(JSON.parse(out)).toHaveLength(2);
    expect(api.requests[0]!.query).toMatchObject({ has_bookings: "true", ordering: "-name" });
  });

  test("keeps filters with text apart from numbers", async () => {
    await run("bookings", "list", "--group", "2", "--amount-min", "100", "--title", "2026");
    expect(api.requests[0]!.query).toMatchObject({ group: "2", amount_min: "100", title: "2026" });
  });

  test("gets reports", async () => {
    expect((await run("report", "uva", "--quarter", "1")).code).toBe(0);
    expect(api.requests[0]).toMatchObject({ path: "/at/2026/reports/uva/", query: { quarter: "1" } });
    expect((await run("report", "u1", "--quarter", "1")).code).toBe(1);
  });

  test("creates, updates, deletes and restores", async () => {
    expect((await run("tags", "create", '{"name":"Storno"}')).code).toBe(0);
    expect((await run("tags", "update", "5", '{"name":"Hosting"}')).code).toBe(0);
    expect((await run("tags", "delete", "5")).out).toBe("Deleted permanently.\n");
    expect((await run("bookings", "restore", "7")).code).toBe(0);
    expect((await run("assets", "restore", "7")).code).toBe(1);
    expect(api.writes().map((r) => `${r.method} ${r.path}`)).toEqual([
      "POST /at/2026/preferences/tags/",
      "PATCH /at/2026/preferences/tags/5/",
      "DELETE /at/2026/preferences/tags/5/",
      "POST /at/2026/bookings/7/restore/",
    ]);
  });

  test("creates a possible duplicate only if the similar bookings are named", async () => {
    const { code, err } = await run("bookings", "create", JSON.stringify(booking));
    expect(code).toBe(1);
    expect(err).toContain("--not-duplicate-of");
    expect(api.writes()).toEqual([]);
    expect((await run("bookings", "create", JSON.stringify(booking), "--not-duplicate-of", "7,8")).code).toBe(0);
    expect(api.writes()).toHaveLength(1);
  });

  test("uses another year", async () => {
    const { err } = await run("tags", "list", "--year", "1990");
    expect(err).toContain("HTTP 404");
    expect(api.requests[0]!.path).toBe("/at/1990/preferences/tags/");
  });

  test("describes the fields of a resource", async () => {
    const { create } = JSON.parse((await run("booking-attachments", "fields")).out);
    expect(create.required).toEqual(["booking", "path"]);
  });

  test("downloads attachments, but does not overwrite files", async () => {
    const path = join(await mkdtemp(join(tmpdir(), "bookamat-")), "a.pdf");
    expect((await run("booking-attachments", "download", "1", path)).code).toBe(0);
    expect(await readFile(path, "utf8")).toBe("foo");
    expect((await run("booking-attachments", "download", "1", path)).err).toContain("EEXIST");
  });

  test("shows help", async () => {
    const { code, out } = await run("--help");
    expect(code).toBe(0);
    expect(out).toContain("Usage");
  });

  test("explains mistakes", async () => {
    expect((await run("bookings", "list", "--date-form", "2026-01-01")).err).toContain("date_form");
    expect((await run("boookings", "list")).err).toContain("Usage");
  });
});

describe("login", () => {
  const file = () => join(env.XDG_CONFIG_HOME!, "bookamat/credentials.json");
  const tags = async () => {
    const child = Bun.spawn([process.execPath, cli, "tags", "list"], { env, stderr: "pipe" });
    return { code: await child.exited, err: await new Response(child.stderr).text() };
  };

  /** Runs a command in a terminal and types the answers, each after the prompt it belongs to. */
  async function runInTerminal(args: string[], answers: [prompt: string, answer: string][] = []) {
    let output = "";
    const child = Bun.spawn([process.execPath, cli, ...args], {
      env,
      terminal: {
        data(terminal, data) {
          output += new TextDecoder().decode(data);
          if (answers[0] && output.includes(answers[0][0])) terminal.write(`${answers.shift()![1]}\r`);
        },
      },
    });
    return { code: await child.exited, output };
  }

  beforeEach(() => {
    delete env.BOOKAMAT_USERNAME;
    delete env.BOOKAMAT_API_KEY;
    delete env.BOOKAMAT_YEAR;
    api.records["/user/accounts/"] = [
      { id: 1, year: 2025 },
      { id: 2, year: 2026 },
    ];
  });

  test("checks and saves the credentials, without showing the key", async () => {
    const { code, output } = await runInTerminal(["login"], [["Username", "max"], ["API key", "secret"]]);
    expect(code).toBe(0);
    expect(output).not.toContain("secret");
    expect(output).toContain("2026, 2025");
    expect((await stat(file())).mode & 0o777).toBe(0o600);

    await tags();
    expect(api.requests.at(-1)!.authorization).toBe("ApiKey max:secret");

    await runInTerminal(["logout"]);
    expect((await tags()).err).toContain("bookamat login");
  });

  test("does not save credentials that Bookamat rejects", async () => {
    api.respondOnce(Response.json({ detail: "Invalid username or apikey." }, { status: 403 }));
    const { code, output } = await runInTerminal(["login"], [["Username", "max"], ["API key", "wrong"]]);
    expect(code).toBe(1);
    expect(output).toContain("Invalid username or apikey.");
    expect(await Bun.file(file()).exists()).toBe(false);
  });

  test("uses the newest package by default if there is none for the current year", async () => {
    api.records["/user/accounts/"] = [{ id: 1, year: 2021 }, { id: 2, year: 2022 }];
    const { output } = await runInTerminal(["login"], [["Username", "max"], ["API key", "secret"]]);
    expect(output).toContain("2022 is used by default");
    await tags();
    expect(api.requests.at(-1)!.path).toBe("/at/2022/preferences/tags/");
  });

  test("environment variables come first", async () => {
    await runInTerminal(["login"], [["Username", "max"], ["API key", "secret"]]);
    Object.assign(env, { BOOKAMAT_USERNAME: "u", BOOKAMAT_API_KEY: "k", BOOKAMAT_YEAR: "2026" });
    await tags();
    expect(api.requests.at(-1)!.authorization).toBe("ApiKey u:k");
  });

  test("is not possible for an agent without a terminal", async () => {
    const child = Bun.spawn([process.execPath, cli, "login"], { env, stdin: "ignore", stderr: "pipe" });
    expect(await child.exited).toBe(1);
    expect(await new Response(child.stderr).text()).toContain("terminal");
  });

  test("the MCP server starts without a login and tells what to do", async () => {
    const client = new Client({ name: "test", version: "1" });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, "mcp"], env }));
    const result = await client.callTool({ name: "get_accounts", arguments: {} });
    await client.close();
    expect(result.isError).toBe(true);
    expect(JSON.stringify(result.content)).toContain("bookamat login");
  });
});

describe("MCP server", () => {
  let client: Client;
  beforeEach(async () => {
    client = new Client({ name: "test", version: "1" });
    await client.connect(new StdioClientTransport({ command: process.execPath, args: [cli, "mcp"], env }));
  });
  afterEach(() => client.close());

  async function call(name: string, args: Record<string, unknown> = {}) {
    const result = await client.callTool({ name, arguments: args });
    const text = (result.content as { text: string }[])[0]!.text;
    return { isError: result.isError === true, text };
  }

  test("tells the agent harness what each tool does", async () => {
    const { tools } = await client.listTools();
    const names = (filter: (a: NonNullable<(typeof tools)[0]["annotations"]>) => boolean | undefined) =>
      tools.filter((t) => filter(t.annotations!)).map((t) => t.name);
    expect(names((a) => !a.readOnlyHint)).toEqual([
      "download_attachment",
      "create_record",
      "update_record",
      "delete_record",
      "restore_booking",
    ]);
    expect(names((a) => a.destructiveHint)).toEqual(["update_record", "delete_record"]);
  });

  test("lists records page by page", async () => {
    api.records["/bookings/"] = Array.from({ length: 60 }, (_, i) => ({ id: i }));
    const first = JSON.parse((await call("list_records", { resource: "bookings" })).text);
    expect(first).toMatchObject({ total: 60, next_offset: 50 });
    expect(first.records).toHaveLength(50);
    const second = JSON.parse((await call("list_records", { resource: "bookings", offset: 50 })).text);
    expect(second.records).toHaveLength(10);
    expect(second.next_offset).toBeUndefined();
  });

  test("creates, updates, deletes and restores", async () => {
    const created = await call("create_record", { resource: "tags", data: { name: "Storno" } });
    expect(JSON.parse(created.text)).toMatchObject({ id: 1 });
    await call("update_record", { resource: "tags", id: 5, data: { name: "Hosting" } });
    expect((await call("delete_record", { resource: "tags", id: 5 })).text).toBe("Deleted permanently.");
    await call("restore_booking", { id: 7 });
    expect(api.writes().map((r) => r.method)).toEqual(["POST", "PATCH", "DELETE", "POST"]);
  });

  test("creates a possible duplicate only if the similar bookings are named", async () => {
    const args = { resource: "bookings", data: booking };
    const rejected = await call("create_record", args);
    expect(rejected.isError).toBe(true);
    expect(rejected.text).toContain("not_duplicate_of");
    expect(api.writes()).toEqual([]);
    expect((await call("create_record", { ...args, not_duplicate_of: [7, 8] })).isError).toBe(false);
    expect(api.writes()).toHaveLength(1);
  });

  test("asks the agent to describe changes in plain words", async () => {
    expect(client.getInstructions()).toContain("in plain words");
    const { tools } = await client.listTools();
    for (const name of ["create_record", "update_record", "delete_record", "restore_booking"]) {
      expect(tools.find((t) => t.name === name)!.description).toContain("in plain words");
    }
  });

  test("reads accounts, records, fields and reports", async () => {
    expect((await call("get_accounts")).isError).toBe(false);
    expect((await call("get_record", { resource: "tags", id: 5 })).text).toContain("Server");
    expect((await call("describe_fields", { resource: "bookings" })).text).toContain("deductibility_tax_percent");
    expect((await call("get_report", { report: "uva", month: 1, year: "2026" })).isError).toBe(false);
  });

  test("explains mistakes", async () => {
    const result = await call("list_records", { resource: "bookings", filters: { date_form: "2026-01-01" } });
    expect(result.isError).toBe(true);
    expect(result.text).toContain("date_form");
  });
});
