// src/lib/db/client.ts
// Inisialisasi Koneksi MySQL (Hostinger) & Drizzle ORM

import { drizzle } from 'drizzle-orm/mysql2';
import mysql from 'mysql2/promise';
import * as schema from './schema';

function buildConnectionUri(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (process.env.MYSQL_URL) return process.env.MYSQL_URL;
  const host = process.env.DB_HOST || '127.0.0.1';
  const port = process.env.DB_PORT || '3306';
  const user = encodeURIComponent(process.env.DB_USER || '');
  const password = encodeURIComponent(process.env.DB_PASSWORD || '');
  const database = process.env.DB_NAME || '';
  return `mysql://${user}:${password}@${host}:${port}/${database}`;
}

export const pool = mysql.createPool({
  uri: buildConnectionUri(),
  waitForConnections: true,
  connectionLimit: 10,
  enableKeepAlive: true,
});

export const client = pool;
export const db = drizzle(pool, { schema, mode: 'default' });

/**
 * Test database connectivity
 */
export async function testConnection(): Promise<{ success: boolean; message: string }> {
  try {
    const [rows] = await pool.query('SELECT 1 AS connected');
    if (Array.isArray(rows) && rows.length > 0) {
      return { success: true, message: 'Koneksi MySQL GVF aktif dan normal.' };
    }
    return { success: false, message: 'Tidak ada respons dari MySQL.' };
  } catch (error: any) {
    return { success: false, message: error?.message || 'Gagal tersambung ke MySQL.' };
  }
}
