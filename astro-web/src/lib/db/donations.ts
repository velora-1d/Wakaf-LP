// src/lib/db/donations.ts
// Query Transaksi Donasi, Data Donatur & Metrik Penghimpunan

import { db } from './client';
import * as schema from './schema';
import { eq, and, desc, sql, or } from 'drizzle-orm';
import { setDonorLabels } from './labels';

export type DonationWithDonor = schema.Donation & {
  donor: schema.Donor & {
    labels?: schema.Label[];
  };
};

export async function getAllDonationsWithDonors(): Promise<DonationWithDonor[]> {
  try {
    const rows = await db
      .select({
        donation: schema.donations,
        donor: schema.donors,
      })
      .from(schema.donations)
      .innerJoin(schema.donors, eq(schema.donations.donorId, schema.donors.id))
      .orderBy(desc(schema.donations.createdAt));

    // Fetch all donor_labels joined with labels
    const dlRows = await db
      .select({
        donorId: schema.donorLabels.donorId,
        label: schema.labels,
      })
      .from(schema.donorLabels)
      .innerJoin(schema.labels, eq(schema.donorLabels.labelId, schema.labels.id));

    const donorLabelsMap = new Map<number, schema.Label[]>();
    dlRows.forEach((r) => {
      const existing = donorLabelsMap.get(r.donorId) || [];
      existing.push(r.label);
      donorLabelsMap.set(r.donorId, existing);
    });

    return rows.map((r) => ({
      ...r.donation,
      donor: {
        ...r.donor,
        labels: donorLabelsMap.get(r.donor.id) || [],
      },
    }));
  } catch (error) {
    console.error('[DB] Error fetching all donations with donors:', error);
    return [];
  }
}

export interface VerifiedPublicDonation {
  id: number;
  kodeTransaksi: string;
  nominalTotal: number;
  namaDonatur: string;
  atasNamaNiat: string | null;
  doaDonatur: string | null;
  metodePembayaran: string | null;
  createdAt: Date;
  programTujuan: string;
}

/**
 * Mengambil donasi terverifikasi (lunas) sesuai kategori program untuk Live Donatur Feed
 */
export async function getVerifiedDonationsByProgram(
  programSlug: string,
  limitCount = 10
): Promise<VerifiedPublicDonation[]> {
  try {
    const all = await getAllDonationsWithDonors();
    const lunasList = all.filter((d) => d.statusPembayaran === 'lunas');

    const filtered = lunasList.filter((d) => {
      const prog = (d.programTujuan || '').toLowerCase();
      const slug = (programSlug || '').toLowerCase();

      if (slug === 'wakaf') {
        return prog === 'wakaf' || prog.includes('wakaf');
      } else if (slug === 'infaq') {
        return prog === 'infaq' || prog.includes('infaq');
      } else if (slug === 'sedekah') {
        return prog === 'sedekah' || prog.includes('sedekah') || prog.includes('shodaqoh');
      } else if (slug === 'zakat') {
        return prog === 'zakat' || prog.includes('zakat');
      }
      return prog === slug;
    });

    return filtered.slice(0, limitCount).map((d) => ({
      id: d.id,
      kodeTransaksi: d.kodeTransaksi,
      nominalTotal: d.nominalTotal,
      namaDonatur: d.kodeTransaksi.startsWith('GVF-C-') ? (d.atasNamaNiat || 'Hamba Allah') : (d.donor?.namaTampilan || d.donor?.namaLengkap || 'Hamba Allah'),
      atasNamaNiat: d.kodeTransaksi.startsWith('GVF-C-') ? null : d.atasNamaNiat,
      doaDonatur: d.doaDonatur,
      metodePembayaran: d.metodePembayaran,
      createdAt: d.createdAt,
      programTujuan: d.programTujuan,
    }));
  } catch (error) {
    console.error(`[DB] Error fetching verified donations for program ${programSlug}:`, error);
    return [];
  }
}

