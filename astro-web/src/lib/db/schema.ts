import { mysqlTable, int, varchar, text, boolean, bigint, json, timestamp } from 'drizzle-orm/mysql-core';
import type { CheckoutSnapshot } from '../checkout';

export const checkoutPayments = mysqlTable('checkout_payments', {
  tokenHash: varchar('token_hash', { length: 64 }).primaryKey(),
  orderId: varchar('order_id', { length: 80 }).notNull().unique(),
  projectId: varchar('project_id', { length: 100 }).notNull(),
  redirectUrl: text('redirect_url'),
  status: varchar('status', { length: 30 }).default('pending').notNull(),
  checkedAt: timestamp('checked_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const checkoutSessions = mysqlTable('checkout_sessions', {
  tokenHash: varchar('token_hash', { length: 64 }).primaryKey(),
  requestHash: varchar('request_hash', { length: 64 }).notNull(),
  donationId: int('donation_id').unique(),
  snapshot: json('snapshot').$type<CheckoutSnapshot>().notNull(),
  attribution: json('attribution').$type<Record<string, string>>().notNull(),
  proofKey: text('proof_key'),
  proofMime: varchar('proof_mime', { length: 50 }),
  correctionReason: varchar('correction_reason', { length: 500 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const adminUsers = mysqlTable('admin_users', {
  id: int('id').autoincrement().primaryKey(),
  username: varchar('username', { length: 100 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: varchar('name', { length: 255 }).default('Administrator GVF'),
  role: varchar('role', { length: 50 }).default('superadmin').notNull(),
  permissions: json('permissions').$type<string[]>(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const roleDefinitions = mysqlTable('role_definitions', {
  roleKey: varchar('role_key', { length: 50 }).primaryKey(),
  roleName: varchar('role_name', { length: 100 }).notNull(),
  description: text('description'),
  permissions: json('permissions').$type<string[]>().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const pages = mysqlTable('pages', {
  id: int('id').autoincrement().primaryKey(),
  slug: varchar('slug', { length: 100 }).notNull().unique(),
  title: varchar('title', { length: 255 }).notNull(),
  description: text('description'),
  isPublished: boolean('is_published').default(true).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const pageSections = mysqlTable('page_sections', {
  id: int('id').autoincrement().primaryKey(),
  pageSlug: varchar('page_slug', { length: 100 }).notNull(),
  sectionKey: varchar('section_key', { length: 100 }).notNull(),
  title: varchar('title', { length: 255 }).notNull(),
  isEnabled: boolean('is_enabled').default(true).notNull(),
  sortOrder: int('sort_order').default(0).notNull(),
  content: json('content').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const mediaAssets = mysqlTable('media_assets', {
  id: int('id').autoincrement().primaryKey(),
  filename: varchar('filename', { length: 255 }).notNull(),
  url: text('url').notNull(),
  mimeType: varchar('mime_type', { length: 100 }),
  fileSize: int('file_size'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const newsArticles = mysqlTable('news_articles', {
  id: int('id').autoincrement().primaryKey(),
  slug: varchar('slug', { length: 150 }).notNull().unique(),
  title: varchar('title', { length: 255 }).notNull(),
  category: varchar('category', { length: 50 }).notNull(),
  contentType: varchar('content_type', { length: 30 }).default('kabar').notNull(),
  summary: text('summary').notNull(),
  content: text('content').notNull(),
  coverImage: text('cover_image').notNull(),
  videoUrl: text('video_url'),
  attachmentUrl: text('attachment_url'),
  author: varchar('author', { length: 100 }).default('Tim GVF').notNull(),
  isPublished: boolean('is_published').default(true).notNull(),
  publishedAt: varchar('published_at', { length: 50 }).default('2026-07-18').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export interface ReportGalleryImage {
  url: string;
  caption?: string;
}

export const transparencyReports = mysqlTable('transparency_reports', {
  id: int('id').autoincrement().primaryKey(),
  title: varchar('title', { length: 255 }).notNull(),
  periodLabel: varchar('period_label', { length: 100 }).notNull(),
  programScope: varchar('program_scope', { length: 50 }).default('all').notNull(),
  summary: text('summary').notNull(),
  fileUrl: text('file_url').notNull(),
  fileSize: int('file_size'),
  galleryImages: json('gallery_images').$type<ReportGalleryImage[]>().$defaultFn(() => []).notNull(),
  isPublished: boolean('is_published').default(true).notNull(),
  publishedAt: varchar('published_at', { length: 50 }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export type AdminUser = typeof adminUsers.$inferSelect;
export type NewAdminUser = typeof adminUsers.$inferInsert;

export type RoleDefinition = typeof roleDefinitions.$inferSelect;
export type NewRoleDefinition = typeof roleDefinitions.$inferInsert;

export type Page = typeof pages.$inferSelect;
export type NewPage = typeof pages.$inferInsert;

export type PageSection = typeof pageSections.$inferSelect;
export type NewPageSection = typeof pageSections.$inferInsert;

export type MediaAsset = typeof mediaAssets.$inferSelect;
export type NewMediaAsset = typeof mediaAssets.$inferInsert;

export type NewsArticle = typeof newsArticles.$inferSelect;
export type NewNewsArticle = typeof newsArticles.$inferInsert;

export type TransparencyReport = typeof transparencyReports.$inferSelect;
export type NewTransparencyReport = typeof transparencyReports.$inferInsert;

export const donors = mysqlTable('donors', {
  id: int('id').autoincrement().primaryKey(),
  namaLengkap: varchar('nama_lengkap', { length: 255 }).notNull(),
  namaTampilan: varchar('nama_tampilan', { length: 255 }).default('Hamba Allah'),
  tipeDonatur: varchar('tipe_donatur', { length: 50 }).default('individu').notNull(),
  noWhatsapp: varchar('no_whatsapp', { length: 30 }).notNull().unique(),
  email: varchar('email', { length: 150 }),
  kotaDomisili: varchar('kota_domisili', { length: 100 }),
  totalDonasiAkumulasi: bigint('total_donasi_akumulasi', { mode: 'number' }).default(0),
  frekuensiDonasi: int('frekuensi_donasi').default(0),
  catatanAdmin: text('catatan_admin'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const donations = mysqlTable('donations', {
  id: int('id').autoincrement().primaryKey(),
  kodeTransaksi: varchar('kode_transaksi', { length: 50 }).notNull().unique(),
  donorId: int('donor_id').references(() => donors.id).notNull(),
  programTujuan: varchar('program_tujuan', { length: 100 }).notNull(),
  nominal: bigint('nominal', { mode: 'number' }).notNull(),
  kodeUnik: int('kode_unik').default(0),
  nominalTotal: bigint('nominal_total', { mode: 'number' }).notNull(),
  akadPeruntukan: varchar('akad_peruntukan', { length: 100 }).default('Wakaf Muabbad (Abadi)'),
  atasNamaNiat: varchar('atas_nama_niat', { length: 255 }),
  doaDonatur: text('doa_donatur'),
  metodePembayaran: varchar('metode_pembayaran', { length: 50 }).default('BSI Transfer').notNull(),
  buktiTransferUrl: text('bukti_transfer_url'),
  statusPembayaran: varchar('status_pembayaran', { length: 30 }).default('menunggu_verifikasi').notNull(),
  verifiedBy: varchar('verified_by', { length: 100 }),
  verifiedAt: timestamp('verified_at'),
  sumberLeads: varchar('sumber_leads', { length: 50 }).default('relasi_langsung').notNull(),
  campaignUtm: varchar('campaign_utm', { length: 150 }),
  metaFbp: varchar('meta_fbp', { length: 255 }),
  metaFbc: varchar('meta_fbc', { length: 255 }),
  metaUserAgent: text('meta_user_agent'),
  metaSourceUrl: text('meta_source_url'),
  catatanTransaksi: text('catatan_transaksi'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export type Donor = typeof donors.$inferSelect;
export type NewDonor = typeof donors.$inferInsert;

export type Donation = typeof donations.$inferSelect;
export type NewDonation = typeof donations.$inferInsert;

export const cashAllocations = mysqlTable('cash_allocations', {
  id: int('id').autoincrement().primaryKey(),
  kodeTransaksi: varchar('kode_transaksi', { length: 50 }).notNull().unique(),
  program: varchar('program', { length: 30 }).notNull(),
  posAnggaran: varchar('pos_anggaran', { length: 100 }).notNull(),
  uraian: text('uraian').notNull(),
  jenisTransaksi: varchar('jenis_transaksi', { length: 20 }).notNull(),
  nominal: bigint('nominal', { mode: 'number' }).notNull(),
  buktiNotaUrl: text('bukti_nota_url'),
  pic: varchar('pic', { length: 100 }).default('Amil Lapangan GVF'),
  tanggalTransaksi: timestamp('tanggal_transaksi').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export type CashAllocation = typeof cashAllocations.$inferSelect;
export type NewCashAllocation = typeof cashAllocations.$inferInsert;

export const labels = mysqlTable('labels', {
  id: int('id').autoincrement().primaryKey(),
  nama: varchar('nama', { length: 100 }).notNull().unique(),
  warna: varchar('warna', { length: 30 }).default('blue').notNull(),
  deskripsi: text('deskripsi'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const donorLabels = mysqlTable('donor_labels', {
  donorId: int('donor_id').references(() => donors.id, { onDelete: 'cascade' }).notNull(),
  labelId: int('label_id').references(() => labels.id, { onDelete: 'cascade' }).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const metaDonationEvents = mysqlTable('meta_donation_events', {
  id: int('id').autoincrement().primaryKey(),
  donationId: int('donation_id').notNull().unique(),
  eventId: varchar('event_id', { length: 100 }).notNull().unique(),
  eventTime: timestamp('event_time').notNull(),
  value: bigint('value', { mode: 'number' }).notNull(),
  status: varchar('status', { length: 20 }).default('pending').notNull(),
  attempts: int('attempts').default(0).notNull(),
  claimedAt: timestamp('claimed_at'),
  sentAt: timestamp('sent_at'),
  lastError: text('last_error'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export type Label = typeof labels.$inferSelect;
export type NewLabel = typeof labels.$inferInsert;
export type DonorLabel = typeof donorLabels.$inferSelect;
export type MetaDonationEvent = typeof metaDonationEvents.$inferSelect;
