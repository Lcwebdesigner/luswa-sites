// M-Pesa (Daraja) and database helpers for the payment functions. Runs on the server only.
import { timingSafeEqual } from 'node:crypto';
import { SUPABASE_URL, SUPABASE_KEY } from '../public/assets/js/config.js';

const NEEDED = ['SUPABASE_SERVICE_ROLE_KEY', 'MPESA_CONSUMER_KEY', 'MPESA_CONSUMER_SECRET',
  'MPESA_SHORTCODE', 'MPESA_PASSKEY', 'MPESA_CALLBACK_SECRET'];

export const ready = () => NEEDED.every((name) => process.env[name]);
export const live = () => process.env.MPESA_ENV === 'live';
export const reply = (status, body) => Response.json(body, { status, headers: { 'cache-control': 'no-store' } });

const darajaHost = () => (live() ? 'https://api.safaricom.co.ke' : 'https://sandbox.safaricom.co.ke');

export function sameSecret(given) {
  const a = Buffer.from(String(given || ''));
  const b = Buffer.from(process.env.MPESA_CALLBACK_SECRET || '');
  return b.length > 0 && a.length === b.length && timingSafeEqual(a, b);
}

export function normalisePhone(value) {
  const digits = String(value || '').replace(/[\s+()-]/g, '').replace(/^0(?=[17])/, '254').replace(/^(?=[17]\d{8}$)/, '254');
  return /^254[17]\d{8}$/.test(digits) ? digits : '';
}

async function json(response) {
  return response.json().catch(() => ({}));
}

// Calls a database function. Without a token it uses the server's secret key.
export async function rpc(name, args, token) {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const headers = { 'content-type': 'application/json', apikey: token ? SUPABASE_KEY : secret };
  if (token) headers.authorization = `Bearer ${token}`;
  else if (secret.startsWith('eyJ')) headers.authorization = `Bearer ${secret}`;
  const response = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${name}`, { method: 'POST', headers, body: JSON.stringify(args) });
  const text = await response.text();
  const data = text ? JSON.parse(text) : null;
  if (!response.ok) throw Object.assign(new Error(data?.message || 'Database error'), { code: data?.code });
  return data;
}

// Who is asking? The token is checked by Supabase, never trusted as sent.
export async function signedIn(request) {
  const token = (request.headers.get('authorization') || '').replace(/^Bearer /, '');
  if (!token) return null;
  const response = await fetch(`${SUPABASE_URL}/auth/v1/user`, { headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${token}` } });
  if (!response.ok) return null;
  const user = await response.json();
  return user?.id ? { id: user.id, token } : null;
}

// A payment read with the customer's own token, so the database only returns their rows.
export async function ownPayment(id, token) {
  if (!/^[0-9a-f-]{36}$/.test(String(id))) return null;
  const response = await fetch(`${SUPABASE_URL}/rest/v1/payments?id=eq.${id}&select=status,detail,checkout_id,created_at`,
    { headers: { apikey: SUPABASE_KEY, authorization: `Bearer ${token}` } });
  if (!response.ok) throw new Error('Could not read the payment.');
  return (await response.json())[0] || null;
}

async function accessToken() {
  const basic = Buffer.from(`${process.env.MPESA_CONSUMER_KEY}:${process.env.MPESA_CONSUMER_SECRET}`).toString('base64');
  const response = await fetch(`${darajaHost()}/oauth/v1/generate?grant_type=client_credentials`, { headers: { authorization: `Basic ${basic}` } });
  const data = await json(response);
  if (!data.access_token) throw new Error('M-Pesa refused the app keys.');
  return data.access_token;
}

async function daraja(path, body) {
  const timestamp = new Date(Date.now() + 3 * 3600000).toISOString().replace(/\D/g, '').slice(0, 14); // Kenya time
  const shortcode = process.env.MPESA_SHORTCODE;
  const password = Buffer.from(`${shortcode}${process.env.MPESA_PASSKEY}${timestamp}`).toString('base64');
  const response = await fetch(`${darajaHost()}${path}`, {
    method: 'POST',
    headers: { authorization: `Bearer ${await accessToken()}`, 'content-type': 'application/json' },
    body: JSON.stringify({ BusinessShortCode: shortcode, Password: password, Timestamp: timestamp, ...body }),
  });
  return { ok: response.ok, data: await json(response) };
}

// Asks the customer's phone for their M-Pesa PIN. Returns Safaricom's request number.
export async function sendPrompt({ amount, phone, callback }) {
  // A Till uses CustomerBuyGoodsOnline: SHORTCODE is the head office/store number, PARTY_B the Till.
  const { ok, data } = await daraja('/mpesa/stkpush/v1/processrequest', {
    TransactionType: process.env.MPESA_TYPE || 'CustomerPayBillOnline',
    Amount: amount,
    PartyA: phone,
    PartyB: process.env.MPESA_PARTY_B || process.env.MPESA_SHORTCODE,
    PhoneNumber: phone,
    CallBackURL: callback,
    AccountReference: 'LuswaSites',
    TransactionDesc: 'Premium',
  });
  if (!ok || data.ResponseCode !== '0') throw new Error(data.errorMessage || data.ResponseDescription || 'M-Pesa did not accept the request.');
  return data.CheckoutRequestID;
}

// null means Safaricom has no final answer yet.
export async function queryPrompt(checkout) {
  const { ok, data } = await daraja('/mpesa/stkpushquery/v1/query', { CheckoutRequestID: checkout });
  if (!ok || data.ResultCode === undefined || String(data.ResultCode) === '4999') return null;
  return { paid: String(data.ResultCode) === '0', detail: String(data.ResultDesc || '') };
}
