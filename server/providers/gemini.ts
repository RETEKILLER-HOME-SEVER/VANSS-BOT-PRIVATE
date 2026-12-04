import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import type {
  AspectRatio,
  ImageSize,
  MediaInputPayload,
  ModelTier,
  VideoResolution,
} from '../../src/types/studio.ts';
import { getEnvSecret, ProviderError } from '../services/errors.ts';
import { aspectRatioToDimensions, normalizeAndEnhanceOutput } from '../services/sharpUtils.ts';

export function isGeminiConfigured(): boolean {
  return Boolean(getEnvSecret('GEMINI_API_KEY'));
}

function createGeminiClient(): GoogleGenAI {
  const apiKey = getEnvSecret('GEMINI_API_KEY');
  if (!apiKey) {
    throw new ProviderError({
      provider: 'gemini',
      statusCode: 401,
      errorCode: 'GEMINI_KEY_MISSING',
      message: 'GEMINI_API_KEY belum dikonfigurasi pada server.',
      hint: 'Tambahkan GEMINI_API_KEY yang valid (billing aktif untuk model gambar/video) di panel Settings > Secrets.',
    });
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function mapGeminiSdkError(err: unknown, model: string): ProviderError {
  if (err instanceof ProviderError) return err;
  const rawMsg = err instanceof Error ? err.message : String(err);
  const statusMatch = rawMsg.match(/\b(400|401|403|404|429|500|503)\b/);
  const statusCode = statusMatch ? Number(statusMatch[1]) : 500;

  if (/API_KEY_INVALID|INVALID_ARGUMENT.*key|401/i.test(rawMsg)) {
    return new ProviderError({
      provider: 'gemini',
      model,
      statusCode: 400,
      errorCode: 'API_KEY_INVALID',
      message: `API Key Google Gemini tidak valid: ${rawMsg}`,
      hint: 'Periksa kembali GEMINI_API_KEY Anda di panel Settings > Secrets.',
    });
  }
  if (/PERMISSION_DENIED|403/i.test(rawMsg)) {
    return new ProviderError({
      provider: 'gemini',
      model,
      statusCode: 403,
      errorCode: 'PERMISSION_DENIED',
      message: `Akses model ${model} ditolak oleh Gemini API: ${rawMsg}`,
      hint: 'Model foto/video Gemini memerlukan API key berbayar dengan billing aktif di Settings > Secrets.',
    });
  }
  if (/RESOURCE_EXHAUSTED|429|quota/i.test(rawMsg)) {
    return new ProviderError({
      provider: 'gemini',
      model,
      statusCode: 429,
      errorCode: 'RESOURCE_EXHAUSTED',
      message: `Kuota Gemini API untuk ${model} habis atau dibatasi (429): ${rawMsg}`,
      hint: 'Tingkatkan ke kunci API berbayar di panel Settings > Secrets atau pilih provider lain.',
    });
  }
  if (/NOT_FOUND|404/i.test(rawMsg)) {
    return new ProviderError({
      provider: 'gemini',
      model,
      statusCode: 404,
      errorCode: 'NOT_FOUND',
      message: `Model ${model} tidak ditemukan atau tidak tersedia untuk key ini: ${rawMsg}`,
      hint: 'Pastikan paket @google/genai terbaru terpasang dan API key mendukung model ini.',
    });
  }

  return new ProviderError({
    provider: 'gemini',
    model,
    statusCode,
    errorCode: 'GEMINI_UPSTREAM_ERROR',
    message: rawMsg,
    hint: 'Periksa prompt, format media input, atau kuota API key Gemini di Settings > Secrets.',
  });
}

export async function generateOrEditGeminiImage(opts: {
  prompt: string;
  modelTier?: ModelTier;
  aspectRatio?: AspectRatio;
  imageSize?: ImageSize;
  useGoogleSearch?: boolean;
  sourceImage?: MediaInputPayload | null;
}): Promise<{
  buffer: Buffer;
  mimeType: string;
  width: number;
  height: number;
  modelUsed: string;
  captionText?: string;
}> {
  const ai = createGeminiClient();
  const ratio = opts.aspectRatio || '1:1';
  const isUltraWide = ['1:4', '1:8', '4:1', '8:1'].includes(ratio);
  const needsNanoBanana21 =
    opts.modelTier === 'pro' ||
    opts.imageSize === '2K' ||
    opts.imageSize === '4K' ||
    isUltraWide ||
    Boolean(opts.useGoogleSearch);

  const model = needsNanoBanana21
    ? 'gemini-nano-banana-2.1'
    : 'gemini-3.1-flash-lite-image';

  const parts: Array<
    | { text: string }
    | { inlineData: { data: string; mimeType: string } }
  > = [];

  if (opts.sourceImage?.data) {
    parts.push({
      inlineData: {
        data: opts.sourceImage.data,
        mimeType: opts.sourceImage.mimeType || 'image/jpeg',
      },
    });
    parts.push({
      text: `Edit this exact photo faithfully according to the instruction while preserving subject identity, facial features, lighting realism, and sharp details: ${opts.prompt.trim()}`,
    });
  } else {
    parts.push({
      text: opts.prompt.trim(),
    });
  }

  try {
    const response = await ai.models.generateContent({
      model,
      contents: { parts },
      config: {
        imageConfig: {
          aspectRatio: ratio,
          ...(needsNanoBanana21 && opts.imageSize ? { imageSize: opts.imageSize } : {}),
        },
        ...(needsNanoBanana21 && opts.useGoogleSearch
          ? {
              tools: [
                {
                  googleSearch: {
                    searchTypes: {
                      webSearch: {},
                      imageSearch: {},
                    },
                  },
                },
              ],
            }
          : {}),
      },
    });

    const candParts = response.candidates?.[0]?.content?.parts ?? [];
    let imageBuf: Buffer | null = null;
    let imageMime = 'image/png';
    let captionText = '';

    for (const part of candParts) {
      if (part.inlineData?.data && !imageBuf) {
        imageBuf = Buffer.from(part.inlineData.data, 'base64');
        imageMime = part.inlineData.mimeType || 'image/png';
      } else if (part.text) {
        captionText += (captionText ? '\n' : '') + part.text;
      }
    }

    if (!imageBuf) {
      throw new ProviderError({
        provider: 'gemini',
        model,
        statusCode: 422,
        errorCode: 'NO_IMAGE_OUTPUT',
        message: captionText
          ? `Model ${model} hanya mengembalikan teks tanpa gambar: "${captionText.slice(0, 220)}"`
          : `Model ${model} tidak mengembalikan data gambar (kemungkinan terfilter kebijakan keamanan).`,
        hint: 'Ubah prompt agar lebih spesifik secara visual dan hindari istilah yang diblokir filter keamanan.',
      });
    }

    const target = aspectRatioToDimensions(ratio);
    const enhanced = await normalizeAndEnhanceOutput(imageBuf, target.width, target.height);

    return {
      buffer: enhanced.buffer,
      mimeType: enhanced.mimeType || imageMime,
      width: enhanced.width,
      height: enhanced.height,
      modelUsed: model,
      captionText: captionText.trim() || undefined,
    };
  } catch (err) {
    throw mapGeminiSdkError(err, model);
  }
}

export async function runGeminiOmniVideo(opts: {
  mode: 'generate-video' | 'edit-video' | 'extend-video';
  prompt: string;
  aspectRatio?: AspectRatio;
  durationSec?: number;
  resolution?: VideoResolution;
  sourceImage?: MediaInputPayload | null;
  referenceImages?: MediaInputPayload[];
  sourceVideo?: MediaInputPayload | null;
  previousInteractionId?: string;
}): Promise<{
  buffer: Buffer;
  mimeType: string;
  durationSec: number;
  resolution: string;
  modelUsed: string;
  interactionId?: string;
}> {
  const ai = createGeminiClient();
  const model = 'gemini-omni-1.2-flash';
  const ratio: '16:9' | '9:16' = opts.aspectRatio === '9:16' ? '9:16' : '16:9';
  const isTwoFrame = (opts.referenceImages?.length || 0) >= 2 && !opts.sourceVideo;
  const maxDur = opts.mode === 'extend-video' || isTwoFrame ? 10 : 15;
  const clampedDur = Math.min(maxDur, Math.max(3, Math.round(opts.durationSec || 8)));
  const resolution = opts.resolution || '720p';

  let tempVideoPath = '';

  try {
    type InteractionContentPart =
      | { type: 'text'; text: string }
      | { type: 'image'; mime_type: string; data: string }
      | { type: 'video'; uri: string };

    let inputPayload: string | InteractionContentPart[];

    if (opts.previousInteractionId && !opts.sourceVideo?.data) {
      const parts: InteractionContentPart[] = [];
      for (const ref of (opts.referenceImages || []).slice(0, 6)) {
        if (ref.data) {
          parts.push({
            type: 'image',
            mime_type: ref.mimeType || 'image/png',
            data: ref.data,
          });
        }
      }
      parts.push({ type: 'text', text: opts.prompt.trim() });
      inputPayload = parts.length === 1 ? opts.prompt.trim() : parts;
    } else if (opts.sourceVideo?.data) {
      const ext = opts.sourceVideo.mimeType?.includes('webm') ? 'webm' : 'mp4';
      tempVideoPath = path.join(os.tmpdir(), `zang_studio_vid_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.${ext}`);
      fs.writeFileSync(tempVideoPath, Buffer.from(opts.sourceVideo.data, 'base64'));

      let videoFile = await ai.files.upload({
        file: tempVideoPath,
        config: { mimeType: opts.sourceVideo.mimeType || 'video/mp4' },
      });

      for (let i = 0; i < 24 && videoFile.state === 'PROCESSING'; i++) {
        await new Promise((r) => setTimeout(r, 5000));
        videoFile = await ai.files.get({ name: videoFile.name || '' });
      }
      if (videoFile.state === 'FAILED' || !videoFile.uri) {
        throw new ProviderError({
          provider: 'gemini',
          model,
          statusCode: 502,
          errorCode: 'FILE_PROCESSING_FAILED',
          message: 'Pemrosesan file video di Gemini Files API gagal sebelum dikirim ke model.',
        });
      }

      const parts: InteractionContentPart[] = [{ type: 'video', uri: videoFile.uri }];
      for (const ref of (opts.referenceImages || []).slice(0, 6)) {
        if (ref.data) {
          parts.push({
            type: 'image',
            mime_type: ref.mimeType || 'image/png',
            data: ref.data,
          });
        }
      }
      parts.push({ type: 'text', text: opts.prompt.trim() });
      inputPayload = parts;
    } else {
      const refs: MediaInputPayload[] = [];
      if (opts.sourceImage?.data) refs.push(opts.sourceImage);
      for (const extra of opts.referenceImages || []) {
        if (extra.data && refs.length < 6) refs.push(extra);
      }
      if (refs.length > 0) {
        const parts: InteractionContentPart[] = refs.map((img) => ({
          type: 'image',
          mime_type: img.mimeType || 'image/png',
          data: img.data,
        }));
        parts.push({ type: 'text', text: opts.prompt.trim() });
        inputPayload = parts;
      } else {
        inputPayload = opts.prompt.trim();
      }
    }

    const interaction = (await ai.interactions.create(
      {
        model,
        ...(opts.previousInteractionId && !opts.sourceVideo?.data
          ? { previous_interaction_id: opts.previousInteractionId }
          : {}),
        input: inputPayload,
        background: false,
        store: true,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: ratio,
          duration: `${clampedDur}s`,
          resolution,
        },
      } as Parameters<typeof ai.interactions.create>[0],
      { timeout: 300000 },
    )) as {
      id?: string;
      output_video?: { data?: string; uri?: string; mime_type?: string } | null;
    };

    const videoPart = interaction.output_video;
    let videoBuffer: Buffer | null = null;
    const mimeType = videoPart?.mime_type || 'video/mp4';

    if (videoPart?.data) {
      videoBuffer = Buffer.from(videoPart.data, 'base64');
    } else if (videoPart?.uri) {
      const apiKey = getEnvSecret('GEMINI_API_KEY');
      const dlResp = await fetch(videoPart.uri, {
        headers: { 'x-goog-api-key': apiKey },
        signal: AbortSignal.timeout(120000),
      });
      if (!dlResp.ok) {
        throw new ProviderError({
          provider: 'gemini',
          model,
          statusCode: dlResp.status,
          errorCode: 'VIDEO_DOWNLOAD_FAILED',
          message: `Gagal mengunduh URI video dari Gemini (HTTP ${dlResp.status}).`,
        });
      }
      videoBuffer = Buffer.from(await dlResp.arrayBuffer());
    }

    if (!videoBuffer || videoBuffer.length < 4096) {
      throw new ProviderError({
        provider: 'gemini',
        model,
        statusCode: 502,
        errorCode: 'EMPTY_VIDEO_OUTPUT',
        message: 'Gemini Omni Flash tidak menghasilkan stream video yang valid.',
      });
    }

    return {
      buffer: videoBuffer,
      mimeType,
      durationSec: clampedDur,
      resolution,
      modelUsed: model,
      interactionId: interaction.id,
    };
  } catch (err) {
    throw mapGeminiSdkError(err, model);
  } finally {
    if (tempVideoPath) {
      try {
        fs.unlinkSync(tempVideoPath);
      } catch {
        // ignore cleanup error
      }
    }
  }
}
