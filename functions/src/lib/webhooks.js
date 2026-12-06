/** Webhook keluar ke platform eksternal, ditandatangani HMAC-SHA256. */
import { db, FieldValue } from './firebase.js';
import { hmac, decryptJSON } from './crypto.js';

export const WEBHOOK_EVENTS = [
  'limit.zone_changed', 'escalation.created', 'escalation.overdue', 'debtor.risk_band_changed',
  'payment.recorded', 'invoice.overdue', 'decision.recorded', 'risk.updated', 'report.generated',
];

export async function emitEvent(event, data, piiKey) {
  const hooks = await db.collection('webhooks').where('active', '==', true).where('events', 'array-contains', event).get();
  if (hooks.empty) return 0;
  const payload = JSON.stringify({ id: `${event}:${Date.now()}`, event, createdAt: new Date().toISOString(), data });
  await Promise.all(hooks.docs.map(async (h) => {
    const w = h.data();
    const ts = Math.floor(Date.now() / 1000).toString();
    let status = 'gagal'; let code = null; let error = null;
    try {
      const secret = piiKey ? decryptJSON(w.secretEnc, piiKey, 'kkmp-webhook')?.secret : null;
      const sig = secret ? hmac(secret, `${ts}.${payload}`) : '';
      const res = await fetch(w.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-kkmp-event': event, 'x-kkmp-timestamp': ts, 'x-kkmp-signature': `sha256=${sig}` },
        body: payload,
        signal: AbortSignal.timeout(8000),
      });
      code = res.status; status = res.ok ? 'terkirim' : 'gagal';
    } catch (e) { error = String(e.message || e); }
    await h.ref.collection('deliveries').add({ event, status, code, error, at: FieldValue.serverTimestamp() });
    await h.ref.update({ lastDeliveryAt: FieldValue.serverTimestamp(), lastStatus: status });
  }));
  return hooks.size;
}
