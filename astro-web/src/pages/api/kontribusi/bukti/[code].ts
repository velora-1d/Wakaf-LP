import type { APIRoute } from 'astro';
import { eq } from 'drizzle-orm';
import { verifySessionToken } from '../../../../lib/auth';
import { db } from '../../../../lib/db/client';
import { checkoutSessions, donations } from '../../../../lib/db/schema';
import { minioClient } from '../../../../lib/storage';
import { CheckoutError, decryptProof, proofKey } from '../../../../lib/checkout';
import { checkoutFailure } from '../../../../lib/checkout-http';

export const GET: APIRoute = async ({ cookies, params }) => {
  try {
    const session = cookies.get('gvf_admin_session')?.value;
    const user = session ? verifySessionToken(session) : null;
    if (!user || (user.role !== 'superadmin' && !user.permissions?.includes('donatur'))) throw new CheckoutError('Silakan masuk sebagai pengelola donasi.', 401);
    const [row] = await db.select({ session: checkoutSessions }).from(checkoutSessions)
      .innerJoin(donations, eq(checkoutSessions.donationId, donations.id))
      .where(eq(donations.kodeTransaksi, (params.code || '').replace(/\.pdf$/, ''))).limit(1);
    if (!row?.session.proofKey) throw new CheckoutError('Bukti tidak ditemukan.', 404);
    const stream = await minioClient.getObject(process.env.MINIO_BUCKET || 'gvf-website', row.session.proofKey);
    const chunks: Buffer[] = [];
    for await (const chunk of stream) chunks.push(Buffer.from(chunk));
    const bytes = decryptProof(Buffer.concat(chunks), proofKey());
    return new Response(new Uint8Array(bytes), { headers: {
      'Content-Type': row.session.proofMime || 'application/octet-stream',
      'Content-Disposition': 'inline; filename="bukti-transfer"',
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; sandbox", 'Referrer-Policy': 'no-referrer',
    } });
  } catch (error) { return checkoutFailure(error); }
};
