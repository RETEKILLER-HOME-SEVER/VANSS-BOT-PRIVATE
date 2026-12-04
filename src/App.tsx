import { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Code2,
  Gamepad2,
  KeyRound,
  LogIn,
  Server,
} from 'lucide-react';
import { MabarMlbbSection } from './components/MabarMlbbSection';
import { MusicPlayerDock } from './components/MusicPlayerDock';
import { PterodactylSection } from './components/PterodactylSection';
import {
  ScriptPurchaseSection,
  type SystemStatusSnapshot,
} from './components/ScriptPurchaseSection';
import { SewaBotSection } from './components/SewaBotSection';
import { TopNav, type ActiveSection } from './components/TopNav';
import { VideoBackdrop } from './components/VideoBackdrop';
import { ZANG_BOT_INFO } from './lib/zang-data';

const INITIAL_STATUS: SystemStatusSnapshot = {
  smtpConfigured: false,
  smtpHasAppPassword: false,
  smtpAppPasswordMasked: 'Belum diset',
  smtpUser: ZANG_BOT_INFO.verificationTargetEmail,
  targetOtpEmail: ZANG_BOT_INFO.verificationTargetEmail,
  resendConfigured: false,
  botBridgeConfigured: false,
  ownerWhatsapp: ZANG_BOT_INFO.ownerWhatsapp,
  whatsappOwnerOnly: true,
};

