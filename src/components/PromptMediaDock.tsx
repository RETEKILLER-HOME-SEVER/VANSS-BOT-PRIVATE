import { useRef } from 'react';
import {
  FileVideo,
  Globe,
  ImagePlus,
  Play,
  Plus,
  Sliders,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AspectRatio,
  ImageSize,
  ModelTier,
  ProviderId,
  QuickRetouchAction,
  StudioMode,
  VideoResolution,
} from '../types/studio';
import {
  formatBytes,
  readFileToMediaPayload,
  type ClientMediaFile,
} from '../utils/mediaFile';

interface PromptMediaDockProps {
  mode: StudioMode;
  provider: ProviderId;
  prompt: string;
  onPromptChange: (val: string) => void;
  modelTier: ModelTier;
  onModelTierChange: (tier: ModelTier) => void;
  aspectRatio: AspectRatio;
  onAspectRatioChange: (ratio: AspectRatio) => void;
  imageSize: ImageSize;
  onImageSizeChange: (size: ImageSize) => void;
  useGoogleSearch: boolean;
  onUseGoogleSearchChange: (val: boolean) => void;
  videoResolution: VideoResolution;
  onVideoResolutionChange: (res: VideoResolution) => void;
  durationSec: number;
  onDurationSecChange: (sec: number) => void;
  editBeforeAnimate: boolean;
  onEditBeforeAnimateChange: (val: boolean) => void;
  sourceImage: ClientMediaFile | null;
  onSourceImageChange: (file: ClientMediaFile | null) => void;
  referenceImages: ClientMediaFile[];
  onReferenceImagesChange: (files: ClientMediaFile[]) => void;
  sourceVideo: ClientMediaFile | null;
  onSourceVideoChange: (file: ClientMediaFile | null) => void;
  previousInteractionId: string;
  onClearPreviousInteraction: () => void;
  isBusy: boolean;
  onSubmit: () => void;
  onCancel: () => void;
  onQuickRetouch: (action: QuickRetouchAction) => void;
  onLocalError: (msg: string) => void;
}

const STANDARD_RATIOS: AspectRatio[] = ['1:1', '16:9', '9:16', '3:4', '4:3'];
const ULTRA_WIDE_RATIOS: AspectRatio[] = ['1:4', '4:1', '1:8', '8:1'];
const IMAGE_SIZES: ImageSize[] = ['1K', '2K', '4K'];
const VIDEO_RESOLUTIONS: VideoResolution[] = ['360p', '720p', '1080p', '4k'];

const QUICK_RETOUCH_BUTTONS: Array<{ action: QuickRetouchAction; label: string }> = [
  { action: 'sharpen-hd', label: 'Pertajam HD' },
  { action: 'brighten', label: 'Cerahkan' },
  { action: 'contrast', label: 'Kontras' },
  { action: 'grayscale', label: 'Hitam Putih' },
  { action: 'mirror', label: 'Cermin' },
];

