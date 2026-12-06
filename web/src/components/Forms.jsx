import { useState, useMemo } from 'react';
import { classifyTempo, DEFAULT_LIMITS, AUTHORITY_MATRIX } from '@domain';
import { Btn, Field, useAction } from './ui.jsx';
import { rpc } from '../lib/firebase.js';
import { rp, juta } from '../lib/format.js';
import { useDoc } from '../lib/hooks.js';

/** Usulan tempo / perpanjangan, dengan pratinjau klasifikasi kebijakan (sama dengan aturan server). */
export function TempoForm({ debtor, invoices = [], extension = null, onDone }) {
  const m = useDoc('metrics/current');
  const L = m.data?.limitsConfig || DEFAULT_LIMITS;
  const [f, setF] = useState({ amount: '', tempoDays: L.maxTempoDays, historyChecked: false, historyNote: '', partialPaymentFirst: '', reason: '' });
  const [run, busy] = useAction();
  const exposure = debtor.exposure || 0;
  const preview = useMemo(() => classifyTempo({
    debtor, amount: Number(f.amount || 0), tempoDays: Number(f.tempoDays || 0), isExtension: !!extension,
    historyChecked: f.historyChecked, currentExposure: exposure, portfolioZone: m.data?.overallZone || 'H', partialPaymentFirst: Number(f.partialPaymentFirst || 0),
  }, L), [f, debtor, exposure, m.data, L, extension]);
  const s = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    const r = await run(() => rpc('decisions.propose', { type: 'tempo', debtorId: debtor.id, amount: Number(f.amount), tempoDays: Number(f.tempoDays), isExtension: !!extension, invoiceId: extension?.id, historyChecked: f.historyChecked, historyNote: f.historyNote, partialPaymentFirst: Number(f.partialPaymentFirst || 0), reason: f.reason }), 'Usulan terkirim ke pemutus sesuai matriks kewenangan');
    if (r) onDone?.(r);
  };
  const rule = AUTHORITY_MATRIX[preview.kind];
  return (
    <form className="form" onSubmit={submit}>
      <p className="muted small">{debtor.name} · segmen {debtor.segment} · eksposur saat ini {juta(exposure)} · batas {juta(preview.limit)} · beli tunai {debtor.cashPurchases || 0}×</p>
      <div className="grid two">
        {!extension && <Field label="Nilai tempo (Rp)"><input type="number" min="1" value={f.amount} onChange={s('amount')} required /></Field>}
        <Field label={extension ? 'Tambahan hari' : 'Jangka tempo (hari)'} hint={`Batas kebijakan ${L.maxTempoDays} hari`}><input type="number" min="1" value={f.tempoDays} onChange={s('tempoDays')} required /></Field>
        {extension && <Field label="Pembayaran sebagian lebih dulu (Rp)" hint="Syarat perpanjangan"><input type="number" min="0" value={f.partialPaymentFirst} onChange={s('partialPaymentFirst')} /></Field>}
      </div>
      <label className="check"><input type="checkbox" checked={f.historyChecked} onChange={s('historyChecked')} /> Riwayat bayar warung sudah diperiksa (KRI mendahului)</label>
      {f.historyChecked && <Field label="Catatan riwayat bayar"><input value={f.historyNote} onChange={s('historyNote')} placeholder="mis. 5 tempo terakhir lunas tepat waktu" /></Field>}
      <Field label="Alasan / konteks"><textarea rows="2" value={f.reason} onChange={s('reason')} /></Field>
      <div className={`alert ${preview.withinPolicy ? 'ok' : 'warning'}`}>
        <b>Jalur keputusan: {rule.name}</b> — diusulkan {rule.propose.join('/')}, diputuskan <b>{rule.decideBody || rule.decide.join('/')}</b>, dicatat {rule.record.join('/')}, diawasi {rule.oversee.join('/')}.
        {preview.issues.length > 0 && <ul>{preview.issues.map((i) => <li key={i}>{i}</li>)}</ul>}
        {preview.conditions.length > 0 && <div className="small">Syarat kebijakan: {preview.conditions.join('; ')}</div>}
      </div>
      <Btn kind="primary" disabled={busy}>Kirim usulan</Btn>
    </form>
  );
}

export function PaymentForm({ invoice, onDone }) {
  const remaining = invoice.amount - (invoice.paidAmount || 0);
  const [f, setF] = useState({ amount: remaining, method: 'tunai', externalRef: '' });
  const [run, busy] = useAction();
  return (
    <form className="form" onSubmit={async (e) => { e.preventDefault(); const r = await run(() => rpc('payments.record', { invoiceId: invoice.id, amount: Number(f.amount), method: f.method, externalRef: f.externalRef || null }), 'Pembayaran tercatat; debitur diberi notifikasi'); if (r) onDone?.(r); }}>
      <p className="muted small">{invoice.debtorName} · sisa {rp(remaining)}</p>
      <div className="grid two">
        <Field label="Nilai (Rp)"><input type="number" min="1" max={remaining} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field>
        <Field label="Metode"><select value={f.method} onChange={(e) => setF({ ...f, method: e.target.value })}><option>tunai</option><option>transfer</option><option>qris</option></select></Field>
        <Field label="No. referensi (opsional)"><input value={f.externalRef} onChange={(e) => setF({ ...f, externalRef: e.target.value })} /></Field>
      </div>
      <Btn kind="primary" disabled={busy}>Catat pembayaran</Btn>
    </form>
  );
}
