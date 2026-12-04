import crypto from 'node:crypto';
import fs from 'node:fs';
import nodemailer from 'nodemailer';
import {
  MLBB_RANKS,
  MLBB_ROLES,
  MLBB_SCHEDULES,
  PTERODACTYL_PACKAGES,
  SEWA_BOT_PACKAGES,
  ZANG_BOT_INFO,
  type MlbbMabarEntry,
} from '../../src/lib/zang-data.ts';

export interface BackendResult {
  status: number;
  body: Record<string, unknown>;
}

const RUNTIME_OTP_FALLBACK_SECRET = crypto.randomBytes(32);
const MABAR_FILE_PATH = '/tmp/zang_mabar_rooms.json';
const OWNER_WA = process.env.ZANG_OWNER_WHATSAPP || ZANG_BOT_INFO.ownerWhatsapp;
const TARGET_OTP_EMAIL = process.env.OTP_TARGET_EMAIL || ZANG_BOT_INFO.verificationTargetEmail;

let runtimeSmtpUser = '';
let runtimeSmtpAppPassword = '';
let memoryMabarList: MlbbMabarEntry[] = [];

function getSigningSecret(): Buffer | string {
  const envSecret = String(process.env.OTP_SIGNING_SECRET || '').trim();
  return envSecret || RUNTIME_OTP_FALLBACK_SECRET;
}

function getEffectiveSmtpConfig() {
  const host = String(process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const user = String(runtimeSmtpUser || process.env.SMTP_USER || TARGET_OTP_EMAIL).trim();
  const rawPass = String(runtimeSmtpAppPassword || process.env.SMTP_APP_PASSWORD || '');
  const appPassword = rawPass.replace(/\s+/g, '');
  const resendKey = String(process.env.RESEND_API_KEY || '').trim();
  return { host, port, user, appPassword, resendKey };
}

function getBotBridgeConfig() {
  const rawUrl = String(process.env.ZANG_BOT_API_URL || '').trim().replace(/\/+$/, '');
  let validUrl = '';
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        const host = parsed.hostname.toLowerCase();
        const isPrivate =
          host === 'localhost' ||
          host === '127.0.0.1' ||
          host === '::1' ||
          host.startsWith('10.') ||
          host.startsWith('192.168.') ||
          host === '169.254.169.254';
        if (!isPrivate) validUrl = parsed.origin;
      }
    } catch {
      validUrl = '';
    }
  }
  const formSecret = String(process.env.ZANG_FORM_SECRET || '').trim();
  return { botApiUrl: validUrl, formSecret };
}

export function normalizeWaNumber(raw: unknown): string {
  const digits = String(raw || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 140;
}

function maskAppPass(pass: string): string {
  if (!pass || pass.length < 8) return '';
  return `${pass.slice(0, 4)} •••• •••• ${pass.slice(-4)}`;
}

async function notifyOwnerViaBotBridge(text: string): Promise<boolean> {
  const { botApiUrl, formSecret } = getBotBridgeConfig();
  if (!botApiUrl || !formSecret) return false;
  try {
    const resp = await fetch(`${botApiUrl}/api/form/submit`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-form-secret': formSecret,
      },
      body: JSON.stringify({
        namaTiktok: 'Web ZANG X バンズ',
        idML: text.slice(0, 40),
      }),
      signal: AbortSignal.timeout(6000),
    });
    return resp.ok;
  } catch {
    return false;
  }
}

function safeSecretEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export function getPublicSystemStatus(): BackendResult {
  const smtp = getEffectiveSmtpConfig();
  const bridge = getBotBridgeConfig();

  return {
    status: 200,
    body: {
      ok: true,
      smtpConfigured: /^[a-zA-Z0-9]{16}$/.test(smtp.appPassword) || Boolean(smtp.resendKey),
      smtpHasAppPassword: /^[a-zA-Z0-9]{16}$/.test(smtp.appPassword),
      smtpAppPasswordLength: smtp.appPassword.length,
      smtpAppPasswordMasked: maskAppPass(smtp.appPassword),
      smtpUser: smtp.user,
      targetOtpEmail: TARGET_OTP_EMAIL,
      resendConfigured: Boolean(smtp.resendKey),
      botBridgeConfigured: Boolean(bridge.botApiUrl),
      ownerWhatsapp: OWNER_WA,
      whatsappOwnerOnly: true,
    },
  };
}

