import { useState, type FormEvent } from 'react';
import { CheckCircle2, ExternalLink, Server } from 'lucide-react';
import { PTERODACTYL_PACKAGES, ZANG_BOT_INFO, formatIdr } from '../lib/zang-data';

interface PterodactylSectionProps {
  botBridgeConfigured: boolean;
}

interface PanelOrderResult {
  orderRef: string;
  serverName: string;
  claimPhrase: string;
  whatsappUrl: string;
  forwardedToBot: boolean;
  packageName: string;
}

export function PterodactylSection({ botBridgeConfigured }: PterodactylSectionProps) {
  const [selectedPkgId, setSelectedPkgId] = useState<number>(PTERODACTYL_PACKAGES[3].id);
  const [serverName, setServerName] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [orderResult, setOrderResult] = useState<PanelOrderResult | null>(null);

  const selectedPkg = PTERODACTYL_PACKAGES.find((p) => p.id === selectedPkgId) || PTERODACTYL_PACKAGES[0];

  const handleOrder = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setOrderResult(null);
    setSubmitting(true);
    try {
      const resp = await fetch('/api/bot/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'panel-order',
          packageId: selectedPkg.id,
          serverName,
          whatsapp,
        }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        orderRef?: string;
        serverName?: string;
        claimPhrase?: string;
        whatsappUrl?: string;
        forwardedToBot?: boolean;
      };
      if (!resp.ok || !json.ok) {
        throw new Error(json.error || 'Gagal membuat pesanan panel.');
      }
      setOrderResult({
        orderRef: json.orderRef || '-',
        serverName: json.serverName || serverName,
        claimPhrase: json.claimPhrase || 'panel gw mana',
        whatsappUrl: json.whatsappUrl || `https://wa.me/${ZANG_BOT_INFO.ownerWhatsapp}`,
        forwardedToBot: Boolean(json.forwardedToBot),
        packageName: selectedPkg.name,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Terjadi kesalahan saat memproses pesanan panel.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="section-panel" className="scroll-mt-24">
      <div className="glass-surface rounded-3xl p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-white/12">
          <div>
            <p className="text-xs font-medium text-sky-200/90">01 · Hosting &amp; Container Pterodactyl</p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white mt-1">
              Jualan Panel Pterodactyl
            </h2>
            <p className="text-sm text-white/72 mt-1.5 max-w-2xl">
              Terhubung ke alur <span className="font-mono text-white/90">buypanel</span> pada <span className="font-mono text-white/90">zang.js</span> (Application API PLTA/PLTC). Setelah pembayaran lunas, kredensial panel dikirim langsung ke WhatsApp pembeli setelah verifikasi <span className="font-mono text-white/90">&ldquo;panel gw mana&rdquo;</span>.
            </p>
          </div>
          <div className="text-xs text-white/75 font-mono tabular-nums">
            <span>Status API Bot: </span>
            <span className={botBridgeConfigured ? 'text-emerald-300 font-semibold' : 'text-amber-200 font-semibold'}>
              {botBridgeConfigured ? 'Terhubung ke Bridge' : 'Handoff WhatsApp Owner'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6">
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {PTERODACTYL_PACKAGES.map((pkg) => {
              const active = pkg.id === selectedPkgId;
              return (
                <button
                  key={pkg.id}
                  type="button"
                  onClick={() => setSelectedPkgId(pkg.id)}
                  className={`text-left rounded-2xl p-5 transition-all cursor-pointer border ${
                    active
                      ? 'bg-white/18 border-sky-300/75 shadow-lg'
                      : 'bg-white/6 border-white/12 hover:bg-white/11'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display text-base font-semibold text-white">{pkg.name}</span>
                    <span className="font-mono text-sm font-semibold tabular-nums text-sky-200">
                      {formatIdr(pkg.priceIdr)}
                    </span>
                  </div>
                  <div className="text-xs font-mono tabular-nums text-white/75 mt-2">{pkg.specLabel}</div>
                  <p className="text-xs text-white/65 mt-2.5 leading-relaxed">{pkg.summary}</p>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleOrder} className="lg:col-span-5 flex flex-col justify-between gap-4">
            <div className="space-y-4">
              <div>
                <label htmlFor="panel-server-name" className="block text-xs font-medium text-white/80 mb-1.5">
                  Nama Server Pterodactyl
                </label>
                <input
                  id="panel-server-name"
                  type="text"
                  value={serverName}
                  onChange={(e) => setServerName(e.target.value)}
                  placeholder="Contoh: zang-bot-01"
                  required
                  className="glass-input w-full rounded-2xl px-4 py-2.5 text-sm font-mono"
                />
                <p className="text-[11px] text-white/55 mt-1">3–28 karakter (huruf, angka, _ atau -).</p>
              </div>

              <div>
                <label htmlFor="panel-wa" className="block text-xs font-medium text-white/80 mb-1.5">
                  Nomor WhatsApp Pembeli
                </label>
                <input
                  id="panel-wa"
                  type="tel"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="6281234567890"
                  required
                  className="glass-input w-full rounded-2xl px-4 py-2.5 text-sm font-mono tabular-nums"
                />
              </div>

              <div className="pt-2 border-t border-white/10 text-xs text-white/75 flex items-center justify-between">
                <span>Paket dipilih: {selectedPkg.name}</span>
                <span className="font-mono font-semibold tabular-nums text-white">{formatIdr(selectedPkg.priceIdr)}</span>
              </div>
            </div>

            {error && (
              <div className="rounded-2xl bg-rose-500/20 border border-rose-300/40 px-4 py-2.5 text-xs text-rose-100">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="rounded-full bg-white text-slate-950 hover:bg-white/90 disabled:opacity-60 px-6 py-3 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.98] whitespace-nowrap"
            >
              <Server className="w-4 h-4" />
              <span>{submitting ? 'Memproses Pesanan...' : `Order ${selectedPkg.name}`}</span>
            </button>

            {orderResult && (
              <div className="rounded-2xl bg-emerald-500/15 border border-emerald-300/35 p-4 space-y-2 text-xs text-white">
                <div className="flex items-center gap-2 font-semibold text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Order {orderResult.orderRef} Siap Diproses</span>
                </div>
                <p className="text-white/80">
                  Server <span className="font-mono text-white">{orderResult.serverName}</span> ({orderResult.packageName}).
                  {orderResult.forwardedToBot
                    ? ' Notifikasi telah diteruskan ke bot WhatsApp owner.'
                    : ' Klik tombol di bawah untuk kirim detail order ke WhatsApp Owner.'}
                </p>
                <a
                  href={orderResult.whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="glass-control inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold text-white"
                >
                  <span>Lanjutkan Order di WhatsApp</span>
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
