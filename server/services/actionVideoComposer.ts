import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import type { AspectRatio, VideoResolution } from '../../src/types/studio.ts';
import type { PlannedActionBeat } from '../providers/freeAi.ts';

function resolveVideoCanvasSize(
  aspectRatio: AspectRatio | undefined,
  resolution: VideoResolution | undefined,
): { width: number; height: number } {
  const is1080 = resolution === '1080p' || resolution === '4k';
  if (aspectRatio === '9:16') {
    return is1080 ? { width: 1080, height: 1920 } : { width: 720, height: 1280 };
  }
  if (aspectRatio === '1:1') {
    return is1080 ? { width: 1080, height: 1080 } : { width: 720, height: 720 };
  }
  return is1080 ? { width: 1920, height: 1080 } : { width: 1280, height: 720 };
}

function runFfmpeg(args: string[], timeoutMs = 150_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const proc = spawn('ffmpeg', args, { windowsHide: true });
    let stderr = '';
    const timer = setTimeout(() => {
      try {
        proc.kill('SIGKILL');
      } catch {
        // ignore
      }
      reject(new Error('Proses render FFmpeg melebihi batas waktu.'));
    }, timeoutMs);

    proc.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
      if (stderr.length > 4000) stderr = stderr.slice(-4000);
    });
    proc.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve();
      else {
        const tail = stderr.split('\n').filter(Boolean).slice(-4).join(' | ');
        reject(new Error(tail || `FFmpeg keluar dengan kode ${code}`));
      }
    });
  });
}

function buildBeatMotionExpression(
  motion: PlannedActionBeat['motion'],
  segDur: number,
  dx: number,
  dy: number,
): { x: string; y: string } {
  const d = Math.max(1.0, segDur).toFixed(3);
  const p = `min(1,max(0,t/${d}))`;
  const midX = (dx * 0.5).toFixed(1);
  const midY = (dy * 0.5).toFixed(1);

  switch (motion) {
    case 'track_right':
      return {
        x: `${dx.toFixed(1)}*${p}`,
        y: `${midY}+(${(dy * 0.35).toFixed(1)})*sin(PI*${p})`,
      };
    case 'track_left':
      return {
        x: `${dx.toFixed(1)}*(1-${p})`,
        y: `${midY}-(${(dy * 0.35).toFixed(1)})*sin(PI*${p})`,
      };
    case 'action_shake':
      return {
        x: `${midX}+(${(dx * 0.42).toFixed(1)})*sin(10*PI*${p})`,
        y: `${midY}+(${(dy * 0.42).toFixed(1)})*cos(8*PI*${p})`,
      };
    case 'rise_up':
      return {
        x: `${(dx * 0.25).toFixed(1)}+(${(dx * 0.5).toFixed(1)})*${p}`,
        y: `${dy.toFixed(1)}*(1-${p})`,
      };
    case 'pull_back':
      return {
        x: `${(dx * 0.75).toFixed(1)}-(${(dx * 0.5).toFixed(1)})*${p}`,
        y: `${dy.toFixed(1)}*${p}`,
      };
    case 'push_in':
    default:
      return {
        x: `${dx.toFixed(1)}*${p}`,
        y: `${dy.toFixed(1)}*(1-${p})`,
      };
  }
}

