import type { AspectRatio } from '../../src/types/studio.ts';
import { getEnvSecret, ProviderError } from '../services/errors.ts';
import {
  aspectRatioToDimensions,
  normalizeAndEnhanceOutput,
  validateAndInspectImage,
} from '../services/sharpUtils.ts';

let publicNextAllowedAt = 0;
let publicRequestLock: Promise<void> = Promise.resolve();

export function isPollinationsKeyConfigured(): boolean {
  return Boolean(getEnvSecret('POLLINATIONS_API_KEY'));
}

export async function generatePollinationsImage(opts: {
  prompt: string;
  aspectRatio?: AspectRatio;
  allowCooldownWaitMs?: number;
}): Promise<{
  buffer: Buffer;
  mimeType: string;
  width: number;
  height: number;
  modelUsed: string;
  note?: string;
}> {
  const { width, height } = aspectRatioToDimensions(opts.aspectRatio || '1:1');
  const clampedW = Math.max(768, Math.min(1920, width));
  const clampedH = Math.max(768, Math.min(1920, height));
  const cleanPrompt = `${opts.prompt.trim()}, sharp focus, ultra detailed, high resolution`;
  const seed = Math.floor(Math.random() * 1_000_000);
  const apiKey = getEnvSecret('POLLINATIONS_API_KEY');
  const ua = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36';

  // Tier A: Authenticated Pollinations API (gen.pollinations.ai)
  if (apiKey) {
    let lastKeyErr = '';
    for (const model of ['flux', 'turbo']) {
      try {
        const url = `https://gen.pollinations.ai/image/${encodeURIComponent(cleanPrompt)}?width=${clampedW}&height=${clampedH}&model=${model}&nologo=true&enhance=true&seed=${seed}`;
        const resp = await fetch(url, {
          headers: { Authorization: `Bearer ${apiKey}`, 'User-Agent': ua },
          signal: AbortSignal.timeout(45000),
        });
        const buf = Buffer.from(await resp.arrayBuffer());
        if (resp.status === 401 || resp.status === 403) {
          throw new ProviderError({
            provider: 'pollinations',
            model,
            statusCode: resp.status,
            errorCode: 'POLLINATIONS_KEY_INVALID',
            message: `Pollinations API key ditolak (HTTP ${resp.status}).`,
            hint: 'Periksa nilai POLLINATIONS_API_KEY di Settings > Secrets.',
          });
        }
        if (!resp.ok) {
          lastKeyErr = `HTTP ${resp.status}: ${buf.toString('utf8').slice(0, 140)}`;
          continue;
        }
        const valid = await validateAndInspectImage(buf);
        if (valid) {
          const enh = await normalizeAndEnhanceOutput(buf, clampedW, clampedH);
          return {
            buffer: enh.buffer,
            mimeType: enh.mimeType,
            width: enh.width,
            height: enh.height,
            modelUsed: `pollinations/${model}`,
          };
        }
        lastKeyErr = 'Respons bukan gambar yang valid.';
      } catch (err) {
        if (err instanceof ProviderError) throw err;
        lastKeyErr = err instanceof Error ? err.message : String(err);
      }
    }
    throw new ProviderError({
      provider: 'pollinations',
      model: 'flux',
      statusCode: 502,
      errorCode: 'POLLINATIONS_KEY_FAILED',
      message: `Pollinations ber-key gagal menghasilkan gambar: ${lastKeyErr}`,
      hint: 'Coba beberapa saat lagi atau pilih provider Gemini / Model ZANG / Model ZAHRA.',
    });
  }

  // Tier B: Public free endpoint (serialized to prevent concurrent 402 IP collisions, auto-waits brief cooldown)
  const maxWaitMs = opts.allowCooldownWaitMs ?? 18_000;
  let releaseLock!: () => void;
  const prevLock = publicRequestLock;
  publicRequestLock = new Promise<void>((resolve) => {
    releaseLock = resolve;
  });
  await prevLock;

  try {
    const now = Date.now();
    if (now < publicNextAllowedAt) {
      const remainingMs = publicNextAllowedAt - now;
      if (remainingMs <= maxWaitMs) {
        await new Promise((r) => setTimeout(r, remainingMs + 350));
      } else {
        const waitSec = Math.ceil(remainingMs / 1000);
        throw new ProviderError({
          provider: 'pollinations',
          model: 'image.pollinations.ai (free)',
          statusCode: 429,
          errorCode: 'POLLINATIONS_COOLDOWN',
          message: `Endpoint gratis Pollinations sedang jeda batas laju. Tunggu ${waitSec} detik lagi.`,
          hint: 'Tambahkan POLLINATIONS_API_KEY di Settings > Secrets untuk akses tanpa jeda.',
        });
      }
    }

    const publicUrl = `https://image.pollinations.ai/prompt/${encodeURIComponent(cleanPrompt)}?width=${clampedW}&height=${clampedH}&nologo=true&enhance=true&seed=${seed}&model=flux`;
    const resp = await fetch(publicUrl, {
      headers: { 'User-Agent': ua },
      signal: AbortSignal.timeout(45000),
    });
    const buf = Buffer.from(await resp.arrayBuffer());

    if (resp.status === 402 || resp.status === 429) {
      const txt = buf.toString('utf8');
      const retryMatch = txt.match(/retry\s*after\s*(\d+)/i);
      const waitSec = retryMatch ? Math.min(60, Math.max(10, parseInt(retryMatch[1], 10))) : 45;
      publicNextAllowedAt = Date.now() + waitSec * 1000;
      throw new ProviderError({
        provider: 'pollinations',
        model: 'image.pollinations.ai (free)',
        statusCode: resp.status,
        errorCode: 'POLLINATIONS_RATE_LIMIT',
        message: `Server publik Pollinations membatasi permintaan (HTTP ${resp.status}). Coba lagi dalam ${waitSec} detik.`,
        hint: 'Tambahkan POLLINATIONS_API_KEY di Settings > Secrets atau gunakan Gemini / OpenRouter / Kling AI.',
      });
    }

    if (!resp.ok) {
      throw new ProviderError({
        provider: 'pollinations',
        model: 'image.pollinations.ai (free)',
        statusCode: resp.status,
        errorCode: 'POLLINATIONS_UPSTREAM_ERROR',
        message: `Pollinations mengembalikan HTTP ${resp.status}: ${buf.toString('utf8').slice(0, 140)}`,
      });
    }

    const valid = await validateAndInspectImage(buf);
    if (!valid) {
      throw new ProviderError({
        provider: 'pollinations',
        model: 'image.pollinations.ai (free)',
        statusCode: 502,
        errorCode: 'POLLINATIONS_INVALID_IMAGE',
        message: 'Pollinations mengembalikan payload yang bukan gambar valid.',
      });
    }

    publicNextAllowedAt = Date.now() + 45_500;
    const enh = await normalizeAndEnhanceOutput(buf, clampedW, clampedH);
    return {
      buffer: enh.buffer,
      mimeType: enh.mimeType,
      width: enh.width,
      height: enh.height,
      modelUsed: 'pollinations/free-flux',
      note: 'Menggunakan tier publik gratis Pollinations (batas jeda ~45 detik antar permintaan).',
    };
  } finally {
    releaseLock();
  }
}
