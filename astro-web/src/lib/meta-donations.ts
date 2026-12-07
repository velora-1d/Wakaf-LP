import { pool } from './db/client';

type PendingEvent = {
  id: number;
  event_id: string;
  event_time: Date | string;
  value: number | string;
  no_whatsapp: string;
  email: string | null;
  sumber_leads: string;
  meta_fbp: string | null;
  meta_fbc: string | null;
  meta_user_agent: string | null;
  meta_source_url: string | null;
};

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function normalizePhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  return digits.startsWith('0') ? `62${digits.slice(1)}` : digits;
}

/** Claim one event atomically. A stale claim can be retried after five minutes. */
export async function dispatchPendingMetaDonation(): Promise<void> {
  const pixelId = process.env.META_PIXEL_ID || process.env.PUBLIC_META_PIXEL_ID;
  const token = process.env.META_CAPI_ACCESS_TOKEN;
  if (!pixelId || !/^\d+$/.test(pixelId) || !token) return;

  let event: PendingEvent | undefined;
  try {
    const conn = await pool.getConnection();
    try {
      await conn.beginTransaction();
      const [rows] = await conn.query<any[]>(`
        SELECT e.id, e.event_id, e.event_time, e.value, d.sumber_leads,
               d.meta_fbp, d.meta_fbc, d.meta_user_agent, d.meta_source_url,
               donor.no_whatsapp, donor.email
        FROM meta_donation_events e
        JOIN donations d ON d.id = e.donation_id
        JOIN donors donor ON donor.id = d.donor_id
        WHERE (e.status = 'pending'
           OR (e.status = 'sending' AND e.claimed_at < NOW() - INTERVAL 5 MINUTE))
          AND d.status_pembayaran = 'lunas'
        ORDER BY e.id
        LIMIT 1
        FOR UPDATE SKIP LOCKED
      `);
      event = rows[0] as PendingEvent | undefined;
      if (event) {
        await conn.query(
          `UPDATE meta_donation_events SET status = 'sending', attempts = attempts + 1, claimed_at = NOW() WHERE id = ?`,
          [event.id]
        );
      }
      await conn.commit();
    } catch (txErr) {
      await conn.rollback();
      throw txErr;
    } finally {
      conn.release();
    }
    if (!event) return;

    const phone = normalizePhone(event.no_whatsapp);
    const userData: Record<string, string> = {};
    if (phone) userData.ph = await sha256(phone);
    if (event.email) userData.em = await sha256(event.email.trim().toLowerCase());
    if (event.meta_fbp) userData.fbp = event.meta_fbp;
    if (event.meta_fbc) userData.fbc = event.meta_fbc;

    const isWebsite = event.sumber_leads === 'website_checkout' && Boolean(event.meta_user_agent && event.meta_source_url);
    if (isWebsite) userData.client_user_agent = event.meta_user_agent!;
    const payload = {
      data: [{
        event_name: 'Purchase',
        event_time: Math.floor(new Date(event.event_time).getTime() / 1000),
        event_id: event.event_id,
        action_source: isWebsite ? 'website' : 'other',
        ...(isWebsite ? { event_source_url: event.meta_source_url } : {}),
        user_data: userData,
        custom_data: { currency: 'IDR', value: Number(event.value), order_id: event.event_id },
      }],
      ...(process.env.META_TEST_EVENT_CODE ? { test_event_code: process.env.META_TEST_EVENT_CODE } : {}),
    };
    const response = await fetch(`https://graph.facebook.com/v25.0/${pixelId}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(8000),
    });
    const result = await response.json() as { events_received?: number; error?: { message?: string } };
    if (!response.ok || result.events_received !== 1) {
      throw new Error(result.error?.message || `Meta rejected event (${response.status})`);
    }
    await pool.query(
      `UPDATE meta_donation_events SET status = 'sent', sent_at = NOW(), last_error = NULL WHERE id = ?`,
      [event.id]
    );
  } catch (error) {
    if (event) {
      const message = error instanceof Error ? error.message.slice(0, 500) : 'Unknown Meta API error';
      try {
        await pool.query(
          `UPDATE meta_donation_events SET status = 'pending', last_error = ? WHERE id = ?`,
          [message, event.id]
        );
      } catch (dbError) {
        console.error('[Meta CAPI] Failed to release event claim:', dbError);
      }
    }
    console.error('[Meta CAPI] Donation event delivery failed:', error);
  }
}
