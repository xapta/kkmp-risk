import { useMemo, useState, createContext, useContext, useCallback } from 'react';
import { ZONE, LEVEL, BAND } from '../lib/format.js';
import { exportData } from '../lib/export.js';
import { useAuth } from '../lib/auth.jsx';

export const Card = ({ title, actions, children, className = '', subtitle }) => (
  <section className={`card ${className}`}>
    {(title || actions) && (
      <header className="card-h">
        <div><h3>{title}</h3>{subtitle && <p className="muted small">{subtitle}</p>}</div>
        {actions && <div className="row gap">{actions}</div>}
      </header>
    )}
    {children}
  </section>
);

export const ZoneBadge = ({ z, title, small }) => {
  const s = ZONE[z];
  if (!s) return <span className="badge">–</span>;
  return <span className={`badge ${small ? 'sm' : ''}`} title={title} style={{ background: s.bg, color: s.ink, borderColor: s.color }}><span aria-hidden>{s.icon}</span> {s.label}</span>;
};
export const LevelBadge = ({ level, note }) => {
  const s = LEVEL[level];
  if (!s) return <span className="badge">{level || '–'}</span>;
  return <span className="badge" style={{ background: s.bg, color: s.ink, borderColor: s.color }}>{level}{note ? ` ${note}` : ''}</span>;
};
export const BandBadge = ({ band, pd }) => {
  const s = BAND[band];
  if (!s) return <span className="badge muted">belum dinilai</span>;
  return <span className="badge" style={{ background: s.bg, color: s.ink, borderColor: s.color }}>{s.label}{pd != null ? ` · ${(pd * 100).toFixed(0)}%` : ''}</span>;
};

export const Kpi = ({ label, value, sub, zone, hint }) => (
  <div className="kpi" title={hint}>
    <div className="kpi-l">{label}</div>
    <div className="kpi-v">{value}</div>
    <div className="row gap-s center">{zone && <ZoneBadge z={zone} small />}{sub && <span className="muted small">{sub}</span>}</div>
  </div>
);

export const Btn = ({ kind = 'default', children, ...p }) => <button className={`btn ${kind}`} {...p}>{children}</button>;

export function Modal({ title, onClose, children, wide }) {
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-label={title}>
        <header className="card-h"><h3>{title}</h3><button className="btn ghost" onClick={onClose} aria-label="Tutup">✕</button></header>
        <div className="modal-b">{children}</div>
      </div>
    </div>
  );
}

export const Field = ({ label, hint, children }) => (
  <label className="field"><span>{label}</span>{children}{hint && <small className="muted">{hint}</small>}</label>
);

export const Empty = ({ children }) => <div className="empty">{children || 'Belum ada data.'}</div>;
export const Loading = () => <div className="empty">Memuat…</div>;
export const ErrorBox = ({ error }) => (error ? <div className="alert critical">{String(error.message || error)}</div> : null);

/* ------------------------------ Toast ------------------------------ */
const ToastCtx = createContext(() => {});
export const useToast = () => useContext(ToastCtx);
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const push = useCallback((text, kind = 'ok') => {
    const id = Math.random();
    setItems((x) => [...x, { id, text, kind }]);
    setTimeout(() => setItems((x) => x.filter((i) => i.id !== id)), 5000);
  }, []);
  return (
    <ToastCtx.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">{items.map((t) => <div key={t.id} className={`toast ${t.kind}`}>{t.text}</div>)}</div>
    </ToastCtx.Provider>
  );
}

/** Jalankan aksi async dengan status & toast. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async (fn, okMsg) => {
    setBusy(true);
    try { const r = await fn(); const m = typeof okMsg === 'function' ? okMsg(r) : okMsg; if (m) toast(m); return r; } catch (e) { toast(e.message, 'err'); return undefined; } finally { setBusy(false); }
  };
  return [run, busy];
}

/* ------------------------------ Tabel data ------------------------------ */
export function ExportMenu({ rows, columns, title, dataset, summary }) {
  const { user } = useAuth();
  const [run, busy] = useAction();
  const go = (format) => run(() => exportData(rows, columns, { format, title, dataset, exporter: user?.email, summary }), `Ekspor ${format.toUpperCase()} selesai & tercatat di log audit`);
  return (
    <div className="row gap-s export">
      {['csv', 'xlsx', 'pdf', 'json'].map((f) => <Btn key={f} kind="ghost sm" disabled={busy || !rows.length} onClick={() => go(f)}>{f.toUpperCase()}</Btn>)}
    </div>
  );
}

/**
 * @param {{columns:{key?:string,label:string,value?:Function,render?:Function,align?:string,sort?:Function}[], rows:object[]}} p
 */
export function DataTable({ columns, rows, title, dataset, onRow, search = true, pageSize = 25, summary, empty }) {
  const [q, setQ] = useState('');
  const [sort, setSort] = useState(null);
  const [page, setPage] = useState(0);
  const val = (r, c) => (c.value ? c.value(r) : r[c.key]);
  const filtered = useMemo(() => {
    let x = rows;
    if (q) { const s = q.toLowerCase(); x = x.filter((r) => columns.some((c) => String(val(r, c) ?? '').toLowerCase().includes(s))); }
    if (sort) {
      const c = columns[sort.i];
      x = [...x].sort((a, b) => { const va = val(a, c); const vb = val(b, c); const r = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va ?? '').localeCompare(String(vb ?? ''), 'id'); return sort.dir * r; });
    }
    return x;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, q, sort]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const view = filtered.slice(page * pageSize, page * pageSize + pageSize);
  return (
    <div className="table-wrap">
      <div className="row between gap toolbar">
        {search ? <input className="search" placeholder="Cari…" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} /> : <span />}
        {dataset && <ExportMenu rows={filtered} columns={columns.filter((c) => !c.noExport)} title={title || dataset} dataset={dataset} summary={summary} />}
      </div>
      <div className="scroll-x">
        <table>
          <thead><tr>{columns.map((c, i) => (
            <th key={i} className={c.align === 'right' ? 'r' : ''} onClick={() => setSort((s) => ({ i, dir: s?.i === i ? -s.dir : 1 }))}>
              {c.label}{sort?.i === i ? (sort.dir > 0 ? ' ▲' : ' ▼') : ''}
            </th>))}</tr></thead>
          <tbody>
            {view.map((r) => (
              <tr key={r.id || JSON.stringify(r)} onClick={onRow ? () => onRow(r) : undefined} className={onRow ? 'click' : ''}>
                {columns.map((c, i) => <td key={i} className={c.align === 'right' ? 'r num' : ''}>{c.render ? c.render(r) : String(val(r, c) ?? '')}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {!view.length && <Empty>{empty}</Empty>}
      </div>
      {pages > 1 && (
        <div className="row gap-s center pager">
          <Btn kind="ghost sm" disabled={!page} onClick={() => setPage(page - 1)}>‹</Btn>
          <span className="small muted">Hal {page + 1} / {pages} · {filtered.length} baris</span>
          <Btn kind="ghost sm" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>›</Btn>
        </div>
      )}
    </div>
  );
}

export const Tabs = ({ tabs, value, onChange }) => (
  <div className="tabs" role="tablist">{tabs.map((t) => <button key={t.id} role="tab" aria-selected={value === t.id} className={value === t.id ? 'on' : ''} onClick={() => onChange(t.id)}>{t.label}</button>)}</div>
);