export async function handleSettingsAppPassword(
  method: string,
  headers: Record<string, string | string[] | undefined>,
  body: Record<string, unknown>,
): Promise<BackendResult> {
  if (method === 'GET') {
    return getPublicSystemStatus();
  }
  if (method !== 'POST') {
    return { status: 405, body: { ok: false, error: 'Method tidak diizinkan.' } };
  }

  // Wajib berasal dari bot WhatsApp Owner terautentikasi (owner only)
  const formSecretHeader = String(headers['x-form-secret'] || '').trim();
  const { formSecret } = getBotBridgeConfig();
  const trustedBotSync = safeSecretEqual(formSecretHeader, formSecret);

  if (!trustedBotSync) {
    return {
      status: 403,
      body: {
        ok: false,
        code: 'WHATSAPP_OWNER_ONLY',
        error:
          'Pengaturan email & App Password Gmail 16 digit hanya dapat dilakukan melalui WhatsApp oleh Owner bot (owner only). Kirim perintah setapppass <email> <16_digit_app_password> lewat chat pribadi ke bot WhatsApp.',
      },
    };
  }

  const normalizedSender = normalizeWaNumber(body.ownerPhone || body.senderPhone || '');
  const normalizedOwner = normalizeWaNumber(OWNER_WA);
  if (!normalizedSender || normalizedSender !== normalizedOwner) {
    return {
      status: 403,
      body: {
        ok: false,
        code: 'WHATSAPP_OWNER_ONLY',
        error: 'Hanya nomor Owner WhatsApp utama yang diizinkan mengubah konfigurasi App Password Gmail.',
      },
    };
  }

  if (String(body.action || '').trim() === 'clear') {
    runtimeSmtpUser = '';
    runtimeSmtpAppPassword = '';
    return {
      status: 200,
      body: {
        ok: true,
        cleared: true,
        message: 'Konfigurasi App Password Gmail pada sesi server telah dihapus oleh Owner WhatsApp.',
      },
    };
  }

  const rawAppPass = String(body.appPassword || '');
  const cleanAppPass = rawAppPass.replace(/\s+/g, '');
  if (!/^[a-zA-Z0-9]{16}$/.test(cleanAppPass)) {
    return {
      status: 400,
      body: {
        ok: false,
        error: 'App Password Gmail wajib berisi tepat 16 karakter huruf/angka (contoh: abcd efgh ijkl mnop).',
      },
    };
  }

  const smtpEmail = String(body.smtpUser || TARGET_OTP_EMAIL).trim();
  if (!isValidEmail(smtpEmail)) {
    return { status: 400, body: { ok: false, error: 'Alamat email SMTP tidak valid.' } };
  }

  const verifyLive = Boolean(body.verifyConnection);
  if (verifyLive) {
    try {
      const transporter = nodemailer.createTransport({
        host: String(process.env.SMTP_HOST || 'smtp.gmail.com').trim(),
        port: Number(process.env.SMTP_PORT || 465),
        secure: Number(process.env.SMTP_PORT || 465) === 465,
        auth: {
          user: smtpEmail,
          pass: cleanAppPass,
        },
        connectionTimeout: 9000,
        greetingTimeout: 9000,
      });
      await transporter.verify();
    } catch (err) {
      return {
        status: 400,
        body: {
          ok: false,
          error: `Koneksi SMTP Gmail gagal diverifikasi: ${err instanceof Error ? err.message : 'Periksa email & App Password 16 digit Anda.'}`,
        },
      };
    }
  }

  runtimeSmtpUser = smtpEmail;
  runtimeSmtpAppPassword = cleanAppPass;

  const waCommand = `setapppass ${smtpEmail} ${cleanAppPass}`;
  const waLink = `https://wa.me/${OWNER_WA}?text=${encodeURIComponent(waCommand)}`;

  return {
    status: 200,
    body: {
      ok: true,
      message: verifyLive
        ? 'App Password 16 digit tervalidasi langsung dengan SMTP Gmail & aktif di server.'
        : 'App Password 16 digit berhasil disimpan di sesi server aktif.',
      smtpUser: smtpEmail,
      masked: maskAppPass(cleanAppPass),
      waCommand,
      waLink,
      verifiedLive: verifyLive,
    },
  };
}

