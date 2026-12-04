import type { AspectRatio, MediaInputPayload } from '../../src/types/studio.ts';
import { getEnvSecret, ProviderError } from '../services/errors.ts';
import {
  aspectRatioToDimensions,
  normalizeAndEnhanceOutput,
  validateAndInspectImage,
} from '../services/sharpUtils.ts';
import { generatePollinationsImage, isPollinationsKeyConfigured } from './pollinations.ts';

export interface PlannedActionBeat {
  prompt: string;
  motion: 'push_in' | 'track_right' | 'track_left' | 'action_shake' | 'pull_back' | 'rise_up';
  transition: 'wipeleft' | 'slideright' | 'smoothup' | 'radial' | 'dissolve';
}

const FREE_OPENROUTER_VISION_MODELS = [
  'google/gemma-4-31b-it:free',
  'google/gemma-4-26b-a4b-it:free',
  'nvidia/nemotron-3.5-super-vl:free',
  'openrouter/free',
];

const FREE_OPENROUTER_TEXT_MODELS = [
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'meta-llama/llama-3.3-70b-instruct:free',
  'qwen/qwen-2.5-72b-instruct:free',
];

function openRouterHeaders(apiKey: string): Record<string, string> {
  return {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json',
    'HTTP-Referer': getEnvSecret('APP_URL') || 'https://openrouter.ai',
    'X-Title': 'Zang Studio AI',
  };
}

export async function generateAiHordeImage(opts: {
  prompt: string;
  aspectRatio?: AspectRatio;
  seed?: number;
}): Promise<{
  buffer: Buffer;
  mimeType: string;
  width: number;
  height: number;
  modelUsed: string;
}> {
  const ratio = opts.aspectRatio || '1:1';
  const target = aspectRatioToDimensions(ratio);
  const hW = ratio === '16:9' ? 704 : ratio === '9:16' ? 448 : ratio === '4:3' ? 576 : ratio === '3:4' ? 448 : 512;
  const hH = ratio === '16:9' ? 448 : ratio === '9:16' ? 704 : ratio === '4:3' ? 448 : ratio === '3:4' ? 576 : 512;
  const hordeHeaders = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
    apikey: getEnvSecret('AI_HORDE_API_KEY') || '0000000000',
    'Client-Agent': 'ZangStudio:1.0:zang@studio.local',
    'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
  };

  const submitResp = await fetch('https://aihorde.net/api/v2/generate/async', {
    method: 'POST',
    headers: hordeHeaders,
    body: JSON.stringify({
      prompt: `${opts.prompt.trim()}, dynamic lighting, crisp focus, high detail`,
      params: {
        width: hW,
        height: hH,
        steps: 18,
        n: 1,
        ...(typeof opts.seed === 'number' ? { seed: String(opts.seed) } : {}),
      },
      r2: true,
      nsfw: false,
      censor_nsfw: true,
    }),
    signal: AbortSignal.timeout(15000),
  });

  if (!submitResp.ok) {
    throw new ProviderError({
      provider: 'ai-horde',
      statusCode: submitResp.status,
      errorCode: 'HORDE_SUBMIT_FAILED',
      message: `AI Horde gagal menerima antrean (HTTP ${submitResp.status}).`,
    });
  }

  const queued = (await submitResp.json()) as { id?: string };
  if (!queued.id) {
    throw new ProviderError({
      provider: 'ai-horde',
      statusCode: 502,
      errorCode: 'HORDE_NO_JOB_ID',
      message: 'AI Horde tidak mengembalikan ID antrean gambar.',
    });
  }

  for (let i = 0; i < 16; i++) {
    await new Promise((r) => setTimeout(r, 2500));
    const chkResp = await fetch(`https://aihorde.net/api/v2/generate/check/${queued.id}`, {
      headers: hordeHeaders,
      signal: AbortSignal.timeout(8000),
    });
    if (!chkResp.ok) continue;
    const chk = (await chkResp.json()) as {
      done?: boolean;
      faulted?: boolean;
      wait_time?: number;
      queue_position?: number;
    };

    if (chk.faulted) break;
    if (i > 2 && Number(chk.wait_time || 0) > 120 && Number(chk.queue_position || 0) > 120) {
      break;
    }

    if (chk.done) {
      const stResp = await fetch(`https://aihorde.net/api/v2/generate/status/${queued.id}`, {
        headers: hordeHeaders,
        signal: AbortSignal.timeout(10000),
      });
      if (!stResp.ok) break;
      const st = (await stResp.json()) as {
        generations?: Array<{ img?: string; model?: string }>;
      };
      const gen = st.generations?.[0];
      if (gen?.img) {
        let rawBuf: Buffer;
        if (gen.img.startsWith('data:image/')) {
          rawBuf = Buffer.from(gen.img.split(',')[1] || '', 'base64');
        } else {
          const imgResp = await fetch(gen.img, { signal: AbortSignal.timeout(30000) });
          rawBuf = Buffer.from(await imgResp.arrayBuffer());
        }
        if (await validateAndInspectImage(rawBuf)) {
          const enh = await normalizeAndEnhanceOutput(rawBuf, target.width, target.height);
          return {
            buffer: enh.buffer,
            mimeType: enh.mimeType,
            width: enh.width,
            height: enh.height,
            modelUsed: `ai-horde/${gen.model || 'sd'}`,
          };
        }
      }
      break;
    }
  }

  throw new ProviderError({
    provider: 'ai-horde',
    statusCode: 504,
    errorCode: 'HORDE_TIMEOUT',
    message: 'Antrean AI Horde melebihi batas waktu atau mengalami kegagalan.',
  });
}

