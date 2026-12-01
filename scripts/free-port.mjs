/**
 * Membebaskan port sebelum `next dev` supaya Next tidak pernah pindah ke port
 * lain. Dipanggil dari script `predev` di package.json.
 *
 * Pengaman:
 * - Hanya mematikan proses `node.exe`. Kalau port dipakai aplikasi lain, skrip
 *   hanya memberi peringatan supaya aplikasi itu tidak ikut mati.
 * - Selalu exit 0 saat port sudah bersih atau netstat gagal, sehingga predev
 *   tidak pernah memblokir `npm run dev`.
 * - No-op di luar Windows, karena `taskkill` tidak tersedia di sana.
 */
import { execFileSync } from 'node:child_process';

const port = process.argv[2] ?? '3000';
const log = (message) => console.log(`[predev] ${message}`);

if (process.platform !== 'win32') {
  log(`lewati pemeriksaan port ${port} (hanya Windows).`);
  process.exit(0);
}

let netstat;

try {
  netstat = execFileSync('netstat', ['-ano'], { encoding: 'utf8' });
} catch {
  log('netstat gagal dijalankan, port tidak diperiksa.');
  process.exit(0);
}

// Baris listener contoh:
//   TCP    0.0.0.0:3000    0.0.0.0:0    LISTENING    11520
const columnsOf = (line) => line.split(' ').filter(Boolean);
const listensOnPort = (line) => {
  if (!line.includes('LISTENING')) return false;
  const columns = columnsOf(line);
  // Kolom 2 = alamat lokal, mis. 0.0.0.0:3000 atau [::]:3000
  return Boolean(columns[1]) && columns[1].endsWith(':' + port);
};

const pids = [
  ...new Set(
    netstat
      .split('\n')
      .map((line) => line.replace('\r', ''))
      .filter(listensOnPort)
      .map((line) => columnsOf(line).pop())
      .filter((pid) => pid && pid !== '0')
  ),
];

if (pids.length === 0) {
  log(`port ${port} sudah bersih.`);
  process.exit(0);
}

for (const pid of pids) {
  let image = '';

  try {
    const out = execFileSync(
      'tasklist',
      ['/FI', `PID eq ${pid}`, '/FO', 'CSV', '/NH'],
      { encoding: 'utf8' }
    );

    image = out.split(',')[0].split('"').join('').trim();
  } catch {
    // Nama proses tidak terbaca: perlakukan sebagai bukan node.exe (aman).
  }

  if (image.toLowerCase() !== 'node.exe') {
    log(
      `port ${port} dipakai ${image || 'proses tak dikenal'} (PID ${pid}), TIDAK dimatikan. Hentikan manual dulu.`
    );
    continue;
  }

  try {
    execFileSync('taskkill', ['/F', '/PID', pid], { stdio: 'inherit' });
    log(`port ${port} dibebaskan dari node.exe PID ${pid}.`);
  } catch {
    log(`gagal mematikan PID ${pid}; Next mungkin tetap memakai port ${port}.`);
  }
}
