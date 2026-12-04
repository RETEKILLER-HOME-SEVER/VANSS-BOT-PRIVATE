import { useState, type FormEvent } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Key,
  MailCheck,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import { VERCEL_ENV_GUIDE, ZANG_BOT_INFO } from '../lib/zang-data';

export interface SystemStatusSnapshot {
  smtpConfigured: boolean;
  smtpHasAppPassword: boolean;
  smtpAppPasswordMasked: string;
  smtpUser: string;
  targetOtpEmail: string;
  resendConfigured: boolean;
  botBridgeConfigured: boolean;
  ownerWhatsapp: string;
  whatsappOwnerOnly: boolean;
}

interface ScriptPurchaseSectionProps {
  status: SystemStatusSnapshot;
  onStatusRefresh: () => Promise<void>;
  showAppPassPanel: boolean;
  onToggleAppPassPanel: (open: boolean) => void;
}

interface VerifiedReceipt {
  orderId: string;
  buyerName: string;
  buyerEmail: string;
  buyerWa: string;
  targetEmail: string;
  verifiedAt: string;
  downloadUrl: string;
}

export function ScriptPurchaseSection({
  status,
  onStatusRefresh,
  showAppPassPanel,
  onToggleAppPassPanel,
}: ScriptPurchaseSectionProps) {
  const [buyerName, setBuyerName] = useState('');
  const [buyerEmail, setBuyerEmail] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [otpToken, setOtpToken] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [sendingCode, setSendingCode] = useState(false);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [sendMessage, setSendMessage] = useState('');
  const [sendError, setSendError] = useState('');
  const [receipt, setReceipt] = useState<VerifiedReceipt | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [refreshingStatus, setRefreshingStatus] = useState(false);

  const sampleWaCommand = `setapppass ${status.smtpUser || ZANG_BOT_INFO.verificationTargetEmail} xxxx xxxx xxxx xxxx`;

  const handleSendOtp = async (e: FormEvent) => {
    e.preventDefault();
    setSendError('');
    setSendMessage('');
    setReceipt(null);
    setSendingCode(true);
    try {
      const resp = await fetch('/api/auth/send-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          buyerName,
          email: buyerEmail,
          whatsapp,
        }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        code?: string;
        otpToken?: string;
        message?: string;
      };
      if (!resp.ok || !json.ok) {
        if (json.code === 'SMTP_NOT_CONFIGURED') {
          onToggleAppPassPanel(true);
        }
        throw new Error(json.error || 'Gagal mengirim kode verifikasi.');
      }
      setOtpToken(json.otpToken || '');
      setSendMessage(json.message || `Kode verifikasi terkirim ke ${status.targetOtpEmail}.`);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Gagal mengirim kode verifikasi.');
    } finally {
      setSendingCode(false);
    }
  };

  const handleVerifyOtp = async (e: FormEvent) => {
    e.preventDefault();
    setSendError('');
    setVerifyingCode(true);
    try {
      const resp = await fetch('/api/auth/verify-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: buyerEmail,
          code: otpCode,
          otpToken,
        }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        receipt?: VerifiedReceipt;
      };
      if (!resp.ok || !json.ok || !json.receipt) {
        throw new Error(json.error || 'Kode verifikasi tidak valid.');
      }
      setReceipt(json.receipt);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Verifikasi kode gagal.');
    } finally {
      setVerifyingCode(false);
    }
  };

  const handleCopyCommand = async () => {
    try {
      await navigator.clipboard.writeText(sampleWaCommand);
      setCopiedCmd(true);
      setTimeout(() => setCopiedCmd(false), 2000);
    } catch {
      // Abaikan jika clipboard ditolak
    }
  };

  const handleRefresh = async () => {
    setRefreshingStatus(true);
    try {
      await onStatusRefresh();
    } finally {
      setRefreshingStatus(false);
    }
  };

  const waCheckUrl = `https://wa.me/${status.ownerWhatsapp}?text=${encodeURIComponent('cekapppass')}`;

  return (
    <section id="section-script" className="scroll-mt-24 space-y-6">
      <div className="glass-surface rounded-3xl p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-white/12">
          <div>
            <p className="text-xs font-medium text-sky-200/90">03 · Lisensi Script Bot &amp; Verifikasi Email</p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white mt-1">
              Beli Script Login (zang.js)
            </h2>
            <p className="text-sm text-white/72 mt-1.5 max-w-2xl">
              Masukkan email pembeli untuk mengirim kode verifikasi 6 digit ke <span className="font-mono text-white/95">{ZANG_BOT_INFO.verificationTargetEmail}</span> melalui endpoint <span className="font-mono text-white/90">/api/auth/send-code</span> &amp; <span className="font-mono text-white/90">/api/auth/verify-code</span>.
            </p>
          </div>

          <button
            type="button"
            onClick={() => onToggleAppPassPanel(!showAppPassPanel)}
            className="glass-control rounded-full px-4 py-2 text-xs font-medium text-white flex items-center gap-2 self-start md:self-auto cursor-pointer whitespace-nowrap shrink-0"
          >
            <Key className="w-3.5 h-3.5 text-sky-200" />
            <span>{showAppPassPanel ? 'Tutup Info WA Owner' : 'App Password (WA Owner Only)'}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6">
          {/* Kolom Kiri: Form Kirim & Verifikasi Kode */}
          <div className="lg:col-span-7 space-y-5">
            <form onSubmit={handleSendOtp} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="buyer-name" className="block text-xs font-medium text-white/80 mb-1.5">
                    Nama Pembeli
                  </label>
                  <input
                    id="buyer-name"
                    type="text"
                    value={buyerName}
                    onChange={(e) => setBuyerName(e.target.value)}
                    placeholder="Nama lengkap"
                    required
                    className="glass-input w-full rounded-2xl px-4 py-2.5 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="buyer-wa" className="block text-xs font-medium text-white/80 mb-1.5">
                    Nomor WhatsApp Pembeli
                  </label>
                  <input
                    id="buyer-wa"
                    type="tel"
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="6281234567890"
                    required
                    className="glass-input w-full rounded-2xl px-4 py-2.5 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="buyer-email" className="block text-xs font-medium text-white/80 mb-1.5">
                  Alamat Email Pembeli
                </label>
                <input
                  id="buyer-email"
                  type="email"
                  value={buyerEmail}
                  onChange={(e) => setBuyerEmail(e.target.value)}
                  placeholder="emailpembeli@gmail.com"
                  required
                  className="glass-input w-full rounded-2xl px-4 py-2.5 text-sm"
                />
                <p className="text-[11px] text-white/60 mt-1">
                  Kode OTP 6 digit akan dikirimkan ke <span className="font-mono">{status.targetOtpEmail}</span> · Status Mailer:{' '}
                  <span className={status.smtpConfigured ? 'text-emerald-300 font-semibold' : 'text-amber-200 font-semibold'}>
                    {status.smtpConfigured ? 'Siap Mengirim' : 'Set App Password via WhatsApp Owner'}
                  </span>
                </p>
              </div>

              <button
                type="submit"
                disabled={sendingCode}
                className="rounded-full bg-white text-slate-950 hover:bg-white/90 disabled:opacity-60 px-6 py-3 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.98]"
              >
                <MailCheck className="w-4 h-4" />
                <span>{sendingCode ? 'Mengirim Kode...' : `Kirim Kode ke ${status.targetOtpEmail}`}</span>
              </button>
            </form>

            {otpToken && !receipt && (
              <form onSubmit={handleVerifyOtp} className="pt-4 border-t border-white/12 space-y-3">
                <label htmlFor="otp-code" className="block text-xs font-medium text-white/85">
                  Masukkan Kode Verifikasi 6 Digit
                </label>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    id="otp-code"
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="123456"
                    required
                    className="glass-input flex-1 rounded-2xl px-4 py-2.5 text-base font-mono tracking-[0.35em] tabular-nums"
                  />
                  <button
                    type="submit"
                    disabled={verifyingCode}
                    className="glass-control rounded-full px-6 py-2.5 text-sm font-semibold text-white cursor-pointer whitespace-nowrap"
                  >
                    {verifyingCode ? 'Memverifikasi...' : 'Verifikasi Kode'}
                  </button>
                </div>
              </form>
            )}

            {sendMessage && (
              <div className="rounded-2xl bg-emerald-500/18 border border-emerald-300/35 px-4 py-3 text-xs text-emerald-100">
                {sendMessage}
              </div>
            )}

            {sendError && (
              <div className="rounded-2xl bg-rose-500/20 border border-rose-300/40 px-4 py-3 text-xs text-rose-100 leading-relaxed">
                {sendError}
              </div>
            )}

            {receipt && (
              <div className="rounded-2xl bg-emerald-500/18 border border-emerald-300/40 p-5 space-y-3 text-xs text-white">
                <div className="flex items-center gap-2 text-sm font-semibold text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Verifikasi Berhasil · {receipt.orderId}</span>
                </div>
                <div className="space-y-1 text-white/85 font-mono">
                  <div>Pembeli: {receipt.buyerName} ({receipt.buyerEmail})</div>
                  <div>Diverifikasi via: {receipt.targetEmail}</div>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <a
                    href={receipt.downloadUrl}
                    download="zang.js"
                    className="rounded-full bg-white text-slate-950 hover:bg-white/90 px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh Script zang.js</span>
                  </a>
                  <a
                    href={`https://wa.me/${status.ownerWhatsapp}?text=${encodeURIComponent(
                      `Halo Owner ZANG X バンズ, pesanan script zang.js sudah diverifikasi OTP.\nOrder ID: ${receipt.orderId}\nEmail: ${receipt.buyerEmail}\nWA: ${receipt.buyerWa}`,
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="glass-control rounded-full px-4 py-2 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                  >
                    <span>Konfirmasi ke WhatsApp Owner</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>
            )}
          </div>

          {/* Kolom Kanan: Info Script zang.js & Panduan Env Vercel */}
          <div className="lg:col-span-5 space-y-4">
            <div className="rounded-2xl bg-white/6 border border-white/12 p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-base font-semibold text-white">Spesifikasi zang.js ({ZANG_BOT_INFO.version})</h3>
                <span className="text-xs font-mono text-sky-200">{ZANG_BOT_INFO.author}</span>
              </div>
              <ul className="space-y-2 text-xs text-white/75 leading-relaxed">
                {ZANG_BOT_INFO.scriptHighlights.map((item) => (
                  <li key={item}>· {item}</li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl bg-white/6 border border-white/12 p-5 space-y-2.5">
              <h3 className="font-display text-sm font-semibold text-white">Environment Variable Vercel</h3>
              <div className="space-y-1.5 text-[11px] font-mono">
                {VERCEL_ENV_GUIDE.map((row) => (
                  <div key={row.key} className="flex flex-col border-b border-white/8 pb-1.5 last:border-b-0 last:pb-0">
                    <span className="text-sky-200 font-semibold">{row.key}={row.value}</span>
                    <span className="font-sans text-white/60">{row.note}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Panel Setting App Password 16 Digit — WhatsApp Owner Only */}
      {showAppPassPanel && (
        <div id="section-app-password" className="glass-surface rounded-3xl p-6 sm:p-8 scroll-mt-24">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/12">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-sky-200">
                <ShieldCheck className="w-4 h-4" />
                <span>WhatsApp Owner Only · Private Chat Bot</span>
              </div>
              <h3 className="font-display text-xl sm:text-2xl font-semibold text-white mt-1">
                Pengaturan Gmail &amp; App Password 16 Digit
              </h3>
              <p className="text-xs sm:text-sm text-white/72 mt-1 max-w-2xl">
                Demi keamanan, input email Gmail dan App Password 16 digit dikunci hanya melalui chat pribadi WhatsApp oleh Owner (<span className="font-mono text-white">{status.ownerWhatsapp}</span>). Tidak ada form input password di browser publik.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleRefresh()}
              disabled={refreshingStatus}
              className="glass-control rounded-full px-4 py-2 text-xs font-medium text-white inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshingStatus ? 'animate-spin' : ''}`} />
              <span>Cek Status Terbaru</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-5">
            <div className="rounded-2xl bg-white/6 border border-white/12 p-4 space-y-1">
              <div className="text-[11px] text-white/60">Email Pengirim SMTP</div>
              <div className="text-sm font-mono font-semibold text-white break-all">
                {status.smtpUser}
              </div>
            </div>

            <div className="rounded-2xl bg-white/6 border border-white/12 p-4 space-y-1">
              <div className="text-[11px] text-white/60">Status App Password 16 Digit</div>
              <div className={`text-sm font-mono font-semibold ${status.smtpHasAppPassword ? 'text-emerald-300' : 'text-amber-200'}`}>
                {status.smtpHasAppPassword ? status.smtpAppPasswordMasked : 'Belum diset via WhatsApp Owner'}
              </div>
            </div>

            <div className="rounded-2xl bg-white/6 border border-white/12 p-4 space-y-1">
              <div className="text-[11px] text-white/60">Akses Kontrol</div>
              <div className="text-sm font-semibold text-sky-200">
                Owner Only (Chat Pribadi WA)
              </div>
            </div>
          </div>

          <div className="mt-5 rounded-2xl bg-white/6 border border-white/12 p-5 space-y-3">
            <div className="text-xs font-semibold text-white">
              Perintah yang Diketik Owner di Chat Pribadi WhatsApp Bot:
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
              <div className="rounded-xl bg-black/35 border border-white/10 p-3 space-y-1">
                <div className="text-sky-200 font-semibold">setapppass / setgmail</div>
                <div className="text-white/80 break-all">setapppass email@gmail.com abcd efgh ijkl mnop</div>
                <div className="font-sans text-[11px] text-white/55">Menyimpan email &amp; 16 digit App Password lalu sinkron ke server.</div>
              </div>
              <div className="rounded-xl bg-black/35 border border-white/10 p-3 space-y-1">
                <div className="text-sky-200 font-semibold">cekapppass</div>
                <div className="text-white/80">cekapppass</div>
                <div className="font-sans text-[11px] text-white/55">Melihat email aktif &amp; cuplikan masked App Password.</div>
              </div>
              <div className="rounded-xl bg-black/35 border border-white/10 p-3 space-y-1">
                <div className="text-sky-200 font-semibold">hapusapppass</div>
                <div className="text-white/80">hapusapppass</div>
                <div className="font-sans text-[11px] text-white/55">Menghapus App Password Gmail dari bot &amp; server aktif.</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleCopyCommand}
                className="glass-control rounded-full px-4 py-2 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedCmd ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedCmd ? 'Format Perintah Tersalin' : 'Salin Format setapppass'}</span>
              </button>

              <a
                href={waCheckUrl}
                target="_blank"
                rel="noreferrer"
                className="rounded-full bg-white text-slate-950 hover:bg-white/90 px-5 py-2 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <span>Buka Chat WhatsApp Owner ({status.ownerWhatsapp})</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
