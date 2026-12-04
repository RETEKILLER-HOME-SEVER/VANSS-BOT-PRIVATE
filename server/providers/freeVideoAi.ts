import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AspectRatio, MediaInputPayload, VideoResolution } from '../../src/types/studio.ts';
import { getEnvSecret } from '../services/errors.ts';
import { generateFreeImageMultiTier, type PlannedActionBeat } from './freeAi.ts';

function runFfmpegCmd(args: string[], timeoutMs = 120_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { windowsHide: true });
    let stderr = '';
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      reject(new Error('FFmpeg timeout'));
    }, timeoutMs);

    proc.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
      if (stderr.length > 3500) stderr = stderr.slice(-3500);
    });
    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else reject(new Error(stderr.split('\n').filter(Boolean).slice(-4).join(' | ') || `FFmpeg exit ${code}`));
    });
  });
}

function resolveDimsForDiffusionVideo(aspectRatio?: AspectRatio): { width: number; height: number } {
  if (aspectRatio === '9:16') return { width: 512, height: 704 };
  if (aspectRatio === '1:1') return { width: 576, height: 576 };
  return { width: 704, height: 512 };
}

function resolveFinalVideoSize(
  aspectRatio?: AspectRatio,
  resolution?: VideoResolution,
): { width: number; height: number } {
  const is1080 = resolution === '1080p' || resolution === '4k';
  if (aspectRatio === '9:16') return is1080 ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  if (aspectRatio === '1:1') return is1080 ? { width: 1080, height: 1080 } : { width: 720, height: 720 };
  return is1080 ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
}

function parseGradioCompleteVideoUrl(sseBody: string, baseUrl: string): string | null {
  const lines = sseBody.split('\n');
  let eventName = '';
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith('event:')) {
      eventName = line.slice(6).trim();
    } else if (line.startsWith('data:') && eventName === 'complete') {
      const jsonStr = line.slice(5).trim();
      try {
        const parsed = JSON.parse(jsonStr) as Array<Record<string, unknown>>;
        const first = parsed?.[0];
        if (!first) continue;
        const vidObj = (first.video as Record<string, unknown> | undefined) || first;
        const url =
          (typeof vidObj.url === 'string' && vidObj.url) ||
          (typeof vidObj.path === 'string' && `${baseUrl}/gradio_api/file=${vidObj.path}`) ||
          '';
        if (url) return url;
      } catch {
        // continue checking
      }
    }
  }
  return null;
}

function getHfAuthHeaders(jsonContentType = false): Record<string, string> {
  const hfToken = getEnvSecret('HF_TOKEN');
  return {
    ...(jsonContentType ? { 'Content-Type': 'application/json' } : {}),
    ...(hfToken ? { Authorization: `Bearer ${hfToken}` } : {}),
  };
}

async function uploadImageToGradioSpace(
  baseUrl: string,
  imgBuffer: Buffer,
  mimeType = 'image/png',
): Promise<{ path: string; url: string; orig_name: string; mime_type: string; is_stream: boolean; meta: { _type: string } }> {
  const ext = mimeType.includes('jpeg') || mimeType.includes('jpg') ? 'jpg' : 'png';
  const fd = new FormData();
  fd.append('files', new Blob([new Uint8Array(imgBuffer)], { type: mimeType }), `frame.${ext}`);
  const upResp = await fetch(`${baseUrl}/gradio_api/upload`, {
    method: 'POST',
    headers: getHfAuthHeaders(false),
    body: fd,
    signal: AbortSignal.timeout(25000),
  });
  if (!upResp.ok) {
    throw new Error(`Gradio upload HTTP ${upResp.status}`);
  }
  const paths = (await upResp.json()) as string[];
  if (!Array.isArray(paths) || !paths[0]) {
    throw new Error('Gradio upload tidak mengembalikan path file.');
  }
  return {
    path: paths[0],
    url: `${baseUrl}/gradio_api/file=${paths[0]}`,
    orig_name: `frame.${ext}`,
    mime_type: mimeType,
    is_stream: false,
    meta: { _type: 'gradio.FileData' },
  };
}

