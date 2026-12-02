import { ChordDetector } from "@/components/ChordDetector";

export default function HomePage() {
  return (
    <div className="qchords-canvas flex-1 flex flex-col min-h-screen">
      <main className="flex-1 flex flex-col">
        <ChordDetector />
      </main>

      <footer className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-8 pt-4">
        <div className="rounded-xl border border-stone-200 bg-white/90 px-4 py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-stone-600 shadow-xs">
          <span>
            <strong className="font-heading text-[#5C3A21]">QChords</strong> ·
            108 Kunci Gitar, Tuner Per Senar, Analisis MP3 &amp; Chord Ninja.
          </span>
          <span className="font-mono text-[11px] text-stone-500">
            Web Audio FFT 8192 · 75–1100 Hz
          </span>
        </div>
      </footer>
    </div>
  );
}
