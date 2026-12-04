import crypto from 'node:crypto';
import type {
  ConcreteProviderId,
  ProviderAttempt,
  ProviderStatusInfo,
  StudioAssetResult,
  StudioJobRequest,
  StudioStructuredError,
} from '../../src/types/studio.ts';
import {
  describeImageWithFreeVision,
  generateActionKeyframeBuffers,
  generateFreeImageMultiTier,
  planActionStoryboard,
} from '../providers/freeAi.ts';
import {
  generateOrEditGeminiImage,
  isGeminiConfigured,
  runGeminiOmniVideo,
} from '../providers/gemini.ts';
import {
  generateKlingVideo,
  generateOrEditKlingImage,
  isKlingConfigured,
} from '../providers/kling.ts';
import {
  generateOpenRouterVideo,
  generateOrEditOpenRouterImage,
  isOpenRouterConfigured,
} from '../providers/openrouter.ts';
import {
  generatePollinationsImage,
  isPollinationsKeyConfigured,
} from '../providers/pollinations.ts';
import { renderActionStoryboardVideo } from './actionVideoComposer.ts';
import { ProviderError } from './errors.ts';

export function getProviderStatuses(): ProviderStatusInfo[] {
  const orReady = isOpenRouterConfigured();
  const klingReady = isKlingConfigured();
  const gemReady = isGeminiConfigured();
  const pollKeyReady = isPollinationsKeyConfigured();

  return [
    {
      id: 'openrouter',
      label: 'OpenRouter',
      alias: 'Model ZANG',
      configured: orReady,
      envVars: ['OPENROUTER_API_KEY'],
      capabilities: {
        image: true,
        imageEdit: true,
        video: true,
        videoEdit: false,
        videoExtend: false,
      },
      note: orReady
        ? 'Kunci OpenRouter aktif. Bila saldo $0, otomatis memakai model :free (Vision & Action Director) + generator gratis.'
        : 'Set OPENROUTER_API_KEY di Settings > Secrets untuk mengaktifkan Model ZANG (gratis atau berbayar).',
    },
    {
      id: 'kling',
      label: 'Kling AI',
      alias: 'Model ZAHRA',
      configured: klingReady,
      envVars: ['KLING_ACCESS_KEY', 'KLING_SECRET_KEY', 'KLING_BASE_URL'],
      capabilities: {
        image: true,
        imageEdit: true,
        video: true,
        videoEdit: false,
        videoExtend: false,
      },
      note: klingReady
        ? 'Kunci Kling AI aktif untuk gambar, edit gambar, dan video native (text2video / image2video).'
        : 'Set KLING_ACCESS_KEY (+ KLING_SECRET_KEY atau KLING_BASE_URL) di Settings > Secrets.',
    },
    {
      id: 'free-action',
      label: 'Action Storyboard',
      alias: 'AI Gratis + FFmpeg',
      configured: true,
      envVars: ['OPENROUTER_API_KEY', 'POLLINATIONS_API_KEY'],
      capabilities: {
        image: true,
        imageEdit: true,
        video: true,
        videoEdit: false,
        videoExtend: false,
      },
      note: 'Selalu aktif tanpa kuota berbayar. Merangkai 3–6 adegan aksi berurutan (bukan 1 foto digeser) sesuai prompt & durasi.',
    },
    {
      id: 'pollinations',
      label: 'Pollinations',
      alias: 'Gambar Gratis',
      configured: true,
      envVars: ['POLLINATIONS_API_KEY'],
      capabilities: {
        image: true,
        imageEdit: false,
        video: false,
        videoEdit: false,
        videoExtend: false,
      },
      note: pollKeyReady
        ? 'POLLINATIONS_API_KEY aktif (gen.pollinations.ai cepat + AI Horde backup).'
        : 'Aktif gratis (Pollinations + AI Horde otomatis jika rate-limit).',
    },
    {
      id: 'gemini',
      label: 'Google Gemini',
      alias: 'Nano Banana & Omni',
      configured: gemReady,
      envVars: ['GEMINI_API_KEY'],
      capabilities: {
        image: true,
        imageEdit: true,
        video: true,
        videoEdit: true,
        videoExtend: true,
      },
      note: gemReady
        ? 'Kunci server terdeteksi. Model gambar/video Gemini memerlukan API key dengan billing aktif.'
        : 'Opsional: memerlukan GEMINI_API_KEY berbayar di Settings > Secrets.',
    },
  ];
}

