import crypto from 'node:crypto';
import type {
  AspectRatio,
  MediaInputPayload,
  ModelTier,
} from '../../src/types/studio.ts';
import { getEnvSecret, ProviderError } from '../services/errors.ts';
import {
  aspectRatioToDimensions,
  normalizeAndEnhanceOutput,
  validateAndInspectImage,
} from '../services/sharpUtils.ts';

interface KlingRuntimeConfig {
  configured: boolean;
  baseUrl: string;
  accessKey: string;
  secretKey: string;
  imageModel: string;
  videoModel: string;
}

function getKlingConfig(): KlingRuntimeConfig {
  const accessKey = getEnvSecret('KLING_ACCESS_KEY') || getEnvSecret('KLING_API_KEY');
  const secretKey = getEnvSecret('KLING_SECRET_KEY');
  const baseUrl = (getEnvSecret('KLING_BASE_URL') || 'https://api.klingai.com').replace(/\/+$/, '');
  return {
    configured: Boolean(accessKey),
    baseUrl,
    accessKey,
    secretKey,
    imageModel: getEnvSecret('KLING_IMAGE_MODEL') || 'kling-v2',
    videoModel: getEnvSecret('KLING_VIDEO_MODEL') || 'kling-v2-1-master',
  };
}

export function isKlingConfigured(): boolean {
  return getKlingConfig().configured;
}

function signKlingJwt(accessKey: string, secretKey: string): string {
  const now = Math.floor(Date.now() / 1000);
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(
    JSON.stringify({
      iss: accessKey,
      exp: now + 1800,
      nbf: now - 5,
    }),
  ).toString('base64url');
  const unsigned = `${header}.${payload}`;
  const sig = crypto.createHmac('sha256', secretKey).update(unsigned).digest('base64url');
  return `${unsigned}.${sig}`;
}

function buildKlingHeaders(cfg: KlingRuntimeConfig): Record<string, string> {
  if (cfg.secretKey) {
    const jwt = signKlingJwt(cfg.accessKey, cfg.secretKey);
    return {
      Authorization: `Bearer ${jwt}`,
      'Content-Type': 'application/json',
    };
  }
  return {
    Authorization: `Bearer ${cfg.accessKey}`,
    'x-api-key': cfg.accessKey,
    'Content-Type': 'application/json',
  };
}

function assertKlingResponseOk(
  status: number,
  data: { code?: number; message?: string },
  model: string,
): void {
  const apiCode = data.code;
  const msg = data.message || `HTTP ${status}`;
  if (status === 401 || status === 403 || [1000, 1001, 1002, 1003, 1004].includes(Number(apiCode))) {
    throw new ProviderError({
      provider: 'kling',
      model,
      statusCode: status === 200 ? 401 : status,
      errorCode: `KLING_AUTH_${apiCode ?? status}`,
      message: `Kling AI Auth Error (${status}): ${msg}`,
      hint: 'Periksa KLING_ACCESS_KEY / KLING_SECRET_KEY (atau KLING_BASE_URL jika memakai endpoint reseller) di Settings > Secrets.',
    });
  }
  if (/balance|credit|quota|insufficient/i.test(msg) || Number(apiCode) === 1102) {
    throw new ProviderError({
      provider: 'kling',
      model,
      statusCode: 402,
      errorCode: 'KLING_QUOTA_EXHAUSTED',
      message: `Saldo atau kuota Kling AI tidak mencukupi: ${msg}`,
      hint: 'Isi kredit akun Kling AI Anda atau pilih provider Gemini / OpenRouter.',
    });
  }
}

