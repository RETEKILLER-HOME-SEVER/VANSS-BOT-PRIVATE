import {
  CheckCircle2,
  Clock,
  Film,
  Image as ImageIcon,
  Layers,
  Scissors,
  Server,
  Video,
  Wand2,
  AlertCircle,
} from 'lucide-react';
import type {
  ProviderId,
  ProviderStatusInfo,
  StudioAssetResult,
  StudioMode,
} from '../types/studio';

interface StudioSidebarProps {
  mode: StudioMode;
  onSelectMode: (mode: StudioMode) => void;
  provider: ProviderId;
  onSelectProvider: (provider: ProviderId) => void;
  providers: ProviderStatusInfo[];
  history: StudioAssetResult[];
  activeAssetId?: string;
  onSelectAsset: (asset: StudioAssetResult) => void;
}

const MODES: Array<{
  id: StudioMode;
  label: string;
  subtitle: string;
  icon: typeof ImageIcon;
}> = [
  {
    id: 'generate-image',
    label: 'Generate Foto',
    subtitle: 'Teks menjadi gambar resolusi tinggi',
    icon: ImageIcon,
  },
  {
    id: 'edit-image',
    label: 'Edit Foto',
    subtitle: 'Ubah foto sambil menjaga subjek asli',
    icon: Wand2,
  },
  {
    id: 'generate-video',
    label: 'Generate Video',
    subtitle: 'Teks atau foto menjadi klip AI native',
    icon: Video,
  },
  {
    id: 'edit-video',
    label: 'Edit Video',
    subtitle: 'Modifikasi adegan & gaya video',
    icon: Film,
  },
  {
    id: 'extend-video',
    label: 'Perpanjang Video',
    subtitle: 'Lanjutkan klip hingga +10 detik',
    icon: Scissors,
  },
];

const ENGINE_OPTIONS: Array<{
  id: ProviderId;
  label: string;
  alias: string;
}> = [
  { id: 'auto', label: 'Auto Routing', alias: 'Prioritas Cerdas' },
  { id: 'openrouter', label: 'OpenRouter', alias: 'Model ZANG (:free siap)' },
  { id: 'kling', label: 'Kling AI', alias: 'Model ZAHRA' },
  { id: 'free-action', label: 'Action Storyboard', alias: 'AI Gratis + FFmpeg' },
  { id: 'pollinations', label: 'Pollinations', alias: 'Cadangan Gambar' },
  { id: 'gemini', label: 'Google Gemini', alias: 'Nano Banana & Omni 1.2' },
];