export async function generateFluxSchnellZeroGpuImage(opts: {
  prompt: string;
  aspectRatio?: AspectRatio;
  seed?: number;
}): Promise<{
  buffer: Buffer;
  mimeType: string;
  width: number;
  height: number;
  modelUsed: string;
}> {
  const ratio = opts.aspectRatio || '1:1';
  const target = aspectRatioToDimensions(ratio);
  const w = ratio === '16:9' ? 1280 : ratio === '9:16' ? 768 : ratio === '4:3' ? 1024 : ratio === '3:4' ? 768 : 1024;
  const h = ratio === '16:9' ? 768 : ratio === '9:16' ? 1280 : ratio === '4:3' ? 768 : ratio === '3:4' ? 1024 : 1024;
  const baseUrl = 'https://black-forest-labs-flux-1-schnell.hf.space';

  const hfToken = getEnvSecret('HF_TOKEN');
  const hfHeaders: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(hfToken ? { Authorization: `Bearer ${hfToken}` } : {}),
  };

  const sub = await fetch(`${baseUrl}/gradio_api/call/infer`, {
    method: 'POST',
    headers: hfHeaders,
    body: JSON.stringify({
      data: [
        `${opts.prompt.trim()}, sharp focus, studio photography, high detail`,
        opts.seed ?? 0,
        opts.seed === undefined,
        w,
        h,
        4,
      ],
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!sub.ok) throw new Error(`FLUX.1-schnell submit HTTP ${sub.status}`);
  const sj = (await sub.json()) as { event_id?: string };
  if (!sj.event_id) throw new Error('FLUX.1-schnell no event_id');

  const sse = await fetch(`${baseUrl}/gradio_api/call/infer/${sj.event_id}`, {
    headers: hfToken ? { Authorization: `Bearer ${hfToken}` } : {},
    signal: AbortSignal.timeout(45000),
  });
  const sseText = await sse.text();
  if (/event:\s*error/i.test(sseText)) throw new Error('FLUX.1-schnell SSE error');

  let imgUrl = '';
  let ev = '';
  for (const raw of sseText.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('event:')) ev = line.slice(6).trim();
    else if (line.startsWith('data:') && ev === 'complete') {
      try {
        const arr = JSON.parse(line.slice(5).trim()) as Array<{ url?: string; path?: string }>;
        imgUrl = arr?.[0]?.url || (arr?.[0]?.path ? `${baseUrl}/gradio_api/file=${arr[0].path}` : '');
      } catch {
        // continue
      }
    }
  }
  if (!imgUrl) throw new Error('FLUX.1-schnell empty image URL');
  const binResp = await fetch(imgUrl, { signal: AbortSignal.timeout(30000) });
  const rawBuf = Buffer.from(await binResp.arrayBuffer());
  if (!(await validateAndInspectImage(rawBuf))) {
    throw new Error('FLUX.1-schnell invalid image buffer');
  }
  const enh = await normalizeAndEnhanceOutput(rawBuf, target.width, target.height);
  return {
    buffer: enh.buffer,
    mimeType: enh.mimeType,
    width: enh.width,
    height: enh.height,
    modelUsed: 'flux.1-schnell-zerogpu',
  };
}

export async function generateFreeImageMultiTier(opts: {
  prompt: string;
  aspectRatio?: AspectRatio;
  preferHordeFirst?: boolean;
  seed?: number;
  allowCooldownWaitMs?: number;
}): Promise<{
  buffer: Buffer;
  mimeType: string;
  width: number;
  height: number;
  modelUsed: string;
  note?: string;
}> {
  const needsIndoEnrich = /\b(promosi|iklan|jualan|produk|cewek|wanita|cowok|pria|pegang|pakai|lari|masak|joget|buatkan|gambar)\b/i.test(
    opts.prompt,
  );
  const effectiveOpts = needsIndoEnrich
    ? { ...opts, prompt: buildEnglishActionContext(opts.prompt) }
    : opts;

  if (effectiveOpts.preferHordeFirst && !isPollinationsKeyConfigured()) {
    try {
      return await generateFluxSchnellZeroGpuImage(effectiveOpts);
    } catch {
      try {
        return await generateAiHordeImage(effectiveOpts);
      } catch {
        return generatePollinationsImage(effectiveOpts);
      }
    }
  }

  try {
    return await generatePollinationsImage(effectiveOpts);
  } catch (pollErr) {
    try {
      const flux = await generateFluxSchnellZeroGpuImage(effectiveOpts);
      return {
        ...flux,
        note: 'Pollinations sedang batas laju; otomatis dibuat menggunakan FLUX.1-schnell gratis.',
      };
    } catch {
      try {
        const horde = await generateAiHordeImage(effectiveOpts);
        return {
          ...horde,
          note: `Pollinations sedang batas laju; otomatis dialihkan ke AI Horde gratis.`,
        };
      } catch {
        // Last resort if allowCooldownWaitMs is large enough (e.g. 48s): wait out Pollinations free cooldown cleanly
        if ((opts.allowCooldownWaitMs ?? 0) >= 45_000) {
          return generatePollinationsImage({ ...effectiveOpts, allowCooldownWaitMs: 50_000 });
        }
        throw pollErr;
      }
    }
  }
}

export async function describeImageWithFreeVision(
  sourceImage: MediaInputPayload,
  instructionPrompt: string,
  taskKind: 'edit' | 'video',
): Promise<string | null> {
  const apiKey = getEnvSecret('OPENROUTER_API_KEY');
  if (!apiKey || !sourceImage.data) return null;

  const dataUri = `data:${sourceImage.mimeType || 'image/jpeg'};base64,${sourceImage.data}`;
  const sysPrompt =
    taskKind === 'edit'
      ? `Inspect this photo carefully. Describe the exact subject (gender, age, face, hair, outfit, pose, lighting, composition, background) in crisp English, and seamlessly apply this modification: "${instructionPrompt}". Output ONLY one coherent, ultra-detailed English image generation prompt (max 90 words).`
      : `Inspect this photo carefully. Describe the exact subject (appearance, clothing, colors, environment) concisely in English (max 50 words) so an animation storyboard can preserve this exact character across multiple action frames.`;

  for (const model of FREE_OPENROUTER_VISION_MODELS) {
    try {
      const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: openRouterHeaders(apiKey),
        body: JSON.stringify({
          model,
          max_tokens: 240,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'image_url', image_url: { url: dataUri } },
                { type: 'text', text: sysPrompt },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(25000),
      });
      if (!resp.ok) continue;
      const json = (await resp.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const txt = json.choices?.[0]?.message?.content?.trim();
      if (txt && txt.length > 15) {
        return txt.replace(/^["']|["']$/g, '').slice(0, 600);
      }
    } catch {
      // try next free vision model
    }
  }
  return null;
}

function buildEnglishActionContext(userPrompt: string): string {
  const p = userPrompt.toLowerCase();
  const isHijab = /\bhijab|jilbab|kerudung\b/i.test(p);
  const subject = /\b(cewek|wanita|perempuan|gadis|model|hijab|jilbab)\b/i.test(p)
    ? isHijab
      ? 'young Indonesian woman wearing a stylish hijab'
      : 'beautiful young Indonesian woman'
    : /\b(cowok|pria|laki|pemuda|presenter)\b/i.test(p)
      ? 'charismatic young Indonesian man'
      : 'expressive subject';

  if (/\b(promosi|iklan|jualan|review|unboxing|demo|endorse|pamer|pegang|produk)\b/i.test(p)) {
    const productItem = /\b(skincare|serum|cream|kosmetik|lotion|toner|sunscreen)\b/i.test(p)
      ? 'glass skincare serum dropper bottle with cosmetic label'
      : /\b(minum|kopi|teh|jus|botol|boba)\b/i.test(p)
        ? 'iced beverage bottle with condensation droplets'
        : /\b(hp|ponsel|gadget|laptop|headphone)\b/i.test(p)
          ? 'modern smartphone with glowing screen'
          : /\b(baju|jaket|kaos|fashion|tas|sepatu)\b/i.test(p)
            ? 'stylish designer fashion handbag'
            : 'sleek branded retail product box';
    return `${subject} visibly holding a ${productItem} in hand near smiling face toward the camera, pointing with the other hand, bright commercial studio`;
  }
  if (/\b(lari|berlari|kejar|balap|ngebut)\b/i.test(p)) {
    return `${subject} sprinting forward mid-stride with arms pumping and wind-swept hair, dynamic motion`;
  }
  if (/\b(joget|menari|dance)\b/i.test(p)) {
    return `${subject} dancing joyfully with sweeping expressive arm movements and lively rhythm`;
  }
  if (/\b(masak|memasak|goreng)\b/i.test(p)) {
    return `${subject} tossing sizzling food in a frying pan with wooden spatula and rising steam`;
  }
  return `${subject} performing clear active hand gestures and energetic body movement, ${userPrompt.trim()}`;
}

function buildDeterministicActionScenes(
  baseDescription: string,
  userPrompt: string,
  count: number,
): PlannedActionBeat[] {
  const enrichedBase = buildEnglishActionContext(userPrompt);
  const effectiveBase = baseDescription !== userPrompt ? `${baseDescription}, ${enrichedBase}` : enrichedBase;
  const isPromo = /\b(promosi|iklan|jualan|review|unboxing|demo|endorse|produk)\b/i.test(userPrompt);
  const isAction =
    isPromo ||
    /\b(lari|kejar|balap|tempur|tarung|joget|menari|dance|lompat|terbang|aksi|api|petir|badai|run|chase|fight|action|fly|jump|attack|masak)\b/i.test(
      userPrompt,
    );
  const goRight = /\b(kanan|right)\b/i.test(userPrompt);
  const goLeft = /\b(kiri|left)\b/i.test(userPrompt);

  const poses = isPromo
    ? [
        'medium shot raising the product bottle clearly in front of camera, enthusiastic smile, speaking naturally',
        'close-up shot focusing on hands holding and rotating the product bottle with dropper, applying serum drop on cheek',
        'confident commercial finale holding the glowing product beside smiling face, studio rim lighting',
        'three-quarter angle demonstrating the product packaging clearly in motion',
      ]
    : isAction
      ? [
          'dynamic opening shot launching actively into forward physical motion, crisp studio light',
          'mid-action close-up showing active arm and body movement',
          'kinetic peak motion shot from low angle with dramatic lighting',
          'smooth follow-through pose in motion',
        ]
      : [
          'medium shot making active welcoming hand gestures toward camera',
          'close-up expressive gesture and lively head movement',
          'closing confident pose in smooth motion',
        ];

  const motions: PlannedActionBeat['motion'][] = isAction
    ? ['push_in', goLeft ? 'track_left' : 'track_right', 'action_shake', 'track_left', 'pull_back', 'rise_up']
    : [goRight ? 'track_right' : 'push_in', 'track_left', 'rise_up', 'track_right', 'pull_back', 'push_in'];

  const transitions: PlannedActionBeat['transition'][] = isAction
    ? ['wipeleft', 'slideright', 'radial', 'smoothup', 'wipeleft']
    : ['smoothup', 'slideright', 'dissolve', 'wipeleft', 'radial'];

  return Array.from({ length: count }, (_, i) => ({
    prompt: `${effectiveBase}, ${poses[i % poses.length]}`,
    motion: motions[i % motions.length],
    transition: transitions[i % transitions.length],
  }));
}

export async function planActionStoryboard(opts: {
  prompt: string;
  durationSec: number;
  sourceImage?: MediaInputPayload | null;
}): Promise<{
  sceneCount: number;
  beats: PlannedActionBeat[];
  directorUsed: string;
}> {
  const dur = Math.min(25, Math.max(3, Math.round(opts.durationSec || 6)));
  const sceneCount = dur <= 5 ? 3 : dur <= 10 ? 4 : 5;

  let subjectAnchor = '';
  if (opts.sourceImage?.data) {
    const described = await describeImageWithFreeVision(
      opts.sourceImage,
      opts.prompt,
      'video',
    );
    if (described) {
      subjectAnchor = `Reference subject & product: ${described}. `;
    }
  }

  const baseInput = `${subjectAnchor}User video request (translate to clear physical English video motion): ${opts.prompt.trim()}`;
  const systemPrompt =
    `You are an AI Video Motion & Commercial Director for Text-to-Video / Image-to-Video diffusion models (LTX-Video & Wan2.2).\n` +
    `Break the request into ${sceneCount} sequential, vivid English VIDEO MOTION prompts for a ${dur}-second video.\n` +
    `CRITICAL RULES:\n` +
    `1. ALWAYS write in clear visual English. Translate any Indonesian request accurately (e.g. "promosi produk" MUST explicitly show the presenter actively holding up a tangible product toward the camera, pointing/demonstrating it, talking/smiling with hand gestures).\n` +
    `2. Every prompt MUST describe REAL PHYSICAL MOTION (moving hands, turning product, walking, speaking, nodding, gestures) — NEVER just standing still.\n` +
    `3. Keep the SAME character/subject and product consistent across scenes.\n` +
    `4. Reply ONLY with valid JSON: {"scenes":[{"prompt":"...","motion":"push_in|track_right|track_left|action_shake|pull_back|rise_up","transition":"wipeleft|slideright|smoothup|radial|dissolve"}]}`;

  const orKey = getEnvSecret('OPENROUTER_API_KEY');
  if (orKey) {
    for (const model of FREE_OPENROUTER_TEXT_MODELS) {
      try {
        const resp = await fetch('https://openrouter.ai/api/v1/chat/completions', {
          method: 'POST',
          headers: openRouterHeaders(orKey),
          body: JSON.stringify({
            model,
            max_tokens: 900,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: baseInput },
            ],
          }),
          signal: AbortSignal.timeout(22000),
        });
        if (!resp.ok) continue;
        const json = (await resp.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const rawText = json.choices?.[0]?.message?.content || '';
        const match =
          rawText.match(/```json\s*([\s\S]*?)\s*```/i) ||
          rawText.match(/\{[\s\S]*\}/);
        if (match) {
          const parsed = JSON.parse(match[1] ?? match[0]) as {
            scenes?: Array<{ prompt?: string; motion?: string; transition?: string }>;
          };
          if (Array.isArray(parsed.scenes) && parsed.scenes.length >= 2) {
            const validMotions = new Set([
              'push_in',
              'track_right',
              'track_left',
              'action_shake',
              'pull_back',
              'rise_up',
            ]);
            const validTrans = new Set([
              'wipeleft',
              'slideright',
              'smoothup',
              'radial',
              'dissolve',
            ]);
            const normalized: PlannedActionBeat[] = parsed.scenes
              .slice(0, sceneCount)
              .map((s, idx) => ({
                prompt: String(s.prompt || `${opts.prompt}, action beat ${idx + 1}`).trim(),
                motion: validMotions.has(String(s.motion))
                  ? (s.motion as PlannedActionBeat['motion'])
                  : idx % 2 === 0
                    ? 'push_in'
                    : 'track_right',
                transition: validTrans.has(String(s.transition))
                  ? (s.transition as PlannedActionBeat['transition'])
                  : 'wipeleft',
              }));
            while (normalized.length < sceneCount) {
              const fallback = buildDeterministicActionScenes(
                subjectAnchor ? `${subjectAnchor} ${opts.prompt}` : opts.prompt,
                opts.prompt,
                sceneCount,
              );
              normalized.push(fallback[normalized.length]);
            }
            return { sceneCount, beats: normalized, directorUsed: `openrouter/${model}` };
          }
        }
      } catch {
        // try next free model
      }
    }
  }

  return {
    sceneCount,
    beats: buildDeterministicActionScenes(
      subjectAnchor ? `${subjectAnchor} ${opts.prompt}` : opts.prompt,
      opts.prompt,
      sceneCount,
    ),
    directorUsed: 'action-choreographer-local',
  };
}

export async function generateActionKeyframeBuffers(opts: {
  beats: PlannedActionBeat[];
  aspectRatio?: AspectRatio;
  sourceImage?: MediaInputPayload | null;
  preferOpenRouterOrKling?: (prompt: string) => Promise<Buffer | null>;
}): Promise<{
  frames: Buffer[];
  sourcesUsed: string[];
}> {
  const frames: Buffer[] = [];
  const sourcesUsed = new Set<string>();
  const baseSeed = Math.floor(Math.random() * 900_000) + 10_000;

  // If user uploaded a starting photo, anchor Frame 0 with their actual photo
  if (opts.sourceImage?.data) {
    const buf0 = Buffer.from(opts.sourceImage.data, 'base64');
    if (await validateAndInspectImage(buf0)) {
      frames.push(buf0);
      sourcesUsed.add('source-photo');
    }
  }

  const remainingBeats = opts.sourceImage?.data ? opts.beats.slice(1) : opts.beats;

  // Run beats in parallel across independent free generators (Pollinations for beat 0 or keyed, AI Horde in parallel for remaining beats)
  const jobs = remainingBeats.map(async (beat, idx) => {
    const seed = baseSeed + idx * 137;
    if (opts.preferOpenRouterOrKling) {
      try {
        const paidBuf = await opts.preferOpenRouterOrKling(beat.prompt);
        if (paidBuf) {
          sourcesUsed.add('provider-image');
          return paidBuf;
        }
      } catch {
        // fall through to free keyframe engines
      }
    }

    const res = await generateFreeImageMultiTier({
      prompt: beat.prompt,
      aspectRatio: opts.aspectRatio,
      preferHordeFirst: idx > 0 && !isPollinationsKeyConfigured(),
      seed,
      allowCooldownWaitMs: idx === 0 ? 48_000 : 10_000,
    });
    sourcesUsed.add(res.modelUsed);
    return res.buffer;
  });

  const settled = await Promise.allSettled(jobs);
  for (const res of settled) {
    if (res.status === 'fulfilled' && res.value) {
      frames.push(res.value);
    }
  }

  // Ensure at least 2 distinct keyframes if only 1 succeeded (never degrade to a single still photo zooming!)
  if (frames.length === 1) {
    try {
      const lastBeat = opts.beats[opts.beats.length - 1] || opts.beats[0];
      const extra = await generateFreeImageMultiTier({
        prompt: `${lastBeat?.prompt || 'dynamic commercial action close-up'}, different camera angle, expressive hand gesture, close-up product showcase`,
        aspectRatio: opts.aspectRatio,
        preferHordeFirst: true,
        seed: baseSeed + 999,
        allowCooldownWaitMs: 49_000,
      });
      frames.push(extra.buffer);
      sourcesUsed.add(extra.modelUsed);
    } catch {
      // keep 1 only if every single image generator fails even after cooldown
    }
  }

  if (frames.length === 0) {
    throw new ProviderError({
      provider: 'free-storyboard',
      statusCode: 503,
      errorCode: 'NO_KEYFRAMES_GENERATED',
      message: 'Semua generator gambar gratis sedang sibuk/rate-limit saat membuat adegan aksi video.',
      hint: 'Tunggu 30 detik lalu coba lagi, atau tambahkan POLLINATIONS_API_KEY / KLING_ACCESS_KEY di Settings > Secrets.',
    });
  }

  return {
    frames,
    sourcesUsed: Array.from(sourcesUsed),
  };
}