export async function renderActionStoryboardVideo(opts: {
  frames: Buffer[];
  beats: PlannedActionBeat[];
  durationSec: number;
  aspectRatio?: AspectRatio;
  resolution?: VideoResolution;
}): Promise<{ buffer: Buffer; mimeType: string; width: number; height: number; durationSec: number }> {
  const { width, height } = resolveVideoCanvasSize(opts.aspectRatio, opts.resolution);
  const W = Math.max(360, Math.round(width / 2) * 2);
  const H = Math.max(360, Math.round(height / 2) * 2);
  const OW = Math.round((W * 1.18) / 2) * 2;
  const OH = Math.round((H * 1.18) / 2) * 2;
  const dx = Math.max(4, OW - W);
  const dy = Math.max(4, OH - H);

  const durationSec = Math.min(25, Math.max(3, Math.round(opts.durationSec || 6)));
  const tempFiles: string[] = [];
  const outMp4 = path.join(
    os.tmpdir(),
    `zang_action_out_${Date.now()}_${Math.random().toString(36).slice(2, 8)}.mp4`,
  );

  try {
    // Prepare normalized high-resolution JPEG/PNG inputs for FFmpeg
    for (let i = 0; i < opts.frames.length; i++) {
      const cleanPng = await sharp(opts.frames[i])
        .rotate()
        .resize(OW, OH, { fit: 'cover', position: 'attention', kernel: sharp.kernel.lanczos3 })
        .sharpen({ sigma: 0.9, m1: 1.0, m2: 2.0 })
        .removeAlpha()
        .png({ compressionLevel: 3 })
        .toBuffer();

      const tmpPath = path.join(
        os.tmpdir(),
        `zang_action_f${i}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.png`,
      );
      fs.writeFileSync(tmpPath, cleanPng);
      tempFiles.push(tmpPath);
    }

    const N = tempFiles.length;
    const T = N > 1 ? Math.min(0.45, durationSec / (N * 3.2)) : 0;
    const segDur = N > 1 ? (durationSec + (N - 1) * T) / N : durationSec;

    const inputArgs: string[] = ['-y', '-threads', '2'];
    for (const file of tempFiles) {
      inputArgs.push('-framerate', '12', '-loop', '1', '-t', (segDur + 0.15).toFixed(3), '-i', file);
    }

    const filterParts: string[] = [];
    for (let i = 0; i < N; i++) {
      const beat = opts.beats[i % opts.beats.length];
      const { x, y } = buildBeatMotionExpression(beat?.motion || 'push_in', segDur, dx, dy);
      // Dynamic crop tracking + progressive zoom scale for punchy movement
      filterParts.push(
        `[${i}:v]format=yuv420p,scale=${OW}:${OH}:flags=lanczos+accurate_rnd,setsar=1,fps=30,` +
          `crop=${W}:${H}:'${x}':'${y}':exact=1,setpts=PTS-STARTPTS[v${i}]`,
      );
    }

    let lastLabel = 'v0';
    if (N > 1) {
      for (let i = 0; i < N - 1; i++) {
        const nextLabel = `v${i + 1}`;
        const outLabel = i === N - 2 ? 'vmix' : `vx${i}`;
        const offset = Math.max(0.2, (i + 1) * (segDur - T)).toFixed(3);
        const tr = opts.beats[i]?.transition || 'wipeleft';
        filterParts.push(
          `[${lastLabel}][${nextLabel}]xfade=transition=${tr}:duration=${T.toFixed(2)}:offset=${offset}[${outLabel}]`,
        );
        lastLabel = outLabel;
      }
    }

    filterParts.push(
      `[${lastLabel}]unsharp=5:5:0.55:3:3:0.25,eq=contrast=1.05:saturation=1.10,format=yuv420p[vout]`,
    );

    const primaryArgs = [
      ...inputArgs,
      '-filter_complex',
      filterParts.join(';'),
      '-map',
      '[vout]',
      '-t',
      String(durationSec),
      '-c:v',
      'libx264',
      '-threads',
      '2',
      '-preset',
      'superfast',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-movflags',
      '+faststart',
      outMp4,
    ];

    try {
      await runFfmpeg(primaryArgs, 140_000);
    } catch {
      // Safe secondary fallback with bilinear scale and concat
      const safeFilters = tempFiles.map(
        (_, i) => `[${i}:v]scale=${W}:${H}:flags=bilinear,setsar=1,fps=25,format=yuv420p[sv${i}]`,
      );
      const concatInputs = tempFiles.map((_, i) => `[sv${i}]`).join('');
      safeFilters.push(`${concatInputs}concat=n=${N}:v=1:a=0[svout]`);
      const safeArgs = [
        ...inputArgs,
        '-filter_complex',
        safeFilters.join(';'),
        '-map',
        '[svout]',
        '-t',
        String(durationSec),
        '-c:v',
        'libx264',
        '-threads',
        '1',
        '-preset',
        'ultrafast',
        '-crf',
        '21',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        outMp4,
      ];
      await runFfmpeg(safeArgs, 120_000);
    }

    const buffer = fs.readFileSync(outMp4);
    if (buffer.length < 4096) {
      throw new Error('Output video FFmpeg kosong.');
    }

    return {
      buffer,
      mimeType: 'video/mp4',
      width: W,
      height: H,
      durationSec,
    };
  } finally {
    for (const f of tempFiles) {
      try {
        fs.unlinkSync(f);
      } catch {
        // ignore
      }
    }
    try {
      fs.unlinkSync(outMp4);
    } catch {
      // ignore
    }
  }
}
