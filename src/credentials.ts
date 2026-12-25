import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { z } from "zod";

/** The login of the command line and the MCP server, in a file only the user can read. */

const CredentialsSchema = z.object({
  username: z.string(),
  apiKey: z.string(),
  /** Only set if there was no package for the current year at the login */
  year: z.string().optional(),
});
export type Credentials = z.infer<typeof CredentialsSchema>;

export const credentialsPath = join(
  process.env.XDG_CONFIG_HOME || join(homedir(), ".config"),
  "bookamat",
  "credentials.json",
);

/** Environment variables come before the saved login. */
export function loadCredentials(): Credentials {
  const { BOOKAMAT_USERNAME: username, BOOKAMAT_API_KEY: apiKey } = process.env;
  if (username && apiKey) return { username, apiKey };
  let json: string;
  try {
    json = readFileSync(credentialsPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    throw new Error("Not logged in. The user has to run this in a terminal: npx bookamat login");
  }
  return CredentialsSchema.parse(JSON.parse(json));
}

export function saveCredentials(credentials: Credentials): void {
  deleteCredentials(); // the mode is only applied to new files
  mkdirSync(dirname(credentialsPath), { recursive: true, mode: 0o700 });
  writeFileSync(credentialsPath, JSON.stringify(credentials, null, 2), { mode: 0o600 });
}

export function deleteCredentials(): void {
  rmSync(credentialsPath, { force: true });
}
