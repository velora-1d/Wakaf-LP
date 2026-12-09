import { readFile } from 'node:fs/promises';
import { sql } from 'drizzle-orm';
import { db, pool } from '../src/lib/db/client';
import {
  adminUsers,
  donations,
  donorLabels,
  donors,
  labels,
  newsArticles,
  pages,
  pageSections,
  roleDefinitions,
  transparencyReports,
} from '../src/lib/db/schema';

type BackupPayload = {
  admin_users?: any[];
  role_definitions?: any[];
  pages?: any[];
  page_sections?: any[];
  news_articles?: any[];
  transparency_reports?: any[];
  donors?: any[];
  donations?: any[];
  labels?: any[];
  donor_labels?: any[];
};

function toDate(value: unknown, fallbackNow = false): Date | undefined {
  if (!value) return fallbackNow ? new Date() : undefined;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? (fallbackNow ? new Date() : undefined) : d;
}

function parseJson<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined) return fallback;
  if (typeof value === 'string') {
    try {
      return JSON.parse(value) as T;
    } catch {
      return fallback;
    }
  }
  return value as T;
}

async function main() {
  const backupPath = new URL('../backups/neon-gvf-20261207.json', import.meta.url);
  const raw = await readFile(backupPath, 'utf8');
  const data = JSON.parse(raw) as BackupPayload;

  for (const row of data.admin_users ?? []) {
    await db
      .insert(adminUsers)
      .values({
        id: row.id,
        username: row.username,
        passwordHash: row.password_hash,
        name: row.name ?? 'Administrator GVF',
        role: row.role ?? 'superadmin',
        permissions: parseJson<string[] | null>(row.permissions, null),
        createdAt: toDate(row.created_at, true)!,
        updatedAt: toDate(row.updated_at, true)!,
      })
      .onDuplicateKeyUpdate({ set: { username: sql`VALUES(username)` } });
  }

  for (const row of data.role_definitions ?? []) {
    await db
      .insert(roleDefinitions)
      .values({
        roleKey: row.role_key,
        roleName: row.role_name,
        description: row.description ?? null,
        permissions: parseJson<string[]>(row.permissions, []),
        updatedAt: toDate(row.updated_at, true)!,
      })
      .onDuplicateKeyUpdate({ set: { roleName: sql`VALUES(role_name)` } });
  }

  for (const row of data.pages ?? []) {
    await db
      .insert(pages)
      .values({
        id: row.id,
        slug: row.slug,
        title: row.title,
        description: row.description ?? null,
        isPublished: Boolean(row.is_published),
        updatedAt: toDate(row.updated_at, true)!,
      })
      .onDuplicateKeyUpdate({ set: { title: sql`VALUES(title)` } });
  }

  for (const row of data.page_sections ?? []) {
    await db
      .insert(pageSections)
      .values({
        id: row.id,
        pageSlug: row.page_slug,
        sectionKey: row.section_key,
        title: row.title,
        isEnabled: Boolean(row.is_enabled),
        sortOrder: Number(row.sort_order ?? 0),
        content: parseJson(row.content, {}),
        updatedAt: toDate(row.updated_at, true)!,
      })
      .onDuplicateKeyUpdate({ set: { title: sql`VALUES(title)` } });
  }

  for (const row of data.news_articles ?? []) {
    await db
      .insert(newsArticles)
      .values({
        id: row.id,
        slug: row.slug,
        title: row.title,
        category: row.category,
        contentType: row.content_type ?? 'kabar',
        summary: row.summary,
        content: row.content,
        coverImage: row.cover_image,
        videoUrl: row.video_url ?? null,
        attachmentUrl: row.attachment_url ?? null,
        author: row.author ?? 'Tim GVF',
        isPublished: Boolean(row.is_published),
        publishedAt: row.published_at ?? '2026-07-18',
        createdAt: toDate(row.created_at, true)!,
        updatedAt: toDate(row.updated_at, true)!,
      })
      .onDuplicateKeyUpdate({ set: { title: sql`VALUES(title)` } });
  }

  for (const row of data.transparency_reports ?? []) {
    await db
      .insert(transparencyReports)
      .values({
        id: row.id,
        title: row.title,
        periodLabel: row.period_label,
        programScope: row.program_scope ?? 'all',
        summary: row.summary,
        fileUrl: row.file_url,
        fileSize: row.file_size !== null && row.file_size !== undefined ? Number(row.file_size) : null,
        galleryImages: parseJson(row.gallery_images, []),
        isPublished: Boolean(row.is_published),
        publishedAt: row.published_at,
        createdAt: toDate(row.created_at, true)!,
        updatedAt: toDate(row.updated_at, true)!,
      })
      .onDuplicateKeyUpdate({ set: { title: sql`VALUES(title)` } });
  }

  for (const row of data.donors ?? []) {
    await db
      .insert(donors)
      .values({
        id: row.id,
        namaLengkap: row.nama_lengkap,
        namaTampilan: row.nama_tampilan ?? 'Hamba Allah',
        tipeDonatur: row.tipe_donatur ?? 'individu',
        noWhatsapp: row.no_whatsapp,
        email: row.email ?? null,
        kotaDomisili: row.kota_domisili ?? null,
        totalDonasiAkumulasi: Number(row.total_donasi_akumulasi ?? 0),
        frekuensiDonasi: Number(row.frekuensi_donasi ?? 0),
        catatanAdmin: row.catatan_admin ?? null,
        createdAt: toDate(row.created_at, true)!,
        updatedAt: toDate(row.updated_at, true)!,
      })
      .onDuplicateKeyUpdate({ set: { namaLengkap: sql`VALUES(nama_lengkap)` } });
  }

  for (const row of data.donations ?? []) {
    await db
      .insert(donations)
      .values({
        id: row.id,
        kodeTransaksi: row.kode_transaksi,
        donorId: Number(row.donor_id),
        programTujuan: row.program_tujuan,
        nominal: Number(row.nominal),
        kodeUnik: Number(row.kode_unik ?? 0),
        nominalTotal: Number(row.nominal_total),
        akadPeruntukan: row.akad_peruntukan ?? 'Wakaf Muabbad (Abadi)',
        atasNamaNiat: row.atas_nama_niat ?? null,
        doaDonatur: row.doa_donatur ?? null,
        metodePembayaran: row.metode_pembayaran ?? 'BSI Transfer',
        buktiTransferUrl: row.bukti_transfer_url ?? null,
        statusPembayaran: row.status_pembayaran ?? 'menunggu_verifikasi',
        verifiedBy: row.verified_by ?? null,
        verifiedAt: toDate(row.verified_at, false) ?? null,
        sumberLeads: row.sumber_leads ?? 'relasi_langsung',
        campaignUtm: row.campaign_utm ?? null,
        metaFbp: row.meta_fbp ?? null,
        metaFbc: row.meta_fbc ?? null,
        metaUserAgent: row.meta_user_agent ?? null,
        metaSourceUrl: row.meta_source_url ?? null,
        catatanTransaksi: row.catatan_transaksi ?? null,
        createdAt: toDate(row.created_at, true)!,
      })
      .onDuplicateKeyUpdate({ set: { statusPembayaran: sql`VALUES(status_pembayaran)` } });
  }

  for (const row of data.labels ?? []) {
    await db
      .insert(labels)
      .values({
        id: row.id,
        nama: row.nama,
        warna: row.warna ?? 'blue',
        deskripsi: row.deskripsi ?? null,
        createdAt: toDate(row.created_at, true)!,
        updatedAt: toDate(row.updated_at, true)!,
      })
      .onDuplicateKeyUpdate({ set: { nama: sql`VALUES(nama)` } });
  }

  const existingDonorLabels = await db.select().from(donorLabels);
  const existingSet = new Set(existingDonorLabels.map((dl) => `${dl.donorId}:${dl.labelId}`));
  for (const row of data.donor_labels ?? []) {
    const key = `${row.donor_id}:${row.label_id}`;
    if (!existingSet.has(key)) {
      await db.insert(donorLabels).values({
        donorId: Number(row.donor_id),
        labelId: Number(row.label_id),
        createdAt: toDate(row.created_at, true)!,
      });
      existingSet.add(key);
    }
  }

  console.log('Seed MySQL lokal dari backups/neon-gvf-20261207.json selesai.');
}

main()
  .catch((err) => {
    console.error('Seed gagal:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
