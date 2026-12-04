import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import type {
  MediaInputPayload,
  QuickRetouchAction,
  StudioAssetResult,
  StudioJobRequest,
} from './src/types/studio.ts';
import { executeStudioJob, getProviderStatuses } from './server/services/orchestrator.ts';
import { applyQuickRetouch } from './server/services/sharpUtils.ts';
import {
  handleBotAction,
  handleMabarRequest,
  handleSendOtpCode,
  handleSettingsAppPassword,
  handleVerifyOtpCode,
} from './server/services/zangWebBackend.ts';

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '85mb' }));

  // Status kesiapan provider dari environment server (read-only booleans, tanpa membocorkan secrets)
  app.get('/api/providers', (_req, res) => {
    res.json({
      providers: getProviderStatuses(),
    });
  });

  // Unduh script bot WhatsApp zang.js yang sudah diperbaiki
  app.get('/api/download/zang.js', (_req, res) => {
    const fixedPath = path.resolve(process.cwd(), 'public/downloads/zang.js');
    if (!fs.existsSync(fixedPath)) {
      res.status(404).json({ error: 'File zang.js hasil perbaikan belum tersedia.' });
      return;
    }
    res.download(fixedPath, 'zang.js');
  });

  // Endpoint verifikasi kode pembelian script zang.js ke cansschat78@gmail.com
  app.post('/api/auth/send-code', async (req, res) => {
    const out = await handleSendOtpCode((req.body || {}) as Record<string, unknown>);
    res.status(out.status).json(out.body);
  });

  app.post('/api/auth/verify-code', (req, res) => {
    const out = handleVerifyOtpCode((req.body || {}) as Record<string, unknown>);
    res.status(out.status).json(out.body);
  });

  // Konfigurasi & cek status App Password 16 digit Gmail + sinkron WhatsApp
  app.all('/api/settings/app-password', async (req, res) => {
    const out = await handleSettingsAppPassword(
      req.method,
      req.headers as Record<string, string | string[] | undefined>,
      (req.body || {}) as Record<string, unknown>,
    );
    res.status(out.status).json(out.body);
  });

  // Jembatan interaksi Panel Pterodactyl & Login Sewa Bot / Jadibot
  app.post('/api/bot/action', async (req, res) => {
    const out = await handleBotAction((req.body || {}) as Record<string, unknown>);
    res.status(out.status).json(out.body);
  });

  // Antrean & daftar room Mabar MLBB
  app.all('/api/mabar', (req, res) => {
    const out = handleMabarRequest(req.method, (req.body || {}) as Record<string, unknown>);
    res.status(out.status).json(out.body);
  });

  // Eksekusi generate/edit foto maupun generate/edit/perpanjang video AI
  app.post('/api/studio/run', async (req, res) => {
    try {
      const payload = req.body as StudioJobRequest;
      const outcome = await executeStudioJob(payload);
      if (outcome.ok) {
        res.json(outcome.result);
      } else {
        res.status(outcome.statusCode || 500).json({ error: outcome.error });
      }
    } catch (err) {
      res.status(500).json({
        error: {
          provider: 'server',
          statusCode: 500,
          errorCode: 'INTERNAL_SERVER_ERROR',
          message: err instanceof Error ? err.message : 'Terjadi kesalahan internal pada server.',
          hint: 'Periksa ukuran file input dan format permintaan Anda.',
          attempts: [],
        },
      });
    }
  });

  // Quick Retouch lokal berbasis Sharp yang terpisah dari alur Edit AI generatif
  app.post('/api/studio/retouch', async (req, res) => {
    const startedAt = Date.now();
    try {
      const { sourceImage, action } = req.body as {
        sourceImage?: MediaInputPayload;
        action?: QuickRetouchAction;
      };

      if (!sourceImage?.data || !action) {
        res.status(400).json({
          error: {
            provider: 'local-sharp',
            statusCode: 400,
            errorCode: 'INVALID_RETOUCH_INPUT',
            message: 'Gambar sumber dan jenis Quick Retouch wajib disertakan.',
            hint: 'Unggah foto lalu pilih salah satu alat Quick Retouch.',
            attempts: [],
          },
        });
        return;
      }

      const retouched = await applyQuickRetouch(sourceImage.data, action);
      const result: StudioAssetResult = {
        id: crypto.randomUUID(),
        mode: 'edit-image',
        mediaType: 'image',
        dataUrl: `data:${retouched.mimeType};base64,${retouched.buffer.toString('base64')}`,
        mimeType: retouched.mimeType,
        prompt: `Quick Retouch: ${action}`,
        providerUsed: 'local-sharp',
        modelUsed: `sharp/${action}`,
        width: retouched.width,
        height: retouched.height,
        durationMs: Date.now() - startedAt,
        attempts: [
          {
            provider: 'local-sharp',
            model: `sharp/${action}`,
            status: 'success',
            statusCode: 200,
            message: `Pemrosesan lokal ${action} selesai.`,
            durationMs: Date.now() - startedAt,
          },
        ],
        createdAt: Date.now(),
      };
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: {
          provider: 'local-sharp',
          statusCode: 500,
          errorCode: 'RETOUCH_FAILED',
          message: err instanceof Error ? err.message : 'Gagal memproses Quick Retouch.',
          hint: 'Pastikan file gambar bertipe JPG, PNG, atau WebP yang valid.',
          attempts: [],
        },
      });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Zang Studio AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
