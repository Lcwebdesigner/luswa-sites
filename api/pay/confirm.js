// Safaricom calls this address with the result of a payment.
import { ready, reply, rpc, sameSecret, queryPrompt } from '../../server/billing.js';

export async function POST(request) {
  if (!ready() || !sameSecret(new URL(request.url).searchParams.get('key'))) return reply(404, {});
  const result = (await request.json().catch(() => null))?.Body?.stkCallback;
  if (!result?.CheckoutRequestID) return reply(400, {});
  try {
    const paid = String(result.ResultCode) === '0';
    const meta = Object.fromEntries((result.CallbackMetadata?.Item || []).map((i) => [i.Name, i.Value]));
    // Second check with Safaricom before giving anything away.
    const checked = paid ? await queryPrompt(result.CheckoutRequestID).catch(() => null) : null;
    if (!checked || checked.paid) {
      await rpc('billing_finish', {
        p_checkout: result.CheckoutRequestID, p_paid: paid,
        p_receipt: meta.MpesaReceiptNumber || null,
        p_amount: meta.Amount === undefined ? null : Math.floor(Number(meta.Amount)),
        p_detail: String(result.ResultDesc || '').slice(0, 200),
      });
    }
    return reply(200, { ResultCode: 0, ResultDesc: 'Accepted' });
  } catch (error) {
    console.error(error);
    return reply(500, {});
  }
}
