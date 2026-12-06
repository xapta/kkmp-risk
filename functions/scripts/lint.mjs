// Pemeriksaan sintaks ringan untuk seluruh modul (tanpa dependensi tambahan).
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? (f === 'node_modules' ? [] : walk(p)) : p.endsWith('.js') ? [p] : []; });
let bad = 0;
for (const f of [...walk('src'), 'index.js']) {
  const r = spawnSync(process.execPath, ['--check', f], { encoding: 'utf8' });
  if (r.status !== 0) { bad++; console.error(r.stderr); }
}
// Muat seluruh modul agar galat saat pemuatan (mis. impor yang hilang) ikut tertangkap
if (!bad) {
  try {
    const m = await import(new URL('../index.js', import.meta.url));
    if (Object.keys(m).length < 5) throw new Error('Ekspor fungsi terlalu sedikit');
  } catch (e) { bad++; console.error('Gagal memuat index.js:', e.message); }
}
console.log(bad ? `${bad} berkas gagal` : 'Lint OK'); process.exit(bad ? 1 : 0);