export async function handleSendOtpCode(body: Record<string, unknown>): Promise<BackendResult> {
  const buyerEmail = String(body.email || '').trim().toLowerCase();
  const buyerName = String(body.buyerName || 'Pembeli Script').trim().slice(0, 60);
  const buyerWa = normalizeWaNumber(body.whatsapp || '');

  if (!isValidEmail(buyerEmail)) {
    return { status: 400, body: { ok: false, error: 'Masukkan alamat email pembeli yang valid.' } };
  }
  if (!buyerWa || buyerWa.length < 9) {
    return { status: 400, body: { ok: false, error: 'Masukkan nomor WhatsApp aktif pembeli (contoh: 6281234567890).' } };
  }

  const smtp = getEffectiveSmtpConfig();
  const otpCode = String(crypto.randomInt(100000, 999999));
  const exp = Date.now() + 10 * 60 * 1000;
  const otpHash = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${otpCode}:${buyerEmail}:${TARGET_OTP_EMAIL}:${exp}`)
    .digest('hex');

  const payloadObj = {
    email: buyerEmail,
    target: TARGET_OTP_EMAIL,
    buyerName,
    buyerWa,
    exp,
    otpHash,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(payloadB64).digest('base64url');
  const otpToken = `${payloadB64}.${sig}`;

  const subject = `[ZANG X バンズ] Kode Verifikasi Pembelian Script zang.js (${otpCode})`;
  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 24px; background: #0b1120; color: #f8fafc; border-radius: 16px;">
      <h2 style="margin: 0 0 12px; font-size: 20px;">Verifikasi Pembelian Script zang.js</h2>
      <p style="margin: 0 0 16px; color: #cbd5e1;">Kode verifikasi berikut dikirim untuk mengonfirmasi pembelian script bot WhatsApp <strong>ZANG X バンズ v0.6</strong>:</p>
      <div style="font-size: 32px; font-weight: 700; letter-spacing: 6px; padding: 16px 24px; background: rgba(255,255,255,0.08); border-radius: 12px; display: inline-block; margin-bottom: 18px;">
        ${otpCode}
      </div>
      <p style="margin: 6px 0; color: #cbd5e1;"><strong>Pembeli:</strong> ${buyerName}</p>
      <p style="margin: 6px 0; color: #cbd5e1;"><strong>Email Pembeli:</strong> ${buyerEmail}</p>
      <p style="margin: 6px 0; color: #cbd5e1;"><strong>WhatsApp:</strong> ${buyerWa}</p>
      <p style="margin: 16px 0 0; font-size: 12px; color: #94a3b8;">Berlaku selama 10 menit. Jangan bagikan kode kepada pihak lain selain verifikasi resmi.</p>
    </div>
  `;

  let deliveryChannel: 'gmail-smtp' | 'resend' | null = null;
  let deliveryError = '';

  if (/^[a-zA-Z0-9]{16}$/.test(smtp.appPassword)) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtp.host,
        port: smtp.port,
        secure: smtp.port === 465,
        auth: {
          user: smtp.user,
          pass: smtp.appPassword,
        },
        connectionTimeout: 10000,
        greetingTimeout: 10000,
      });

      await transporter.sendMail({
        from: `"ZANG X バンズ Auth" <${smtp.user}>`,
        to: TARGET_OTP_EMAIL,
        replyTo: buyerEmail,
        subject,
        text: `Kode Verifikasi Pembelian Script zang.js: ${otpCode}\nPembeli: ${buyerName}\nEmail Pembeli: ${buyerEmail}\nWhatsApp: ${buyerWa}\nBerlaku 10 menit.`,
        html: htmlBody,
      });
      deliveryChannel = 'gmail-smtp';
    } catch (err) {
      deliveryError = err instanceof Error ? err.message : 'SMTP error';
    }
  }

  if (!deliveryChannel && smtp.resendKey) {
    try {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${smtp.resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: `ZANG X バンズ <onboarding@resend.dev>`,
          to: [TARGET_OTP_EMAIL],
          reply_to: buyerEmail,
          subject,
          html: htmlBody,
        }),
        signal: AbortSignal.timeout(10000),
      });
      if (r.ok) {
        deliveryChannel = 'resend';
      } else {
        deliveryError = `Resend HTTP ${r.status}`;
      }
    } catch (err) {
      deliveryError = err instanceof Error ? err.message : 'Resend error';
    }
  }

  if (!deliveryChannel) {
    return {
      status: 503,
      body: {
        ok: false,
        code: 'SMTP_NOT_CONFIGURED',
        error: deliveryError
          ? `Gagal mengirim kode verifikasi ke ${TARGET_OTP_EMAIL}: ${deliveryError}`
          : `Pengiriman email belum aktif karena App Password 16 digit Gmail (${smtp.user}) atau RESEND_API_KEY belum diisi. Atur terlebih dahulu lewat panel App Password 16 Digit / WhatsApp Bot.`,
      },
    };
  }

  await notifyOwnerViaBotBridge(`OTP Script ${buyerEmail}`).catch(() => false);

  return {
    status: 200,
    body: {
      ok: true,
      otpToken,
      deliveryChannel,
      targetEmail: TARGET_OTP_EMAIL,
      buyerEmail,
      expiresAt: exp,
      message: `Kode verifikasi 6 digit berhasil dikirim ke ${TARGET_OTP_EMAIL} untuk pesanan ${buyerEmail}.`,
    },
  };
}

