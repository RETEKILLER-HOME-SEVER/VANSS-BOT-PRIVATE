import type { ProviderAttempt } from '../../src/types/studio.ts';

export class ProviderError extends Error {
  readonly provider: string;
  readonly model?: string;
  readonly statusCode: number;
  readonly errorCode: string;
  readonly hint: string;

  constructor(opts: {
    provider: string;
    model?: string;
    statusCode?: number;
    errorCode?: string;
    message: string;
    hint?: string;
  }) {
    super(opts.message);
    this.name = 'ProviderError';
    this.provider = opts.provider;
    this.model = opts.model;
    this.statusCode = opts.statusCode ?? 500;
    this.errorCode = opts.errorCode ?? 'PROVIDER_ERROR';
    this.hint =
      opts.hint ??
      'Periksa konfigurasi API key di Settings > Secrets atau coba pilih provider lain.';
  }

  toAttempt(durationMs?: number): ProviderAttempt {
    return {
      provider: this.provider,
      model: this.model,
      status: 'failed',
      statusCode: this.statusCode,
      errorCode: this.errorCode,
      message: this.message,
      durationMs,
    };
  }
}

export function isPlaceholderSecret(val: string | undefined): boolean {
  const clean = String(val ?? '').trim();
  if (!clean) return true;
  return /^(MY_GEMINI_API_KEY|MY_APP_URL|YOUR_|changeme|placeholder)/i.test(clean);
}

export function getEnvSecret(name: string): string {
  const val = process.env[name];
  if (isPlaceholderSecret(val)) return '';
  return String(val).trim();
}