/**
 * Mengambil seluruh donasi terverifikasi (lunas) lintas semua program untuk Halaman Detail Donatur Publik
 */
export interface VerifiedDonationSummary {
  totalNominal: number;
  totalTransaksi: number;
  totalDonors: number;
}

/**
 * Menghitung penjumlahan riil (SQL SUM) nominal donasi terverifikasi (lunas) tanpa batas limit baris
 */
export async function getVerifiedDonationSum(
  programSlugs?: string[]
): Promise<VerifiedDonationSummary> {
  try {
    const conditions = [eq(schema.donations.statusPembayaran, 'lunas')];

    if (Array.isArray(programSlugs) && programSlugs.length > 0) {
      const programFilters = programSlugs
        .map((s) => (s || '').toLowerCase().trim())
        .filter(Boolean)
        .map((slug) => {
          if (slug === 'pembangunan-masjid') {
            return sql`(LOWER(COALESCE(${schema.donations.programTujuan}, '')) = 'pembangunan-masjid' OR LOWER(COALESCE(${schema.donations.akadPeruntukan}, '')) LIKE '%masjid%')`;
          }
          if (slug === 'wakaf') {
            return sql`LOWER(COALESCE(${schema.donations.programTujuan}, '')) LIKE '%wakaf%'`;
          }
          if (slug === 'infaq') {
            return sql`LOWER(COALESCE(${schema.donations.programTujuan}, '')) LIKE '%infaq%'`;
          }
          if (slug === 'sedekah') {
            return sql`(LOWER(COALESCE(${schema.donations.programTujuan}, '')) LIKE '%sedekah%' OR LOWER(COALESCE(${schema.donations.programTujuan}, '')) LIKE '%shodaqoh%')`;
          }
          if (slug === 'zakat') {
            return sql`LOWER(COALESCE(${schema.donations.programTujuan}, '')) LIKE '%zakat%'`;
          }
          return sql`LOWER(COALESCE(${schema.donations.programTujuan}, '')) = ${slug}`;
        });

      if (programFilters.length > 0) {
        const combined = or(...programFilters);
        if (combined) conditions.push(combined);
      }
    }

    const rows = await db
      .select({
        totalNominal: sql<string>`COALESCE(SUM(${schema.donations.nominalTotal}), 0)`,
        totalTransaksi: sql<number>`CAST(COUNT(*) AS SIGNED)`,
        totalDonors: sql<number>`CAST(COUNT(DISTINCT ${schema.donations.donorId}) AS SIGNED)`,
      })
      .from(schema.donations)
      .where(and(...conditions));

    const row = rows[0];
    return {
      totalNominal: Number(row?.totalNominal || 0),
      totalTransaksi: Number(row?.totalTransaksi || 0),
      totalDonors: Number(row?.totalDonors || 0),
    };
  } catch (error) {
    console.error('[DB] Error calculating verified donation sum:', error);
    return { totalNominal: 0, totalTransaksi: 0, totalDonors: 0 };
  }
}

export async function getAllVerifiedDonations(
  limitCount = 500
): Promise<VerifiedPublicDonation[]> {
  try {
    const all = await getAllDonationsWithDonors();
    const lunasList = all.filter((d) => d.statusPembayaran === 'lunas');

    return lunasList.slice(0, limitCount).map((d) => ({
      id: d.id,
      kodeTransaksi: d.kodeTransaksi,
      nominalTotal: d.nominalTotal,
      namaDonatur: d.kodeTransaksi.startsWith('GVF-C-') ? (d.atasNamaNiat || 'Hamba Allah') : (d.donor?.namaTampilan || d.donor?.namaLengkap || 'Hamba Allah'),
      atasNamaNiat: d.kodeTransaksi.startsWith('GVF-C-') ? null : d.atasNamaNiat,
      doaDonatur: d.doaDonatur,
      metodePembayaran: d.metodePembayaran,
      createdAt: d.createdAt,
      programTujuan: d.programTujuan,
    }));
  } catch (error) {
    console.error('[DB] Error fetching all verified donations:', error);
    return [];
  }
}