export default function App() {
  const [activeSection, setActiveSection] = useState<ActiveSection>('overview');
  const [status, setStatus] = useState<SystemStatusSnapshot>(INITIAL_STATUS);
  const [showAppPassPanel, setShowAppPassPanel] = useState(false);

  const refreshSystemStatus = useCallback(async () => {
    try {
      const resp = await fetch('/api/settings/app-password');
      if (!resp.ok) return;
      const json = (await resp.json()) as Partial<SystemStatusSnapshot> & { ok?: boolean };
      if (!json.ok) return;
      setStatus({
        smtpConfigured: Boolean(json.smtpConfigured),
        smtpHasAppPassword: Boolean(json.smtpHasAppPassword),
        smtpAppPasswordMasked: json.smtpAppPasswordMasked || 'Belum diset',
        smtpUser: json.smtpUser || ZANG_BOT_INFO.verificationTargetEmail,
        targetOtpEmail: json.targetOtpEmail || ZANG_BOT_INFO.verificationTargetEmail,
        resendConfigured: Boolean(json.resendConfigured),
        botBridgeConfigured: Boolean(json.botBridgeConfigured),
        ownerWhatsapp: json.ownerWhatsapp || ZANG_BOT_INFO.ownerWhatsapp,
        whatsappOwnerOnly: json.whatsappOwnerOnly ?? true,
      });
    } catch {
      // Abaikan gangguan jaringan sementara saat inisialisasi
    }
  }, []);

  useEffect(() => {
    void refreshSystemStatus();
  }, [refreshSystemStatus]);

  const scrollToSection = (section: ActiveSection) => {
    setActiveSection(section);
    const el = document.getElementById(`section-${section}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleOpenAppPasswordSetup = () => {
    setActiveSection('script');
    setShowAppPassPanel(true);
    setTimeout(() => {
      const el = document.getElementById('section-app-password');
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 80);
  };

  return (
    <div className="relative min-h-screen text-white selection:bg-sky-300/30 selection:text-white">
      <VideoBackdrop />

      <TopNav
        activeSection={activeSection}
        onNavigate={setActiveSection}
        onOpenAppPasswordSetup={handleOpenAppPasswordSetup}
      />

      <main className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 pt-28 pb-32 space-y-10 sm:space-y-12">
        {/* Hero Overview */}
        <section id="section-overview" className="scroll-mt-24 pt-2 sm:pt-6">
          <div className="glass-surface rounded-[2rem] p-7 sm:p-11">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono text-sky-200/90">
              <span>{ZANG_BOT_INFO.brand}</span>
              <span className="text-white/35" aria-hidden="true">·</span>
              <span>{ZANG_BOT_INFO.version}</span>
              <span className="text-white/35" aria-hidden="true">·</span>
              <span>by {ZANG_BOT_INFO.author}</span>
              <span className="text-white/35" aria-hidden="true">·</span>
              <span>{ZANG_BOT_INFO.stack}</span>
            </div>

            <h1 className="font-display text-4xl sm:text-5xl lg:text-6xl font-bold tracking-tight text-white mt-4 leading-[1.06] max-w-4xl">
              Platform Layanan {ZANG_BOT_INFO.brand} &amp; Ekosistem WhatsApp Bot.
            </h1>

            <p className="text-sm sm:text-base text-white/78 mt-4 max-w-2xl leading-relaxed">
              Dibangun untuk integrasi langsung dengan script <span className="font-mono text-white">zang.js</span> menggunakan {ZANG_BOT_INFO.connectionMode}, {ZANG_BOT_INFO.prefixRule}, serta arsitektur {ZANG_BOT_INFO.architecture}.
            </p>

            {/* 4 Tombol Akses Cepat / Login Layanan Utama ala Apple */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 mt-8">
              <button
                type="button"
                onClick={() => scrollToSection('panel')}
                className="glass-control rounded-2xl p-4 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
              >
                <div className="flex items-center justify-between text-sky-200">
                  <Server className="w-5 h-5" />
                  <ArrowUpRight className="w-4 h-4 opacity-60 group-hover:opacity-100 transition-opacity" />
                </div>
                <div className="font-display text-base font-semibold text-white mt-3">
                  Jualan Panel Pterodactyl
                </div>
                <div className="text-xs text-white/68 mt-1">
                  1GB · 2GB · 5GB · Unlimited + input nama server
                </div>
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('sewa')}
                className="glass-control rounded-2xl p-4 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
              >
                <div className="flex items-center justify-between text-sky-200">
                  <LogIn className="w-5 h-5" />
                  <ArrowUpRight className="w-4 h-4 opacity-60 group-hover:opacity-100 transition-opacity" />
                </div>
                <div className="font-display text-base font-semibold text-white mt-3">
                  Sewa Bot (Tombol Login)
                </div>
                <div className="text-xs text-white/68 mt-1">
                  Aktivasi grup 10H–6B &amp; Login Jadibot Pairing Code
                </div>
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('script')}
                className="glass-control rounded-2xl p-4 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
              >
                <div className="flex items-center justify-between text-sky-200">
                  <Code2 className="w-5 h-5" />
                  <ArrowUpRight className="w-4 h-4 opacity-60 group-hover:opacity-100 transition-opacity" />
                </div>
                <div className="font-display text-base font-semibold text-white mt-3">
                  Beli Script Login (zang.js)
                </div>
                <div className="text-xs text-white/68 mt-1">
                  Verifikasi OTP email ke {ZANG_BOT_INFO.verificationTargetEmail}
                </div>
              </button>

              <button
                type="button"
                onClick={() => scrollToSection('mabar')}
                className="glass-control rounded-2xl p-4 text-left cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
              >
                <div className="flex items-center justify-between text-sky-200">
                  <Gamepad2 className="w-5 h-5" />
                  <ArrowUpRight className="w-4 h-4 opacity-60 group-hover:opacity-100 transition-opacity" />
                </div>
                <div className="font-display text-base font-semibold text-white mt-3">
                  Mabar MLBB
                </div>
                <div className="text-xs text-white/68 mt-1">
                  Antrean push rank, role, ID User &amp; copy info lobby
                </div>
              </button>
            </div>

            <div className="mt-7 pt-6 border-t border-white/12 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-white/75">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span>
                  Mailer OTP:{' '}
                  <strong className={status.smtpConfigured ? 'text-emerald-300' : 'text-amber-200'}>
                    {status.smtpConfigured ? 'Aktif (Siap Kirim)' : 'Perlu App Password 16 Digit'}
                  </strong>
                </span>
                <span className="text-white/35" aria-hidden="true">·</span>
                <span>
                  Bridge zang.js:{' '}
                  <strong className={status.botBridgeConfigured ? 'text-emerald-300' : 'text-white/90'}>
                    {status.botBridgeConfigured ? 'Terhubung' : 'Mode Handoff WhatsApp'}
                  </strong>
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleOpenAppPasswordSetup}
                  className="glass-control rounded-full px-4 py-2 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <KeyRound className="w-3.5 h-3.5 text-sky-200" />
                  <span>Setting App Password 16 Digit &amp; WA</span>
                </button>
                <a
                  href={`https://wa.me/${status.ownerWhatsapp}`}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-full bg-white text-slate-950 hover:bg-white/90 px-4 py-2 text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <span>WhatsApp Owner</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* 01 · Jualan Panel Pterodactyl */}
        <PterodactylSection botBridgeConfigured={status.botBridgeConfigured} />

        {/* 02 · Sewa Bot & Login Jadibot */}
        <SewaBotSection botBridgeConfigured={status.botBridgeConfigured} />

        {/* 03 · Beli Script Login (zang.js) + Verifikasi Email + Setting App Password 16 Digit */}
        <ScriptPurchaseSection
          status={status}
          onStatusRefresh={refreshSystemStatus}
          showAppPassPanel={showAppPassPanel}
          onToggleAppPassPanel={setShowAppPassPanel}
        />

        {/* 04 · Antrean & Room Mabar MLBB */}
        <MabarMlbbSection />

        {/* Footer Ringkas */}
        <footer className="glass-surface rounded-3xl px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-white/70">
          <div>
            {ZANG_BOT_INFO.brand} · {ZANG_BOT_INFO.version} · {ZANG_BOT_INFO.stack}
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <a
              href="/api/download/zang.js"
              download="zang.js"
              className="hover:text-white transition-colors"
            >
              Unduh zang.js
            </a>
            <a
              href={`https://wa.me/${status.ownerWhatsapp}`}
              target="_blank"
              rel="noreferrer"
              className="hover:text-white transition-colors font-mono"
            >
              WA {status.ownerWhatsapp}
            </a>
          </div>
        </footer>
      </main>

      <MusicPlayerDock />
    </div>
  );
}
