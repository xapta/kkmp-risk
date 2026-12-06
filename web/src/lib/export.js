/**
 * Ekspor data untuk audit & kepatuhan: CSV, XLSX, PDF, JSON.
 * Setiap ekspor dicatat di log audit (siapa, dataset apa, berapa baris) dan diberi
 * metadata: waktu, pengekspor, dan hash SHA-256 isi agar keutuhan berkas dapat diverifikasi.
 */
import { rpc } from './firebase.js';

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const cell = (row, col) => {
  const v = typeof col.value === 'function' ? col.value(row) : row[col.key];
  return v == null ? '' : v;
};

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function download(blob, name) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function toCSV(rows, columns) {
  const esc = (v) => { const s = String(v); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return [columns.map((c) => esc(c.label)).join(','), ...rows.map((r) => columns.map((c) => esc(cell(r, c))).join(','))].join('\r\n');
}

/**
 * @param {object[]} rows
 * @param {{key?:string,label:string,value?:(r)=>any}[]} columns
 * @param {{format:'csv'|'xlsx'|'pdf'|'json', title:string, dataset:string, exporter?:string, summary?:string[]}} o
 */
export async function exportData(rows, columns, o) {
  const name = `${o.dataset}_${stamp()}`;
  const meta = { judul: o.title, dataset: o.dataset, diekspor: new Date().toISOString(), oleh: o.exporter || '-', jumlahBaris: rows.length };
  const plain = rows.map((r) => Object.fromEntries(columns.map((c) => [c.label, cell(r, c)])));
  const hash = await sha256(JSON.stringify(plain));
  if (o.format === 'csv') {
    download(new Blob(['﻿' + toCSV(rows, columns) + `\r\n\r\n# ${o.title}; diekspor ${meta.diekspor} oleh ${meta.oleh}; SHA-256 ${hash}`], { type: 'text/csv;charset=utf-8' }), `${name}.csv`);
  } else if (o.format === 'json') {
    download(new Blob([JSON.stringify({ meta: { ...meta, sha256: hash }, data: plain }, null, 2)], { type: 'application/json' }), `${name}.json`);
  } else if (o.format === 'xlsx') {
    const { default: ExcelJS } = await import('exceljs');
    const wb = new ExcelJS.Workbook();
    wb.creator = 'KKMP Risiko Piutang'; wb.created = new Date();
    const ws = wb.addWorksheet('Data');
    ws.columns = columns.map((c) => ({ header: c.label, key: c.label, width: Math.min(45, Math.max(12, c.label.length + 4)) }));
    plain.forEach((r) => ws.addRow(r));
    ws.getRow(1).font = { bold: true }; ws.views = [{ state: 'frozen', ySplit: 1 }];
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: columns.length } };
    const m = wb.addWorksheet('Metadata');
    Object.entries({ ...meta, sha256: hash }).forEach(([k, v]) => m.addRow([k, v]));
    (o.summary || []).forEach((s) => m.addRow(['ringkasan', s]));
    download(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `${name}.xlsx`);
  } else if (o.format === 'pdf') {
    const { jsPDF } = await import('jspdf');
    const { default: autoTable } = await import('jspdf-autotable');
    const pdf = new jsPDF({ orientation: columns.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
    pdf.setFontSize(14); pdf.text(o.title, 40, 40);
    pdf.setFontSize(8); pdf.text(`KKMP — diekspor ${new Date().toLocaleString('id-ID')} oleh ${meta.oleh} · ${rows.length} baris`, 40, 56);
    let y = 72;
    for (const s of o.summary || []) { const lines = pdf.splitTextToSize(`• ${s}`, pdf.internal.pageSize.getWidth() - 80); pdf.text(lines, 40, y); y += lines.length * 10 + 2; }
    autoTable(pdf, { startY: y + 6, head: [columns.map((c) => c.label)], body: rows.map((r) => columns.map((c) => String(cell(r, c)))), styles: { fontSize: 7 }, headStyles: { fillColor: [185, 28, 28] } });
    const pages = pdf.internal.getNumberOfPages();
    for (let i = 1; i <= pages; i++) { pdf.setPage(i); pdf.setFontSize(6); pdf.text(`SHA-256 data: ${hash} · hal ${i}/${pages}`, 40, pdf.internal.pageSize.getHeight() - 20); }
    pdf.save(`${name}.pdf`);
  }
  await rpc('audit.log', { action: `export.${o.format}`, dataset: o.dataset, rows: rows.length }).catch(() => {});
  return hash;
}
