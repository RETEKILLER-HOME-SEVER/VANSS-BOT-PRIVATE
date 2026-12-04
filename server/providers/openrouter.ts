import type {
  AspectRatio,
  MediaInputPayload,
  ModelTier,
  VideoResolution,
} from '../../src/types/studio.ts';
import { getEnvSecret, ProviderError } from '../services/errors.ts';
import {
  aspectRatioToDimensions,
  normalizeAndEnhanceOutput,
  validateAndInspectImage,
} from '../services/sharpUtils.ts';

interface OpenRouterCatalogCache {
  expiresAt: number;
  chatImageModels: string[];
}

let catalogCache: OpenRouterCatalogCache = {
  expiresAt: 0,
  chatImageModels: [],
};

export function isOpenRouterConfigured(): boolean {
  return Boolean(getEnvSecret('OPENROUTER_API_KEY'));
}

function getHeaders(apiKey: string): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': getEnvSecret('APP_URL') || 'https://openrouter.ai',
    'X-Title': 'Zang Studio AI',
  };
}

function isAuthOrBalanceError(status: number, msg: string): boolean {
  return (
    status === 401 ||
    status === 402 ||
    status === 403 ||
    /credit|balance|insufficient|unauthorized|invalid.*key|payment required/i.test(msg)
  );
}

async function getAvailableImageModels(apiKey: string, tier: ModelTier): Promise<string[]> {
  const envOverride = getEnvSecret('OPENROUTER_IMAGE_MODEL');
  const preferredPro = [
    'google/gemini-3.1-flash-image-preview',
    'openai/gpt-5-image',
    'google/gemini-2.5-flash-image',
    'black-forest-labs/flux.2-pro',
  ];
  const preferredStd = [
    'google/gemini-3.1-flash-image-preview',
    'google/gemini-2.5-flash-image',
    'openai/gpt-5-image-mini',
    'black-forest-labs/flux.2-klein-4b',
  ];
  const baseList = tier === 'pro' ? preferredPro : preferredStd;

  if (Date.now() > catalogCache.expiresAt) {
    try {
      const resp = await fetch('https://openrouter.ai/api/v1/models', {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(12000),
      });
      if (resp.ok) {
        const json = (await resp.json()) as {
          data?: Array<{
            id: string;
            architecture?: { output_modalities?: string[]; input_modalities?: string[] };
          }>;
        };
        const list = (json.data || [])
          .filter((m) => m.architecture?.output_modalities?.includes('image'))
          .map((m) => m.id);
        catalogCache = {
          expiresAt: Date.now() + 5 * 60_000,
          chatImageModels: list,
        };
      }
    } catch {
      // keep existing or fallback static priority list
    }
  }

  return Array.from(
    new Set([envOverride, ...baseList, ...catalogCache.chatImageModels].filter(Boolean)),
  ).slice(0, 6);
}

function extractImageCandidates(data: Record<string, unknown>): {
  candidates: string[];
  captionText: string;
} {
  const candidates: string[] = [];
  let captionText = '';

  const choices = Array.isArray(data.choices) ? data.choices : [];
  const msg = (choices[0] as { message?: Record<string, unknown> } | undefined)?.message;

  if (msg) {
    if (Array.isArray(msg.images)) {
      for (const img of msg.images as Array<Record<string, unknown>>) {
        const u =
          (img.image_url as { url?: string } | undefined)?.url ||
          (typeof img.url === 'string' ? img.url : '') ||
          (typeof img.b64_json === 'string' ? `data:image/png;base64,${img.b64_json}` : '');
        if (u) candidates.push(u);
      }
    }

    if (Array.isArray(msg.content)) {
      for (const part of msg.content as Array<Record<string, unknown>>) {
        if (part.type === 'image_url') {
          const u = (part.image_url as { url?: string } | undefined)?.url;
          if (u) candidates.push(u);
        } else if (part.type === 'text' && typeof part.text === 'string') {
          captionText += (captionText ? '\n' : '') + part.text;
        }
      }
    } else if (typeof msg.content === 'string') {
      const dataMatches = msg.content.match(/data:image\/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+/g);
      if (dataMatches) candidates.push(...dataMatches);
      const urlMatches = msg.content.match(/https?:\/\/[^\s)"'>]+/g);
      if (urlMatches) candidates.push(...urlMatches);
      captionText = msg.content.replace(/data:image\/[^)\s]+/g, '').trim();
    }
  }

  if (Array.isArray(data.data)) {
    for (const item of data.data as Array<Record<string, unknown>>) {
      if (typeof item.b64_json === 'string') {
        candidates.push(`data:image/png;base64,${item.b64_json}`);
      } else if (typeof item.url === 'string') {
        candidates.push(item.url);
      }
    }
  }

  return { candidates, captionText };
}