/**
 * Mengambil konfigurasi paket dinamis dari tabel page_sections jika diatur di CMS admin
 */
export async function getProgramPackages(pageSlug: string) {
  try {
    const section = await db
      .select()
      .from(schema.pageSections)
      .where(and(eq(schema.pageSections.pageSlug, pageSlug), eq(schema.pageSections.sectionKey, 'prog_pricing')))
      .limit(1);

    if (section.length > 0 && section[0].content) {
      const content = section[0].content as any;
      if (Array.isArray(content.packages) && content.packages.length > 0) {
        return {
          heading: content.heading || null,
          subheading: content.subheading || null,
          packages: content.packages,
        };
      }
    }
    return null;
  } catch (error) {
    console.error(`[DB] Error fetching program packages for ${pageSlug}:`, error);
    return null;
  }
}

export async function getAllDonors(): Promise<schema.Donor[]> {
  try {
    return await db
      .select()
      .from(schema.donors)
      .orderBy(desc(schema.donors.totalDonasiAkumulasi));
  } catch (error) {
    console.error('[DB] Error fetching donors list:', error);
    return [];
  }
}

export async function findOrCreateDonor(data: {
  namaLengkap: string;
  namaTampilan?: string;
  tipeDonatur?: string;
  noWhatsapp: string;
  email?: string;
  kotaDomisili?: string;
  catatanAdmin?: string;
}): Promise<schema.Donor | null> {
  try {
    const existing = await db
      .select()
      .from(schema.donors)
      .where(eq(schema.donors.noWhatsapp, data.noWhatsapp))
      .limit(1);

    if (existing.length > 0) {
      return existing[0];
    }

    const [insertRes] = await db
      .insert(schema.donors)
      .values({
        namaLengkap: data.namaLengkap,
        namaTampilan: data.namaTampilan || 'Hamba Allah',
        tipeDonatur: data.tipeDonatur || 'individu',
        noWhatsapp: data.noWhatsapp,
        email: data.email || null,
        kotaDomisili: data.kotaDomisili || null,
        catatanAdmin: data.catatanAdmin || null,
        totalDonasiAkumulasi: 0,
        frekuensiDonasi: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

    const [inserted] = await db
      .select()
      .from(schema.donors)
      .where(eq(schema.donors.id, insertRes.insertId))
      .limit(1);

    return inserted || null;
  } catch (error) {
    console.error('[DB] Error finding or creating donor:', error);
    return null;
  }
}

export async function createDonationWithDonor(params: {
  kodeTransaksi?: string;
  tanggalTransaksi?: string | Date;
  namaLengkap: string;
  namaTampilan?: string;
  tipeDonatur?: string;
  noWhatsapp: string;
  email?: string;
  kotaDomisili?: string;
  programTujuan: string;
  nominal: number;
  kodeUnik?: number;
  akadPeruntukan?: string;
  atasNamaNiat?: string;
  doaDonatur?: string;
  metodePembayaran?: string;
  buktiTransferUrl?: string;
  statusPembayaran?: string;
  sumberLeads?: string;
  campaignUtm?: string;
  metaFbp?: string;
  metaFbc?: string;
  metaUserAgent?: string;
  metaSourceUrl?: string;
  catatanTransaksi?: string;
  verifiedBy?: string;
  labelIds?: number[];
}): Promise<schema.Donation | null> {
  try {
    const donor = await findOrCreateDonor({
      namaLengkap: params.namaLengkap,
      namaTampilan: params.namaTampilan,
      tipeDonatur: params.tipeDonatur,
      noWhatsapp: params.noWhatsapp,
      email: params.email,
      kotaDomisili: params.kotaDomisili,
    });

    if (!donor) throw new Error('Gagal memproses profil donatur');

    const timestampCode = Date.now().toString().slice(-6);
    const txnDate = params.tanggalTransaksi ? new Date(params.tanggalTransaksi) : new Date();
    const finalKodeTransaksi = (params.kodeTransaksi && params.kodeTransaksi.trim() !== '')
      ? params.kodeTransaksi.trim()
      : `GVF-${txnDate.getFullYear()}${String(txnDate.getMonth() + 1).padStart(2, '0')}-${timestampCode}`;
    const kodeUnik = params.kodeUnik || 0;
    const nominalTotal = params.nominal + kodeUnik;
    const isLunas = params.statusPembayaran === 'lunas';

    const [donationInsertRes] = await db
      .insert(schema.donations)
      .values({
        kodeTransaksi: finalKodeTransaksi,
        donorId: donor.id,
        programTujuan: params.programTujuan,
        nominal: params.nominal,
        kodeUnik,
        nominalTotal,
        akadPeruntukan: params.akadPeruntukan || 'Wakaf Muabbad (Abadi)',
        atasNamaNiat: params.atasNamaNiat || null,
        doaDonatur: params.doaDonatur || null,
        metodePembayaran: params.metodePembayaran || 'BSI Transfer',
        buktiTransferUrl: params.buktiTransferUrl || null,
        statusPembayaran: params.statusPembayaran || 'menunggu_verifikasi',
        verifiedBy: isLunas ? (params.verifiedBy || 'Admin GVF') : null,
        verifiedAt: isLunas ? new Date() : null,
        sumberLeads: params.sumberLeads || 'relasi_langsung',
        campaignUtm: params.campaignUtm || null,
        metaFbp: params.metaFbp || null,
        metaFbc: params.metaFbc || null,
        metaUserAgent: params.metaUserAgent || null,
        metaSourceUrl: params.metaSourceUrl || null,
        catatanTransaksi: params.catatanTransaksi || null,
        createdAt: txnDate,
      });

    const [insertedDonation] = await db
      .select()
      .from(schema.donations)
      .where(eq(schema.donations.id, donationInsertRes.insertId))
      .limit(1);

    if (isLunas) {
      await db
        .update(schema.donors)
        .set({
          totalDonasiAkumulasi: (donor.totalDonasiAkumulasi || 0) + nominalTotal,
          frekuensiDonasi: (donor.frekuensiDonasi || 0) + 1,
          updatedAt: new Date(),
        })
        .where(eq(schema.donors.id, donor.id));
    }

    if (params.labelIds && Array.isArray(params.labelIds)) {
      await setDonorLabels(donor.id, params.labelIds);
    }

    return insertedDonation || null;
  } catch (error) {
    console.error('[DB] Error creating donation with donor:', error);
    return null;
  }
}

export async function updateDonationWithDonor(params: {
  donationId: number;
  kodeTransaksi?: string;
  tanggalTransaksi?: string | Date;
  namaLengkap: string;
  namaTampilan?: string;
  tipeDonatur?: string;
  noWhatsapp: string;
  email?: string;
  kotaDomisili?: string;
  programTujuan: string;
  nominal: number;
  kodeUnik?: number;
  akadPeruntukan?: string;
  atasNamaNiat?: string;
  doaDonatur?: string;
  metodePembayaran?: string;
  buktiTransferUrl?: string;
  statusPembayaran?: string;
  sumberLeads?: string;
  campaignUtm?: string;
  catatanTransaksi?: string;
  verifiedBy?: string;
  labelIds?: number[];
}): Promise<boolean> {
  try {
    const existing = await db
      .select()
      .from(schema.donations)
      .where(eq(schema.donations.id, params.donationId))
      .limit(1);

    if (existing.length === 0) return false;
    const oldDonation = existing[0];
    if (oldDonation.kodeTransaksi.startsWith('GVF-C-') && (
      (params.kodeTransaksi && params.kodeTransaksi !== oldDonation.kodeTransaksi) ||
      params.nominal !== oldDonation.nominal || (params.kodeUnik || 0) !== (oldDonation.kodeUnik || 0) ||
      params.programTujuan !== oldDonation.programTujuan ||
      (params.akadPeruntukan || '') !== (oldDonation.akadPeruntukan || '') ||
      (params.buktiTransferUrl !== undefined && params.buktiTransferUrl !== oldDonation.buktiTransferUrl) ||
      (params.statusPembayaran && params.statusPembayaran !== oldDonation.statusPembayaran) ||
      (params.metodePembayaran && params.metodePembayaran !== oldDonation.metodePembayaran) ||
      (params.statusPembayaran === 'lunas' && !oldDonation.buktiTransferUrl)
    )) return false;

    // 1. Update profil donatur
    await db
      .update(schema.donors)
      .set({
        namaLengkap: params.namaLengkap,
        namaTampilan: params.namaTampilan || 'Hamba Allah',
        tipeDonatur: params.tipeDonatur || 'individu',
        noWhatsapp: params.noWhatsapp,
        email: params.email || null,
        kotaDomisili: params.kotaDomisili || null,
        updatedAt: new Date(),
      })
      .where(eq(schema.donors.id, oldDonation.donorId));

    // 2. Hitung nominal total baru
    const kodeUnik = params.kodeUnik || 0;
    const nominalTotal = params.nominal + kodeUnik;
    const newStatus = params.statusPembayaran || oldDonation.statusPembayaran;
    const isLunas = newStatus === 'lunas';

    const txnDate = params.tanggalTransaksi ? new Date(params.tanggalTransaksi) : undefined;
    const finalKodeTransaksi = (params.kodeTransaksi && params.kodeTransaksi.trim() !== '')
      ? params.kodeTransaksi.trim()
      : undefined;

    // 3. Update data transaksi
    const donationUpdateData: any = {
      programTujuan: params.programTujuan,
      nominal: params.nominal,
      kodeUnik,
      nominalTotal,
      akadPeruntukan: params.akadPeruntukan || 'Wakaf Muabbad (Abadi)',
      atasNamaNiat: params.atasNamaNiat || null,
      doaDonatur: params.doaDonatur || null,
      metodePembayaran: params.metodePembayaran || 'BSI Transfer',
      buktiTransferUrl: params.buktiTransferUrl !== undefined ? params.buktiTransferUrl : oldDonation.buktiTransferUrl,
      statusPembayaran: newStatus,
      verifiedBy: isLunas ? (oldDonation.verifiedBy || params.verifiedBy || 'Admin GVF') : null,
      verifiedAt: isLunas ? (oldDonation.verifiedAt || new Date()) : null,
      sumberLeads: params.sumberLeads || 'relasi_langsung',
      campaignUtm: params.campaignUtm || null,
      catatanTransaksi: params.catatanTransaksi || null,
    };

    if (finalKodeTransaksi) {
      donationUpdateData.kodeTransaksi = finalKodeTransaksi;
    }
    if (txnDate && !isNaN(txnDate.getTime())) {
      donationUpdateData.createdAt = txnDate;
    }

    await db
      .update(schema.donations)
      .set(donationUpdateData)
      .where(eq(schema.donations.id, params.donationId));

    // 4. Hitung ulang akumulasi donasi donatur jika nominal atau status berubah
    const allUserDonations = await db
      .select()
      .from(schema.donations)
      .where(and(eq(schema.donations.donorId, oldDonation.donorId), eq(schema.donations.statusPembayaran, 'lunas')));

    const totalAkumulasi = allUserDonations.reduce((sum, d) => sum + d.nominalTotal, 0);
    const frekuensi = allUserDonations.length;

    await db
      .update(schema.donors)
      .set({
        totalDonasiAkumulasi: totalAkumulasi,
        frekuensiDonasi: frekuensi,
        updatedAt: new Date(),
      })
      .where(eq(schema.donors.id, oldDonation.donorId));

    if (params.labelIds && Array.isArray(params.labelIds)) {
      await setDonorLabels(oldDonation.donorId, params.labelIds);
    }

    return true;
  } catch (error) {
    console.error(`[DB] Error updating donation #${params.donationId}:`, error);
    return false;
  }
}

export async function verifyDonationStatus(
  donationId: number,
  status: 'lunas' | 'menunggu_verifikasi' | 'dibatalkan',
  adminName: string
): Promise<boolean> {
  try {
    return await db.transaction(async tx => {
      const [donation] = await tx.select().from(schema.donations)
        .where(eq(schema.donations.id, donationId)).for('update');
      if (!donation) return false;
      if (donation.kodeTransaksi.startsWith('GVF-C-') && (
        (status === 'lunas' && (!donation.buktiTransferUrl || donation.statusPembayaran === 'perlu_perbaikan')) ||
        (status === 'menunggu_verifikasi' && !donation.buktiTransferUrl)
      )) return false;
      if (donation.statusPembayaran === status) return true;
      const [donor] = await tx.select().from(schema.donors)
        .where(eq(schema.donors.id, donation.donorId)).for('update');
      if (!donor) return false;
      await tx.update(schema.donations).set({
        statusPembayaran: status,
        verifiedBy: status === 'lunas' ? adminName : null,
        verifiedAt: status === 'lunas' ? new Date() : null,
      }).where(eq(schema.donations.id, donationId));
      const verified = await tx.select().from(schema.donations)
        .where(and(eq(schema.donations.donorId, donation.donorId), eq(schema.donations.statusPembayaran, 'lunas')));
      await tx.update(schema.donors).set({
        totalDonasiAkumulasi: verified.reduce((total, d) => total + d.nominalTotal, 0),
        frekuensiDonasi: verified.length, updatedAt: new Date(),
      }).where(eq(schema.donors.id, donation.donorId));
      return true;
    });
  } catch (error) {
    console.error(`[DB] Error verifying donation #${donationId}:`, error);
    return false;
  }
}

export async function deleteDonationRecord(donationId: number): Promise<boolean> {
  try {
    const existing = await db
      .select()
      .from(schema.donations)
      .where(eq(schema.donations.id, donationId))
      .limit(1);

    if (existing.length === 0) return false;
    const donation = existing[0];

    // Jika berstatus lunas, kurangi akumulasi donatur terlebih dahulu
    if (donation.statusPembayaran === 'lunas') {
      const donor = await db
        .select()
        .from(schema.donors)
        .where(eq(schema.donors.id, donation.donorId))
        .limit(1);

      if (donor.length > 0) {
        const newTotal = Math.max(0, (donor[0].totalDonasiAkumulasi || 0) - donation.nominalTotal);
        const newFreq = Math.max(0, (donor[0].frekuensiDonasi || 0) - 1);
        await db
          .update(schema.donors)
          .set({
            totalDonasiAkumulasi: newTotal,
            frekuensiDonasi: newFreq,
            updatedAt: new Date(),
          })
          .where(eq(schema.donors.id, donation.donorId));
      }
    }

    await db
      .delete(schema.donations)
      .where(eq(schema.donations.id, donationId));

    return true;
  } catch (error) {
    console.error(`[DB] Error deleting donation #${donationId}:`, error);
    return false;
  }
}

export async function getDonationDashboardMetrics() {
  try {
    const all = await getAllDonationsWithDonors();
    const totalDonors = (await getAllDonors()).length;

    let totalPenghimpunan = 0;
    let lunasCount = 0;
    let pendingCount = 0;

    for (const d of all) {
      if (d.statusPembayaran === 'lunas') {
        totalPenghimpunan += d.nominalTotal;
        lunasCount++;
      } else if (d.statusPembayaran === 'menunggu_verifikasi') {
        pendingCount++;
      }
    }

    return {
      totalPenghimpunan,
      totalDonasiCount: all.length,
      lunasCount,
      pendingCount,
      totalDonors,
    };
  } catch (error) {
    console.error('[DB] Error getting donation dashboard metrics:', error);
    return {
      totalPenghimpunan: 0,
      totalDonasiCount: 0,
      lunasCount: 0,
      pendingCount: 0,
      totalDonors: 0,
    };
  }
}