export function StudioSidebar({
  mode,
  onSelectMode,
  provider,
  onSelectProvider,
  providers,
  history,
  activeAssetId,
  onSelectAsset,
}: StudioSidebarProps) {
  const isProviderSupportedForMode = (pid: ProviderId): boolean => {
    if (pid === 'auto') return true;
    const info = providers.find((p) => p.id === pid);
    if (!info) return true;
    if (mode === 'generate-image') return info.capabilities.image;
    if (mode === 'edit-image') return info.capabilities.imageEdit;
    if (mode === 'generate-video') return info.capabilities.video;
    if (mode === 'edit-video') return info.capabilities.videoEdit;
    if (mode === 'extend-video') return info.capabilities.videoExtend;
    return true;
  };

  return (
    <aside className="w-full lg:w-[272px] shrink-0 border-b lg:border-b-0 lg:border-r border-[#1E293B] bg-[#0B101B] flex flex-col">
      {/* Mode Kerja */}
      <div className="p-4 border-b border-[#1E293B]">
        <h2 className="text-xs font-medium text-[#94A3B8] mb-3">Mode Studio</h2>
        <div className="flex flex-col gap-1">
          {MODES.map((item) => {
            const Icon = item.icon;
            const active = mode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectMode(item.id)}
                className={`w-full text-left px-3 py-2.5 rounded-lg border transition-colors flex items-start gap-2.5 ${
                  active
                    ? 'bg-cyan-500/10 border-cyan-500/50 text-[#F8FAFC]'
                    : 'bg-transparent border-transparent text-[#94A3B8] hover:bg-[#111827] hover:text-[#E2E8F0]'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 mt-0.5 ${
                    active ? 'text-cyan-400' : 'text-[#64748B]'
                  }`}
                />
                <div className="min-w-0">
                  <div className="text-sm font-medium leading-tight whitespace-nowrap truncate">
                    {item.label}
                  </div>
                  <div className="text-[11px] text-[#64748B] leading-snug mt-0.5 truncate">
                    {item.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Pilihan Engine */}
      <div className="p-4 border-b border-[#1E293B]">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-xs font-medium text-[#94A3B8]">Engine AI</h2>
          <Layers className="w-3.5 h-3.5 text-[#64748B]" />
        </div>
        <div className="flex flex-col gap-1.5">
          {ENGINE_OPTIONS.map((opt) => {
            const selected = provider === opt.id;
            const supported = isProviderSupportedForMode(opt.id);
            const info = providers.find((p) => p.id === opt.id);
            const configured = opt.id === 'auto' ? true : Boolean(info?.configured);

            return (
              <button
                key={opt.id}
                type="button"
                disabled={!supported}
                onClick={() => onSelectProvider(opt.id)}
                className={`w-full text-left px-3 py-2 rounded-lg border transition-colors flex items-center justify-between gap-2 ${
                  !supported
                    ? 'opacity-40 cursor-not-allowed border-[#1E293B]/60 bg-transparent text-[#64748B]'
                    : selected
                      ? 'bg-[#111827] border-cyan-500/60 text-[#F8FAFC]'
                      : 'bg-transparent border-[#1E293B] text-[#94A3B8] hover:border-[#334155] hover:text-[#E2E8F0]'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-xs font-medium whitespace-nowrap truncate">
                    {opt.label}
                  </div>
                  <div className="text-[11px] text-[#64748B] font-mono truncate">
                    {opt.alias}
                  </div>
                </div>
                {opt.id !== 'auto' && (
                  <span
                    className={`text-[11px] font-mono whitespace-nowrap shrink-0 ${
                      !supported
                        ? 'text-[#64748B]'
                        : configured
                          ? 'text-emerald-400'
                          : 'text-amber-400'
                    }`}
                  >
                    {!supported ? 'N/A' : configured ? 'Siap' : 'Off'}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Status Kesiapan Server Keys (Read-Only) */}
      <div className="p-4 border-b border-[#1E293B]">
        <div className="flex items-center justify-between mb-2.5">
          <h2 className="text-xs font-medium text-[#94A3B8]">
            Kesiapan Kunci Server
          </h2>
          <Server className="w-3.5 h-3.5 text-[#64748B]" />
        </div>
        <div className="flex flex-col gap-2">
          {providers.map((p) => (
            <div
              key={p.id}
              className="text-xs flex items-start justify-between gap-2"
              title={p.note}
            >
              <div className="min-w-0">
                <div className="text-[#CBD5E1] font-medium truncate">
                  {p.label} · <span className="text-[#64748B]">{p.alias}</span>
                </div>
                <div className="text-[10px] font-mono text-[#64748B] truncate">
                  {p.envVars.join(', ')}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0 pt-0.5">
                {p.configured ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span className="text-[11px] text-emerald-400">Aktif</span>
                  </>
                ) : (
                  <>
                    <AlertCircle className="w-3.5 h-3.5 text-amber-400" />
                    <span className="text-[11px] text-amber-400">Kosong</span>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-[#64748B] mt-3 leading-relaxed">
          Kelola seluruh API key pada panel <strong className="text-[#94A3B8]">Settings &gt; Secrets</strong> server.
        </p>
      </div>

      {/* Riwayat Sesi */}
      <div className="p-4 flex-1 min-h-0 flex flex-col">
        <div className="flex items-center justify-between mb-2.5">
          <h2 className="text-xs font-medium text-[#94A3B8]">
            Riwayat Sesi ({history.length})
          </h2>
          <Clock className="w-3.5 h-3.5 text-[#64748B]" />
        </div>
        {history.length === 0 ? (
          <p className="text-xs text-[#64748B] leading-relaxed">
            Belum ada hasil pada sesi ini. Karya foto &amp; video yang dibuat akan tampil di sini.
          </p>
        ) : (
          <div className="flex flex-col gap-1.5 overflow-y-auto max-h-[260px] pr-1">
            {history.map((item) => {
              const isSelected = item.id === activeAssetId;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectAsset(item)}
                  className={`w-full text-left p-2 rounded-lg border transition-colors flex items-center gap-2.5 ${
                    isSelected
                      ? 'bg-[#111827] border-cyan-500/60'
                      : 'bg-transparent border-[#1E293B] hover:border-[#334155]'
                  }`}
                >
                  <div className="w-10 h-10 rounded bg-[#090D16] border border-[#1E293B] overflow-hidden shrink-0 flex items-center justify-center">
                    {item.mediaType === 'image' ? (
                      <img
                        src={item.dataUrl}
                        alt={item.prompt}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Video className="w-4 h-4 text-cyan-400" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs text-[#E2E8F0] truncate font-medium">
                      {item.prompt}
                    </div>
                    <div className="text-[11px] text-[#64748B] font-mono tabular-nums truncate mt-0.5">
                      {item.providerUsed} · {(item.durationMs / 1000).toFixed(1)}s
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