function validateRequest(req: StudioJobRequest): void {
  if (!req.prompt || !req.prompt.trim()) {
    throw new ProviderError({
      provider: req.provider,
      statusCode: 400,
      errorCode: 'EMPTY_PROMPT',
      message: 'Prompt instruksi tidak boleh kosong.',
      hint: 'Tuliskan deskripsi visual atau instruksi pengeditan yang jelas sebelum menjalankan proses.',
    });
  }

  if (req.mode === 'edit-image' && !req.sourceImage?.data) {
    throw new ProviderError({
      provider: req.provider,
      statusCode: 400,
      errorCode: 'MISSING_SOURCE_IMAGE',
      message: 'Mode Edit Foto memerlukan gambar sumber.',
      hint: 'Unggah foto terlebih dahulu atau kirim hasil foto sebelumnya ke mode Edit Foto.',
    });
  }

  if (
    (req.mode === 'edit-video' || req.mode === 'extend-video') &&
    !req.sourceVideo?.data &&
    !req.previousInteractionId
  ) {
    throw new ProviderError({
      provider: req.provider,
      statusCode: 400,
      errorCode: 'MISSING_SOURCE_VIDEO',
      message: 'Mode Edit / Perpanjang Video memerlukan klip video sumber atau hasil video Gemini sebelumnya.',
      hint: 'Unggah file MP4/WebM atau pilih "Edit / Perpanjang" langsung dari video hasil Gemini Omni Flash.',
    });
  }
}

function isProviderConfigured(id: ConcreteProviderId): boolean {
  switch (id) {
    case 'gemini':
      return isGeminiConfigured();
    case 'openrouter':
      return isOpenRouterConfigured();
    case 'kling':
      return isKlingConfigured();
    case 'pollinations':
    case 'free-action':
      return true;
  }
}

async function runFreeActionPipeline(
  req: StudioJobRequest,
  reasonNote?: string,
): Promise<
  Omit<StudioAssetResult, 'id' | 'durationMs' | 'attempts' | 'createdAt' | 'fallbackNotice'>
