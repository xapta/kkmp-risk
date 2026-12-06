import {
  Chart as ChartJS, CategoryScale, LinearScale, PointElement, LineElement, BarElement, Tooltip, Legend, Filler,
} from 'chart.js';
import { Line, Bar } from 'react-chartjs-2';
import { ZONE, LEVEL, SERIES, juta, pct, times } from '../lib/format.js';
import { matrix } from '@domain';

ChartJS.register(CategoryScale, LinearScale, PointElement, LineElement, BarElement, Tooltip, Legend, Filler);
ChartJS.defaults.font.family = 'Inter, system-ui, sans-serif';
ChartJS.defaults.color = '#666666';
ChartJS.defaults.plugins.tooltip.mode = 'index';
ChartJS.defaults.plugins.tooltip.intersect = false;

const grid = { color: '#e7e7e7', drawTicks: false };

/** Pita zona di belakang garis: hijau/kuning/merah sesuai ambang (plugin lokal). */
const bandsPlugin = {
  id: 'zoneBands',
  beforeDraw(chart, _a, opts) {
    if (!opts?.bands) return;
    const { ctx, chartArea: { left, right, top, bottom }, scales: { y } } = chart;
    ctx.save();
    for (const b of opts.bands) {
      const y1 = Math.max(top, Math.min(bottom, y.getPixelForValue(b.to)));
      const y2 = Math.max(top, Math.min(bottom, y.getPixelForValue(b.from)));
      ctx.fillStyle = b.color; ctx.globalAlpha = 0.09;
      ctx.fillRect(left, y1, right - left, y2 - y1);
    }
    ctx.restore();
  },
};

/**
 * Satu indikator batas per grafik (small multiples, satu sumbu) — mengikuti Gambar VI.2.
 */
export function LimitTrend({ rows, indicator, limits }) {
  const cfg = {
    outstanding: { label: 'Piutang beredar', get: (r) => r.outstanding / 1e6, fmt: (v) => juta(v * 1e6), bands: [{ from: 0, to: limits.appetite / 1e6, color: ZONE.H.color }, { from: limits.appetite / 1e6, to: limits.tolerance / 1e6, color: ZONE.K.color }, { from: limits.tolerance / 1e6, to: 1e6, color: ZONE.M.color }] },
    overdueRatio: { label: 'Lewat jatuh tempo > 14 hari', get: (r) => r.overdueRatio * 100, fmt: (v) => pct(v / 100), bands: [{ from: 0, to: limits.overdueGreenBelow * 100, color: ZONE.H.color }, { from: limits.overdueGreenBelow * 100, to: limits.overdueRedAbove * 100, color: ZONE.K.color }, { from: limits.overdueRedAbove * 100, to: 1000, color: ZONE.M.color }] },
    cashCoverage: { label: 'Rasio cakupan kas', get: (r) => r.cashCoverage, fmt: times, bands: [{ from: limits.cashGreenAtLeast, to: 100, color: ZONE.H.color }, { from: limits.cashRedBelow, to: limits.cashGreenAtLeast, color: ZONE.K.color }, { from: -1, to: limits.cashRedBelow, color: ZONE.M.color }] },
  }[indicator];
  const data = {
    labels: rows.map((r) => r.weekId),
    datasets: [{
      label: cfg.label, data: rows.map(cfg.get), borderColor: SERIES[0], backgroundColor: SERIES[0], borderWidth: 2, tension: 0.25,
      pointRadius: 4, pointHoverRadius: 6,
      pointBackgroundColor: rows.map((r) => ZONE[r.effectiveZones?.[indicator]?.effective || r.zones?.[indicator]]?.color || SERIES[0]),
      pointBorderColor: '#fff', pointBorderWidth: 2,
    }],
  };
  return (
    <div className="chart-box" style={{ height: 180 }}>
      <Line data={data} plugins={[bandsPlugin]} options={{
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, zoneBands: { bands: cfg.bands }, tooltip: { callbacks: { label: (c) => `${cfg.label}: ${cfg.fmt(c.parsed.y)}` } } },
        scales: { x: { grid: { display: false } }, y: { grid, ticks: { callback: (v) => cfg.fmt(v), maxTicksLimit: 5 } } },
      }} />
    </div>
  );
}

