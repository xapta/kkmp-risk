import { useState, useEffect } from 'react';
import { IMPACT_AREAS, IMPACT_LEVEL_NAMES, LIKELIHOOD_LEVELS, ACCEPTANCE, RISK_CATEGORIES, matrix } from '@domain';
import { useDoc } from '../lib/hooks.js';
import { Card, Field, Btn, useAction, LevelBadge } from '../components/ui.jsx';
import { rpc } from '../lib/firebase.js';
import { useAuth, can } from '../lib/auth.jsx';
import { LEVEL, tgl } from '../lib/format.js';

export default function Context() {
  const { role } = useAuth();
  const ctx = useDoc('riskContext/current');
  const [f, setF] = useState(null);
  const [run, busy] = useAction();
  useEffect(() => { if (ctx.data && !f) setF({ ...ctx.data, objectives: ctx.data.objectives?.map((o) => o.text).join('\n') || '' }); }, [ctx.data, f]);
  const edit = can(role, ['ketua_pengurus', 'pengurus_usaha']);
  const form = f || { scope: '', period: '', objectives: '', externalContext: '', internalContext: '', stakeholders: '', regulations: '', criteriaStatus: 'sementara', criteriaReviewDate: '', criteriaMinutesRef: '' };
  const s = (k) => (e) => setF({ ...form, [k]: e.target.value });
  const overdueReview = ctx.data?.criteriaStatus === 'sementara' && ctx.data?.criteriaReviewDate && new Date(ctx.data.criteriaReviewDate) < new Date();
  return (
    <div className="stack">
      <h1>Lingkup, konteks, dan kriteria risiko</h1>
      <p className="muted">Register yang baik tidak dimulai dari daftar panjang, tetapi dari satu halaman yang disepakati (Bab VII).</p>
      {overdueReview && <div className="alert critical">Kriteria sementara sudah melewati tanggal tinjau ({tgl(ctx.data.criteriaReviewDate)}). Bawa ke rapat pengurus untuk disahkan atau diperbarui.</div>}
      <Card title="Lembar lingkup dan konteks (Tabel VII.9)">
        <form className="form" onSubmit={async (e) => { e.preventDefault(); await run(() => rpc('context.update', { ...form, objectives: form.objectives.split('\n').filter(Boolean) }), 'Konteks disimpan (versi lama tersimpan di riwayat)'); }}>
          <div className="grid two">
            <Field label="Ruang lingkup"><textarea rows="3" disabled={!edit} value={form.scope} onChange={s('scope')} required placeholder="mis. Unit distribusi: pembelian, penyimpanan, penjualan bertempo, penagihan" /></Field>
            <Field label="Sasaran (satu per baris)"><textarea rows="3" disabled={!edit} value={form.objectives} onChange={s('objectives')} /></Field>
            <Field label="Konteks eksternal"><textarea rows="3" disabled={!edit} value={form.externalContext} onChange={s('externalContext')} /></Field>
            <Field label="Konteks internal"><textarea rows="3" disabled={!edit} value={form.internalContext} onChange={s('internalContext')} /></Field>
            <Field label="Pemangku kepentingan & mandat"><textarea rows="2" disabled={!edit} value={form.stakeholders} onChange={s('stakeholders')} /></Field>
            <Field label="Peta aturan (Tabel VII.8)"><textarea rows="2" disabled={!edit} value={form.regulations} onChange={s('regulations')} /></Field>
            <Field label="Periode"><input disabled={!edit} value={form.period} onChange={s('period')} /></Field>
            <Field label="Status kriteria"><select disabled={!edit} value={form.criteriaStatus} onChange={s('criteriaStatus')}><option value="sementara">Sementara</option><option value="disahkan">Disahkan rapat</option></select></Field>
            <Field label="Tanggal tinjau kriteria" hint="Wajib bila kriteria sementara"><input type="date" disabled={!edit} value={form.criteriaReviewDate || ''} onChange={s('criteriaReviewDate')} /></Field>
            <Field label="No. notulen pengesahan"><input disabled={!edit} value={form.criteriaMinutesRef || ''} onChange={s('criteriaMinutesRef')} /></Field>
          </div>
          {edit && <Btn kind="primary" disabled={busy}>Simpan</Btn>}
        </form>
      </Card>
      <Card title="Kriteria dampak lima tingkat (Tabel VII.10–VII.11)" subtitle="Setiap peristiwa dinilai pada semua area yang terkena; area paling berat menentukan tingkat dampak. Ambang rupiah ditinjau setiap kali kapasitas dihitung ulang.">
        <div className="scroll-x"><table className="criteria"><thead><tr><th>#</th><th>Area dampak</th>{IMPACT_LEVEL_NAMES.map((n, i) => <th key={n}>{i + 1} {n}</th>)}</tr></thead>
          <tbody>{IMPACT_AREAS.map((a) => <tr key={a.id}><td>{a.order}</td><td><b>{a.name}</b>{a.safeguard && <span title="aturan pengaman"> †</span>}<div className="small muted">{a.basis}</div></td>{a.levels.map((l, i) => <td key={i}>{l}</td>)}</tr>)}</tbody></table></div>
      </Card>
      <div className="grid two">
        <Card title="Kriteria kemungkinan (Tabel VII.12)">
          <table><thead><tr><th>Tingkat</th><th>Frekuensi yang dapat diperiksa</th><th>Peristiwa sangat jarang</th></tr></thead>
            <tbody>{LIKELIHOOD_LEVELS.map((l) => <tr key={l.level}><td>{l.level} {l.name}</td><td>{l.frequency}</td><td className="small">{l.rare}</td></tr>)}</tbody></table>
        </Card>
        <Card title="Matriks risiko K × D (Tabel VII.13)">
          <table className="matrix"><thead><tr><th>K ↓ / D →</th>{[1, 2, 3, 4, 5].map((d) => <th key={d}>{d}</th>)}</tr></thead>
            <tbody>{matrix().map((row) => <tr key={row[0].k}><th>{row[0].k} {LIKELIHOOD_LEVELS[row[0].k - 1].name}</th>{row.map((c) => <td key={c.d} style={{ background: LEVEL[c.level].bg, color: LEVEL[c.level].ink }}>{c.score} {c.level}{c.safeguardCell ? '†' : ''}</td>)}</tr>)}</tbody></table>
        </Card>
      </div>
      <Card title="Kriteria penerimaan, tindakan, dan pelaporan (Tabel VII.14)">
        <table><thead><tr><th>Skor</th><th>Tingkat</th><th>Tindakan</th><th>Pelaporan</th></tr></thead>
          <tbody>{Object.entries(ACCEPTANCE).map(([k, a]) => <tr key={k}><td>{a.range[0]}–{a.range[1]}</td><td><LevelBadge level={k} /></td><td>{a.action}</td><td>{a.reporting}</td></tr>)}
            <tr><td>Aturan pengaman †</td><td>Paling rendah Sedang</td><td colSpan="2">Dampak tingkat 5 pada area aset & dana publik, kepatuhan, atau keselamatan; dilaporkan kepada pengawas berapa pun skornya.</td></tr></tbody></table>
        <p className="small muted">Kategori risiko: {RISK_CATEGORIES.map((c) => c.name).join(' · ')}. Prioritas berlapis: tingkat → skor → dampak → kemungkinan → urutan area → urutan kategori → pertimbangan pengurus (alasan tertulis).</p>
      </Card>
    </div>
  );
}