> {
  if (req.mode === 'generate-image') {
    const res = await generateFreeImageMultiTier({
      prompt: req.prompt,
      aspectRatio: req.aspectRatio,
    });
    return {
      mode: req.mode,
      mediaType: 'image',
      dataUrl: `data:${res.mimeType};base64,${res.buffer.toString('base64')}`,
      mimeType: res.mimeType,
      prompt: req.prompt,
      providerUsed: 'free-action',
      modelUsed: res.modelUsed,
      width: res.width,
      height: res.height,
      captionText: reasonNote || res.note,
    };
  }

  if (req.mode === 'edit-image') {
    if (!req.sourceImage?.data) {
      throw new ProviderError({
        provider: 'free-action',
        statusCode: 400,
        errorCode: 'MISSING_SOURCE_IMAGE',
        message: 'Edit foto memerlukan gambar sumber.',
      });
    }
    const visionPrompt = await describeImageWithFreeVision(
      req.sourceImage,
      req.prompt,
      'edit',
    );
    const effectivePrompt =
      visionPrompt ||
      `Recreate photo preserving subject identity and pose with exact edit applied: ${req.prompt.trim()}`;
    const res = await generateFreeImageMultiTier({
      prompt: effectivePrompt,
      aspectRatio: req.aspectRatio,
    });
    return {
      mode: req.mode,
      mediaType: 'image',
      dataUrl: `data:${res.mimeType};base64,${res.buffer.toString('base64')}`,
      mimeType: res.mimeType,
      prompt: req.prompt,
      providerUsed: 'free-action',
      modelUsed: visionPrompt
        ? `openrouter-vision-free + ${res.modelUsed}`
        : `free-edit + ${res.modelUsed}`,
      width: res.width,
      height: res.height,
      captionText:
        reasonNote ||
        (visionPrompt
          ? 'Diedit menggunakan OpenRouter Vision Gratis (:free) + Generator Gambar Gratis.'
          : 'Diedit menggunakan Generator Gambar Gratis (tambahkan OPENROUTER_API_KEY agar Vision :free membaca detail foto asli dengan presisi lebih tinggi).'),
    };
  }

  // Video Generation: PRIORITASKAN Real AI Diffusion Video (Pollinations Video / LTX-Video / Wan 2.2 ZeroGPU) agar orang & produk benar-benar bergerak!
  const targetDur = Math.min(20, Math.max(3, Math.round(req.durationSec || 6)));
  const plan = await planActionStoryboard({
    prompt: req.prompt,
    durationSec: targetDur,
    sourceImage: req.sourceImage,
  });

  try {
    const { generateFreeRealAiMotionVideo } = await import('../providers/freeVideoAi.ts');
    const realAiVid = await generateFreeRealAiMotionVideo({
      beats: plan.beats,
      rawPrompt: req.prompt,
      durationSec: targetDur,
      aspectRatio: req.aspectRatio,
      resolution: req.videoResolution,
      sourceImage: req.sourceImage,
    });
    return {
      mode: req.mode,
      mediaType: 'video',
      dataUrl: `data:${realAiVid.mimeType};base64,${realAiVid.buffer.toString('base64')}`,
      mimeType: realAiVid.mimeType,
      prompt: req.prompt,
      providerUsed: 'free-action',
      modelUsed: `${realAiVid.modelUsed} + ${plan.directorUsed}`,
      width: realAiVid.width,
      height: realAiVid.height,
      durationSec: realAiVid.durationSec,
      resolution: `${realAiVid.width}x${realAiVid.height}`,
      captionText:
        reasonNote ||
        `Video AI gerak nyata (${realAiVid.modelUsed}, ${realAiVid.clipCount} klip berkelanjutan) berdurasi ${realAiVid.durationSec} detik.`,
    };
  } catch {
    // Fallback terakhir hanya bila ZeroGPU & Pollinations Video sedang down/antre penuh
  }

  const keyframes = await generateActionKeyframeBuffers({
    beats: plan.beats,
    aspectRatio: req.aspectRatio,
    sourceImage: req.sourceImage,
  });

  const rendered = await renderActionStoryboardVideo({
    frames: keyframes.frames,
    beats: plan.beats,
    durationSec: targetDur,
    aspectRatio: req.aspectRatio,
    resolution: req.videoResolution,
  });

  return {
    mode: req.mode,
    mediaType: 'video',
    dataUrl: `data:${rendered.mimeType};base64,${rendered.buffer.toString('base64')}`,
    mimeType: rendered.mimeType,
    prompt: req.prompt,
    providerUsed: 'free-action',
    modelUsed: `${plan.directorUsed} (${keyframes.frames.length} adegan aksi)`,
    width: rendered.width,
    height: rendered.height,
    durationSec: rendered.durationSec,
    resolution: `${rendered.width}x${rendered.height}`,
    captionText:
      reasonNote ||
      `Video dirangkai dari ${keyframes.frames.length} adegan aksi berbeda (${keyframes.sourcesUsed.join(', ')}) dengan durasi ${rendered.durationSec} detik.`,
  };
}

