import "server-only";
import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import { config } from "@/lib/config";
import * as schema from "./schema";

export type Db = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

// Survives Next's dev hot reloads, which would otherwise open a new handle per edit.
const globalForDb = globalThis as unknown as { partypiczDb?: Db; partypiczMigrationsApplied?: string[] };

function open(): Db {
  fs.mkdirSync(config.dataDir, { recursive: true });
  adoptGuestrollDb();

  const sqlite = new Database(config.dbFile);
  // WAL lets the gallery keep reading while a burst of uploads writes.
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("synchronous = NORMAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");

  const db = drizzle(sqlite, { schema });
  const before = appliedCount(sqlite);
  migrate(db, { migrationsFolder: path.join(process.cwd(), "drizzle") });
  // Which migrations this start applied, for the admin's update history.
  const journal = readJournal();
  globalForDb.partypiczMigrationsApplied = journal.slice(before, appliedCount(sqlite));
  return db;
}

/**
 * An instance moved over from Guestroll, which PartyPicz is based on, keeps
 * its database under the old name: take it over once, with its WAL files.
 */
function adoptGuestrollDb() {
  const old = path.join(/*turbopackIgnore: true*/ config.dataDir, "guestroll.db");
  if (fs.existsSync(config.dbFile) || !fs.existsSync(old)) return;
  for (const suffix of ["-wal", "-shm", ""]) {
    if (fs.existsSync(old + suffix)) fs.renameSync(old + suffix, config.dbFile + suffix);
  }
  console.log("Database guestroll.db taken over as partypicz.db");
}

function appliedCount(sqlite: Database.Database): number {
  try {
    return (sqlite.prepare("select count(*) as n from __drizzle_migrations").get() as { n: number }).n;
  } catch {
    return 0;
  }
}

function readJournal(): string[] {
  try {
    const journal = JSON.parse(fs.readFileSync(path.join(process.cwd(), "drizzle/meta/_journal.json"), "utf8")) as { entries: { tag: string }[] };
    return journal.entries.map((e) => e.tag);
  } catch {
    return [];
  }
}

/** Migrations the current process applied when it opened the database (empty when it was up to date). */
export const migrationsAppliedAtStart = (): string[] => globalForDb.partypiczMigrationsApplied ?? [];

let migratedThisModule = false;

export function getDb(): Db {
  if (!globalForDb.partypiczDb) {
    globalForDb.partypiczDb = open();
    migratedThisModule = true;
  } else if (!migratedThisModule) {
    // Dev hot reload keeps the handle but brings new code: apply migrations
    // added since the server started (a no-op when there are none).
    migrate(globalForDb.partypiczDb, { migrationsFolder: path.join(process.cwd(), "drizzle") });
    migratedThisModule = true;
  }
  return globalForDb.partypiczDb;
}

/**
 * Closes the database so a restore can replace its file. The next `getDb()`
 * opens the new one and applies any migration it lacks.
 */
export function closeDb(): void {
  globalForDb.partypiczDb?.$client.close();
  globalForDb.partypiczDb = undefined;
}

/** A consistent copy of the live database, safe while it's being written to (SQLite's online backup). */
export async function snapshotDb(target: string): Promise<void> {
  await getDb().$client.backup(target);
}
