// Starts an M-Pesa payment. The price comes from the database, never from the browser.
import { ready, live, reply, rpc, signedIn, normalisePhone, sendPrompt } from '../../server/billing.js';

export async function POST(request) {
  if (!ready()) return reply(503, { error: 'Payments are not set up yet.' });
  try {
    const user = await signedIn(request);
    if (!user) return reply(401, { error: 'Please log in again.' });
    // Test payments cost nothing, so only the administrator may make them.
    if (!live() && !(await rpc('is_admin', {}, user.token))) return reply(403, { error: 'Payments open soon.' });

    const body = await request.json().catch(() => ({}));
    const phone = normalisePhone(body.phone);
    if (!phone) return reply(400, { error: 'Enter a Safaricom number such as 0712 345 678.' });

    const payment = await rpc('billing_start', { p_user: user.id, p_period: String(body.period), p_phone: phone });
    const site = process.env.SITE_URL || 'https://webbuilder.luswaclinton.online';
    try {
      const checkout = await sendPrompt({
        amount: payment.amount, phone,
        callback: `${site}/api/pay/confirm?key=${encodeURIComponent(process.env.MPESA_CALLBACK_SECRET)}`,
      });
      await rpc('billing_attach', { p_id: payment.id, p_checkout: checkout, p_error: null });
    } catch (error) {
      await rpc('billing_attach', { p_id: payment.id, p_checkout: null, p_error: error.message.slice(0, 200) });
      throw error;
    }
    return reply(200, { id: payment.id });
  } catch (error) {
    console.error(error);
    // P0001 is a message written for the customer by our own database functions.
    return reply(400, { error: error.code === 'P0001' ? error.message : 'Could not start the payment. Please try again.' });
  }
}
