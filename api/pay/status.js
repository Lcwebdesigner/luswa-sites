// The upgrade page asks here whether a payment has gone through.
import { ready, reply, rpc, signedIn, ownPayment, queryPrompt } from '../../server/billing.js';

export async function POST(request) {
  if (!ready()) return reply(503, { error: 'Payments are not set up yet.' });
  try {
    const user = await signedIn(request);
    if (!user) return reply(401, { error: 'Please log in again.' });
    const { id } = await request.json().catch(() => ({}));
    let payment = await ownPayment(id, user.token);
    if (!payment) return reply(404, { error: 'Payment not found.' });

    // If Safaricom's message is late, ask them directly.
    if (payment.status === 'pending' && payment.checkout_id && Date.now() - Date.parse(payment.created_at) > 15000) {
      const answer = await queryPrompt(payment.checkout_id).catch(() => null);
      if (answer) {
        await rpc('billing_finish', { p_checkout: payment.checkout_id, p_paid: answer.paid, p_receipt: null, p_amount: null, p_detail: answer.detail.slice(0, 200) });
        payment = await ownPayment(id, user.token);
      }
    }
    return reply(200, { status: payment.status, detail: payment.detail });
  } catch (error) {
    console.error(error);
    return reply(500, { error: 'Could not check the payment.' });
  }
}
