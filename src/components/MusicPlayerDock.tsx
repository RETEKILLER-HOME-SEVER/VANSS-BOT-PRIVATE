import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Music2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { ZAHRA_PLAYLIST } from '../lib/zang-data';

export function MusicPlayerDock() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [trackIdx, setTrackIdx] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [needsInteraction, setNeedsInteraction] = useState(false);
  const [expandedList, setExpandedList] = useState(false);
  const [progressPct, setProgressPct] = useState(0);
  const shouldAutoPlayRef = useRef(true);

  const currentTrack = ZAHRA_PLAYLIST[trackIdx] || ZAHRA_PLAYLIST[0];

  const attemptPlay = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    try {
      await audio.play();
      setIsPlaying(true);
      setNeedsInteraction(false);
    } catch {
      setIsPlaying(false);
      setNeedsInteraction(true);
    }
  }, []);

  // Coba autoplay saat pertama kali masuk; bila diblokir browser, putar pada klik/sentuhan pertama user
  useEffect(() => {
    void attemptPlay();

    const unlockOnGesture = () => {
      if (!shouldAutoPlayRef.current) return;
      const audio = audioRef.current;
      if (!audio) return;
      if (audio.paused) {
        void audio
          .play()
          .then(() => {
            setIsPlaying(true);
            setNeedsInteraction(false);
          })
          .catch(() => {
            setNeedsInteraction(true);
          });
      }
    };

    window.addEventListener('pointerdown', unlockOnGesture, { once: true });
    window.addEventListener('keydown', unlockOnGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlockOnGesture);
      window.removeEventListener('keydown', unlockOnGesture);
    };
  }, [attemptPlay]);

  // Saat berpindah lagu lewat Next/Prev/Track Picker/Ended, langsung putar bila sesi aktif
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.load();
    if (shouldAutoPlayRef.current) {
      void attemptPlay();
    }
  }, [trackIdx, attemptPlay]);

  const handleTogglePlay = async () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      shouldAutoPlayRef.current = true;
      await attemptPlay();
    } else {
      shouldAutoPlayRef.current = false;
      audio.pause();
      setIsPlaying(false);
    }
  };

  const handlePrev = () => {
    shouldAutoPlayRef.current = true;
    setProgressPct(0);
    setTrackIdx((prev) => (prev - 1 + ZAHRA_PLAYLIST.length) % ZAHRA_PLAYLIST.length);
  };

  const handleNext = () => {
    shouldAutoPlayRef.current = true;
    setProgressPct(0);
    setTrackIdx((prev) => (prev + 1) % ZAHRA_PLAYLIST.length);
  };

  const handleSelectTrack = (index: number) => {
    shouldAutoPlayRef.current = true;
    setProgressPct(0);
    setTrackIdx(index);
    setExpandedList(false);
  };

  const handleToggleMute = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.muted = !audio.muted;
    setIsMuted(audio.muted);
  };

  return (
    <div className="fixed bottom-3 inset-x-0 z-40 px-4 sm:px-6 pointer-events-none">
      <audio
        ref={audioRef}
        src={currentTrack.src}
        preload="auto"
        onEnded={handleNext}
        onPlay={() => {
          setIsPlaying(true);
          setNeedsInteraction(false);
        }}
        onPause={() => setIsPlaying(false)}
        onTimeUpdate={() => {
          const a = audioRef.current;
          if (!a || !a.duration) return;
          setProgressPct(Math.min(100, Math.round((a.currentTime / a.duration) * 100)));
        }}
      />

      <div className="max-w-3xl mx-auto pointer-events-auto">
        {expandedList && (
          <div className="mb-2 glass-bar rounded-3xl p-3">
            <div className="flex items-center justify-between px-3 pb-2 border-b border-white/10">
              <span className="text-xs font-medium text-white/70">Playlist Berantai · /ZAHRA/</span>
              <span className="text-xs font-mono tabular-nums text-white/55">Loop zang1 → zang5</span>
            </div>
            <div className="mt-2 grid grid-cols-1 sm:grid-cols-5 gap-1.5">
              {ZAHRA_PLAYLIST.map((track) => {
                const active = track.index === trackIdx;
                return (
                  <button
                    key={track.id}
                    type="button"
                    onClick={() => handleSelectTrack(track.index)}
                    className={`rounded-2xl px-3 py-2 text-left transition-colors cursor-pointer ${
                      active
                        ? 'bg-white/22 text-white border border-white/30'
                        : 'bg-white/6 text-white/75 border border-white/10 hover:bg-white/12'
                    }`}
                  >
                    <div className="text-xs font-mono font-semibold truncate">{track.fileName}</div>
                    <div className="text-[11px] text-white/65 truncate">{track.title.replace(/^Zang Theme [IVX]+ — /, '')}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="glass-bar rounded-full px-3.5 py-2 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setExpandedList((v) => !v)}
              title="Pilih lagu zang1.mp3–zang5.mp3"
              className="glass-control rounded-full w-9 h-9 flex items-center justify-center shrink-0 text-sky-200 cursor-pointer"
            >
              <Music2 className="w-4 h-4" />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-white truncate">
                <span className="truncate">{currentTrack.fileName}</span>
                <span className="text-white/40 hidden sm:inline" aria-hidden="true">·</span>
                <span className="text-white/70 text-xs hidden sm:inline truncate">
                  {currentTrack.title.replace(/^Zang Theme [IVX]+ — /, '')}
                </span>
              </div>
              <div className="w-28 sm:w-44 h-1 rounded-full bg-white/15 overflow-hidden mt-1">
                <div
                  className="h-full bg-sky-300 transition-[width] duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {needsInteraction && !isPlaying && (
              <button
                type="button"
                onClick={handleTogglePlay}
                className="rounded-full bg-white text-slate-950 hover:bg-white/90 px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-transform active:scale-95"
              >
                Aktifkan Musik
              </button>
            )}

            <button
              type="button"
              onClick={handlePrev}
              aria-label="Lagu sebelumnya"
              className="glass-control rounded-full w-9 h-9 flex items-center justify-center text-white cursor-pointer"
            >
              <SkipBack className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleTogglePlay}
              aria-label={isPlaying ? 'Jeda musik' : 'Putar musik'}
              className="rounded-full bg-white/20 hover:bg-white/30 border border-white/25 w-9 h-9 flex items-center justify-center text-white cursor-pointer transition-colors"
            >
              {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 translate-x-[1px]" />}
            </button>

            <button
              type="button"
              onClick={handleNext}
              aria-label="Lagu berikutnya"
              className="glass-control rounded-full w-9 h-9 flex items-center justify-center text-white cursor-pointer"
            >
              <SkipForward className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={isMuted ? 'Bunyikan musik' : 'Bisukan musik'}
              className="glass-control rounded-full w-9 h-9 hidden sm:flex items-center justify-center text-white cursor-pointer"
            >
              {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setExpandedList((v) => !v)}
              aria-label="Buka daftar lagu"
              className="glass-control rounded-full px-2.5 h-9 flex items-center gap-1 text-xs font-mono text-white cursor-pointer whitespace-nowrap"
            >
              <span>{trackIdx + 1}/5</span>
              {expandedList ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
