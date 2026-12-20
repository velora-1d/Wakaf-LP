import { createHash, createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import type { BankAccount, PricingPackage } from '../data/programs/types';

export const CHECKOUT_BANK: BankAccount = {
  bankName: 'Bank Syariah Indonesia (BSI)', accountNumber: '7142263763',
  accountHolder: 'Yayasan Permata Cendekia Indonesia', code: '451',
};
export const PROGRAM_SLUGS = ['infaq', 'sedekah', 'zakat', 'wakaf'] as const;
export type CheckoutProgram = typeof PROGRAM_SLUGS[number];
export interface CheckoutSnapshot {
  program: CheckoutProgram;
  programTitle: string;
  packageId: string;
  purpose: string;
  mode: 'package' | 'custom';
  quantity: number;
  amount: number;
  bank: BankAccount;
  paymentMethod?: 'manual' | 'verapay';
}
export class CheckoutError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}
export const hashToken = (value: string) => createHash('sha256').update(value).digest('hex');
export function requireToken(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value)) throw new CheckoutError('Tautan pembayaran tidak valid.', 401);
  return value;
}
export function isCheckoutProgram(value: unknown): value is CheckoutProgram {
  return PROGRAM_SLUGS.includes(value as CheckoutProgram);
}
function getEnv(key: string): string | undefined {
  const metaEnv = typeof import.meta !== 'undefined' ? (import.meta as { env?: Record<string, string | undefined> }).env : undefined;
  return process.env[key] || metaEnv?.[key];
}
export function checkoutEnabled(program: string): boolean {
  const programs = (getEnv('CHECKOUT_PROGRAMS') || 'sedekah').split(',').map(s => s.trim());
  return getEnv('CHECKOUT_V2_ENABLED') === 'true' && programs.includes(program);
}
export function packagePrice(pkg: PricingPackage): number {
  const raw = String(pkg.priceAmount || '').trim();
  // Non-numeric prices such as "Sesuai Perhitungan" remain custom amount choices.
  if (!/^[\d.,\s]+$/.test(raw)) return 0;
  return Number(raw.replace(/\D/g, '')) || 0;
}
export function makeSnapshot(program: CheckoutProgram, title: string, packages: PricingPackage[], input: Record<string, unknown>): CheckoutSnapshot {
  if (input.paymentMethod !== undefined && !['manual', 'verapay'].includes(String(input.paymentMethod))) throw new CheckoutError('Metode pembayaran tidak valid.');
  const pkg = packages.find(p => p.id === input.packageId);
  if (!pkg) throw new CheckoutError('Pilih peruntukan donasi yang tersedia.');
  if (input.mode !== 'package' && input.mode !== 'custom') throw new CheckoutError('Pilihan nominal tidak valid.');
  const unitPrice = packagePrice(pkg);
  const quantity = input.mode === 'package' ? Number(input.quantity) : 1;
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 10000) throw new CheckoutError('Jumlah paket harus 1 sampai 10.000.');
  if (input.mode === 'package' && unitPrice <= 0) throw new CheckoutError('Peruntukan ini menggunakan nominal lainnya.');
  const amount = input.mode === 'package' ? unitPrice * quantity : Number(input.amount);
  if (!Number.isSafeInteger(amount) || amount <= 0 || (input.mode === 'custom' && amount < 10000)) {
    throw new CheckoutError('Masukkan nominal rupiah yang valid. Nominal lainnya minimal Rp 10.000.');
  }
  return { program, programTitle: title, packageId: pkg.id, purpose: pkg.title.replace(/^[A-Za-z0-9]\.\s*/, '').trim(), mode: input.mode, quantity, amount, bank: { ...CHECKOUT_BANK }, paymentMethod: input.paymentMethod === 'verapay' ? 'verapay' : 'manual' };
}
export function donorInput(input: Record<string, unknown>) {
  const name = String(input.name || '').trim();
  const phone = String(input.phone || '').replace(/[\s()+-]/g, '').replace(/^0/, '62');
  if (!name || name.length > 150) throw new CheckoutError('Isi nama lengkap, maksimal 150 karakter.');
  if (!/^62\d{8,13}$/.test(phone)) throw new CheckoutError('Isi nomor WhatsApp Indonesia yang valid.');
  return { name, phone };
}
export function proofKey(): Buffer {
  const key = process.env.CHECKOUT_PROOF_KEY || '';
  if (!/^[a-f0-9]{64}$/i.test(key)) throw new CheckoutError('Layanan pembayaran sedang disiapkan. Silakan hubungi layanan donatur.', 503);
  return Buffer.from(key, 'hex');
}
export function encryptProof(bytes: Buffer, key: Buffer): Buffer {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]);
}
export function decryptProof(bytes: Buffer, key: Buffer): Buffer {
  const cipher = createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
  cipher.setAuthTag(bytes.subarray(12, 28));
  return Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]);
}
export function proofMime(bytes: Buffer): string | null {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') return 'image/webp';
  if (bytes.subarray(0, 5).toString() === '%PDF-') return 'application/pdf';
  return null;
}
