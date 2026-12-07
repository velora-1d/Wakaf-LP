import { readFile } from 'node:fs/promises';
import postgres from 'postgres';

const databaseUrl = process.env.DATABASE_URL || process.env.PG_DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL or PG_DATABASE_URL is required');

const sql = postgres(databaseUrl, { max: 1 });
try {
  const migration = await readFile(new URL('../drizzle/0001_meta_donation_events.sql', import.meta.url), 'utf8');
  await sql.unsafe(migration);
  console.log('Meta donation migration applied.');
} finally {
  await sql.end();
}
