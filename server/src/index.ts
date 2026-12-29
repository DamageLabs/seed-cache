import { buildApp } from "./app.js";
import { loadConfig } from "./config.js";
import { openDatabase } from "./db.js";

const config = loadConfig();
const db = openDatabase(config.dataDir);
const app = buildApp({ db, webDir: config.webDir, logger: true });

async function shutdown(signal: string) {
  app.log.info(`${signal} received, shutting down`);
  await app.close();
  db.close();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));

try {
  await app.listen({ port: config.port, host: config.host });
  if (!config.webDir) {
    app.log.warn("front end is not built; serving the API only");
  }
} catch (error) {
  app.log.error(error);
  db.close();
  process.exit(1);
}
