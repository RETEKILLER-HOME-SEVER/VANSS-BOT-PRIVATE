import { useEffect, useState } from 'react';
import {
  Columns2,
  Download,
  Film,
  Image as ImageIcon,
  Loader2,
  Scissors,
  Video,
  Wand2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import type {
  ProviderId,
  StudioAssetResult,
  StudioMode,
  StudioStructuredError,
} from '../types/studio';
import type { ClientMediaFile } from '../utils/mediaFile';
import { BeforeAfterCompare } from './BeforeAfterCompare';
import { DiagnosticPanel } from './DiagnosticPanel';

interface StageViewportProps {
  mode: StudioMode;
  provider: ProviderId;
  isBusy: boolean;
  activeAsset: StudioAssetResult | null;
  sourceImage: ClientMediaFile | null;
  error: StudioStructuredError | null;
  onDismissError: () => void;
  onDownload: (asset: StudioAssetResult) => void;
  onSendToEditPhoto: (asset: StudioAssetResult) => void;
  onSendToAnimateVideo: (asset: StudioAssetResult) => void;
  onChainVideoAction: (asset: StudioAssetResult, targetMode: 'edit-video' | 'extend-video') => void;
}

export function StageViewport({
  mode,
  provider,
  isBusy,
  activeAsset,
  sourceImage,
  error,
  onDismissError,
  onDownload,
  onSendToEditPhoto,
  onSendToAnimateVideo,
  onChainVideoAction,
}: StageViewportProps) {
  const [elapsedSec, setElapsedSec] = useState(0);
  const [compareMode, setCompareMode] = useState(true);

  useEffect(() => {
    if (!isBusy) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [isBusy]);

  const canCompareBeforeAfter = Boolean(
    activeAsset?.mediaType === 'image' &&
      activeAsset.mode === 'edit-image' &&
      sourceImage?.previewUrl,
  );

  return (
    <main className="flex-1 min-w-0 bg-[#090D16] p-5 lg:p-6 flex flex-col gap-5 overflow-y-auto">
      {/* Banner Error / Catatan Fallback / Log Provider */}
      <DiagnosticPanel
        error={error}
        fallbackNotice={activeAsset?.fallbackNotice}
        attempts={error ? error.attempts : activeAsset?.attempts || []}
        onDismissError={onDismissError}
      />

      {/* Area Pratinjau Utama */}
      <div className="flex-1 min-h-[420px] rounded-xl border border-[#1E293B] bg-[#111827] p-5 flex flex-col justify-between gap-4">
        <AnimatePresence mode="wait">
          {isBusy ? (
            <motion.div
              key="loading-stage"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="flex-1 flex flex-col items-center justify-center text-center py-14 gap-3"
            >
              <Loader2 className="w-8 h-8 text-cyan-400 animate-spin" />
              <div className="text-base font-display font-semibold text-[#F8FAFC]">
                Memproses Permintaan pada Engine {provider.toUpperCase()}
              </div>
              <p className="text-xs text-[#94A3B8] max-w-md leading-relaxed">
                {mode.includes('video')
                  ? provider === 'free-action'
                    ? 'Menyutradarai 3–6 adegan aksi berurutan via AI gratis & merender klip MP4 dengan pergerakan kamera dinamis sesuai durasi.'
                    : 'Memproses video AI native (atau otomatis beralih ke Action Storyboard multi-adegan bila memakai OpenRouter saldo $0).'
                  : 'Menghubungi endpoint generasi & memvalidasi kualitas resolusi gambar.'}
              </p>
              <div className="text-xs font-mono tabular-nums text-cyan-300 mt-1">
                Waktu berjalan: {elapsedSec}s
              </div>
            </motion.div>
          ) : activeAsset ? (
            <motion.div
              key={activeAsset.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="flex flex-col gap-4 flex-1"
            >
              {/* Toolbar Atas Kanvas Hasil */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1E293B] pb-3.5">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#94A3B8] font-mono tabular-nums">
                  <span className="text-[#F8FAFC] font-medium">
                    {activeAsset.providerUsed}
                  </span>
                  <span aria-hidden="true">/</span>
                  <span className="text-cyan-300">{activeAsset.modelUsed}</span>
                  {activeAsset.width && activeAsset.height && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {activeAsset.width}×{activeAsset.height}px
                      </span>
                    </>
                  )}
                  {activeAsset.durationSec && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {activeAsset.durationSec}s ({activeAsset.resolution || '720p'})
                      </span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span>{(activeAsset.durationMs / 1000).toFixed(1)}s proses</span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canCompareBeforeAfter && (
                    <button
                      type="button"
                      onClick={() => setCompareMode((v) => !v)}
                      className={`px-3 py-1.5 rounded-lg border text-xs font-medium flex items-center gap-1.5 whitespace-nowrap ${
                        compareMode
                          ? 'border-cyan-500/60 bg-cyan-500/15 text-cyan-300'
                          : 'border-[#1E293B] bg-[#090D16] text-[#CBD5E1]'
                      }`}
                    >
                      <Columns2 className="w-3.5 h-3.5" />
                      <span>{compareMode ? 'Lihat Hasil Akhir' : 'Bandingkan Slider'}</span>
                    </button>
                  )}

                  {activeAsset.mediaType === 'image' && (
                    <>
                      <button
                        type="button"
                        onClick={() => onSendToEditPhoto(activeAsset)}
                        className="px-3 py-1.5 rounded-lg border border-[#1E293B] hover:border-[#334155] bg-[#090D16] text-xs text-[#E2E8F0] flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Wand2 className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Edit Foto Ini</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onSendToAnimateVideo(activeAsset)}
                        className="px-3 py-1.5 rounded-lg border border-[#1E293B] hover:border-[#334155] bg-[#090D16] text-xs text-[#E2E8F0] flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Video className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Animasikan ke Video</span>
                      </button>
                    </>
                  )}

                  {activeAsset.mediaType === 'video' && activeAsset.interactionId && (
                    <>
                      <button
                        type="button"
                        onClick={() => onChainVideoAction(activeAsset, 'edit-video')}
                        className="px-3 py-1.5 rounded-lg border border-[#1E293B] hover:border-[#334155] bg-[#090D16] text-xs text-[#E2E8F0] flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Film className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Edit Video Lanjutan</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onChainVideoAction(activeAsset, 'extend-video')}
                        className="px-3 py-1.5 rounded-lg border border-[#1E293B] hover:border-[#334155] bg-[#090D16] text-xs text-[#E2E8F0] flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Scissors className="w-3.5 h-3.5 text-cyan-400" />
                        <span>Perpanjang Klip</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => onDownload(activeAsset)}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-[#090D16] font-semibold text-xs flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Unduh</span>
                  </button>
                </div>
              </div>

              {/* Media Output */}
              <div className="flex-1 flex items-center justify-center rounded-lg bg-[#090D16] border border-[#1E293B] p-3 overflow-hidden">
                {activeAsset.mediaType === 'image' ? (
                  canCompareBeforeAfter && compareMode && sourceImage ? (
                    <BeforeAfterCompare
                      beforeUrl={sourceImage.previewUrl}
                      afterUrl={activeAsset.dataUrl}
                      alt={activeAsset.prompt}
                    />
                  ) : (
                    <img
                      src={activeAsset.dataUrl}
                      alt={activeAsset.prompt}
                      referrerPolicy="no-referrer"
                      className="max-h-[580px] w-auto max-w-full rounded object-contain"
                    />
                  )
                ) : (
                  <video
                    src={activeAsset.dataUrl}
                    controls
                    autoPlay
                    loop
                    playsInline
                    className="max-h-[580px] w-auto max-w-full rounded bg-black"
                  />
                )}
              </div>

              {/* Prompt & Caption Output */}
              <div className="text-xs text-[#94A3B8] flex flex-col gap-1">
                <div>
                  <span className="text-[#CBD5E1] font-medium">Prompt: </span>
                  <span>{activeAsset.prompt}</span>
                </div>
                {activeAsset.captionText && (
                  <div>
                    <span className="text-[#CBD5E1] font-medium">Catatan Model: </span>
                    <span>{activeAsset.captionText}</span>
                  </div>
                )}
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="empty-stage"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex-1 flex flex-col items-center justify-center text-center py-14 px-4 gap-3"
            >
              <div className="w-12 h-12 rounded-xl border border-[#1E293B] bg-[#090D16] flex items-center justify-center text-cyan-400">
                {mode.includes('video') ? (
                  <Video className="w-6 h-6" />
                ) : mode === 'edit-image' ? (
                  <Wand2 className="w-6 h-6" />
                ) : (
                  <ImageIcon className="w-6 h-6" />
                )}
              </div>
              <h3 className="text-lg font-display font-semibold text-[#F8FAFC] text-balance max-w-md">
                {mode === 'generate-image'
                  ? 'Buat Foto AI Resolusi Tinggi'
                  : mode === 'edit-image'
                    ? 'Edit Foto dengan Presisi Subjek'
                    : mode === 'generate-video'
                      ? 'Generasi Video AI Native'
                      : mode === 'edit-video'
                        ? 'Sunting Video Secara Multimodal'
                        : 'Perpanjang Durasi Klip Video'}
              </h3>
              <p className="text-xs text-[#94A3B8] max-w-md leading-relaxed">
                {mode === 'generate-image'
                  ? 'Pilih rasio aspek dan tuliskan deskripsi visual pada panel kontrol. Mendukung Model ZANG (OpenRouter), Model ZAHRA (Kling AI), Action Storyboard gratis, serta Google Gemini.'
                  : mode === 'edit-image'
                    ? 'Unggah foto referensi lalu ketik instruksi perubahan. Mendukung edit langsung maupun Vision Gratis (:free) agar subjek tetap terjaga.'
                    : 'Mendukung Kling AI (Model ZAHRA), OpenRouter (Model ZANG), dan Action Storyboard (multi-adegan aksi berurutan dengan durasi penuh, bukan sekadar 1 foto digeser).'}
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </main>
  );
}
