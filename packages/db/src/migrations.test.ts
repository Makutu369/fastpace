import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { getTableConfig } from "drizzle-orm/pg-core";
import { expect, it } from "vitest";
import { deliveryAlerts, mediaAssets, mediaDeletions, messages, scheduledMessages, whatsappAccounts } from "./schema";

it("ships the maintenance tables, columns and reference indexes in the migration chain", () => {
  const folder = new URL("../migrations/", import.meta.url);
  const files = readMigrationFiles({ migrationsFolder: fileURLToPath(folder) });
  const timestamps = files.map(file => file.folderMillis);
  expect(timestamps.every((time, i) => !i || time > timestamps[i - 1])).toBe(true);
  const number = String(files.length - 1).padStart(4, "0");
  const snapshot = JSON.parse(readFileSync(new URL(`meta/${number}_snapshot.json`, folder), "utf8"));
  for (const table of [deliveryAlerts, mediaDeletions, mediaAssets, scheduledMessages, messages, whatsappAccounts]) {
    const { name, columns, indexes } = getTableConfig(table);
    const entry = snapshot.tables["public." + name];
    expect(Object.keys(entry.columns).sort()).toEqual(columns.map(c => c.name).sort());
    for (const index of indexes) expect(entry.indexes).toHaveProperty(index.config.name!);
  }
});
