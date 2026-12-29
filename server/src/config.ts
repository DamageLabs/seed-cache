import fs from "node:fs";
import path from "node:path";

export interface Config {
  port: number;
  host: string;
  /** Folder that holds the SQLite file. Must be on a local disk. */
  dataDir: string;
  /** Folder that holds the built front end, or null when it is not built. */
  webDir: string | null;
}

// Works from both src/ (dev) and dist/ (built): each is two levels below the root.
const repoRoot = path.resolve(import.meta.dirname, "../..");

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const port = Number(env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be a number from 1 to 65535, got "${env.PORT}"`);
  }

  const webDir = path.resolve(env.WEB_DIR ?? path.join(repoRoot, "web/dist"));

  return {
    port,
    host: env.HOST ?? "0.0.0.0",
    dataDir: path.resolve(env.DATA_DIR ?? path.join(repoRoot, "data")),
    webDir: fs.existsSync(path.join(webDir, "index.html")) ? webDir : null,
  };
}
