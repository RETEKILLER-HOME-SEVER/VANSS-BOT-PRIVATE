import sharp from 'sharp';
import type { QuickRetouchAction } from '../../src/types/studio.ts';

export function isLikelyHtmlBuffer(buf: Buffer): boolean {
  if (!buf || buf.length === 0) return true;
  const head = buf.subarray(0, 200).toString('utf8').trim().toLowerCase();
  return (
    head.startsWith('<!doctype') ||
    head.startsWith('<html') ||
    head.startsWith('<?xml') ||
    (head.startsWith('{') && head.includes('"error"'))
  );
}

export function detectImageMime(buf: Buffer, fallback = 'image/png'): string {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) {
    return 'image/png';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return fallback;
}

export async function validateAndInspectImage(
  buf: Buffer,
): Promise<{ width: number; height: number; mimeType: string } | null> {
  if (!buf || buf.length < 128 || isLikelyHtmlBuffer(buf)) return null;
  try {
    const meta = await sharp(buf).metadata();
    if (!meta.width || !meta.height) return null;
    const mimeType =
      meta.format === 'jpeg'
        ? 'image/jpeg'
        : meta.format === 'webp'
          ? 'image/webp'
          : 'image/png';
    return { width: meta.width, height: meta.height, mimeType };
  } catch {
    return null;
  }
}

export async function normalizeAndEnhanceOutput(
  buf: Buffer,
  targetW = 1440,
  targetH = 1440,
): Promise<{ buffer: Buffer; mimeType: string; width: number; height: number }> {
  const inspected = await validateAndInspectImage(buf);
  if (!inspected) {
    throw new Error('Buffer gambar hasil tidak valid atau korup.');
  }
  if (Math.max(inspected.width, inspected.height) >= 1080) {
    return {
      buffer: buf,
      mimeType: inspected.mimeType,
      width: inspected.width,
      height: inspected.height,
    };
  }

  const keepPortrait = inspected.width < inspected.height && targetW > targetH;
  const keepLandscape = inspected.width > inspected.height && targetH > targetW;
  const outW = keepPortrait ? 1080 : keepLandscape ? 1920 : targetW;
  const outH = keepPortrait ? 1920 : keepLandscape ? 1080 : targetH;

  const sharpened = await sharp(buf)
    .rotate()
    .resize(outW, outH, { fit: 'inside', kernel: sharp.kernel.lanczos3 })
    .sharpen({ sigma: 1.05, m1: 1.2, m2: 2.4 })
    .jpeg({ quality: 95, mozjpeg: true, chromaSubsampling: '4:4:4' })
    .toBuffer();

  const finalMeta = await sharp(sharpened).metadata();
  return {
    buffer: sharpened,
    mimeType: 'image/jpeg',
    width: finalMeta.width ?? outW,
    height: finalMeta.height ?? outH,
  };
}

export async function applyQuickRetouch(
  base64Data: string,
  action: QuickRetouchAction,
): Promise<{ buffer: Buffer; mimeType: string; width: number; height: number }> {
  const inputBuf = Buffer.from(base64Data, 'base64');
  const meta = await sharp(inputBuf).rotate().metadata();
  const w = meta.width || 1080;
  const h = meta.height || 1080;

  let pipeline = sharp(inputBuf).rotate();

  switch (action) {
    case 'sharpen-hd': {
      const longSide = Math.max(w, h);
      const scale = Math.min(2, Math.max(1, 2560 / longSide));
      const tw = Math.round(w * scale);
      const th = Math.round(h * scale);
      pipeline = pipeline
        .resize(tw, th, { fit: 'inside', kernel: sharp.kernel.lanczos3 })
        .clahe({ width: Math.max(8, Math.round(tw / 24)), height: Math.max(8, Math.round(th / 24)), maxSlope: 2 })
        .sharpen({ sigma: 1.15, m1: 0.8, m2: 1.8 });
      break;
    }
    case 'brighten':
      pipeline = pipeline.modulate({ brightness: 1.16, saturation: 1.08 });
      break;
    case 'contrast':
      pipeline = pipeline.linear(1.16, -12).modulate({ saturation: 1.06 });
      break;
    case 'grayscale':
      pipeline = pipeline.grayscale().linear(1.08, -6);
      break;
    case 'mirror':
      pipeline = pipeline.flop();
      break;
  }

  const outBuf = await pipeline
    .jpeg({ quality: 95, mozjpeg: true, chromaSubsampling: '4:4:4' })
    .toBuffer();
  const outMeta = await sharp(outBuf).metadata();

  return {
    buffer: outBuf,
    mimeType: 'image/jpeg',
    width: outMeta.width || w,
    height: outMeta.height || h,
  };
}

export function aspectRatioToDimensions(ratio: string): { width: number; height: number } {
  switch (ratio) {
    case '16:9':
      return { width: 1408, height: 792 };
    case '9:16':
      return { width: 792, height: 1408 };
    case '4:3':
      return { width: 1280, height: 960 };
    case '3:4':
      return { width: 960, height: 1280 };
    case '1:4':
      return { width: 512, height: 2048 };
    case '4:1':
      return { width: 2048, height: 512 };
    case '1:8':
      return { width: 384, height: 2048 };
    case '8:1':
      return { width: 2048, height: 384 };
    default:
      return { width: 1280, height: 1280 };
  }
}
