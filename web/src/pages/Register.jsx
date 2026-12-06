import { useState, useEffect, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { where, orderBy } from 'firebase/firestore';
import {
  prioritize, residualFrom, assess, IMPACT_AREAS, RISK_CATEGORIES, CONTROL_TYPES, EFFECTIVENESS, EVIDENCE, TREATMENT_OPTIONS, LIKELIHOOD_LEVELS, IMPACT_LEVEL_NAMES, effectivenessFromSample, REPORTING_SCHEDULE,
} from '@domain';
import { useCollection } from '../lib/hooks.js';
import { Card, DataTable, Modal, Field, Btn, LevelBadge, useAction } from '../components/ui.jsx';
import { RiskHeatmap } from '../components/charts.jsx';
import { ROLE_LABEL, tglJam } from '../lib/format.js';
import { rpc } from '../lib/firebase.js';
import { useAuth, can } from '../lib/auth.jsx';

const areaName = (id) => IMPACT_AREAS.find((a) => a.id === id)?.name || id;

export default function Register() {
  const { role } = useAuth();
  const [params, setParams] = useSearchParams();
  const risks = useCollection('risks', () => [where('status', '==', 'aktif')]);
  const ranked = useMemo(() => prioritize(risks.data), [risks.data]);
  const [edit, setEdit] = useState(null);
  const openId = params.get('id');
  const cur = ranked.find((r) => r.id === openId);
  const editor = can(role, ['ketua_pengurus', 'pengurus_usaha', 'manajer_unit', 'bendahara']);
  return (
    <div className="stack">
      <div className="row between center"><div><h1>Register & peta risiko</h1><p className="muted">Setiap baris: pernyataan risiko tertaut ke sasaran, penurunan skor didukung uji & status bukti, prioritas beralasan, pemilik, perlakuan, indikator, dan jejak perubahan.</p></div>
        {editor && <Btn kind="primary" onClick={() => setEdit({})}>+ Risiko</Btn>}</div>
      <div className="grid two">
        <Card title="Peta risiko (Tabel VIII.14)"><RiskHeatmap risks={ranked} onPick={(id) => setParams({ id })} /></Card>
        <Card title="Jadwal pemantauan & pelaporan (Tabel IX.7)">
          <table className="small"><thead><tr><th>Kegiatan</th><th>Siapa</th><th>Kapan</th><th>Kepada</th></tr></thead>
            <tbody>{REPORTING_SCHEDULE.map((r) => <tr key={r.activity}><td>{r.activity}</td><td>{r.who}</td><td>{r.when}</td><td>{r.to}</td></tr>)}</tbody></table>
          <p className="small muted">Pengingat triwulanan & semesteran dikirim otomatis oleh penjadwal.</p>
        </Card>
      </div>
      <Card title="Register risiko">
        <DataTable dataset="register_risiko" title="Register Risiko KKMP" rows={ranked} onRow={(r) => setParams({ id: r.id })} columns={[
          { label: 'Prioritas', key: 'priority', align: 'right' }, { label: 'Kode', key: 'code' }, { label: 'Sasaran', key: 'objectiveNo' },
          { label: 'Kejadian', key: 'event' }, { label: 'Penyebab', key: 'cause' }, { label: 'Dampak', key: 'consequence' },
          { label: 'Area', value: (r) => areaName(r.impactArea) }, { label: 'Kategori', key: 'category' },
          { label: 'Pemilik', value: (r) => ROLE_LABEL[r.ownerRole] || r.ownerRole },
          { label: 'Inheren', value: (r) => `${r.inherent.likelihood}×${r.inherent.impact}=${r.inherent.score}` },
          { label: 'Residual', value: (r) => (r.residual ? `${r.residual.likelihood}×${r.residual.impact}=${r.residual.score} ${r.residual.level}` : 'Peluang'), render: (r) => (r.residual ? <LevelBadge level={r.residual.level} note={`${r.residual.score}${r.residual.safeguardApplied ? ' †' : ''}`} /> : <span className="badge">Peluang {r.inherent.score}</span>) },
          { label: 'Evaluasi', key: 'evaluation' }, { label: 'Perlakuan', value: (r) => r.treatment?.plan || '' },
          { label: 'Reviu pengawas', value: (r) => (r.review ? r.review.verdict : 'belum') },
        ]} />
      </Card>
      {cur && <Modal wide title={`${cur.code} — ${cur.event}`} onClose={() => setParams({})}><RiskDetail r={cur} onEdit={() => { setEdit(cur); setParams({}); }} /></Modal>}
      {edit && <Modal wide title={edit.id ? `Ubah ${edit.code}` : 'Risiko baru'} onClose={() => setEdit(null)}><RiskForm init={edit} onDone={() => setEdit(null)} /></Modal>}
    </div>
  );
}

function RiskDetail({ r, onEdit }) {
  const { role, user } = useAuth();
  const versions = useCollection(`risks/${r.id}/versions`, () => [orderBy('versionedAt', 'desc')], [r.id]);
  const [note, setNote] = useState('');
  const [run, busy] = useAction();
  return (
    <div className="stack">
      <table className="kv"><tbody>
        <tr><th>Pernyataan</th><td>Karena <b>{r.cause}</b>, mungkin terjadi <b>{r.event}</b>, yang berdampak <b>{r.consequence}</b>.</td></tr>
        <tr><th>Sasaran</th><td>{r.objectiveNo ? `(${r.objectiveNo}) ` : ''}{r.objective}</td></tr>
        <tr><th>Area / kategori / proses</th><td>{areaName(r.impactArea)} · {r.category} · {r.process}</td></tr>
        <tr><th>Pemilik</th><td>{ROLE_LABEL[r.ownerRole]} {r.ownerName && `(${r.ownerName})`}</td></tr>
        <tr><th>Inheren</th><td>{r.inherent.likelihood} × {r.inherent.impact} = {r.inherent.score} <LevelBadge level={r.inherent.level} /></td></tr>
        <tr><th>Residual</th><td>{r.residual ? <>{r.residual.likelihood} × {r.residual.impact} = {r.residual.score} <LevelBadge level={r.residual.level} /> {r.residual.safeguardApplied && <b>(aturan pengaman)</b>} {r.residual.reportToSupervisor && '· dilaporkan ke pengawas'}</> : 'Risiko positif (peluang)'}</td></tr>
        <tr><th>Prioritas</th><td>{r.priority}{r.priorityOverride != null && ` (pertimbangan pengurus: ${r.priorityReason})`}</td></tr>
      </tbody></table>
      <h4>Pengendalian yang ada</h4>
      <table className="small"><thead><tr><th>Uraian</th><th>Jenis</th><th>Efektivitas</th><th>Bukti</th><th>Uji</th></tr></thead>
        <tbody>{r.controls.map((c, i) => <tr key={i}><td>{c.description}</td><td>{CONTROL_TYPES[c.type]?.name}</td><td>{c.effectiveness} {EFFECTIVENESS[c.effectiveness - 1]?.name}</td><td>{c.evidence} {EVIDENCE[c.evidence]?.name}{c.evidenceReason ? ` — ${c.evidenceReason}` : ''}</td><td>{c.testMethod} {c.sampleSize ? `${c.sampleSize} sampel, ${c.samplePassPct}% berjejak` : ''}</td></tr>)}</tbody></table>
      {r.warnings?.length > 0 && <div className="alert warning small"><ul>{r.warnings.map((w) => <li key={w}>{w}</li>)}</ul></div>}
      {r.treatment && <><h4>Rencana perlakuan</h4><table className="kv small"><tbody>
        <tr><th>Opsi</th><td>{TREATMENT_OPTIONS.find((t) => t.id === r.treatment.option)?.name}</td></tr><tr><th>Rencana</th><td>{r.treatment.plan}</td></tr>
        <tr><th>Penanggung jawab / tenggat</th><td>{r.treatment.owner} · {r.treatment.deadline}</td></tr><tr><th>Biaya</th><td>{r.treatment.cost ? `Rp${r.treatment.cost.toLocaleString('id-ID')}` : '-'}</td></tr>
        <tr><th>Residual harapan</th><td>{r.treatment.expectedResidual}</td></tr><tr><th>Risiko sekunder</th><td>{r.treatment.secondaryRisk}</td></tr>
        <tr><th>Progres</th><td><progress value={r.treatment.progress || 0} max="100" /> {r.treatment.progress || 0}% · {r.treatment.status}</td></tr></tbody></table></>}
      <h4>Reviu independen pengawas</h4>
      {r.review ? <p><b>{r.review.verdict}</b> — {r.review.note} <span className="small muted">({r.review.byName}, {tglJam(r.review.at)})</span></p> : <p className="muted">Belum direviu.</p>}
      {can(role, ['pengawas']) && r.updatedBy !== user.uid && (
        <div className="row gap-s"><input className="grow" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Catatan reviu" />
          <Btn disabled={busy || !note} onClick={() => run(() => rpc('risks.review', { id: r.id, verdict: 'sesuai', note }), 'Reviu dicatat')}>Sesuai</Btn>
          <Btn kind="danger" disabled={busy || !note} onClick={() => run(() => rpc('risks.review', { id: r.id, verdict: 'perlu_perbaikan', note }), 'Reviu dicatat')}>Perlu perbaikan</Btn></div>)}
      <h4>Jejak perubahan (versi {r.version})</h4>
      <ul className="list small">{versions.data.map((v) => <li key={v.id}>{tglJam(v.versionedAt)} — versi {v.version}: residual {v.residual?.score ?? '-'} oleh {v.updatedByName} {v.changeNote && `· ${v.changeNote}`}</li>)}</ul>
      {can(role, ['ketua_pengurus', 'pengurus_usaha', 'manajer_unit', 'bendahara']) && <Btn onClick={onEdit}>Ubah baris ini</Btn>}
    </div>
  );
}

const emptyControl = { description: '', type: 'preventif', effectiveness: 1, evidence: 'A', evidenceReason: '', testMethod: 'memeriksa dokumen acak', sampleSize: 20, samplePassPct: '' };

function RiskForm({ init, onDone }) {
  const [f, setF] = useState({
    code: '', polarity: 'ancaman', objectiveNo: '', objective: '', event: '', cause: '', consequence: '', impactArea: 'keuangan', category: 'keuangan', process: 'penagihan', ownerRole: 'manajer_unit', ownerName: '',
    inherent: { likelihood: 3, impact: 3 }, controls: [], treatment: { option: 'mengurangi_kemungkinan', plan: '', owner: '', deadline: '', cost: 0, expectedResidual: '', secondaryRisk: '', progress: 0, status: 'direncanakan' },
    priorityOverride: '', priorityReason: '', changeNote: '', ...init,
  });
  const [run, busy] = useAction();
  const s = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const preview = useMemo(() => (f.polarity === 'ancaman' ? residualFrom({ likelihood: Number(f.inherent.likelihood), impact: Number(f.inherent.impact) }, f.controls.map((c) => ({ ...c, effectiveness: Number(c.effectiveness) })), f.impactArea) : { inherent: assess({ ...f.inherent, impactArea: f.impactArea }), residual: null, warnings: [] }), [f]);
  const setCtl = (i, patch) => setF({ ...f, controls: f.controls.map((c, j) => (j === i ? { ...c, ...patch } : c)) });
  const submit = async (e) => {
    e.preventDefault();
    const payload = { ...f, inherent: { likelihood: Number(f.inherent.likelihood), impact: Number(f.inherent.impact) }, controls: f.controls.map((c) => ({ ...c, effectiveness: Number(c.effectiveness), sampleSize: Number(c.sampleSize || 0), samplePassPct: c.samplePassPct === '' ? null : Number(c.samplePassPct) })), priorityOverride: f.priorityOverride === '' || f.priorityOverride == null ? null : Number(f.priorityOverride), treatment: f.treatment?.plan ? { ...f.treatment, progress: Number(f.treatment.progress || 0), cost: Number(f.treatment.cost || 0) } : null };
    delete payload.residual; delete payload.priority; delete payload.warnings; delete payload.review; delete payload.evaluation;
    if (await run(() => rpc('risks.upsert', payload), 'Register diperbarui; skor dihitung ulang di server')) onDone();
  };
  return (
    <form className="form" onSubmit={submit}>
      <div className="grid three">
        <Field label="Kode"><input value={f.code} onChange={s('code')} required placeholder="mis. P1" /></Field>
        <Field label="Jenis"><select value={f.polarity} onChange={s('polarity')}><option value="ancaman">Ancaman (negatif)</option><option value="peluang">Peluang (positif)</option></select></Field>
        <Field label="No. sasaran"><input value={f.objectiveNo} onChange={s('objectiveNo')} /></Field>
      </div>
      <Field label="Sasaran yang terancam"><input value={f.objective} onChange={s('objective')} placeholder="mis. Penjualan tumbuh dengan piutang dalam plafon" /></Field>
      <div className="grid three">
        <Field label="Kejadian risiko (peristiwa, bukan akibat)" hint="Uji tiga bagian: penyebab–peristiwa–dampak"><textarea rows="2" value={f.event} onChange={s('event')} required /></Field>
        <Field label="Penyebab"><textarea rows="2" value={f.cause} onChange={s('cause')} required /></Field>
        <Field label="Dampak"><textarea rows="2" value={f.consequence} onChange={s('consequence')} required /></Field>
      </div>
      <div className="grid three">
        <Field label="Area dampak terberat"><select value={f.impactArea} onChange={s('impactArea')}>{IMPACT_AREAS.map((a) => <option key={a.id} value={a.id}>{a.order}. {a.name}</option>)}</select></Field>
        <Field label="Kategori"><select value={f.category} onChange={s('category')}>{RISK_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Pemilik risiko"><select value={f.ownerRole} onChange={s('ownerRole')}>{['manajer_unit', 'pengurus_usaha', 'bendahara', 'ketua_pengurus'].map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select></Field>
      </div>
      <div className="grid two">
        <Field label="Kemungkinan inheren"><select value={f.inherent.likelihood} onChange={(e) => setF({ ...f, inherent: { ...f.inherent, likelihood: e.target.value } })}>{LIKELIHOOD_LEVELS.map((l) => <option key={l.level} value={l.level}>{l.level} {l.name} — {l.frequency}</option>)}</select></Field>
        <Field label="Dampak inheren"><select value={f.inherent.impact} onChange={(e) => setF({ ...f, inherent: { ...f.inherent, impact: e.target.value } })}>{IMPACT_LEVEL_NAMES.map((n, i) => <option key={n} value={i + 1}>{i + 1} {n} — {IMPACT_AREAS.find((a) => a.id === f.impactArea)?.levels[i]}</option>)}</select></Field>
      </div>
      {f.polarity === 'ancaman' && <>
        <h4>Pengendalian yang ada & hasil uji</h4>
        {f.controls.map((c, i) => (
          <div key={i} className="ctl">
            <div className="grid three">
              <Field label="Uraian"><input value={c.description} onChange={(e) => setCtl(i, { description: e.target.value })} required /></Field>
              <Field label="Jenis"><select value={c.type} onChange={(e) => setCtl(i, { type: e.target.value })}>{Object.entries(CONTROL_TYPES).map(([k, v]) => <option key={k} value={k}>{v.name}</option>)}</select></Field>
              <Field label="Teknik uji"><select value={c.testMethod} onChange={(e) => setCtl(i, { testMethod: e.target.value })}><option>bertanya</option><option>mengamati</option><option>memeriksa dokumen acak</option><option>menjalankan ulang</option></select></Field>
              <Field label="Jumlah sampel"><input type="number" value={c.sampleSize} onChange={(e) => setCtl(i, { sampleSize: e.target.value })} /></Field>
              <Field label="% sampel berjejak" hint="Mengisi otomatis tingkat efektivitas"><input type="number" min="0" max="100" value={c.samplePassPct ?? ''} onChange={(e) => setCtl(i, { samplePassPct: e.target.value, effectiveness: e.target.value === '' ? c.effectiveness : effectivenessFromSample(Number(e.target.value)) })} /></Field>
              <Field label="Efektivitas (Tabel VIII.7)"><select value={c.effectiveness} onChange={(e) => setCtl(i, { effectiveness: e.target.value })}>{EFFECTIVENESS.map((x) => <option key={x.level} value={x.level}>{x.level} {x.name} (−{x.reduction})</option>)}</select></Field>
              <Field label="Status bukti (Tabel VIII.9)"><select value={c.evidence} onChange={(e) => setCtl(i, { evidence: e.target.value })}>{Object.entries(EVIDENCE).map(([k, v]) => <option key={k} value={k}>{k} {v.name}</option>)}</select></Field>
              {c.evidence === 'I' && <Field label="Alasan tertulis interpretasi"><input value={c.evidenceReason} onChange={(e) => setCtl(i, { evidenceReason: e.target.value })} /></Field>}
              <Btn kind="ghost sm" type="button" onClick={() => setF({ ...f, controls: f.controls.filter((_, j) => j !== i) })}>Hapus</Btn>
            </div>
          </div>))}
        <Btn kind="ghost sm" type="button" onClick={() => setF({ ...f, controls: [...f.controls, { ...emptyControl }] })}>+ pengendalian</Btn>
      </>}
      <div className="alert info">
        <b>Pratinjau:</b> inheren {preview.inherent.score} <LevelBadge level={preview.inherent.level} />
        {preview.residual && <> → residual {preview.residual.likelihood}×{preview.residual.impact} = {preview.residual.score} <LevelBadge level={preview.residual.level} />{preview.residual.safeguardApplied && ' (aturan pengaman)'} · {preview.residual.acceptance.action}</>}
        {preview.warnings.length > 0 && <ul className="small">{preview.warnings.map((w) => <li key={w}>{w}</li>)}</ul>}
      </div>
      <h4>Rencana perlakuan {preview.residual?.mustTreat && <span className="danger">(wajib)</span>}</h4>
      <div className="grid three">
        <Field label="Opsi"><select value={f.treatment?.option} onChange={(e) => setF({ ...f, treatment: { ...f.treatment, option: e.target.value } })}>{TREATMENT_OPTIONS.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
        <Field label="Penanggung jawab"><input value={f.treatment?.owner || ''} onChange={(e) => setF({ ...f, treatment: { ...f.treatment, owner: e.target.value } })} /></Field>
        <Field label="Tenggat"><input type="date" value={f.treatment?.deadline || ''} onChange={(e) => setF({ ...f, treatment: { ...f.treatment, deadline: e.target.value } })} /></Field>
      </div>
      <Field label="Rencana (tindakan yang dapat diperiksa)"><textarea rows="2" value={f.treatment?.plan || ''} onChange={(e) => setF({ ...f, treatment: { ...f.treatment, plan: e.target.value } })} /></Field>
      <div className="grid three">
        <Field label="Biaya (Rp)"><input type="number" value={f.treatment?.cost || 0} onChange={(e) => setF({ ...f, treatment: { ...f.treatment, cost: e.target.value } })} /></Field>
        <Field label="Residual harapan"><input value={f.treatment?.expectedResidual || ''} onChange={(e) => setF({ ...f, treatment: { ...f.treatment, expectedResidual: e.target.value } })} placeholder="mis. 2×3=6 (rendah)" /></Field>
        <Field label="Progres %"><input type="number" min="0" max="100" value={f.treatment?.progress || 0} onChange={(e) => setF({ ...f, treatment: { ...f.treatment, progress: e.target.value } })} /></Field>
      </div>
      <Field label="Risiko sekunder dari perlakuan"><input value={f.treatment?.secondaryRisk || ''} onChange={(e) => setF({ ...f, treatment: { ...f.treatment, secondaryRisk: e.target.value } })} /></Field>
      <div className="grid three">
        <Field label="Urutan prioritas (pertimbangan pengurus, opsional)"><input type="number" value={f.priorityOverride ?? ''} onChange={s('priorityOverride')} /></Field>
        <Field label="Alasan tertulis"><input value={f.priorityReason} onChange={s('priorityReason')} /></Field>
        {init.id && <Field label="Catatan perubahan"><input value={f.changeNote} onChange={s('changeNote')} /></Field>}
      </div>
      <Btn kind="primary" disabled={busy}>Simpan ke register</Btn>
    </form>
  );
}
