import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../db/client';
import * as schema from '../db/schema';

const PIXEL_ID = process.env.PUBLIC_META_PIXEL_ID || '2038045477600529';

function normalizePhone(value: string): string | null {
  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  return /^\d{8,15}$/.test(digits) ? digits : null;
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** Call only when an amil changes a transaction from pending/cancelled to lunas. */
export async function reportVerifiedDonationToMeta(donationId: number): Promise<void> {
  const token = process.env.META_CAPI_ACCESS_TOKEN;
  if (!token) {
    console.warn('[Meta CAPI] Purchase not sent: META_CAPI_ACCESS_TOKEN is not configured');
    return;
  }

  try {
    const [row] = await db
      .select({ donation: schema.donations, donor: schema.donors })
      .from(schema.donations)
      .innerJoin(schema.donors, eq(schema.donations.donorId, schema.donors.id))
      .where(eq(schema.donations.id, donationId))
      .limit(1);

    if (!row || row.donation.statusPembayaran !== 'lunas' || row.donation.metaPurchaseSentAt) return;

    const phone = normalizePhone(row.donor.noWhatsapp);
    const email = row.donor.email?.trim().toLowerCase();
    const userData: Record<string, string | string[]> = {};
    if (phone) userData.ph = [await sha256(phone)];
    if (email) userData.em = [await sha256(email)];
    if (row.donation.metaFbp) userData.fbp = row.donation.metaFbp;
    if (row.donation.metaFbc) userData.fbc = row.donation.metaFbc;
    if (row.donation.metaClientUserAgent) userData.client_user_agent = row.donation.metaClientUserAgent;
    if (!Object.keys(userData).length) return;

    const isWebsiteEvent = Boolean(row.donation.metaClientUserAgent && row.donation.metaSourceUrl);
    const event = {
      event_name: 'Purchase',
      event_time: Math.floor((row.donation.verifiedAt || new Date()).getTime() / 1000),
      event_id: `gvf-donation-${row.donation.id}`,
      action_source: isWebsiteEvent ? 'website' : 'other',
      ...(isWebsiteEvent ? { event_source_url: row.donation.metaSourceUrl } : {}),
      user_data: userData,
      custom_data: {
        currency: 'IDR',
        value: row.donation.nominalTotal,
        order_id: row.donation.kodeTransaksi,
        content_category: row.donation.programTujuan,
      },
    };

    const response = await fetch(`https://graph.facebook.com/v25.0/${PIXEL_ID}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ data: [event], access_token: token }),
      signal: AbortSignal.timeout(8000),
    });
    const result = await response.json() as { events_received?: number };
    if (!response.ok || result.events_received !== 1) {
      console.error('[Meta CAPI] Purchase rejected', { donationId, status: response.status });
      return;
    }
    await db.update(schema.donations)
      .set({ metaPurchaseSentAt: new Date() })
      .where(and(eq(schema.donations.id, donationId), isNull(schema.donations.metaPurchaseSentAt)));
  } catch (error) {
    console.error('[Meta CAPI] Purchase delivery failed', { donationId, error: String(error) });
  }
}
