import path from "node:path";
import { loadConfig } from "./config.js";
import { openDatabase } from "./db.js";
import {
  hasSampleData,
  loadSampleData,
  removeSampleData,
  SampleDataError,
  type SampleSummary,
} from "./sample-data.js";

/** Add or remove the sample inventory: `sample-cli add | remove | status`. */

const command = process.argv[2];
const config = loadConfig();
const database = path.join(config.dataDir, "seedcache.db");

const describe = (summary: SampleSummary) =>
  `${summary.lots} lots, ${summary.containers} containers, ${summary.varieties} varieties` +
  (summary.locations ? `, ${summary.locations} locations` : "");

const db = openDatabase(config.dataDir);
try {
  console.log(`Database: ${database}`);
  if (command === "add") {
    console.log(`Added sample data: ${describe(loadSampleData(db))}.`);
    console.log("Remove it with: npm run sample:remove");
  } else if (command === "remove") {
    console.log(`Removed sample data: ${describe(removeSampleData(db))}.`);
  } else if (command === "status") {
    console.log(hasSampleData(db) ? "Sample data is loaded." : "No sample data is loaded.");
  } else {
    console.error("Usage: npm run sample:add | sample:remove | sample:status");
    process.exitCode = 2;
  }
} catch (error) {
  if (!(error instanceof SampleDataError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  db.close();
}
