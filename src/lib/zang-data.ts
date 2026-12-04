export interface MusicTrack {
  id: string;
  index: number;
  title: string;
  fileName: string;
  src: string;
  subtitle: string;
}

export interface PterodactylPackage {
  id: number;
  name: string;
  specLabel: string;
  ramMb: number;
  cpuPct: number;
  diskMb: number;
  priceIdr: number;
  isUnlimited: boolean;
  summary: string;
}

export interface SewaBotPackage {
  id: number;
  hari: number;
  label: string;
  priceIdr: number;
  summary: string;
}

export interface MlbbMabarEntry {
  id: string;
  nickname: string;
  userId: string;
  primaryRole: string;
  backupRole: string;
  rank: string;
  schedule: string;
  whatsapp: string;
  notes?: string;
  createdAt: number;
}

export const ZANG_BOT_INFO = {
  brand: 'ZANG X バンズ',
  version: 'v0.6',
  author: 'VANSS X バンズ',
  stack: 'Node.js ESM + @whiskeysockets/baileys',
  connectionMode: 'Pairing Code (tanpa QR)',
  prefixRule: 'Perintah tanpa awalan titik (.)',
  architecture: 'Bot Utama & Multi-Jadibot',
  ownerWhatsapp: '6287752910121',
  verificationTargetEmail: 'cansschat78@gmail.com',
  scriptFileUrl: '/api/download/zang.js',
  scriptHighlights: [
    'Koneksi Pairing Code langsung ke nomor HP tanpa scan QR',
    'Tanpa awalan titik (.): cukup ketik menu, play, buypanel, sewabot',
    'Mendukung Bot Utama dan multi-sesi Jadibot terpisah per socket',
    'Terhubung Pterodactyl Application API (user + server otomatis)',
    'Integrasi Pay VANSS / QRIS + Web API Bridge + Auto-Clip & Play Musik bebas cookies.txt',
  ],
} as const;

export const ZAHRA_PLAYLIST: MusicTrack[] = [
  {
    id: 'zang1',
    index: 0,
    title: 'Zang Theme I — Glass Horizon',
    fileName: 'zang1.mp3',
    src: '/ZAHRA/zang1.mp3',
    subtitle: 'Track 01 · /ZAHRA/zang1.mp3',
  },
  {
    id: 'zang2',
    index: 1,
    title: 'Zang Theme II — Quiet Sapphire',
    fileName: 'zang2.mp3',
    src: '/ZAHRA/zang2.mp3',
    subtitle: 'Track 02 · /ZAHRA/zang2.mp3',
  },
  {
    id: 'zang3',
    index: 2,
    title: 'Zang Theme III — Nocturne Pulse',
    fileName: 'zang3.mp3',
    src: '/ZAHRA/zang3.mp3',
    subtitle: 'Track 03 · /ZAHRA/zang3.mp3',
  },
  {
    id: 'zang4',
    index: 3,
    title: 'Zang Theme IV — Deep Frost',
    fileName: 'zang4.mp3',
    src: '/ZAHRA/zang4.mp3',
    subtitle: 'Track 04 · /ZAHRA/zang4.mp3',
  },
  {
    id: 'zang5',
    index: 4,
    title: 'Zang Theme V — Midnight Loop',
    fileName: 'zang5.mp3',
    src: '/ZAHRA/zang5.mp3',
    subtitle: 'Track 05 · /ZAHRA/zang5.mp3',
  },
];