async function invokeConcreteProvider(
  providerId: ConcreteProviderId,
  req: StudioJobRequest,
): Promise<Omit<StudioAssetResult, 'id' | 'durationMs' | 'attempts' | 'createdAt' | 'fallbackNotice'>> {
  if (providerId === 'free-action') {
    if (req.mode === 'edit-video' || req.mode === 'extend-video') {
      throw new ProviderError({
        provider: 'free-action',
        statusCode: 400,
        errorCode: 'UNSUPPORTED_CAPABILITY',
        message: 'Edit Video & Perpanjang Video lanjutan memerlukan Google Gemini Omni Flash (kunci berbayar).',
        hint: 'Gunakan mode Generate Video untuk membuat video aksi gratis sesuai prompt & durasi.',
      });
    }
    return runFreeActionPipeline(req);
  }

  if (req.mode === 'generate-image' || req.mode === 'edit-image') {
    if (providerId === 'pollinations') {
      if (req.mode === 'edit-image') {
        throw new ProviderError({
          provider: 'pollinations',
          statusCode: 400,
          errorCode: 'UNSUPPORTED_CAPABILITY',
          message: 'Pollinations hanya untuk Text-to-Image. Gunakan "Action Storyboard", "OpenRouter", atau "Kling AI" untuk Edit Foto.',
        });
      }
      const res = await generateFreeImageMultiTier({
        prompt: req.prompt,
        aspectRatio: req.aspectRatio,
      });
      return {
        mode: req.mode,
        mediaType: 'image',
        dataUrl: `data:${res.mimeType};base64,${res.buffer.toString('base64')}`,
        mimeType: res.mimeType,
        prompt: req.prompt,
        providerUsed: 'pollinations',
        modelUsed: res.modelUsed,
        width: res.width,
        height: res.height,
        captionText: res.note,
      };
    }

    if (providerId === 'gemini') {
      const res = await generateOrEditGeminiImage({
        prompt: req.prompt,
        modelTier: req.modelTier,
        aspectRatio: req.aspectRatio,
        imageSize: req.imageSize,
        useGoogleSearch: req.useGoogleSearch,
        sourceImage: req.mode === 'edit-image' ? req.sourceImage : null,
      });
      return {
        mode: req.mode,
        mediaType: 'image',
        dataUrl: `data:${res.mimeType};base64,${res.buffer.toString('base64')}`,
        mimeType: res.mimeType,
        prompt: req.prompt,
        providerUsed: 'gemini',
        modelUsed: res.modelUsed,
        width: res.width,
        height: res.height,
        captionText: res.captionText,
      };
    }

    if (providerId === 'openrouter') {
      try {
        const res = await generateOrEditOpenRouterImage({
          prompt: req.prompt,
          modelTier: req.modelTier,
          aspectRatio: req.aspectRatio,
          sourceImage: req.mode === 'edit-image' ? req.sourceImage : null,
        });
        return {
          mode: req.mode,
          mediaType: 'image',
          dataUrl: `data:${res.mimeType};base64,${res.buffer.toString('base64')}`,
          mimeType: res.mimeType,
          prompt: req.prompt,
          providerUsed: 'openrouter',
          modelUsed: res.modelUsed,
          width: res.width,
          height: res.height,
          captionText: res.captionText,
        };
      } catch (err) {
        // Jika memakai OpenRouter API key gratisan (saldo $0 / 402), alihkan otomatis ke model :free + generator gratis!
        if (err instanceof ProviderError && (err.statusCode === 402 || err.errorCode === 'INSUFFICIENT_CREDITS')) {
          return runFreeActionPipeline(
            req,
            'Akun OpenRouter bersaldo $0 — otomatis memakai mode gratis (:free Vision/Prompt + Pollinations/AI Horde).',
          );
        }
        throw err;
      }
    }

    const res = await generateOrEditKlingImage({
      prompt: req.prompt,
      modelTier: req.modelTier,
      aspectRatio: req.aspectRatio,
      sourceImage: req.mode === 'edit-image' ? req.sourceImage : null,
    });
    return {
      mode: req.mode,
      mediaType: 'image',
      dataUrl: `data:${res.mimeType};base64,${res.buffer.toString('base64')}`,
      mimeType: res.mimeType,
      prompt: req.prompt,
      providerUsed: 'kling',
      modelUsed: res.modelUsed,
      width: res.width,
      height: res.height,
    };
  }

  // Video modes
  if (providerId === 'pollinations') {
    const res = await generatePollinationsImage({
      prompt: req.prompt,
      aspectRatio: req.aspectRatio,
    });
    void res;
    throw new ProviderError({
      provider: 'pollinations',
      statusCode: 400,
      errorCode: 'UNSUPPORTED_CAPABILITY',
      message: 'Pilih "Action Storyboard (Gratis)" untuk membuat video aksi gratis, atau "Kling AI" / "OpenRouter".',
    });
  }

  if (req.mode === 'edit-video' || req.mode === 'extend-video') {
    if (providerId !== 'gemini') {
      throw new ProviderError({
        provider: providerId,
        statusCode: 400,
        errorCode: 'UNSUPPORTED_CAPABILITY',
        message: 'Edit Video & Perpanjang Video saat ini hanya didukung oleh Google Gemini Omni Flash (gemini-omni-1.2-flash).',
        hint: 'Pilih engine Google Gemini atau Auto untuk mengedit maupun memperpanjang klip video.',
      });
    }
    const res = await runGeminiOmniVideo({
      mode: req.mode,
      prompt: req.prompt,
      aspectRatio: req.aspectRatio,
      durationSec: req.durationSec,
      resolution: req.videoResolution,
      sourceImage: req.sourceImage,
      referenceImages: req.referenceImages,
      sourceVideo: req.sourceVideo,
      previousInteractionId: req.previousInteractionId,
    });
    return {
      mode: req.mode,
      mediaType: 'video',
      dataUrl: `data:${res.mimeType};base64,${res.buffer.toString('base64')}`,
      mimeType: res.mimeType,
      prompt: req.prompt,
      providerUsed: 'gemini',
      modelUsed: res.modelUsed,
      durationSec: res.durationSec,
      resolution: res.resolution,
      interactionId: res.interactionId,
    };
  }

  // generate-video
  if (providerId === 'gemini') {
    const res = await runGeminiOmniVideo({
      mode: 'generate-video',
      prompt: req.prompt,
      aspectRatio: req.aspectRatio,
      durationSec: req.durationSec,
      resolution: req.videoResolution,
      sourceImage: req.sourceImage,
      referenceImages: req.referenceImages,
    });
    return {
      mode: req.mode,
      mediaType: 'video',
      dataUrl: `data:${res.mimeType};base64,${res.buffer.toString('base64')}`,
      mimeType: res.mimeType,
      prompt: req.prompt,
      providerUsed: 'gemini',
      modelUsed: res.modelUsed,
      durationSec: res.durationSec,
      resolution: res.resolution,
      interactionId: res.interactionId,
    };
  }

  if (providerId === 'kling') {
    const res = await generateKlingVideo({
      prompt: req.prompt,
      modelTier: req.modelTier,
      aspectRatio: req.aspectRatio,
      durationSec: req.durationSec,
      sourceImage: req.sourceImage,
      editBeforeAnimate: req.editBeforeAnimate,
    });
    return {
      mode: req.mode,
      mediaType: 'video',
      dataUrl: `data:${res.mimeType};base64,${res.buffer.toString('base64')}`,
      mimeType: res.mimeType,
      prompt: req.prompt,
      providerUsed: 'kling',
      modelUsed: res.modelUsed,
      durationSec: res.durationSec,
      resolution: res.resolution,
    };
  }

  // OpenRouter video: coba /api/v1/videos native dulu; bila saldo $0 (402), pakai OpenRouter :free Action Storyboard + Multi-Keyframe!
  try {
    const res = await generateOpenRouterVideo({
      prompt: req.prompt,
      aspectRatio: req.aspectRatio,
      durationSec: req.durationSec,
      resolution: req.videoResolution,
      sourceImage: req.sourceImage,
    });
    return {
      mode: req.mode,
      mediaType: 'video',
      dataUrl: `data:${res.mimeType};base64,${res.buffer.toString('base64')}`,
      mimeType: res.mimeType,
      prompt: req.prompt,
      providerUsed: 'openrouter',
      modelUsed: res.modelUsed,
      durationSec: res.durationSec,
      resolution: res.resolution,
    };
  } catch (err) {
    if (err instanceof ProviderError && (err.statusCode === 402 || err.errorCode === 'INSUFFICIENT_CREDITS')) {
      return runFreeActionPipeline(
        req,
        'Akun OpenRouter bersaldo $0 — otomatis menyutradarai multi-adegan aksi via model :free + generator gratis sesuai durasi.',
      );
    }
    throw err;
  }
}

