export const prerender = false;

import type { APIRoute } from 'astro';
import { verifySessionToken } from '../../../../lib/auth';
import { dispatchPendingMetaDonation } from '../../../../lib/meta-donations';

export const POST: APIRoute = async ({ cookies }) => {
  const session = cookies.get('gvf_admin_session')?.value;
  if (!session || !verifySessionToken(session)) {
    return new Response(null, { status: 401 });
  }
  await dispatchPendingMetaDonation();
  return new Response(null, { status: 204 });
};
