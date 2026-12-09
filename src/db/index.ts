import { neon, type NeonQueryFunction } from "@neondatabase/serverless";
import { drizzle, type NeonHttpDatabase } from "drizzle-orm/neon-http";
import * as schema from "./schema";

function resolveConnectionUrl(): string {
  return (
    process.env.DATABASE_URL_POOLED?.trim() ||
    process.env.DATABASE_URL?.trim() ||
    ""
  );
}

export function isDatabaseConfigured(): boolean {
  const url = resolveConnectionUrl();
  return Boolean(url && url.startsWith("postgres"));
}

let cachedSql: NeonQueryFunction<false, false> | null = null;
let cachedDb: NeonHttpDatabase<typeof schema> | null = null;

export function getNeonSql(): NeonQueryFunction<false, false> {
  const url = resolveConnectionUrl();
  if (!url) {
    throw new Error("DATABASE_URL is not configured.");
  }
  if (!cachedSql) {
    cachedSql = neon(url);
  }
  return cachedSql;
}

export function getDb(): NeonHttpDatabase<typeof schema> {
  if (!cachedDb) {
    cachedDb = drizzle(getNeonSql(), { schema });
  }
  return cachedDb;
}
