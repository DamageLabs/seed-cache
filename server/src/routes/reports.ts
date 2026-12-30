import type { FastifyInstance } from "fastify";
import { type CoverageCrop, cropCoverage } from "../coverage.js";
import type { Db } from "../db.js";
import { today } from "../fields.js";
import { locationReport, type ReportLocation, type ReportSite } from "../location-report.js";
import { rotationLists } from "../rotation.js";
import { getSettings } from "../settings.js";
import { readLots } from "./lots.js";

export function registerReportRoutes(app: FastifyInstance, db: Db): void {
  /** Years of supply for every crop, for the number of people in settings. */
  app.get("/api/reports/coverage", () => {
    const { peopleCount } = getSettings(db);
    const crops = db
      .prepare(
        `SELECT id, name, plants_per_person AS plantsPerPerson, seeds_per_plant AS seedsPerPlant
         FROM crop WHERE deleted_at IS NULL ORDER BY name COLLATE NOCASE`,
      )
      .all() as CoverageCrop[];
    const lots = readLots(db);
    return {
      peopleCount,
      /** Germination is estimated for this date. */
      asOf: today(),
      crops: crops.map((crop) => cropCoverage(crop, lots, peopleCount)),
    };
  });

  /** The plant-first, test and replace lists, using the thresholds in settings. */
  app.get("/api/reports/rotation", () => {
    const { plantFirstBelowRate, replaceBelowRate, retestAfterMonths } = getSettings(db);
    const thresholds = { plantFirstBelowRate, replaceBelowRate, retestAfterMonths };
    const asOf = today();
    return { asOf, thresholds, ...rotationLists(readLots(db), thresholds, asOf) };
  });

  /** What each site and location holds, and the crops kept at one site only. */
  app.get("/api/reports/locations", () => {
    const sites = db
      .prepare("SELECT id, name, code FROM site WHERE deleted_at IS NULL")
      .all() as ReportSite[];
    const locations = db
      .prepare(
        `SELECT id, site_id AS siteId, name, storage_type AS storageType
         FROM location WHERE deleted_at IS NULL`,
      )
      .all() as ReportLocation[];
    return { asOf: today(), ...locationReport(sites, locations, readLots(db)) };
  });
}
