import { useState, type FormEvent } from 'react';
import { ExternalLink, KeyRound, LogIn } from 'lucide-react';
import { SEWA_BOT_PACKAGES, ZANG_BOT_INFO, formatIdr } from '../lib/zang-data';

interface SewaBotSectionProps {
  botBridgeConfigured: boolean;
}

interface SewaResponse {
  sessionId: string;
  mode: 'sewa' | 'jadibot';
  pairingCode: string | null;
  bridgeNote: string | null;
  whatsappUrl: string;
}

export function SewaBotSection({ botBridgeConfigured }: SewaBotSectionProps) {
  const [selectedPkgId, setSelectedPkgId] = useState<number>(SEWA_BOT_PACKAGES[1].id);
  const [mode, setMode] = useState<'sewa' | 'jadibot'>('sewa');
  const [whatsapp, setWhatsapp] = useState('');
  const [groupName, setGroupName] = useState('');
  const [botUsername, setBotUsername] = useState('');
  const [botPassword, setBotPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<SewaResponse | null>(null);

  const selectedPkg = SEWA_BOT_PACKAGES.find((p) => p.id === selectedPkgId) || SEWA_BOT_PACKAGES[0];

  const handleLoginAction = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setResult(null);
    setLoading(true);
    try {
      const resp = await fetch('/api/bot/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sewa-login',
          packageId: selectedPkg.id,
          mode,
          whatsapp,
          groupName,
          botUsername: botUsername || undefined,
          botPassword: botPassword || undefined,
        }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        sessionId?: string;
        mode?: 'sewa' | 'jadibot';
        pairingCode?: string | null;
        bridgeNote?: string | null;
        whatsappUrl?: string;
      };
      if (!resp.ok || !json.ok) {
        throw new Error(json.error || 'Gagal memproses login sewa bot.');
      }
      setResult({
        sessionId: json.sessionId || '-',
        mode: json.mode || mode,
        pairingCode: json.pairingCode || null,
        bridgeNote: json.bridgeNote || null,
        whatsappUrl: json.whatsappUrl || `https://wa.me/${ZANG_BOT_INFO.ownerWhatsapp}`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghubungi layanan sewa bot.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <section id="section-sewa" className="scroll-mt-24">
      <div className="glass-surface rounded-3xl p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-white/12">
          <div>
            <p className="text-xs font-medium text-sky-200/90">02 · Sewa Bot &amp; Jadibot Pairing Code</p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white mt-1">
              Sewa Bot (Tombol Login)
            </h2>
            <p className="text-sm text-white/72 mt-1.5 max-w-2xl">
              Ditenagai <span className="font-mono text-white/90">{ZANG_BOT_INFO.stack}</span> · {ZANG_BOT_INFO.connectionMode} · {ZANG_BOT_INFO.prefixRule}. Pilih durasi sewa grup atau login Jadibot ke nomor Anda sendiri.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 rounded-full bg-white/8 border border-white/14 shrink-0">
            <button
              type="button"
              onClick={() => setMode('sewa')}
              className={`px-4 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'sewa' ? 'bg-white text-slate-950' : 'text-white/75 hover:text-white'
              }`}
            >
              Sewa Bot Grup
            </button>
            <button
              type="button"
              onClick={() => setMode('jadibot')}
              className={`px-4 py-1.5 rounded-full text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                mode === 'jadibot' ? 'bg-white text-slate-950' : 'text-white/75 hover:text-white'
              }`}
            >
              Login Jadibot
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6">
          <div className="lg:col-span-7 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {SEWA_BOT_PACKAGES.map((pkg) => {
                const active = pkg.id === selectedPkgId;
                return (
                  <button
                    key={pkg.id}
                    type="button"
                    onClick={() => setSelectedPkgId(pkg.id)}
                    className={`rounded-2xl p-4 text-left border transition-all cursor-pointer ${
                      active
                        ? 'bg-white/18 border-sky-300/75'
                        : 'bg-white/6 border-white/12 hover:bg-white/11'
                    }`}
                  >
                    <div className="font-display text-base font-semibold text-white">{pkg.label}</div>
                    <div className="font-mono text-sm font-semibold tabular-nums text-sky-200 mt-1">
                      {formatIdr(pkg.priceIdr)}
                    </div>
                    <p className="text-[11px] text-white/65 mt-2 leading-relaxed">{pkg.summary}</p>
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-white/75">
              {ZANG_BOT_INFO.scriptHighlights.slice(0, 4).map((line) => (
                <div key={line} className="leading-relaxed">
                  · {line}
                </div>
              ))}
            </div>
          </div>

          <form onSubmit={handleLoginAction} className="lg:col-span-5 space-y-4">
            <div>
              <label htmlFor="sewa-wa" className="block text-xs font-medium text-white/80 mb-1.5">
                Nomor WhatsApp Login / Pemesan
              </label>
              <input
                id="sewa-wa"
                type="tel"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder="6287752910121"
                required
                className="glass-input w-full rounded-2xl px-4 py-2.5 text-sm font-mono tabular-nums"
              />
            </div>

            <div>
              <label htmlFor="sewa-group" className="block text-xs font-medium text-white/80 mb-1.5">
                Nama Grup / Catatan (Opsional)
              </label>
              <input
                id="sewa-group"
                type="text"
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder="Contoh: Komunitas ZANG Official"
                className="glass-input w-full rounded-2xl px-4 py-2.5 text-sm"
              />
            </div>

            {mode === 'jadibot' && botBridgeConfigured && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="bot-user" className="block text-xs font-medium text-white/80 mb-1.5">
                    Username Akun Bot
                  </label>
                  <input
                    id="bot-user"
                    type="text"
                    value={botUsername}
                    onChange={(e) => setBotUsername(e.target.value)}
                    placeholder="Akun /api/login"
                    className="glass-input w-full rounded-2xl px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="bot-pass" className="block text-xs font-medium text-white/80 mb-1.5">
                    Password Akun Bot
                  </label>
                  <input
                    id="bot-pass"
                    type="password"
                    value={botPassword}
                    onChange={(e) => setBotPassword(e.target.value)}
                    placeholder="Password akun"
                    className="glass-input w-full rounded-2xl px-3.5 py-2 text-sm"
                  />
                </div>
              </div>
            )}

            {error && (
              <div className="rounded-2xl bg-rose-500/20 border border-rose-300/40 px-4 py-2.5 text-xs text-rose-100">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-full bg-white text-slate-950 hover:bg-white/90 disabled:opacity-60 px-6 py-3 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.98]"
            >
              {mode === 'jadibot' ? <KeyRound className="w-4 h-4" /> : <LogIn className="w-4 h-4" />}
              <span>
                {loading
                  ? 'Menghubungkan Sesi...'
                  : mode === 'jadibot'
                    ? 'Login & Minta Pairing Code'
                    : `Login Aktivasi Sewa (${selectedPkg.label})`}
              </span>
            </button>

            {result && (
              <div className="rounded-2xl bg-white/10 border border-white/20 p-4 space-y-2.5 text-xs">
                <div className="font-semibold text-white">
                  Sesi {result.sessionId} · {result.mode === 'jadibot' ? 'Jadibot Pairing Code' : 'Sewa Bot Grup'}
                </div>
                {result.pairingCode ? (
                  <div className="rounded-xl bg-emerald-500/20 border border-emerald-300/40 px-3 py-2 font-mono text-base font-bold tracking-widest text-emerald-200">
                    {result.pairingCode}
                  </div>
                ) : (
                  <p className="text-white/75 leading-relaxed">
                    {result.bridgeNote || 'Kirim konfirmasi ke WhatsApp Owner untuk memverifikasi pembayaran & mengaktifkan bot.'}
                  </p>
                )}
                <a
                  href={result.whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="glass-control inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-white"
                >
                  <span>Buka WhatsApp Aktivasi</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}
          </form>
        </div>
      </div>
    </section>
  );
}