async function resolveCandidateToBuffer(candidate: string): Promise<Buffer | null> {
  if (candidate.startsWith('data:image/')) {
    const b64 = candidate.split(',')[1];
    if (!b64) return null;
    const buf = Buffer.from(b64, 'base64');
    return (await validateAndInspectImage(buf)) ? buf : null;
  }
  if (/^https?:\/\//i.test(candidate)) {
    const resp = await fetch(candidate, { signal: AbortSignal.timeout(45000) });
    if (!resp.ok) return null;
    const buf = Buffer.from(await resp.arrayBuffer());
    return (await validateAndInspectImage(buf)) ? buf : null;
  }
  return null;
}

export async function generateOrEditOpenRouterImage(opts: {
  prompt: string;
  modelTier?: ModelTier;
  aspectRatio?: AspectRatio;
  sourceImage?: MediaInputPayload | null;
}): Promise<{
  buffer: Buffer;
  mimeType: string;
  width: number;
  height: number;
  modelUsed: string;
  captionText?: string;
}> {
  const apiKey = getEnvSecret('OPENROUTER_API_KEY');
  if (!apiKey) {
    throw new ProviderError({
      provider: 'openrouter',
      statusCode: 401,
      errorCode: 'OPENROUTER_KEY_MISSING',
      message: 'OPENROUTER_API_KEY untuk Model ZANG belum dikonfigurasi pada server.',
      hint: 'Tambahkan OPENROUTER_API_KEY di panel Settings > Secrets.',
    });
  }

  const ratio = opts.aspectRatio || '1:1';
  const target = aspectRatioToDimensions(ratio);
  const models = await getAvailableImageModels(apiKey, opts.modelTier || 'standard');
  const isEdit = Boolean(opts.sourceImage?.data);

  const instruction = isEdit
    ? `Edit this exact photo accurately following this instruction while preserving subject identity, pose, and sharp realism: ${opts.prompt.trim()}`
    : opts.prompt.trim();

  const messageContent = isEdit
    ? [
        {
          type: 'image_url',
          image_url: {
            url: `data:${opts.sourceImage!.mimeType || 'image/jpeg'};base64,${opts.sourceImage!.data}`,
          },
        },
        { type: 'text', text: instruction },
      ]
    : instruction;

  let lastErrMsg = 'Tidak ada model OpenRouter yang mengembalikan gambar valid.';
  let lastStatus = 502;
  let lastModel = models[0] || 'openrouter/image';

  for (const model of models) {
    lastModel = model;
    const modalityModes: Array<string[]> = [
      ['image', 'text'],
      ['image'],
    ];

    for (const modalities of modalityModes) {
      let includeImageCfg = true;
      for (let cfgAttempt = 0; cfgAttempt < 2; cfgAttempt++) {
        try {
          const body: Record<string, unknown> = {
            model,
            messages: [{ role: 'user', content: messageContent }],
            modalities,
          };
          if (includeImageCfg) {
            body.image_config = { aspect_ratio: ratio };
          }

          const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
            method: 'POST',
            headers: getHeaders(apiKey),
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(90000),
          });

          const rawJson = (await resp.json().catch(() => ({}))) as {
            error?: { message?: string; code?: string | number };
          } & Record<string, unknown>;

          if (!resp.ok) {
            const msg = rawJson.error?.message || `HTTP ${resp.status}`;
            lastStatus = resp.status;
            lastErrMsg = msg;

            if (isAuthOrBalanceError(resp.status, msg)) {
              const isCreditIssue =
                resp.status === 402 || /credit|balance|insufficient|payment required|quota/i.test(msg);
              throw new ProviderError({
                provider: 'openrouter',
                model,
                statusCode: resp.status,
                errorCode: isCreditIssue ? 'INSUFFICIENT_CREDITS' : 'OPENROUTER_AUTH_ERROR',
                message: `Model ZANG (OpenRouter) ditolak (HTTP ${resp.status}): ${msg}`,
                hint: 'Pastikan OPENROUTER_API_KEY valid dan saldo kredit OpenRouter mencukupi.',
              });
            }

            if (includeImageCfg && /image_config|additionalProperties|unknown|invalid/i.test(msg)) {
              includeImageCfg = false;
              continue;
            }
            break;
          }

          const { candidates, captionText } = extractImageCandidates(rawJson);
          for (const cand of candidates) {
            const buf = await resolveCandidateToBuffer(cand);
            if (buf) {
              const enh = await normalizeAndEnhanceOutput(buf, target.width, target.height);
              return {
                buffer: enh.buffer,
                mimeType: enh.mimeType,
                width: enh.width,
                height: enh.height,
                modelUsed: model,
                captionText: captionText || undefined,
              };
            }
          }

          if (captionText) {
            lastErrMsg = `Model ${model} membalas teks tanpa gambar: "${captionText.slice(0, 160)}"`;
          }
          break;
        } catch (err) {
          if (err instanceof ProviderError) throw err;
          lastErrMsg = err instanceof Error ? err.message : String(err);
          break;
        }
      }
    }
  }

  throw new ProviderError({
    provider: 'openrouter',
    model: lastModel,
    statusCode: lastStatus,
    errorCode: 'OPENROUTER_IMAGE_FAILED',
    message: `Model ZANG (OpenRouter) gagal memproses gambar: ${lastErrMsg}`,
    hint: isEdit
      ? 'Pastikan model yang aktif mendukung multimodal image editing dan saldo OpenRouter tersedia.'
      : 'Periksa saldo OpenRouter atau coba beralih ke Google Gemini / Kling AI.',
  });
}