export function PromptMediaDock({
  mode,
  provider,
  prompt,
  onPromptChange,
  modelTier,
  onModelTierChange,
  aspectRatio,
  onAspectRatioChange,
  imageSize,
  onImageSizeChange,
  useGoogleSearch,
  onUseGoogleSearchChange,
  videoResolution,
  onVideoResolutionChange,
  durationSec,
  onDurationSecChange,
  editBeforeAnimate,
  onEditBeforeAnimateChange,
  sourceImage,
  onSourceImageChange,
  referenceImages,
  onReferenceImagesChange,
  sourceVideo,
  onSourceVideoChange,
  previousInteractionId,
  onClearPreviousInteraction,
  isBusy,
  onSubmit,
  onCancel,
  onQuickRetouch,
  onLocalError,
}: PromptMediaDockProps) {
  const imageInputRef = useRef<HTMLInputElement>(null);
  const refInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  const isImageMode = mode === 'generate-image' || mode === 'edit-image';
  const isVideoMode = !isImageMode;
  const isGeminiCapable = provider === 'auto' || provider === 'gemini';
  const showUltraWide = isImageMode && isGeminiCapable && modelTier === 'pro';

  const handleImageUpload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    try {
      const parsed = await readFileToMediaPayload(file, 'image');
      onSourceImageChange(parsed);
    } catch (err) {
      onLocalError(err instanceof Error ? err.message : 'Gagal membaca file foto.');
    }
  };

  const handleRefUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    try {
      const remaining = Math.max(0, 6 - referenceImages.length);
      const added: ClientMediaFile[] = [];
      for (const file of Array.from(files).slice(0, remaining)) {
        added.push(await readFileToMediaPayload(file, 'image'));
      }
      onReferenceImagesChange([...referenceImages, ...added]);
    } catch (err) {
      onLocalError(err instanceof Error ? err.message : 'Gagal membaca gambar referensi.');
    }
  };

  const handleVideoUpload = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    try {
      const parsed = await readFileToMediaPayload(file, 'video');
      onSourceVideoChange(parsed);
    } catch (err) {
      onLocalError(err instanceof Error ? err.message : 'Gagal membaca file video.');
    }
  };

  const promptPlaceholder =
    mode === 'generate-image'
      ? 'Contoh: Potret studio arsitektur modern di tepi danau berkabut saat matahari terbit, pencahayaan dramatis, detail ultra tajam...'
      : mode === 'edit-image'
        ? 'Contoh: Ganti latar belakang menjadi jalanan Tokyo malam hari dengan hujan tipis sambil tetap mempertahankan wajah dan pakaian asli...'
        : mode === 'generate-video'
          ? 'Contoh: Kamera bergerak perlahan mendekati subjek, kelopak bunga sakura berguguran tertiup angin lembut, pencahayaan sinematik...'
          : mode === 'edit-video'
            ? 'Contoh: Ubah suasana pencahayaan menjadi senja keemasan dan ubah gaya visual menjadi animasi cat minyak...'
            : 'Contoh: Lanjutkan adegan dengan kamera mundur perlahan memperlihatkan lanskap pegunungan luas...';

  const submitLabel =
    mode === 'generate-image'
      ? 'Buat Foto'
      : mode === 'edit-image'
        ? 'Edit Foto AI'
        : mode === 'generate-video'
          ? 'Buat Video AI'
          : mode === 'edit-video'
            ? 'Edit Video AI'
            : 'Perpanjang Video AI';

  const videoRatios: AspectRatio[] =
    provider === 'kling' ? ['16:9', '9:16', '1:1'] : ['16:9', '9:16'];

  return (
    <section className="w-full xl:w-[410px] shrink-0 border-b xl:border-b-0 xl:border-r border-[#1E293B] bg-[#0E1420] p-5 flex flex-col gap-5">
      {/* Upload Sumber Foto (Edit Foto & Optional Image-to-Video) */}
      {(mode === 'edit-image' || mode === 'generate-video') && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-[#CBD5E1]">
              {mode === 'edit-image'
                ? 'Foto Sumber (Wajib)'
                : 'Frame Awal Video (Opsional · Image-to-Video)'}
            </label>
            {sourceImage && (
              <button
                type="button"
                onClick={() => onSourceImageChange(null)}
                className="text-xs text-red-400 hover:text-red-300 flex items-center gap-1 whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3" />
                Hapus
              </button>
            )}
          </div>

          <input
            ref={imageInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => {
              void handleImageUpload(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />

          {sourceImage ? (
            <div className="rounded-lg border border-[#1E293B] bg-[#090D16] p-2.5 flex items-center gap-3">
              <img
                src={sourceImage.previewUrl}
                alt={sourceImage.name || 'Sumber foto'}
                referrerPolicy="no-referrer"
                className="w-16 h-16 rounded object-cover border border-[#1E293B] shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-[#F8FAFC] truncate">
                  {sourceImage.name || 'foto-input.png'}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-[#64748B] mt-0.5">
                  {sourceImage.mimeType} · {formatBytes(sourceImage.sizeBytes)}
                </div>
                <button
                  type="button"
                  onClick={() => imageInputRef.current?.click()}
                  className="text-[11px] text-cyan-400 hover:text-cyan-300 mt-1 whitespace-nowrap"
                >
                  Ganti Foto
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => imageInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void handleImageUpload(e.dataTransfer.files);
              }}
              className="w-full rounded-lg border border-dashed border-[#334155] hover:border-cyan-500/60 bg-[#090D16]/60 px-4 py-5 flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
            >
              <Upload className="w-5 h-5 text-[#64748B]" />
              <span className="text-xs font-medium text-[#CBD5E1]">
                Klik atau seret foto ke sini
              </span>
              <span className="text-[11px] text-[#64748B]">
                JPG, PNG, atau WebP hingga 18 MB
              </span>
            </button>
          )}
        </div>
      )}

      {/* Sumber Video (Edit Video & Perpanjang Video) */}
      {(mode === 'edit-video' || mode === 'extend-video') && (
        <div className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-[#CBD5E1]">
              Sumber Video (Omni Flash)
            </label>
            {(sourceVideo || previousInteractionId) && (
              <button
                type="button"
                onClick={() => {
                  onSourceVideoChange(null);
                  onClearPreviousInteraction();
                }}
                className="text-xs text-red-400 hover:text-red-300 flex items-center gap-1 whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3" />
                Lepas Sumber
              </button>
            )}
          </div>

          {previousInteractionId && !sourceVideo && (
            <div className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 p-3 text-xs">
              <div className="font-medium text-cyan-300">
                Terhubung ke Video Sesi Gemini Sebelumnya
              </div>
              <div className="font-mono text-[11px] text-[#94A3B8] truncate mt-1">
                ID Interaksi: {previousInteractionId}
              </div>
            </div>
          )}

          <input
            ref={videoInputRef}
            type="file"
            accept="video/mp4,video/webm,video/quicktime"
            onChange={(e) => {
              void handleVideoUpload(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />

          {sourceVideo ? (
            <div className="rounded-lg border border-[#1E293B] bg-[#090D16] p-2.5 flex items-center gap-3">
              <div className="w-14 h-14 rounded bg-[#111827] border border-[#1E293B] flex items-center justify-center shrink-0">
                <FileVideo className="w-6 h-6 text-cyan-400" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-[#F8FAFC] truncate">
                  {sourceVideo.name || 'video-input.mp4'}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-[#64748B] mt-0.5">
                  {sourceVideo.mimeType} · {formatBytes(sourceVideo.sizeBytes)}
                </div>
                <button
                  type="button"
                  onClick={() => videoInputRef.current?.click()}
                  className="text-[11px] text-cyan-400 hover:text-cyan-300 mt-1"
                >
                  Ganti Video
                </button>
              </div>
            </div>
          ) : !previousInteractionId ? (
            <button
              type="button"
              onClick={() => videoInputRef.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void handleVideoUpload(e.dataTransfer.files);
              }}
              className="w-full rounded-lg border border-dashed border-[#334155] hover:border-cyan-500/60 bg-[#090D16]/60 px-4 py-5 flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
            >
              <FileVideo className="w-5 h-5 text-[#64748B]" />
              <span className="text-xs font-medium text-[#CBD5E1]">
                Unggah klip MP4 / WebM untuk diedit atau diperpanjang
              </span>
              <span className="text-[11px] text-[#64748B]">
                Atau pilih "Edit / Perpanjang" dari video hasil Gemini
              </span>
            </button>
          ) : null}
        </div>
      )}

      {/* Referensi Storyboard Tambahan (Khusus Video Gemini Omni Flash) */}
      {isVideoMode && isGeminiCapable && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <label className="text-xs font-medium text-[#94A3B8]">
              Gambar Referensi / Storyboard ({referenceImages.length}/6)
            </label>
            <input
              ref={refInputRef}
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => {
                void handleRefUpload(e.target.files);
                e.target.value = '';
              }}
              className="hidden"
            />
            {referenceImages.length < 6 && (
              <button
                type="button"
                onClick={() => refInputRef.current?.click()}
                className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Tambah Ref
              </button>
            )}
          </div>
          {referenceImages.length > 0 && (
            <div className="grid grid-cols-3 gap-2">
              {referenceImages.map((refImg, idx) => (
                <div
                  key={`${refImg.name}-${idx}`}
                  className="relative aspect-square rounded border border-[#1E293B] overflow-hidden bg-[#090D16]"
                >
                  <img
                    src={refImg.previewUrl}
                    alt={refImg.name || `Ref ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                  <button
                    type="button"
                    aria-label="Hapus referensi"
                    onClick={() =>
                      onReferenceImagesChange(
                        referenceImages.filter((_, i) => i !== idx),
                      )
                    }
                    className="absolute top-1 right-1 w-5 h-5 rounded bg-[#090D16]/85 text-[#F8FAFC] flex items-center justify-center hover:bg-red-600"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Prompt Instruksi */}
      <div className="flex flex-col gap-2">
        <label htmlFor="studio-prompt" className="text-xs font-medium text-[#CBD5E1]">
          {mode === 'edit-image' || mode === 'edit-video'
            ? 'Instruksi Pengeditan'
            : mode === 'extend-video'
              ? 'Arah Kelanjutan Adegan'
              : 'Prompt Deskripsi Visual'}
        </label>
        <textarea
          id="studio-prompt"
          rows={4}
          value={prompt}
          onChange={(e) => onPromptChange(e.target.value)}
          placeholder={promptPlaceholder}
          className="w-full rounded-lg border border-[#1E293B] focus:border-cyan-500 focus:outline-none bg-[#090D16] px-3.5 py-2.5 text-sm text-[#F8FAFC] placeholder-[#475569] resize-y leading-relaxed"
        />
      </div>

      {/* Parameter Model & Dimensi */}
      <div className="flex flex-col gap-4 border-t border-[#1E293B] pt-4">
        {/* Kualitas Model */}
        <div className="flex items-center justify-between gap-3">
          <span className="text-xs font-medium text-[#94A3B8]">Tingkat Model</span>
          <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#090D16] border border-[#1E293B]">
            <button
              type="button"
              onClick={() => onModelTierChange('standard')}
              className={`px-3 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                modelTier === 'standard'
                  ? 'bg-[#1E293B] text-[#F8FAFC] font-medium'
                  : 'text-[#64748B] hover:text-[#CBD5E1]'
              }`}
            >
              Standard
            </button>
            <button
              type="button"
              onClick={() => onModelTierChange('pro')}
              className={`px-3 py-1 text-xs rounded-md transition-colors whitespace-nowrap ${
                modelTier === 'pro'
                  ? 'bg-cyan-500/20 text-cyan-300 font-medium'
                  : 'text-[#64748B] hover:text-[#CBD5E1]'
              }`}
            >
              Pro (4K/HQ)
            </button>
          </div>
        </div>

        {/* Rasio Aspek */}
        <div className="flex flex-col gap-2">
          <span className="text-xs font-medium text-[#94A3B8]">Rasio Aspek</span>
          <div className="flex flex-wrap gap-1.5">
            {(isImageMode ? STANDARD_RATIOS : videoRatios).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => onAspectRatioChange(r)}
                className={`px-2.5 py-1.5 rounded-md border text-xs font-mono tabular-nums transition-colors whitespace-nowrap ${
                  aspectRatio === r
                    ? 'border-cyan-500/70 bg-cyan-500/15 text-cyan-300'
                    : 'border-[#1E293B] bg-[#090D16] text-[#94A3B8] hover:border-[#334155]'
                }`}
              >
                {r}
              </button>
            ))}
            {showUltraWide &&
              ULTRA_WIDE_RATIOS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => onAspectRatioChange(r)}
                  className={`px-2.5 py-1.5 rounded-md border text-xs font-mono tabular-nums transition-colors whitespace-nowrap ${
                    aspectRatio === r
                      ? 'border-cyan-500/70 bg-cyan-500/15 text-cyan-300'
                      : 'border-[#1E293B] bg-[#090D16] text-[#94A3B8] hover:border-[#334155]'
                  }`}
                >
                  {r}
                </button>
              ))}
          </div>
        </div>

        {/* Resolusi Gambar Pro (Nano Banana 2.1) */}
        {isImageMode && isGeminiCapable && modelTier === 'pro' && (
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-[#94A3B8]">
                Resolusi Output
              </span>
              <div className="flex gap-1.5">
                {IMAGE_SIZES.map((sz) => (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => onImageSizeChange(sz)}
                    className={`px-2.5 py-1 rounded border text-xs font-mono tabular-nums whitespace-nowrap ${
                      imageSize === sz
                        ? 'border-cyan-500/70 bg-cyan-500/15 text-cyan-300'
                        : 'border-[#1E293B] bg-[#090D16] text-[#94A3B8]'
                    }`}
                  >
                    {sz}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between gap-2 text-xs text-[#CBD5E1] cursor-pointer">
              <span className="flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-cyan-400" />
                Gunakan Google Web &amp; Image Search
              </span>
              <input
                type="checkbox"
                checked={useGoogleSearch}
                onChange={(e) => onUseGoogleSearchChange(e.target.checked)}
                className="accent-cyan-500 w-4 h-4 rounded"
              />
            </label>
          </div>
        )}

        {/* Opsi Video: Durasi & Resolusi */}
        {isVideoMode && (
          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#94A3B8] font-medium">Durasi Klip</span>
                <span className="font-mono tabular-nums text-cyan-300">
                  {durationSec} detik
                </span>
              </div>
              <input
                type="range"
                min={3}
                max={mode === 'extend-video' || referenceImages.length >= 2 ? 10 : 15}
                value={durationSec}
                onChange={(e) => onDurationSecChange(Number(e.target.value))}
                className="w-full accent-cyan-500 cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs font-medium text-[#94A3B8]">Resolusi</span>
              <div className="flex gap-1.5">
                {VIDEO_RESOLUTIONS.map((vr) => (
                  <button
                    key={vr}
                    type="button"
                    onClick={() => onVideoResolutionChange(vr)}
                    className={`px-2 py-1 rounded border text-xs font-mono tabular-nums whitespace-nowrap ${
                      videoResolution === vr
                        ? 'border-cyan-500/70 bg-cyan-500/15 text-cyan-300'
                        : 'border-[#1E293B] bg-[#090D16] text-[#94A3B8]'
                    }`}
                  >
                    {vr}
                  </button>
                ))}
              </div>
            </div>

            {mode === 'generate-video' && sourceImage && (provider === 'kling' || provider === 'auto') && (
              <label className="flex items-center justify-between gap-2 text-xs text-[#CBD5E1] cursor-pointer">
                <span>Pra-edit gambar sebelum animasi (Kling)</span>
                <input
                  type="checkbox"
                  checked={editBeforeAnimate}
                  onChange={(e) => onEditBeforeAnimateChange(e.target.checked)}
                  className="accent-cyan-500 w-4 h-4 rounded"
                />
              </label>
            )}
          </div>
        )}
      </div>

      {/* Tombol Eksekusi Utama */}
      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          disabled={isBusy}
          onClick={onSubmit}
          className="flex-1 py-2.5 px-4 rounded-lg bg-cyan-500 hover:bg-cyan-400 disabled:bg-cyan-500/40 disabled:cursor-not-allowed text-[#090D16] font-semibold text-sm transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
        >
          {isImageMode ? (
            <ImagePlus className="w-4 h-4 shrink-0" />
          ) : (
            <Play className="w-4 h-4 shrink-0" />
          )}
          <span>{isBusy ? 'Sedang Memproses...' : submitLabel}</span>
        </button>

        {isBusy && (
          <button
            type="button"
            onClick={onCancel}
            className="py-2.5 px-3.5 rounded-lg border border-red-500/50 text-red-300 hover:bg-red-950/30 text-xs font-medium whitespace-nowrap shrink-0"
          >
            Batal
          </button>
        )}
      </div>

      {/* Quick Retouch Lokal (Terpisah secara eksplisit dari Edit AI) */}
      {mode === 'edit-image' && (
        <div className="border-t border-[#1E293B] pt-4 flex flex-col gap-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#94A3B8]">
              Quick Retouch Lokal (Sharp · Tanpa Kuota API)
            </span>
            <Sliders className="w-3.5 h-3.5 text-[#64748B]" />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_RETOUCH_BUTTONS.map((btn) => (
              <button
                key={btn.action}
                type="button"
                disabled={isBusy || !sourceImage}
                onClick={() => onQuickRetouch(btn.action)}
                className="px-2.5 py-1.5 rounded-md border border-[#1E293B] bg-[#090D16] hover:border-[#334155] disabled:opacity-40 disabled:cursor-not-allowed text-xs text-[#CBD5E1] transition-colors whitespace-nowrap"
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
