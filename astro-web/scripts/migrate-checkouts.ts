import { readFile } from 'node:fs/promises';
import { pool } from '../src/lib/db/client';

try {
  for (const filename of ['0002_checkout_sessions.sql', '0003_verapay_payments.sql']) {
    const migration = await readFile(new URL(`../drizzle/${filename}`, import.meta.url), 'utf8');
    await pool.query(migration);
  }
  console.log('Tabel checkout_sessions dan checkout_payments siap. Data donasi lama tidak diubah.');
} finally {
  await pool.end();
}