export function handleVerifyOtpCode(body: Record<string, unknown>): BackendResult {
  const email = String(body.email || '').trim().toLowerCase();
  const code = String(body.code || '').replace(/\s+/g, '');
  const otpToken = String(body.otpToken || '').trim();

  if (!isValidEmail(email)) {
    return { status: 400, body: { ok: false, error: 'Email pembeli tidak valid.' } };
  }
  if (!/^\d{6}$/.test(code)) {
    return { status: 400, body: { ok: false, error: 'Kode verifikasi wajib berupa 6 digit angka.' } };
  }
  if (!otpToken || !otpToken.includes('.')) {
    return { status: 400, body: { ok: false, error: 'Token verifikasi tidak ditemukan. Silakan kirim ulang kode.' } };
  }

  const [payloadB64, sigB64] = otpToken.split('.');
  const expectedSig = crypto.createHmac('sha256', getSigningSecret()).update(payloadB64).digest('base64url');
  const aSig = Buffer.from(sigB64 || '');
  const bSig = Buffer.from(expectedSig);
  if (aSig.length !== bSig.length || !crypto.timingSafeEqual(aSig, bSig)) {
    return { status: 401, body: { ok: false, error: 'Tanda tangan token verifikasi tidak sah.' } };
  }

  let parsed: {
    email: string;
    target: string;
    buyerName: string;
    buyerWa: string;
    exp: number;
    otpHash: string;
  };
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { status: 400, body: { ok: false, error: 'Format token rusak.' } };
  }

  if (Date.now() > Number(parsed.exp || 0)) {
    return { status: 410, body: { ok: false, error: 'Kode verifikasi sudah kedaluwarsa (lebih dari 10 menit). Kirim ulang kode baru.' } };
  }
  if (parsed.email !== email) {
    return { status: 400, body: { ok: false, error: 'Email tidak sesuai dengan permintaan kode.' } };
  }

  const checkHash = crypto
    .createHmac('sha256', getSigningSecret())
    .update(`${code}:${email}:${parsed.target}:${parsed.exp}`)
    .digest('hex');

  const aHash = Buffer.from(checkHash);
  const bHash = Buffer.from(parsed.otpHash || '');
  if (aHash.length !== bHash.length || !crypto.timingSafeEqual(aHash, bHash)) {
    return { status: 401, body: { ok: false, error: 'Kode verifikasi 6 digit salah.' } };
  }

  const orderId = `ZANG-SC-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  return {
    status: 200,
    body: {
      ok: true,
      verified: true,
      receipt: {
        orderId,
        buyerName: parsed.buyerName,
        buyerEmail: parsed.email,
        buyerWa: parsed.buyerWa,
        targetEmail: parsed.target,
        verifiedAt: new Date().toISOString(),
        downloadUrl: ZANG_BOT_INFO.scriptFileUrl,
      },
      message: 'Kode terverifikasi. Pembelian script zang.js siap dilanjutkan.',
    },
  };
}

export async function handleBotAction(body: Record<string, unknown>): Promise<BackendResult> {
  const action = String(body.action || '').trim();
  const bridge = getBotBridgeConfig();

  if (action === 'panel-order') {
    const pkgId = Number(body.packageId);
    const pkg = PTERODACTYL_PACKAGES.find((p) => p.id === pkgId);
    const serverName = String(body.serverName || '').trim();
    const buyerWa = normalizeWaNumber(body.whatsapp || '');
    if (!pkg) {
      return { status: 400, body: { ok: false, error: 'Paket Pterodactyl tidak ditemukan.' } };
    }
    if (!/^[a-zA-Z0-9_-]{3,28}$/.test(serverName)) {
      return { status: 400, body: { ok: false, error: 'Nama server harus 3–28 karakter (huruf, angka, _ atau -).' } };
    }
    if (!buyerWa || buyerWa.length < 9) {
      return { status: 400, body: { ok: false, error: 'Nomor WhatsApp pembeli wajib valid (contoh 6281234567890).' } };
    }

    const orderRef = `PNL-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const waText = [
      `Halo Owner ZANG X バンズ, saya order Panel Pterodactyl:`,
      `• Order Ref: ${orderRef}`,
      `• Paket: ${pkg.name} (${pkg.specLabel})`,
      `• Harga: Rp ${pkg.priceIdr.toLocaleString('id-ID')}`,
      `• Nama Server: ${serverName}`,
      `• WA Pembeli: ${buyerWa}`,
      `Perintah bot: buypanel`,
    ].join('\n');

    let forwardedToBot = false;
    if (bridge.botApiUrl && bridge.formSecret) {
      forwardedToBot = await notifyOwnerViaBotBridge(`${orderRef} ${serverName}`);
    }

    return {
      status: 200,
      body: {
        ok: true,
        orderRef,
        package: pkg,
        serverName,
        buyerWa,
        forwardedToBot,
        claimPhrase: 'panel gw mana',
        whatsappUrl: `https://wa.me/${OWNER_WA}?text=${encodeURIComponent(waText)}`,
      },
    };
  }

  if (action === 'sewa-login') {
    const pkgId = Number(body.packageId);
    const pkg = SEWA_BOT_PACKAGES.find((p) => p.id === pkgId);
    const buyerWa = normalizeWaNumber(body.whatsapp || '');
    const mode = String(body.mode || 'sewa').trim() === 'jadibot' ? 'jadibot' : 'sewa';
    const groupName = String(body.groupName || '').trim().slice(0, 60);

    if (!pkg) {
      return { status: 400, body: { ok: false, error: 'Paket durasi sewa bot tidak valid.' } };
    }
    if (!buyerWa || buyerWa.length < 9) {
      return { status: 400, body: { ok: false, error: 'Masukkan nomor WhatsApp yang akan dihubungkan/dilogin.' } };
    }

    let botResponse: Record<string, unknown> | null = null;
    if (bridge.botApiUrl && mode === 'jadibot' && body.botUsername && body.botPassword) {
      try {
        const loginResp = await fetch(`${bridge.botApiUrl}/api/login`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username: String(body.botUsername),
            password: String(body.botPassword),
          }),
          signal: AbortSignal.timeout(7000),
        });
        const loginJson = (await loginResp.json()) as { token?: string; message?: string };
        if (loginResp.ok && loginJson.token) {
          const pairResp = await fetch(`${bridge.botApiUrl}/api/pair`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${loginJson.token}`,
            },
            body: JSON.stringify({ number: buyerWa }),
            signal: AbortSignal.timeout(12000),
          });
          botResponse = (await pairResp.json()) as Record<string, unknown>;
        } else {
          botResponse = { ok: false, message: loginJson.message || 'Login akun bot gagal.' };
        }
      } catch (err) {
        botResponse = {
          ok: false,
          message: err instanceof Error ? err.message : 'Gagal menghubungi server bot zang.js.',
        };
      }
    }

    const sessionId = `SWA-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
    const waText = [
      `Halo Owner ZANG X バンズ, konfirmasi ${mode === 'jadibot' ? 'Login Jadibot Pairing Code' : 'Sewa Bot Grup'}:`,
      `• ID Sesi: ${sessionId}`,
      `• Paket: ${pkg.label} (Rp ${pkg.priceIdr.toLocaleString('id-ID')})`,
      `• Nomor WA: ${buyerWa}`,
      groupName ? `• Grup / Catatan: ${groupName}` : '',
      `• Perintah Bot: ${mode === 'jadibot' ? `jadibot ${buyerWa}` : 'sewabot'}`,
    ]
      .filter(Boolean)
      .join('\n');

    return {
      status: 200,
      body: {
        ok: true,
        sessionId,
        mode,
        package: pkg,
        buyerWa,
        botBridgeActive: Boolean(bridge.botApiUrl),
        pairingCode: botResponse?.ok ? botResponse.code : null,
        bridgeNote: botResponse?.message || null,
        whatsappUrl: `https://wa.me/${OWNER_WA}?text=${encodeURIComponent(waText)}`,
      },
    };
  }

  return { status: 400, body: { ok: false, error: 'Aksi bot tidak dikenal.' } };
}