export async function generateOpenRouterVideo(opts: {
  prompt: string;
  aspectRatio?: AspectRatio;
  durationSec?: number;
  resolution?: VideoResolution;
  sourceImage?: MediaInputPayload | null;
}): Promise<{
  buffer: Buffer;
  mimeType: string;
  durationSec: number;
  resolution: string;
  modelUsed: string;
}> {
  const apiKey = getEnvSecret('OPENROUTER_API_KEY');
  if (!apiKey) {
    throw new ProviderError({
      provider: 'openrouter',
      statusCode: 401,
      errorCode: 'OPENROUTER_KEY_MISSING',
      message: 'OPENROUTER_API_KEY untuk Model ZANG belum dikonfigurasi pada server.',
      hint: 'Tambahkan OPENROUTER_API_KEY di panel Settings > Secrets.',
    });
  }

  const ratio = opts.aspectRatio === '9:16' ? '9:16' : '16:9';
  const duration = Math.min(12, Math.max(4, Math.round(opts.durationSec || 6)));
  const resolution = opts.resolution === '1080p' ? '1080p' : '720p';
  const envVidModel = getEnvSecret('OPENROUTER_VIDEO_MODEL');
  const models = Array.from(
    new Set(
      [
        envVidModel,
        'google/veo-3.1-fast',
        'google/veo-3',
        'kwaivgi/kling-v2.1',
        'bytedance/seedance-1.0',
      ].filter(Boolean),
    ),
  );

  const dataUri = opts.sourceImage?.data
    ? `data:${opts.sourceImage.mimeType || 'image/jpeg'};base64,${opts.sourceImage.data}`
    : null;

  let lastErr = 'Tidak ada model video OpenRouter yang berhasil menyelesaikan job.';
  let lastStatus = 502;
  let lastModel = models[0] || 'openrouter/video';

  for (const model of models) {
    lastModel = model;
    try {
      const body: Record<string, unknown> = {
        model,
        prompt: opts.prompt.trim(),
        duration,
        aspect_ratio: ratio,
        resolution,
        ...(dataUri ? { frame_images: [{ type: 'first_frame', image_url: { url: dataUri } }] } : {}),
      };

      const submitResp = await fetch('https://openrouter.ai/api/v1/videos', {
        method: 'POST',
        headers: getHeaders(apiKey),
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(45000),
      });

      const submitData = (await submitResp.json().catch(() => ({}))) as {
        id?: string;
        job_id?: string;
        polling_url?: string;
        output_url?: string;
        url?: string;
        status?: string;
        error?: { message?: string };
      };

      if (!submitResp.ok) {
        const msg = submitData.error?.message || `HTTP ${submitResp.status}`;
        lastStatus = submitResp.status;
        lastErr = msg;
        if (isAuthOrBalanceError(submitResp.status, msg)) {
          throw new ProviderError({
            provider: 'openrouter',
            model,
            statusCode: submitResp.status,
            errorCode: submitResp.status === 402 ? 'INSUFFICIENT_CREDITS' : 'OPENROUTER_AUTH_ERROR',
            message: `Model ZANG Video (OpenRouter) ditolak (HTTP ${submitResp.status}): ${msg}`,
            hint: 'Generasi video di OpenRouter membutuhkan saldo kredit aktif dan key yang valid.',
          });
        }
        continue;
      }

      const jobId = submitData.id || submitData.job_id;
      const pollUrl =
        submitData.polling_url || (jobId ? `https://openrouter.ai/api/v1/videos/${jobId}` : '');
      let finalUrl = submitData.output_url || submitData.url || '';

      if (pollUrl && !finalUrl) {
        for (let i = 0; i < 50 && !finalUrl; i++) {
          await new Promise((r) => setTimeout(r, 4000));
          const pResp = await fetch(pollUrl, {
            headers: getHeaders(apiKey),
            signal: AbortSignal.timeout(20000),
          });
          const pData = (await pResp.json().catch(() => ({}))) as {
            status?: string;
            output_url?: string;
            url?: string;
            video?: { url?: string };
            videos?: Array<{ url?: string }>;
            unsigned_urls?: string[];
            error?: { message?: string };
          };
          const st = String(pData.status || '').toLowerCase();
          finalUrl =
            pData.output_url ||
            pData.url ||
            pData.video?.url ||
            pData.videos?.[0]?.url ||
            pData.unsigned_urls?.[0] ||
            '';
          if (['completed', 'succeeded', 'done'].includes(st)) {
            if (!finalUrl && jobId) {
              finalUrl = `https://openrouter.ai/api/v1/videos/${jobId}/content`;
            }
            break;
          }
          if (['failed', 'cancelled', 'expired', 'error'].includes(st)) {
            throw new Error(pData.error?.message || `Job video berstatus ${st}`);
          }
        }
      }

      if (!finalUrl) {
        lastErr = `Model ${model} selesai tanpa URL video keluaran.`;
        continue;
      }

      const binResp = await fetch(finalUrl, {
        headers: finalUrl.includes('openrouter.ai') ? { Authorization: `Bearer ${apiKey}` } : {},
        signal: AbortSignal.timeout(120000),
      });
      if (!binResp.ok) {
        lastErr = `Gagal mengunduh file video dari ${model} (HTTP ${binResp.status}).`;
        continue;
      }

      const buf = Buffer.from(await binResp.arrayBuffer());
      if (buf.length < 8192) {
        lastErr = `File video dari ${model} terlalu kecil atau kosong.`;
        continue;
      }

      return {
        buffer: buf,
        mimeType: 'video/mp4',
        durationSec: duration,
        resolution,
        modelUsed: model,
      };
    } catch (err) {
      if (err instanceof ProviderError) throw err;
      lastErr = err instanceof Error ? err.message : String(err);
    }
  }

  throw new ProviderError({
    provider: 'openrouter',
    model: lastModel,
    statusCode: lastStatus,
    errorCode: 'OPENROUTER_VIDEO_FAILED',
    message: `Model ZANG Video (OpenRouter) gagal: ${lastErr}`,
    hint: 'Gunakan Google Gemini Omni Flash (gemini-omni-1.2-flash) atau Kling AI (Model ZAHRA) untuk hasil video native paling stabil.',
  });
}
