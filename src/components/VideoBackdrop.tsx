export function VideoBackdrop() {
  return (
    <div className="fixed inset-0 z-0 overflow-hidden pointer-events-none select-none" aria-hidden="true">
      <video
        src="/zang.mp4"
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        className="w-full h-full object-cover scale-[1.01]"
      />
      <div className="absolute inset-0 bg-gradient-to-b from-black/60 via-black/38 to-black/75" />
    </div>
  );
}
