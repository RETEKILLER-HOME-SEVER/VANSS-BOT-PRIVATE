import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, ExternalLink, Gamepad2 } from 'lucide-react';
import {
  MLBB_RANKS,
  MLBB_ROLES,
  MLBB_SCHEDULES,
  ZANG_BOT_INFO,
  type MlbbMabarEntry,
} from '../lib/zang-data';

export function MabarMlbbSection() {
  const [entries, setEntries] = useState<MlbbMabarEntry[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [nickname, setNickname] = useState('');
  const [userId, setUserId] = useState('');
  const [primaryRole, setPrimaryRole] = useState<string>(MLBB_ROLES[1]);
  const [backupRole, setBackupRole] = useState<string>(MLBB_ROLES[0]);
  const [rank, setRank] = useState<string>('Mythic');
  const [schedule, setSchedule] = useState<string>(MLBB_SCHEDULES[0]);
  const [whatsapp, setWhatsapp] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/mabar')
      .then((r) => r.json())
      .then((data: { entries?: MlbbMabarEntry[] }) => {
        if (active && Array.isArray(data.entries)) setEntries(data.entries);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleJoinQueue = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const resp = await fetch('/api/mabar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nickname,
          userId,
          primaryRole,
          backupRole,
          rank,
          schedule,
          whatsapp,
          notes,
        }),
      });
      const json = (await resp.json()) as {
        ok?: boolean;
        error?: string;
        entries?: MlbbMabarEntry[];
      };
      if (!resp.ok || !json.ok) {
        throw new Error(json.error || 'Gagal mendaftar antrean mabar.');
      }
      if (Array.isArray(json.entries)) setEntries(json.entries);
      setNickname('');
      setUserId('');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan antrean mabar.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyEntry = async (item: MlbbMabarEntry) => {
    const info = `MLBB Mabar · ${item.nickname} | ID User: ${item.userId} | Role: ${item.primaryRole}/${item.backupRole} | Rank: ${item.rank} | Jadwal: ${item.schedule}`;
    try {
      await navigator.clipboard.writeText(info);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((cur) => (cur === item.id ? null : cur)), 2000);
    } catch {
      // Abaikan jika izin clipboard diblokir browser
    }
  };

  return (
    <section id="section-mabar" className="scroll-mt-24">
      <div className="glass-surface rounded-3xl p-6 sm:p-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-white/12">
          <div>
            <p className="text-xs font-medium text-sky-200/90">04 · Mobile Legends: Bang Bang</p>
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white mt-1">
              Antrean &amp; Room Mabar MLBB
            </h2>
            <p className="text-sm text-white/72 mt-1.5 max-w-2xl">
              Daftarkan Nickname, ID User, Role utama/cadangan, Rank, dan jadwal push rank bersama komunitas ZANG X バンズ.
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-white/75">
            Slot Aktif: {entries.length} Pemain
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 pt-6">
          <form onSubmit={handleJoinQueue} className="lg:col-span-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="mlbb-nick" className="block text-xs font-medium text-white/80 mb-1.5">
                  Nickname MLBB
                </label>
                <input
                  id="mlbb-nick"
                  type="text"
                  value={nickname}
                  onChange={(e) => setNickname(e.target.value)}
                  placeholder="Contoh: VANSS X バンズ"
                  required
                  className="glass-input w-full rounded-2xl px-4 py-2.5 text-sm"
                />
              </div>

              <div>
                <label htmlFor="mlbb-uid" className="block text-xs font-medium text-white/80 mb-1.5">
                  ID User
                </label>
                <input
                  id="mlbb-uid"
                  type="text"
                  inputMode="numeric"
                  value={userId}
                  onChange={(e) => setUserId(e.target.value.replace(/\D/g, '').slice(0, 15))}
                  placeholder="123456789"
                  required
                  className="glass-input w-full rounded-2xl px-4 py-2.5 text-sm font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="mlbb-role1" className="block text-xs font-medium text-white/80 mb-1.5">
                  Role Utama
                </label>
                <select
                  id="mlbb-role1"
                  value={primaryRole}
                  onChange={(e) => setPrimaryRole(e.target.value)}
                  className="glass-input w-full rounded-2xl px-3.5 py-2.5 text-sm"
                >
                  {MLBB_ROLES.map((r) => (
                    <option key={r} value={r} className="bg-slate-900 text-white">
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="mlbb-role2" className="block text-xs font-medium text-white/80 mb-1.5">
                  Role Cadangan
                </label>
                <select
                  id="mlbb-role2"
                  value={backupRole}
                  onChange={(e) => setBackupRole(e.target.value)}
                  className="glass-input w-full rounded-2xl px-3.5 py-2.5 text-sm"
                >
                  {MLBB_ROLES.map((r) => (
                    <option key={r} value={r} className="bg-slate-900 text-white">
                      {r}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="mlbb-rank" className="block text-xs font-medium text-white/80 mb-1.5">
                  Rank Saat Ini
                </label>
                <select
                  id="mlbb-rank"
                  value={rank}
                  onChange={(e) => setRank(e.target.value)}
                  className="glass-input w-full rounded-2xl px-3.5 py-2.5 text-sm"
                >
                  {MLBB_RANKS.map((rk) => (
                    <option key={rk} value={rk} className="bg-slate-900 text-white">
                      {rk}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="mlbb-sched" className="block text-xs font-medium text-white/80 mb-1.5">
                  Jadwal / Jam Main
                </label>
                <select
                  id="mlbb-sched"
                  value={schedule}
                  onChange={(e) => setSchedule(e.target.value)}
                  className="glass-input w-full rounded-2xl px-3.5 py-2.5 text-sm"
                >
                  {MLBB_SCHEDULES.map((sc) => (
                    <option key={sc} value={sc} className="bg-slate-900 text-white">
                      {sc}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="mlbb-wa" className="block text-xs font-medium text-white/80 mb-1.5">
                  WhatsApp (Opsional)
                </label>
                <input
                  id="mlbb-wa"
                  type="tel"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="6281234567890"
                  className="glass-input w-full rounded-2xl px-4 py-2.5 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="mlbb-notes" className="block text-xs font-medium text-white/80 mb-1.5">
                  Catatan Squad
                </label>
                <input
                  id="mlbb-notes"
                  type="text"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="On-mic / Trio / 5-man"
                  className="glass-input w-full rounded-2xl px-4 py-2.5 text-sm"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-2xl bg-rose-500/20 border border-rose-300/40 px-4 py-2.5 text-xs text-rose-100">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-full bg-white text-slate-950 hover:bg-white/90 disabled:opacity-60 px-6 py-3 text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-transform active:scale-[0.98]"
            >
              <Gamepad2 className="w-4 h-4" />
              <span>{submitting ? 'Mendaftarkan Slot...' : 'Masuk Antrean Mabar'}</span>
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {loadingList ? (
              <div className="rounded-2xl bg-white/6 border border-white/12 p-6 text-sm text-white/65">
                Memuat daftar antrean mabar MLBB...
              </div>
            ) : entries.length === 0 ? (
              <div className="rounded-2xl bg-white/6 border border-white/12 p-6 text-sm text-white/75 leading-relaxed">
                Belum ada pemain di antrean mabar saat ini. Isi formulir di samping untuk membuka slot lobby pertama dan langsung salin ID User atau ajak teman via WhatsApp.
              </div>
            ) : (
              <div className="divide-y divide-white/10 rounded-2xl bg-white/6 border border-white/12 overflow-hidden">
                {entries.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-white">
                        <span>{item.nickname}</span>
                        <span className="text-white/40" aria-hidden="true">·</span>
                        <span className="font-mono text-xs tabular-nums text-sky-200">
                          ID {item.userId}
                        </span>
                      </div>
                      <div className="text-xs text-white/70 flex flex-wrap items-center gap-2">
                        <span>{item.primaryRole} / {item.backupRole}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.rank}</span>
                        <span aria-hidden="true">·</span>
                        <span>{item.schedule}</span>
                        {item.notes ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-white/85">{item.notes}</span>
                          </>
                        ) : null}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopyEntry(item)}
                        className="glass-control rounded-full px-3.5 py-1.5 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                      >
                        {copiedId === item.id ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedId === item.id ? 'Tersalin' : 'Copy ID & Info'}</span>
                      </button>
                      <a
                        href={`https://wa.me/${item.whatsapp || ZANG_BOT_INFO.ownerWhatsapp}?text=${encodeURIComponent(
                          `Gas Mabar MLBB!\nNick: ${item.nickname}\nID User: ${item.userId}\nRole: ${item.primaryRole}\nJadwal: ${item.schedule}`,
                        )}`}
                        target="_blank"
                        rel="noreferrer"
                        className="glass-control rounded-full px-3.5 py-1.5 text-xs font-medium text-white inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <span>Invite WA</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