function readMabarRooms(): MlbbMabarEntry[] {
  if (memoryMabarList.length) return memoryMabarList;
  try {
    if (fs.existsSync(MABAR_FILE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(MABAR_FILE_PATH, 'utf8'));
      if (Array.isArray(parsed)) {
        memoryMabarList = parsed;
        return memoryMabarList;
      }
    }
  } catch {
    // Ignore read error on stateless runtimes
  }
  return memoryMabarList;
}

function writeMabarRooms(list: MlbbMabarEntry[]): void {
  memoryMabarList = list.slice(0, 40);
  try {
    fs.writeFileSync(MABAR_FILE_PATH, JSON.stringify(memoryMabarList));
  } catch {
    // Read-only serverless filesystem keeps memoryMabarList
  }
}

export function handleMabarRequest(method: string, body: Record<string, unknown>): BackendResult {
  if (method === 'GET') {
    return {
      status: 200,
      body: {
        ok: true,
        entries: readMabarRooms(),
      },
    };
  }

  if (method === 'POST') {
    const nickname = String(body.nickname || '').trim();
    const userId = String(body.userId || '').replace(/[^0-9]/g, '');
    const primaryRole = String(body.primaryRole || '');
    const backupRole = String(body.backupRole || '');
    const rank = String(body.rank || '');
    const schedule = String(body.schedule || '').trim().slice(0, 40);
    const whatsapp = normalizeWaNumber(body.whatsapp || '');
    const notes = String(body.notes || '').trim().slice(0, 120);

    if (nickname.length < 2 || nickname.length > 28) {
      return { status: 400, body: { ok: false, error: 'Nickname MLBB harus 2–28 karakter.' } };
    }
    if (!/^\d{4,15}$/.test(userId)) {
      return { status: 400, body: { ok: false, error: 'User ID MLBB wajib 4–15 digit angka.' } };
    }
    if (!MLBB_ROLES.includes(primaryRole as (typeof MLBB_ROLES)[number])) {
      return { status: 400, body: { ok: false, error: 'Role utama MLBB tidak valid.' } };
    }
    if (!MLBB_RANKS.includes(rank as (typeof MLBB_RANKS)[number])) {
      return { status: 400, body: { ok: false, error: 'Tier Rank MLBB tidak valid.' } };
    }

    const finalSchedule = schedule || MLBB_SCHEDULES[0];
    const entry: MlbbMabarEntry = {
      id: `MLB-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
      nickname,
      userId,
      primaryRole,
      backupRole: MLBB_ROLES.includes(backupRole as (typeof MLBB_ROLES)[number]) ? backupRole : 'Flex',
      rank,
      schedule: finalSchedule,
      whatsapp: whatsapp || OWNER_WA,
      notes,
      createdAt: Date.now(),
    };

    const current = readMabarRooms();
    const updated = [entry, ...current].slice(0, 40);
    writeMabarRooms(updated);

    return {
      status: 201,
      body: {
        ok: true,
        entry,
        entries: updated,
      },
    };
  }

  return { status: 405, body: { ok: false, error: 'Method tidak diizinkan.' } };
}