const BUCKET_LABELS = { current: 'Belum jatuh tempo', d1_14: 'Lewat 1–14 hr', d15_30: 'Lewat 15–30 hr', d31_60: 'Lewat 31–60 hr', d60p: 'Lewat > 60 hr' };
/** Umur piutang — batang tunggal per kelompok (sequential biru → makin gelap makin lama). */
export function AgingBars({ buckets }) {
  const keys = Object.keys(BUCKET_LABELS);
  const seq = ['#9dc8f7', '#519ced', '#257de0', '#1757ac', '#0e3d7e'];
  return (
    <div className="chart-box" style={{ height: 220 }}>
      <Bar data={{ labels: keys.map((k) => BUCKET_LABELS[k]), datasets: [{ label: 'Piutang', data: keys.map((k) => (buckets?.[k] || 0) / 1e6), backgroundColor: seq, borderRadius: 4, borderSkipped: 'start', maxBarThickness: 48 }] }}
        options={{ maintainAspectRatio: false, plugins: { legend: { display: false }, tooltip: { callbacks: { label: (c) => juta(c.parsed.y * 1e6) } } }, scales: { x: { grid: { display: false } }, y: { grid, ticks: { callback: (v) => `${v} jt` } } } }} />
    </div>
  );
}

/** Eksposur per warung vs batas konsentrasi (batang horizontal; batas sebagai garis tipis). */
export function ExposureBars({ rows }) {
  return (
    <div className="chart-box" style={{ height: Math.max(200, rows.length * 28 + 40) }}>
      <Bar data={{
        labels: rows.map((r) => r.name),
        datasets: [
          { label: 'Eksposur', data: rows.map((r) => r.exposure / 1e6), backgroundColor: rows.map((r) => (r.exposure > r.limit ? ZONE.M.color : SERIES[0])), borderRadius: 4, borderSkipped: 'start', barThickness: 14 },
          { label: 'Batas konsentrasi', data: rows.map((r) => r.limit / 1e6), backgroundColor: '#bdbdbd', borderRadius: 4, borderSkipped: 'start', barThickness: 4 },
        ],
      }} options={{ indexAxis: 'y', maintainAspectRatio: false, plugins: { legend: { position: 'top', align: 'start', labels: { boxWidth: 10 } }, tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${juta(c.parsed.x * 1e6)}` } } }, scales: { x: { grid, ticks: { callback: (v) => `${v} jt` } }, y: { grid: { display: false } } } }} />
    </div>
  );
}

/** Distribusi debitur per band probabilitas gagal bayar. */
export function BandBars({ bands }) {
  const order = [['rendah', 'Rendah', LEVEL.Rendah.color], ['sedang', 'Sedang', '#f18a59'], ['tinggi', 'Tinggi', LEVEL.Tinggi.color], ['sangat_tinggi', 'Sangat tinggi', '#8f1d1e']];
  return (
    <div className="chart-box" style={{ height: 180 }}>
      <Bar data={{ labels: order.map((o) => o[1]), datasets: [{ label: 'Debitur', data: order.map((o) => bands?.[o[0]] || 0), backgroundColor: order.map((o) => o[2]), borderRadius: 4, borderSkipped: 'start', maxBarThickness: 48 }] }}
        options={{ maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { grid: { display: false } }, y: { grid, ticks: { precision: 0 } } } }} />
    </div>
  );
}

/** Peta risiko K × D (Tabel VII.13 / VIII.14) dengan kode inheren & residual (′). */
export function RiskHeatmap({ risks, onPick }) {
  const cells = matrix();
  const place = {};
  for (const r of risks) {
    if (r.inherent) (place[`${r.inherent.likelihood}-${r.inherent.impact}`] ||= []).push({ code: r.code, id: r.id, kind: 'i' });
    if (r.residual) (place[`${r.residual.likelihood}-${r.residual.impact}`] ||= []).push({ code: `${r.code}′`, id: r.id, kind: 'r' });
  }
  return (
    <div className="heatmap">
      <div className="hm-ylabel">Kemungkinan ↑</div>
      <div className="hm-grid">
        {cells.map((row) => row.map((c) => {
          const s = LEVEL[c.level];
          return (
            <div key={`${c.k}-${c.d}`} className="hm-cell" style={{ background: s.bg, borderColor: s.color }} title={`K${c.k} × D${c.d} = ${c.score} (${c.level})${c.safeguardCell ? ' — aturan pengaman bila area aset/kepatuhan/keselamatan' : ''}`}>
              <span className="hm-score">{c.score}{c.safeguardCell ? '†' : ''}</span>
              <div className="hm-tags">{(place[`${c.k}-${c.d}`] || []).map((t) => <button key={t.code} className={`hm-tag ${t.kind}`} onClick={() => onPick?.(t.id)}>{t.code}</button>)}</div>
            </div>
          );
        }))}
      </div>
      <div className="hm-xlabel">Dampak →</div>
      <p className="small muted">Kode tanpa tanda = inheren; kode bertanda ′ = residual. † = aturan pengaman (dampak 5 pada area aset & dana publik, kepatuhan, keselamatan → minimal Sedang).</p>
    </div>
  );
}