async function callLtxVideoSpace(opts: {
  prompt: string;
  durationSec: number;
  width: number;
  height: number;
  imageBuffer?: Buffer | null;
  imageMime?: string;
}): Promise<{ buffer: Buffer; modelUsed: string }> {
  const isI2v = Boolean(opts.imageBuffer && opts.imageBuffer.length > 200);
  const clampedDur = Math.min(6, Math.max(2, Math.round(opts.durationSec)));
  let lastErr = 'LTX-Video spaces unavailable';

  // Priority A: Lightricks LTX-2.3 (Text-to-Video & Image-to-Video)
  try {
    const base23 = 'https://lightricks-ltx-2-3.hf.space';
    const fileData23 =
      isI2v && opts.imageBuffer
        ? await uploadImageToGradioSpace(base23, opts.imageBuffer, opts.imageMime || 'image/png')
        : null;
    const sub23 = await fetch(`${base23}/gradio_api/call/generate_video`, {
      method: 'POST',
      headers: getHfAuthHeaders(true),
      body: JSON.stringify({
        data: [
          fileData23,
          opts.prompt,
          Math.min(5, Math.max(3, clampedDur)),
          false,
          Math.floor(Math.random() * 1_000_000) + 1,
          true,
          opts.height,
          opts.width,
        ],
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (sub23.ok) {
      const sj23 = (await sub23.json()) as { event_id?: string };
      if (sj23.event_id) {
        const sse23 = await fetch(`${base23}/gradio_api/call/generate_video/${sj23.event_id}`, {
          headers: getHfAuthHeaders(false),
          signal: AbortSignal.timeout(85000),
        });
        if (sse23.ok) {
          const sseText23 = await sse23.text();
          if (/event:\s*error/i.test(sseText23)) {
            lastErr = 'ltx-2.3 SSE error';
          } else {
            const url23 = parseGradioCompleteVideoUrl(sseText23, base23);
            if (url23) {
              const bin23 = await fetch(url23, { signal: AbortSignal.timeout(60000) });
              if (bin23.ok) {
                const buf23 = Buffer.from(await bin23.arrayBuffer());
                if (buf23.length > 8192) return { buffer: buf23, modelUsed: 'ltx-2.3-zerogpu' };
              }
            }
          }
        }
      }
    }
  } catch (e) {
    lastErr = e instanceof Error ? e.message : String(e);
  }

  // Priority B: LTX-2-Turbo (very fast T2V & I2V)
  try {
    const baseTurbo = 'https://alexnasa-ltx-2-turbo.hf.space';
    const fileTurbo =
      isI2v && opts.imageBuffer
        ? await uploadImageToGradioSpace(baseTurbo, opts.imageBuffer, opts.imageMime || 'image/png')
        : null;
    const subT = await fetch(`${baseTurbo}/gradio_api/call/generate_video`, {
      method: 'POST',
      headers: getHfAuthHeaders(true),
      body: JSON.stringify({
        data: [
          fileTurbo,
          null,
          opts.prompt,
          null,
          isI2v ? 'Image-to-Video' : 'Text-to-Video',
          false,
          Math.floor(Math.random() * 1_000_000) + 1,
          true,
          opts.height,
          opts.width,
          'No LoRA',
          null,
        ],
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (subT.ok) {
      const sjT = (await subT.json()) as { event_id?: string };
      if (sjT.event_id) {
        const sseT = await fetch(`${baseTurbo}/gradio_api/call/generate_video/${sjT.event_id}`, {
          headers: getHfAuthHeaders(false),
          signal: AbortSignal.timeout(75000),
        });
        if (sseT.ok) {
          const sseTextT = await sseT.text();
          if (/event:\s*error/i.test(sseTextT)) {
            lastErr = 'ltx-2-turbo SSE error';
          } else {
            const urlT = parseGradioCompleteVideoUrl(sseTextT, baseTurbo);
            if (urlT) {
              const binT = await fetch(urlT, { signal: AbortSignal.timeout(60000) });
              if (binT.ok) {
                const bufT = Buffer.from(await binT.arrayBuffer());
                if (bufT.length > 8192) return { buffer: bufT, modelUsed: 'ltx-2-turbo' };
              }
            }
          }
        }
      }
    }
  } catch (e) {
    lastErr = e instanceof Error ? e.message : String(e);
  }

  // Priority C: Upsampler LTX-Video (high-res Image-to-Video) when imageBuffer is provided
  if (isI2v && opts.imageBuffer) {
    try {
      const baseUrl = 'https://upsampler-ltx-video.hf.space';
      const fileData = await uploadImageToGradioSpace(baseUrl, opts.imageBuffer, opts.imageMime || 'image/png');
      const subResp = await fetch(`${baseUrl}/gradio_api/call/generate_video`, {
        method: 'POST',
        headers: getHfAuthHeaders(true),
        body: JSON.stringify({
          data: [
            fileData,
            opts.prompt,
            Math.min(5, Math.max(3, clampedDur)),
            false,
            Math.floor(Math.random() * 1_000_000) + 1,
            true,
            opts.height,
            opts.width,
          ],
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (subResp.ok) {
        const sj = (await subResp.json()) as { event_id?: string };
        if (sj.event_id) {
          const sseResp = await fetch(`${baseUrl}/gradio_api/call/generate_video/${sj.event_id}`, {
            headers: getHfAuthHeaders(false),
            signal: AbortSignal.timeout(85000),
          });
          if (sseResp.ok) {
            const sseText = await sseResp.text();
            if (/event:\s*error/i.test(sseText)) {
              lastErr = 'upsampler-ltx-video SSE error';
            } else {
              const url = parseGradioCompleteVideoUrl(sseText, baseUrl);
              if (url) {
                const binResp = await fetch(url, { signal: AbortSignal.timeout(60000) });
                if (binResp.ok) {
                  const buf = Buffer.from(await binResp.arrayBuffer());
                  if (buf.length > 8192) return { buffer: buf, modelUsed: 'upsampler-ltx-video' };
                }
              }
            }
          }
        }
      }
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
    }
  }

  const ltxSpaces: Array<{ url: string; label: string; extraSlowMo: boolean }> = [
    { url: 'https://lightricks-ltx-video-distilled.hf.space', label: 'ltx-video-distilled', extraSlowMo: false },
    { url: 'https://deeprat-ltx-video-zerogpu-optimized.hf.space', label: 'ltx-video-deeprat', extraSlowMo: true },
  ];

  const endpoint = isI2v ? 'image_to_video' : 'text_to_video';
  for (const sp of ltxSpaces) {
    try {
      let fileData: Record<string, unknown> | null = null;
      if (isI2v && opts.imageBuffer) {
        fileData = await uploadImageToGradioSpace(sp.url, opts.imageBuffer, opts.imageMime || 'image/png');
      }
      const dataPayload: unknown[] = [
        opts.prompt,
        'worst quality, inconsistent motion, blurry, jittery, distorted, static freeze frame, watermark',
        fileData,
        null,
        opts.height,
        opts.width,
        isI2v ? 'image-to-video' : 'text-to-video',
        clampedDur,
        9,
        Math.floor(Math.random() * 1_000_000) + 1,
        true,
        1,
        true,
      ];
      if (sp.extraSlowMo) dataPayload.push(false);

      const submitResp = await fetch(`${sp.url}/gradio_api/call/${endpoint}`, {
        method: 'POST',
        headers: getHfAuthHeaders(true),
        body: JSON.stringify({ data: dataPayload }),
        signal: AbortSignal.timeout(25000),
      });
      if (!submitResp.ok) {
        lastErr = `${sp.label} submit HTTP ${submitResp.status}`;
        continue;
      }
      const subJson = (await submitResp.json()) as { event_id?: string };
      if (!subJson.event_id) continue;

      const sseResp = await fetch(`${sp.url}/gradio_api/call/${endpoint}/${subJson.event_id}`, {
        headers: getHfAuthHeaders(false),
        signal: AbortSignal.timeout(80000),
      });
      if (!sseResp.ok) continue;
      const sseText = await sseResp.text();
      if (/event:\s*error/i.test(sseText)) {
        lastErr = `${sp.label} SSE error`;
        continue;
      }
      const videoUrl = parseGradioCompleteVideoUrl(sseText, sp.url);
      if (!videoUrl) continue;

      const binResp = await fetch(videoUrl, { signal: AbortSignal.timeout(60000) });
      if (!binResp.ok) continue;
      const buf = Buffer.from(await binResp.arrayBuffer());
      if (buf.length > 8192) return { buffer: buf, modelUsed: sp.label };
    } catch (e) {
      lastErr = e instanceof Error ? e.message : String(e);
    }
  }

  throw new Error(lastErr);
}

async function callWanZeroGpuSpace(opts: {
  prompt: string;
  durationSec: number;
  width: number;
  height: number;
  imageBuffer: Buffer;
  imageMime?: string;
}): Promise<{ buffer: Buffer; modelUsed: string }> {
  // Primary: Wan 2.2 ZeroGPU AOTI Faster
  try {
    const baseUrl = 'https://zerogpu-aoti-wan2-2-fp8da-aoti-faster.hf.space';
    const fileData = await uploadImageToGradioSpace(baseUrl, opts.imageBuffer, opts.imageMime || 'image/png');
    const dur = Math.min(5, Math.max(2, Number(opts.durationSec || 4)));

    const subResp = await fetch(`${baseUrl}/gradio_api/call/generate_video`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        data: [
          fileData,
          opts.prompt,
          6,
          'static, still picture, frozen, blurry, distorted, ugly, bad hands, watermark, subtitles',
          dur,
          1,
          1,
          Math.floor(Math.random() * 1_000_000) + 1,
          true,
        ],
      }),
      signal: AbortSignal.timeout(25000),
    });

    if (subResp.ok) {
      const sj = (await subResp.json()) as { event_id?: string };
      if (sj.event_id) {
        const sseResp = await fetch(`${baseUrl}/gradio_api/call/generate_video/${sj.event_id}`, {
          signal: AbortSignal.timeout(95000),
        });
        const sseText = await sseResp.text();
        if (!/event:\s*error/i.test(sseText)) {
          const url = parseGradioCompleteVideoUrl(sseText, baseUrl);
          if (url) {
            const binResp = await fetch(url, { signal: AbortSignal.timeout(60000) });
            const buf = Buffer.from(await binResp.arrayBuffer());
            if (buf.length > 8192) {
              return { buffer: buf, modelUsed: 'wan-2.2-zerogpu' };
            }
          }
        }
      }
    }
  } catch {
    // Fall through to r3gm Wan 2.2 preview
  }

  // Secondary: r3gm/wan2-2-fp8da-aoti-preview
  try {
    const baseUrl = 'https://r3gm-wan2-2-fp8da-aoti-preview.hf.space';
    const fileData = await uploadImageToGradioSpace(baseUrl, opts.imageBuffer, opts.imageMime || 'image/png');
    const dur = Math.min(5, Math.max(2, Number(opts.durationSec || 4)));
    const subResp = await fetch(`${baseUrl}/gradio_api/call/generate_video`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        data: [
          fileData,
          null,
          opts.prompt,
          6,
          'static, frozen, blurry, distorted, ugly, bad hands, watermark',
          dur,
          1,
          1,
          Math.floor(Math.random() * 1_000_000) + 1,
          true,
          6,
          'UniPCMultistep',
          3,
          '16',
          true,
          true,
          true,
        ],
      }),
      signal: AbortSignal.timeout(25000),
    });
    if (subResp.ok) {
      const sj = (await subResp.json()) as { event_id?: string };
      if (sj.event_id) {
        const sseText = await (
          await fetch(`${baseUrl}/gradio_api/call/generate_video/${sj.event_id}`, {
            signal: AbortSignal.timeout(95000),
          })
        ).text();
        if (!/event:\s*error/i.test(sseText)) {
          const url = parseGradioCompleteVideoUrl(sseText, baseUrl);
          if (url) {
            const buf = Buffer.from(await (await fetch(url, { signal: AbortSignal.timeout(60000) })).arrayBuffer());
            if (buf.length > 8192) return { buffer: buf, modelUsed: 'wan-2.2-r3gm' };
          }
        }
      }
    }
  } catch {
    // Fall through to Wan 2.1 Fast
  }

  // Tertiary: Wan 2.1 Fast
  const baseUrl = 'https://multimodalart-wan2-1-fast.hf.space';
  const fileData = await uploadImageToGradioSpace(baseUrl, opts.imageBuffer, opts.imageMime || 'image/png');
  const dur = Math.min(4, Math.max(2, Number(opts.durationSec || 3)));
  const subResp = await fetch(`${baseUrl}/gradio_api/call/generate_video`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      data: [
        fileData,
        opts.prompt,
        opts.height,
        opts.width,
        'static, frozen, blurry, distorted, bad hands, extra fingers, watermark',
        dur,
        1,
        4,
        Math.floor(Math.random() * 1_000_000) + 1,
        true,
      ],
    }),
    signal: AbortSignal.timeout(25000),
  });
  if (!subResp.ok) {
    throw new Error(`Wan 2.1 Fast submit HTTP ${subResp.status}`);
  }
  const sj = (await subResp.json()) as { event_id?: string };
  if (!sj.event_id) throw new Error('Wan 2.1 Fast no event_id');
  const sseResp = await fetch(`${baseUrl}/gradio_api/call/generate_video/${sj.event_id}`, {
    signal: AbortSignal.timeout(90000),
  });
  const sseText = await sseResp.text();
  if (/event:\s*error/i.test(sseText)) throw new Error('Wan 2.1 Fast ZeroGPU cooldown');
  const url = parseGradioCompleteVideoUrl(sseText, baseUrl);
  if (!url) throw new Error('Wan 2.1 Fast selesai tanpa URL video.');
  const binResp = await fetch(url, { signal: AbortSignal.timeout(60000) });
  const buf = Buffer.from(await binResp.arrayBuffer());
  if (buf.length < 8192) throw new Error('Wan 2.1 Fast video kosong.');
  return { buffer: buf, modelUsed: 'wan-2.1-zerogpu' };
}

async function tryPollinationsNativeVideo(opts: {
  prompt: string;
  durationSec: number;
  aspectRatio?: AspectRatio;
  sourceImage?: MediaInputPayload | null;
}): Promise<{ buffer: Buffer; modelUsed: string } | null> {
  const apiKey = getEnvSecret('POLLINATIONS_API_KEY');
  if (!apiKey) return null;

  const ratio = opts.aspectRatio === '9:16' ? '9:16' : opts.aspectRatio === '1:1' ? '1:1' : '16:9';
  const dur = Math.min(10, Math.max(4, Math.round(opts.durationSec || 5)));
  const models = ['wan-2.2', 'seedance-pro', 'ltx-2'];

  for (const model of models) {
    try {
      const url = new URL(`https://gen.pollinations.ai/video/${encodeURIComponent(opts.prompt)}`);
      url.searchParams.set('model', model);
      url.searchParams.set('duration', String(dur));
      url.searchParams.set('aspectRatio', ratio);
      url.searchParams.set('nologo', 'true');

      const resp = await fetch(url.toString(), {
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        signal: AbortSignal.timeout(95000),
      });
      if (!resp.ok) continue;
      const ctype = resp.headers.get('content-type') || '';
      const buf = Buffer.from(await resp.arrayBuffer());
      if ((ctype.includes('video') || buf.subarray(4, 8).toString('ascii') === 'ftyp') && buf.length > 10_000) {
        return { buffer: buf, modelUsed: `pollinations/${model}` };
      }
    } catch {
      // try next Pollinations video model
    }
  }
  return null;
}

async function extractLastFrameFromMp4(mp4Buffer: Buffer): Promise<Buffer | null> {
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const inPath = path.join(os.tmpdir(), `zang_clip_${stamp}.mp4`);
  const outPng = path.join(os.tmpdir(), `zang_last_${stamp}.png`);
  try {
    fs.writeFileSync(inPath, mp4Buffer);
    await runFfmpegCmd(['-y', '-sseof', '-0.12', '-i', inPath, '-frames:v', '1', outPng], 20000);
    if (fs.existsSync(outPng)) {
      const buf = fs.readFileSync(outPng);
      if (buf.length > 500) return buf;
    }
  } catch {
    // ignore
  } finally {
    try {
      fs.unlinkSync(inPath);
    } catch {
      // ignore
    }
    try {
      fs.unlinkSync(outPng);
    } catch {
      // ignore
    }
  }
  return null;
}

function probeMp4Duration(filePath: string): Promise<number> {
  return new Promise((resolve) => {
    const proc = spawn(
      'ffprobe',
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath],
      { windowsHide: true },
    );
    let out = '';
    proc.stdout?.on('data', (c: Buffer) => {
      out += c.toString('utf8');
    });
    proc.on('close', () => {
      const n = Number.parseFloat(out.trim());
      resolve(Number.isFinite(n) && n > 0.3 ? n : 4.0);
    });
    proc.on('error', () => resolve(4.0));
  });
}

async function normalizeAndStitchClips(opts: {
  clips: Buffer[];
  durationSec: number;
  aspectRatio?: AspectRatio;
  resolution?: VideoResolution;
}): Promise<{ buffer: Buffer; width: number; height: number; durationSec: number }> {
  const { width: W, height: H } = resolveFinalVideoSize(opts.aspectRatio, opts.resolution);
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const clipPaths: string[] = [];
  const clipDurs: number[] = [];
  const outPath = path.join(os.tmpdir(), `zang_stitched_${stamp}.mp4`);

  try {
    for (let i = 0; i < opts.clips.length; i++) {
      const p = path.join(os.tmpdir(), `zang_part_${i}_${stamp}.mp4`);
      fs.writeFileSync(p, opts.clips[i]);
      clipPaths.push(p);
      clipDurs.push(await probeMp4Duration(p));
    }

    const perClipDur = Math.max(2.0, opts.durationSec / clipPaths.length);
    const inputArgs = ['-y', '-threads', '2'];
    for (const p of clipPaths) {
      inputArgs.push('-i', p);
    }

    const filterParts: string[] = [];
    for (let i = 0; i < clipPaths.length; i++) {
      const srcDur = Math.max(0.8, clipDurs[i] || 4.0);
      const ptsFactor = Math.min(2.2, Math.max(0.5, perClipDur / srcDur));
      filterParts.push(
        `[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=increase:flags=lanczos+accurate_rnd,crop=${W}:${H},` +
          `setsar=1,setpts=${ptsFactor.toFixed(4)}*(PTS-STARTPTS),fps=30,unsharp=5:5:0.45:3:3:0.20,eq=contrast=1.03:saturation=1.06,` +
          `trim=duration=${perClipDur.toFixed(2)},setpts=PTS-STARTPTS,format=yuv420p[v${i}]`,
      );
    }

    const concatInputs = clipPaths.map((_, i) => `[v${i}]`).join('');
    filterParts.push(`${concatInputs}concat=n=${clipPaths.length}:v=1:a=0,format=yuv420p[vout]`);

    try {
      await runFfmpegCmd(
        [
          ...inputArgs,
          '-filter_complex',
          filterParts.join(';'),
          '-map',
          '[vout]',
          '-t',
          String(opts.durationSec),
          '-c:v',
          'libx264',
          '-preset',
          'superfast',
          '-crf',
          '19',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          outPath,
        ],
        120_000,
      );
    } catch {
      // Ultra-safe bilinear concat fallback
      const safeFilters = clipPaths.map(
        (_, i) =>
          `[${i}:v]scale=${W}:${H}:force_original_aspect_ratio=increase:flags=bilinear,crop=${W}:${H},setsar=1,fps=25,setpts=PTS-STARTPTS,format=yuv420p[sv${i}]`,
      );
      safeFilters.push(`${clipPaths.map((_, i) => `[sv${i}]`).join('')}concat=n=${clipPaths.length}:v=1:a=0[svout]`);
      await runFfmpegCmd(
        [
          ...inputArgs,
          '-filter_complex',
          safeFilters.join(';'),
          '-map',
          '[svout]',
          '-t',
          String(opts.durationSec),
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-crf',
          '21',
          '-pix_fmt',
          'yuv420p',
          '-movflags',
          '+faststart',
          outPath,
        ],
        100_000,
      );
    }

    const outBuf = fs.readFileSync(outPath);
    return { buffer: outBuf, width: W, height: H, durationSec: opts.durationSec };
  } finally {
    for (const p of clipPaths) {
      try {
        fs.unlinkSync(p);
      } catch {
        // ignore
      }
    }
    try {
      fs.unlinkSync(outPath);
    } catch {
      // ignore
    }
  }
}

export async function generateFreeRealAiMotionVideo(opts: {
  beats: PlannedActionBeat[];
  rawPrompt: string;
  durationSec: number;
  aspectRatio?: AspectRatio;
  resolution?: VideoResolution;
  sourceImage?: MediaInputPayload | null;
}): Promise<{
  buffer: Buffer;
  mimeType: string;
  width: number;
  height: number;
  durationSec: number;
  modelUsed: string;
  clipCount: number;
}> {
  const durationSec = Math.min(20, Math.max(3, Math.round(opts.durationSec || 5)));
  const primaryMotionPrompt = opts.beats[0]?.prompt || opts.rawPrompt;

  // Tier 1: Pollinations Native Video API (wan-2.2 / seedance-pro / ltx-2) if keyed
  const pollVid = await tryPollinationsNativeVideo({
    prompt: primaryMotionPrompt,
    durationSec,
    aspectRatio: opts.aspectRatio,
    sourceImage: opts.sourceImage,
  });
  if (pollVid) {
    const stitched = await normalizeAndStitchClips({
      clips: [pollVid.buffer],
      durationSec,
      aspectRatio: opts.aspectRatio,
      resolution: opts.resolution,
    });
    return {
      ...stitched,
      mimeType: 'video/mp4',
      modelUsed: pollVid.modelUsed,
      clipCount: 1,
    };
  }

  // Tier 2: Hugging Face ZeroGPU Real AI Diffusion Video (LTX-Video & Wan 2.2 — NO API KEY NEEDED!)
  const { width: diffW, height: diffH } = resolveDimsForDiffusionVideo(opts.aspectRatio);
  const targetClips = durationSec <= 5 ? 1 : durationSec <= 10 ? 2 : 3;
  const perClipSec = Math.min(5, Math.max(3, Math.ceil(durationSec / targetClips)));
  const clips: Buffer[] = [];
  const modelsUsed = new Set<string>();

  if (opts.sourceImage?.data) {
    const startBuf = Buffer.from(opts.sourceImage.data, 'base64');
    // Try Wan 2.2 ZeroGPU I2V first for best human & product preservation, fallback LTX I2V (Upsampler -> Distilled -> DeepRat)
    try {
      const wan = await callWanZeroGpuSpace({
        prompt: primaryMotionPrompt,
        durationSec: perClipSec,
        width: diffW,
        height: diffH,
        imageBuffer: startBuf,
        imageMime: opts.sourceImage.mimeType,
      });
      clips.push(wan.buffer);
      modelsUsed.add(wan.modelUsed);
    } catch {
      const ltx = await callLtxVideoSpace({
        prompt: primaryMotionPrompt,
        durationSec: perClipSec,
        width: diffW,
        height: diffH,
        imageBuffer: startBuf,
        imageMime: opts.sourceImage.mimeType,
      });
      clips.push(ltx.buffer);
      modelsUsed.add(ltx.modelUsed);
    }
  } else {
    // Text-to-Video via LTX-Video Spaces (lightricks + deeprat); on IP cooldown, generate a crisp Hero Image & animate via Wan 2.2 / Upsampler-LTX I2V!
    try {
      const clip1 = await callLtxVideoSpace({
        prompt: primaryMotionPrompt,
        durationSec: perClipSec,
        width: diffW,
        height: diffH,
      });
      clips.push(clip1.buffer);
      modelsUsed.add(clip1.modelUsed);
    } catch {
      const hero = await generateFreeImageMultiTier({
        prompt: primaryMotionPrompt,
        aspectRatio: opts.aspectRatio,
        allowCooldownWaitMs: 48_000,
      });
      modelsUsed.add(hero.modelUsed);
      try {
        const wanHero = await callWanZeroGpuSpace({
          prompt: primaryMotionPrompt,
          durationSec: perClipSec,
          width: diffW,
          height: diffH,
          imageBuffer: hero.buffer,
          imageMime: hero.mimeType,
        });
        clips.push(wanHero.buffer);
        modelsUsed.add(wanHero.modelUsed);
      } catch {
        const ltxHero = await callLtxVideoSpace({
          prompt: primaryMotionPrompt,
          durationSec: perClipSec,
          width: diffW,
          height: diffH,
          imageBuffer: hero.buffer,
          imageMime: hero.mimeType,
        });
        clips.push(ltxHero.buffer);
        modelsUsed.add(ltxHero.modelUsed);
      }
    }
  }

  // Chain subsequent clips for longer requested durations (> 5s) using last frame -> I2V (LTX or Wan), or independent T2V
  for (let c = 1; c < targetClips; c++) {
    const beatPrompt = opts.beats[c % opts.beats.length]?.prompt || primaryMotionPrompt;
    const lastFrame = await extractLastFrameFromMp4(clips[clips.length - 1]);
    let appended = false;

    if (lastFrame) {
      try {
        const nextLtx = await callLtxVideoSpace({
          prompt: beatPrompt,
          durationSec: perClipSec,
          width: diffW,
          height: diffH,
          imageBuffer: lastFrame,
          imageMime: 'image/png',
        });
        clips.push(nextLtx.buffer);
        modelsUsed.add(nextLtx.modelUsed);
        appended = true;
      } catch {
        try {
          const nextWan = await callWanZeroGpuSpace({
            prompt: beatPrompt,
            durationSec: perClipSec,
            width: diffW,
            height: diffH,
            imageBuffer: lastFrame,
            imageMime: 'image/png',
          });
          clips.push(nextWan.buffer);
          modelsUsed.add(nextWan.modelUsed);
          appended = true;
        } catch {
          // try T2V below
        }
      }
    }

    if (!appended) {
      try {
        const nextT2v = await callLtxVideoSpace({
          prompt: beatPrompt,
          durationSec: perClipSec,
          width: diffW,
          height: diffH,
        });
        clips.push(nextT2v.buffer);
        modelsUsed.add(nextT2v.modelUsed);
      } catch {
        break;
      }
    }
  }

  const stitched = await normalizeAndStitchClips({
    clips,
    durationSec,
    aspectRatio: opts.aspectRatio,
    resolution: opts.resolution,
  });

  return {
    ...stitched,
    mimeType: 'video/mp4',
    modelUsed: Array.from(modelsUsed).join(' + '),
    clipCount: clips.length,
  };
}
