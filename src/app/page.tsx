import { ChordDetector } from "@/components/ChordDetector";

export default function HomePage() {
  return (
    <div className="studio-backdrop flex-1 flex flex-col min-h-screen">
      <main className="flex-1 flex flex-col">
        <ChordDetector />
      </main>

      <footer className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pb-8 pt-2">
        <div className="rounded-xl border border-slate-800/70 bg-[#0d0e1c]/80 px-4 py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-slate-400">
          <span>
            108 Kunci Gitar (Major, Minor, 7th, Min7, Maj7, Sus2, Sus4, Add9, Power 5) · Detektor Per Senar &amp; Analisis MP3.
          </span>
          <span className="font-mono text-[11px] text-slate-500">
            Web Audio API · FFT 8192 · 75–1100 Hz
          </span>
        </div>
      </footer>
    </div>
  );
}