// Data paket asli dari BUY_PANEL_LIST di zang.js
export const PTERODACTYL_PACKAGES: PterodactylPackage[] = [
  {
    id: 1,
    name: 'Panel 1GB',
    specLabel: 'RAM 1GB · CPU 60% · Disk 2GB',
    ramMb: 1024,
    cpuPct: 60,
    diskMb: 2048,
    priceIdr: 1000,
    isUnlimited: false,
    summary: 'Cocok untuk bot WhatsApp ringan atau uji coba script Node.js ESM.',
  },
  {
    id: 2,
    name: 'Panel 2GB',
    specLabel: 'RAM 2GB · CPU 120% · Disk 4GB',
    ramMb: 2048,
    cpuPct: 120,
    diskMb: 4096,
    priceIdr: 3000,
    isUnlimited: false,
    summary: 'Ideal untuk 1 bot utama ZANG dengan fitur musik, stiker, dan grup aktif.',
  },
  {
    id: 3,
    name: 'Panel 5GB',
    specLabel: 'RAM 5GB · CPU 200% · Disk 7GB',
    ramMb: 5120,
    cpuPct: 200,
    diskMb: 7168,
    priceIdr: 5000,
    isUnlimited: false,
    summary: 'Stabil untuk bot utama + Jadibot multi-sesi, FFmpeg, dan pemrosesan video.',
  },
  {
    id: 4,
    name: 'Panel Unlimited',
    specLabel: 'RAM Unlimited · CPU Unlimited · Disk Unlimited',
    ramMb: 0,
    cpuPct: 0,
    diskMb: 0,
    priceIdr: 10000,
    isUnlimited: true,
    summary: 'Alokasi 0 (unlimited di Pterodactyl Application API) dengan prioritas penuh.',
  },
];

// Data paket asli dari SEWA_LIST di zang.js
export const SEWA_BOT_PACKAGES: SewaBotPackage[] = [
  { id: 1, hari: 10, label: '10 Hari', priceIdr: 3000, summary: 'Perlindungan grup, anti-link, stiker audio, dan perintah AI.' },
  { id: 2, hari: 30, label: '1 Bulan', priceIdr: 13000, summary: 'Aktif penuh 30 hari, otomatis diperpanjang jika beli ulang.' },
  { id: 3, hari: 60, label: '2 Bulan', priceIdr: 25000, summary: 'Hemat untuk grup komunitas aktif + welcome custom.' },
  { id: 4, hari: 90, label: '3 Bulan', priceIdr: 34000, summary: 'Stabil 90 hari dengan dukungan penuh Bot Utama & Jadibot.' },
  { id: 5, hari: 180, label: '6 Bulan', priceIdr: 40000, summary: 'Paket terpanjang 180 hari untuk manajemen grup jangka panjang.' },
];

export const MLBB_ROLES = ['Roamer', 'Jungler', 'Mid Laner', 'Gold Laner', 'EXP Laner', 'Flex'] as const;

export const MLBB_RANKS = [
  'Warrior',
  'Elite',
  'Master',
  'Grandmaster',
  'Epic',
  'Legend',
  'Mythic',
  'Mythical Honor',
  'Mythical Glory',
  'Mythical Immortal',
] as const;

export const MLBB_SCHEDULES = [
  'Sekarang (On-Mic)',
  '19:30 WIB',
  '20:30 WIB',
  '22:00 WIB',
  'Weekend Full Push',
] as const;

export const VERCEL_ENV_GUIDE = [
  { key: 'SMTP_HOST', value: 'smtp.gmail.com', note: 'Host SMTP Gmail resmi untuk kirim OTP' },
  { key: 'SMTP_PORT', value: '465', note: 'Port SSL SMTP Gmail' },
  { key: 'SMTP_USER', value: 'cansschat78@gmail.com', note: 'Email pengirim sekaligus tujuan verifikasi kode' },
  { key: 'SMTP_APP_PASSWORD', value: '16 digit tanpa spasi', note: 'Google App Password 16 digit (bisa diset juga via WA bot)' },
  { key: 'OTP_TARGET_EMAIL', value: 'cansschat78@gmail.com', note: 'Alamat penerima kode verifikasi pembelian script zang.js' },
  { key: 'OTP_SIGNING_SECRET', value: 'random-64-hex', note: 'Kunci HMAC agar verifikasi OTP stateless di Vercel Serverless' },
  { key: 'ZANG_BOT_API_URL', value: 'https://domain-bot-anda', note: 'Opsional: URL Web API dari zang.js untuk Pairing, Panel, & WA Sync' },
  { key: 'ZANG_FORM_SECRET', value: 'sama dengan cfg.webApi.formSecret', note: 'Header x-form-secret pengaman jembatan Website ke WhatsApp Bot' },
] as const;

export function formatIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}