export async function generateOrEditKlingImage(opts: {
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
}> {
  const cfg = getKlingConfig();
  if (!cfg.configured) {
    throw new ProviderError({
      provider: 'kling',
      statusCode: 401,
      errorCode: 'KLING_KEY_MISSING',
      message: 'Kling AI (Model ZAHRA) belum dikonfigurasi pada server.',
      hint: 'Tambahkan KLING_ACCESS_KEY (dan KLING_SECRET_KEY untuk akun resmi Kling) di panel Settings > Secrets.',
    });
  }

  const ratio = ['16:9', '9:16', '3:4', '4:3', '1:1'].includes(opts.aspectRatio || '')
    ? opts.aspectRatio!
    : '1:1';
  const endpoint = `${cfg.baseUrl}/v1/images/generations`;
  const models = Array.from(
    new Set([
      cfg.imageModel,
      opts.modelTier === 'pro' ? 'kling-v2' : 'kling-v1-5',
      'kling-v2-new',
      'kling-v1-5',
      'kling-v1',
    ]),
  );

  let lastErr = 'Gagal memproses gambar di Kling AI.';
  let lastModel = models[0];

  for (const modelName of models) {
    lastModel = modelName;
    const dataUri = opts.sourceImage?.data
      ? `data:${opts.sourceImage.mimeType || 'image/jpeg'};base64,${opts.sourceImage.data}`
      : '';
    const payloads = opts.sourceImage?.data
      ? [
          {
            model_name: modelName,
            prompt: opts.prompt.trim(),
            negative_prompt: 'blurry, low quality, distorted, watermark',
            image: opts.sourceImage.data,
            image_reference: 'subject',
            image_fidelity: 0.68,
            aspect_ratio: ratio,
            n: 1,
          },
          {
            model_name: modelName,
            prompt: opts.prompt.trim(),
            image: opts.sourceImage.data,
            aspect_ratio: ratio,
            n: 1,
          },
          {
            model_name: modelName,
            prompt: opts.prompt.trim(),
            image: dataUri,
            aspect_ratio: ratio,
            n: 1,
          },
        ]
      : [
          {
            model_name: modelName,
            prompt: `${opts.prompt.trim()}, sharp focus, high resolution, ultra detailed`,
            negative_prompt: 'blurry, low quality, distorted, watermark',
            aspect_ratio: ratio,
            n: 1,
          },
        ];

    for (const body of payloads) {
      try {
        const subResp = await fetch(endpoint, {
          method: 'POST',
          headers: buildKlingHeaders(cfg),
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(35000),
        });
        const subData = (await subResp.json().catch(() => ({}))) as {
          code?: number;
          message?: string;
          task_id?: string;
          data?: { task_id?: string };
        };
        assertKlingResponseOk(subResp.status, subData, modelName);

        const taskId = subData.data?.task_id || subData.task_id;
        if (!subResp.ok || (subData.code !== undefined && Number(subData.code) !== 0) || !taskId) {
          lastErr = subData.message || `HTTP ${subResp.status}`;
          if (/model|param|image|unsupported|invalid/i.test(lastErr)) continue;
          break;
        }

        let outUrl = '';
        for (let i = 0; i < 45; i++) {
          await new Promise((r) => setTimeout(r, 2500));
          const pollResp = await fetch(`${endpoint}/${encodeURIComponent(taskId)}`, {
            headers: buildKlingHeaders(cfg),
            signal: AbortSignal.timeout(20000),
          });
          const pollJson = (await pollResp.json().catch(() => ({}))) as {
            data?: {
              task_status?: string;
              task_status_msg?: string;
              task_result?: { images?: Array<{ url?: string; watermark_url?: string }> };
            };
          };
          const pData = pollJson.data || {};
          const st = String(pData.task_status || '').toLowerCase();
          if (st === 'succeed') {
            outUrl =
              pData.task_result?.images?.[0]?.url ||
              pData.task_result?.images?.[0]?.watermark_url ||
              '';
            break;
          }
          if (st === 'failed') {
            throw new Error(pData.task_status_msg || 'Task gambar Kling AI gagal');
          }
        }

        if (!outUrl) continue;

        const imgResp = await fetch(outUrl, { signal: AbortSignal.timeout(60000) });
        const rawBuf = Buffer.from(await imgResp.arrayBuffer());
        if (await validateAndInspectImage(rawBuf)) {
          const target = aspectRatioToDimensions(ratio);
          const enh = await normalizeAndEnhanceOutput(rawBuf, target.width, target.height);
          return {
            buffer: enh.buffer,
            mimeType: enh.mimeType,
            width: enh.width,
            height: enh.height,
            modelUsed: modelName,
          };
        }
      } catch (err) {
        if (err instanceof ProviderError) throw err;
        lastErr = err instanceof Error ? err.message : String(err);
      }
    }
  }

  throw new ProviderError({
    provider: 'kling',
    model: lastModel,
    statusCode: 502,
    errorCode: 'KLING_IMAGE_FAILED',
    message: `Model ZAHRA (Kling AI Gambar) gagal: ${lastErr}`,
    hint: 'Periksa format prompt/gambar atau coba beralih ke Google Gemini / Model ZANG.',
  });
}

export async function generateKlingVideo(opts: {
  prompt: string;
  modelTier?: ModelTier;
  aspectRatio?: AspectRatio;
  durationSec?: number;
  sourceImage?: MediaInputPayload | null;
  editBeforeAnimate?: boolean;
}): Promise<{
  buffer: Buffer;
  mimeType: string;
  durationSec: number;
  resolution: string;
  modelUsed: string;
}> {
  const cfg = getKlingConfig();
  if (!cfg.configured) {
    throw new ProviderError({
      provider: 'kling',
      statusCode: 401,
      errorCode: 'KLING_KEY_MISSING',
      message: 'Kling AI (Model ZAHRA) belum dikonfigurasi pada server.',
      hint: 'Tambahkan KLING_ACCESS_KEY (dan KLING_SECRET_KEY untuk akun resmi Kling) di panel Settings > Secrets.',
    });
  }

  const ratio = opts.aspectRatio === '9:16' ? '9:16' : opts.aspectRatio === '1:1' ? '1:1' : '16:9';
  const durStr = Number(opts.durationSec || 5) >= 8 ? '10' : '5';
  let workingImage = opts.sourceImage || null;

  // Perbaikan dari bug zang.js: tidak menelan error saat pra-edit gambar sebelum dianimasikan!
  if (workingImage?.data && opts.editBeforeAnimate) {
    const edited = await generateOrEditKlingImage({
      prompt: opts.prompt,
      modelTier: opts.modelTier,
      aspectRatio: ratio,
      sourceImage: workingImage,
    });
    workingImage = {
      data: edited.buffer.toString('base64'),
      mimeType: edited.mimeType,
    };
  }

  const isImg2Vid = Boolean(workingImage?.data);
  const subPath = isImg2Vid ? 'image2video' : 'text2video';
  const endpoint = `${cfg.baseUrl}/v1/videos/${subPath}`;
  const models = Array.from(
    new Set([cfg.videoModel, 'kling-v2-1-master', 'kling-v2-master', 'kling-v1-6', 'kling-v1-5']),
  );
  const qMode = opts.modelTier === 'pro' ? 'pro' : 'std';

  let lastErr = 'Gagal memproses video di Kling AI.';
  let lastModel = models[0];

  for (const modelName of models) {
    lastModel = modelName;
    const modesToTry = qMode === 'pro' ? ['pro', 'std'] : ['std'];
    const dataUri = workingImage?.data
      ? `data:${workingImage.mimeType || 'image/jpeg'};base64,${workingImage.data}`
      : '';
    for (const mode of modesToTry) {
      const payloads = isImg2Vid
        ? [
            {
              model_name: modelName,
              image: workingImage!.data,
              prompt: opts.prompt.trim().slice(0, 2400),
              negative_prompt: 'blurry, low quality, distorted, watermark',
              cfg_scale: 0.5,
              mode,
              duration: durStr,
            },
            {
              model_name: modelName,
              image: dataUri,
              prompt: opts.prompt.trim().slice(0, 2400),
              negative_prompt: 'blurry, low quality, distorted, watermark',
              cfg_scale: 0.5,
              mode,
              duration: durStr,
            },
          ]
        : [
            {
              model_name: modelName,
              prompt: opts.prompt.trim().slice(0, 2400),
              negative_prompt: 'blurry, low quality, distorted, static, watermark',
              cfg_scale: 0.5,
              mode,
              aspect_ratio: ratio,
              duration: durStr,
            },
          ];

      for (const body of payloads) {
        try {
          const subResp = await fetch(endpoint, {
            method: 'POST',
            headers: buildKlingHeaders(cfg),
            body: JSON.stringify(body),
            signal: AbortSignal.timeout(40000),
          });
          const subData = (await subResp.json().catch(() => ({}))) as {
            code?: number;
            message?: string;
            task_id?: string;
            data?: { task_id?: string };
          };
        assertKlingResponseOk(subResp.status, subData, modelName);

        const taskId = subData.data?.task_id || subData.task_id;
        if (!subResp.ok || (subData.code !== undefined && Number(subData.code) !== 0) || !taskId) {
          lastErr = subData.message || `HTTP ${subResp.status}`;
          continue;
        }

        let videoUrl = '';
        for (let i = 0; i < 65; i++) {
          await new Promise((r) => setTimeout(r, 4000));
          const pollResp = await fetch(`${endpoint}/${encodeURIComponent(taskId)}`, {
            headers: buildKlingHeaders(cfg),
            signal: AbortSignal.timeout(20000),
          });
          const pollJson = (await pollResp.json().catch(() => ({}))) as {
            data?: {
              task_status?: string;
              task_status_msg?: string;
              task_result?: { videos?: Array<{ url?: string; watermark_url?: string }> };
            };
          };
          const pData = pollJson.data || {};
          const st = String(pData.task_status || '').toLowerCase();
          if (st === 'succeed') {
            videoUrl =
              pData.task_result?.videos?.[0]?.url ||
              pData.task_result?.videos?.[0]?.watermark_url ||
              '';
            break;
          }
          if (st === 'failed') {
            throw new Error(pData.task_status_msg || 'Task video Kling AI gagal');
          }
        }

        if (!videoUrl) continue;

        const vidResp = await fetch(videoUrl, { signal: AbortSignal.timeout(120000) });
        const buf = Buffer.from(await vidResp.arrayBuffer());
        if (buf.length > 10000) {
          return {
            buffer: buf,
            mimeType: 'video/mp4',
            durationSec: Number(durStr),
            resolution: mode === 'pro' ? '1080p' : '720p',
            modelUsed: `${modelName} (${mode})`,
          };
        }
        } catch (err) {
          if (err instanceof ProviderError) throw err;
          lastErr = err instanceof Error ? err.message : String(err);
        }
      }
    }
  }

  throw new ProviderError({
    provider: 'kling',
    model: lastModel,
    statusCode: 502,
    errorCode: 'KLING_VIDEO_FAILED',
    message: `Model ZAHRA (Kling AI Video) gagal: ${lastErr}`,
    hint: 'Periksa saldo Kling AI atau gunakan Gemini Omni Flash (gemini-omni-1.2-flash).',
  });
}
