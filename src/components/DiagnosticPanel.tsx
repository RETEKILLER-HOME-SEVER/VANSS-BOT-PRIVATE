import { AlertTriangle, CheckCircle2, Info, XCircle } from 'lucide-react';
import type { ProviderAttempt, StudioStructuredError } from '../types/studio';

interface DiagnosticPanelProps {
  error?: StudioStructuredError | null;
  fallbackNotice?: string;
  attempts?: ProviderAttempt[];
  onDismissError?: () => void;
}

export function DiagnosticPanel({
  error,
  fallbackNotice,
  attempts = [],
  onDismissError,
}: DiagnosticPanelProps) {
  if (!error && !fallbackNotice && attempts.length === 0) return null;

  return (
    <div className="flex flex-col gap-3">
      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-950/20 p-4 text-sm">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <XCircle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div className="flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums text-red-300">
                  <span className="font-semibold text-red-200 uppercase">
                    {error.provider}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>HTTP {error.statusCode}</span>
                  <span aria-hidden="true">·</span>
                  <span>{error.errorCode}</span>
                </div>
                <p className="text-[#F8FAFC] font-medium leading-relaxed">
                  {error.message}
                </p>
                <p className="text-xs text-[#CBD5E1] leading-relaxed">
                  Solusi: {error.hint}
                </p>
              </div>
            </div>
            {onDismissError && (
              <button
                type="button"
                onClick={onDismissError}
                className="text-xs text-[#94A3B8] hover:text-[#F8FAFC] whitespace-nowrap shrink-0 px-2 py-1 rounded border border-[#1E293B]"
              >
                Tutup
              </button>
            )}
          </div>
        </div>
      )}

      {!error && fallbackNotice && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-950/20 p-3.5 text-sm flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="flex flex-col gap-0.5">
            <span className="text-xs font-medium text-amber-300">
              Catatan Pengalihan Provider Otomatis
            </span>
            <p className="text-xs text-[#E2E8F0] leading-relaxed">
              {fallbackNotice}
            </p>
          </div>
        </div>
      )}

      {attempts.length > 0 && (
        <div className="rounded-lg border border-[#1E293B] bg-[#0B101B] p-3.5">
          <div className="flex items-center justify-between mb-2">
            <span className="text-xs font-medium text-[#94A3B8]">
              Jejak Eksekusi Provider
            </span>
            <span className="text-xs font-mono tabular-nums text-[#64748B]">
              {attempts.length} langkah
            </span>
          </div>
          <div className="divide-y divide-[#1E293B]">
            {attempts.map((att, idx) => (
              <div
                key={`${att.provider}-${idx}`}
                className="py-2 first:pt-0 last:pb-0 flex items-start justify-between gap-4 text-xs"
              >
                <div className="flex items-start gap-2.5 min-w-0">
                  {att.status === 'success' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  ) : att.status === 'failed' ? (
                    <XCircle className="w-3.5 h-3.5 text-red-400 shrink-0 mt-0.5" />
                  ) : (
                    <Info className="w-3.5 h-3.5 text-[#64748B] shrink-0 mt-0.5" />
                  )}
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[#E2E8F0]">
                      <span className="font-medium">{att.provider}</span>
                      {att.model && (
                        <>
                          <span aria-hidden="true">/</span>
                          <span className="text-[#94A3B8] truncate">{att.model}</span>
                        </>
                      )}
                      {att.statusCode && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span
                            className={
                              att.status === 'success'
                                ? 'text-emerald-400'
                                : 'text-red-400'
                            }
                          >
                            HTTP {att.statusCode}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-[#94A3B8] mt-0.5 break-words">
                      {att.message}
                    </p>
                  </div>
                </div>
                {typeof att.durationMs === 'number' && (
                  <span className="font-mono tabular-nums text-[#64748B] whitespace-nowrap shrink-0">
                    {(att.durationMs / 1000).toFixed(1)}s
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