function getAutoChainForMode(mode: StudioJobRequest['mode']): ConcreteProviderId[] {
  switch (mode) {
    case 'generate-image':
      return ['kling', 'openrouter', 'gemini', 'free-action'];
    case 'edit-image':
      return ['kling', 'openrouter', 'gemini', 'free-action'];
    case 'generate-video':
      return ['kling', 'openrouter', 'gemini', 'free-action'];
    case 'edit-video':
    case 'extend-video':
      return ['gemini'];
  }
}

export async function executeStudioJob(
  req: StudioJobRequest,
): Promise<
  | { ok: true; result: StudioAssetResult }
  | { ok: false; statusCode: number; error: StudioStructuredError }
> {
  const startedAt = Date.now();
  const attempts: ProviderAttempt[] = [];

  try {
    validateRequest(req);
  } catch (err) {
    const pe =
      err instanceof ProviderError
        ? err
        : new ProviderError({
            provider: req.provider,
            statusCode: 400,
            errorCode: 'INVALID_REQUEST',
            message: err instanceof Error ? err.message : String(err),
          });
    return {
      ok: false,
      statusCode: pe.statusCode,
      error: {
        provider: pe.provider,
        statusCode: pe.statusCode,
        errorCode: pe.errorCode,
        message: pe.message,
        hint: pe.hint,
        attempts: [pe.toAttempt()],
      },
    };
  }

  const chain: ConcreteProviderId[] =
    req.provider === 'auto' ? getAutoChainForMode(req.mode) : [req.provider];

  let firstFailure: ProviderError | null = null;

  for (let i = 0; i < chain.length; i++) {
    const pid = chain[i];

    if (req.provider === 'auto' && !isProviderConfigured(pid)) {
      attempts.push({
        provider: pid,
        status: 'skipped',
        errorCode: 'KEY_NOT_CONFIGURED',
        message: `Key server untuk ${pid} belum diatur di environment.`,
      });
      continue;
    }

    const stepStart = Date.now();
    try {
      const output = await invokeConcreteProvider(pid, req);
      const stepMs = Date.now() - stepStart;

      attempts.push({
        provider: pid,
        model: output.modelUsed,
        status: 'success',
        statusCode: 200,
        message: `Berhasil memproses menggunakan ${output.modelUsed}.`,
        durationMs: stepMs,
      });

      const failedPrior = attempts.filter((a) => a.status === 'failed');
      const fallbackNotice =
        req.provider === 'auto' && failedPrior.length > 0
          ? `Dialihkan ke ${output.providerUsed} (${output.modelUsed}) setelah ${failedPrior
              .map((a) => `${a.provider}: ${a.errorCode || a.statusCode}`)
              .join('; ')}.`
          : undefined;

      return {
        ok: true,
        result: {
          ...output,
          id: crypto.randomUUID(),
          durationMs: Date.now() - startedAt,
          attempts,
          fallbackNotice,
          createdAt: Date.now(),
        },
      };
    } catch (err) {
      const stepMs = Date.now() - stepStart;
      const pe =
        err instanceof ProviderError
          ? err
          : new ProviderError({
              provider: pid,
              statusCode: 500,
              errorCode: 'UNEXPECTED_ERROR',
              message: err instanceof Error ? err.message : String(err),
            });
      if (!firstFailure) firstFailure = pe;
      attempts.push(pe.toAttempt(stepMs));

      if (req.provider !== 'auto') {
        return {
          ok: false,
          statusCode: pe.statusCode,
          error: {
            provider: pe.provider,
            statusCode: pe.statusCode,
            errorCode: pe.errorCode,
            message: pe.message,
            hint: pe.hint,
            attempts,
          },
        };
      }
    }
  }

  const lastFail =
    [...attempts].reverse().find((a) => a.status === 'failed') ?? null;

  const fallbackErr =
    firstFailure ??
    new ProviderError({
      provider: 'auto',
      statusCode: 400,
      errorCode: 'NO_CONFIGURED_PROVIDER',
      message: 'Semua provider yang dicoba gagal memproses permintaan.',
      hint: 'Periksa koneksi atau tambahkan API key OpenRouter / Kling AI / Pollinations pada Settings > Secrets.',
    });

  return {
    ok: false,
    statusCode: fallbackErr.statusCode,
    error: {
      provider: lastFail?.provider || fallbackErr.provider,
      statusCode: fallbackErr.statusCode,
      errorCode: fallbackErr.errorCode,
      message: fallbackErr.message,
      hint: fallbackErr.hint,
      attempts,
    },
  };
}
