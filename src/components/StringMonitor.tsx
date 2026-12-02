"use client";

import React from "react";
import { Waves } from "lucide-react";
import { ChordDefinition } from "@/lib/chords";
import { StringDetectionInfo } from "@/lib/audioEngine";

interface StringMonitorProps {
  strings: StringDetectionInfo[];
  activeChord: ChordDefinition | null;
  onSelectString?: (stringIndex: number, fret: number) => void;
}

const STRING_THICKNESS_PX = [3.2, 2.7, 2.2, 1.8, 1.4, 1.1] as const;

export function StringMonitor({
  strings,
  activeChord,
  onSelectString,
}: StringMonitorProps) {
  const ringingCount = strings.filter((s) => s.isRinging).length;

  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Waves className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold tracking-tight text-slate-100 font-heading">
              Detektor 6 Senar Real-Time
            </h3>
            <p className="text-xs text-slate-400">
              Memantau senar mana yang berbunyi, nada, fret, dan frekuensi (klik baris senar untuk uji petik)
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px] font-semibold border ${
            ringingCount > 0
              ? "bg-emerald-500/15 text-emerald-300 border-emerald-400/40"
              : "bg-slate-900/80 text-slate-400 border-slate-800"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              ringingCount > 0 ? "bg-emerald-400" : "bg-slate-600"
            }`}
          />
          {ringingCount > 0 ? `${ringingCount} / 6 Senar Bunyi` : "6 Senar Diam"}
        </span>
      </div>

      <div
        className="flex flex-col gap-2"
        role="list"
        aria-label="Status getaran 6 senar gitar dari Senar 6 ke Senar 1"
      >
        {strings.map((str, idx) => {
          const expectedFret = activeChord ? activeChord.frets[idx] : null;
          const isExpectedMute = expectedFret === "x";
          const isRootTone =
            activeChord !== null &&
            str.pitchClass !== null &&
            str.pitchClass === activeChord.root;
          const isMutedHit = str.status === "muted-hit";
          const percent = Math.round(Math.max(0, Math.min(1, str.level)) * 100);

          const clickFret =
            typeof expectedFret === "number"
              ? expectedFret
              : typeof str.fret === "number"
                ? str.fret
                : 0;

          return (
            <button
              key={str.stringNumber}
              type="button"
              role="listitem"
              onClick={() => onSelectString?.(idx, clickFret)}
              className={`group w-full rounded-xl border px-3 py-2.5 text-left transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                isMutedHit
                  ? "bg-rose-950/35 border-rose-500/50"
                  : str.isRinging
                    ? isRootTone
                      ? "bg-amber-500/10 border-amber-400/45 shadow-[0_0_18px_rgba(245,158,11,0.12)]"
                      : "bg-emerald-500/10 border-emerald-400/45 shadow-[0_0_18px_rgba(34,197,94,0.12)]"
                    : "bg-[#0a0b18]/90 border-slate-800/90 hover:border-indigo-400/35"
              }`}
            >
              <div className="flex items-center gap-3">
                {/* Nomor & Nama Senar */}
                <div
                  translate="no"
                  className={`notranslate flex h-8 w-14 shrink-0 items-center justify-between rounded-lg px-2 font-mono text-xs font-bold border ${
                    isMutedHit
                      ? "bg-rose-500/20 border-rose-400/50 text-rose-200"
                      : str.isRinging
                        ? isRootTone
                          ? "bg-amber-400/20 border-amber-400/60 text-amber-200"
                          : "bg-emerald-500/20 border-emerald-400/60 text-emerald-200"
                        : "bg-slate-900 border-slate-800 text-slate-400 group-hover:text-slate-200"
                  }`}
                >
                  <span className="text-[10px] opacity-75">S{str.stringNumber}</span>
                  <span>{str.openNote}</span>
                </div>

                {/* Visualisasi Kawat Senar & Energi Getaran */}
                <div className="relative flex-1 h-6 flex items-center">
                  {/* Kawat senar dasar */}
                  <div
                    style={{ height: `${STRING_THICKNESS_PX[idx]}px` }}
                    className={`w-full rounded-full transition-colors duration-150 ${
                      isExpectedMute && !str.isRinging
                        ? "bg-slate-800/80"
                        : idx < 3
                          ? "bg-amber-200/25"
                          : "bg-slate-300/25"
                    }`}
                  />

                  {/* Energi getaran aktif di sepanjang senar */}
                  {str.isRinging && (
                    <div
                      style={{
                        width: `${Math.max(12, percent)}%`,
                        height: `${Math.max(4, STRING_THICKNESS_PX[idx] + 2.5)}px`,
                      }}
                      className={`absolute left-0 rounded-full transition-all duration-75 motion-reduce:transition-none ${
                        isMutedHit
                          ? "bg-gradient-to-r from-rose-500 to-rose-300 shadow-[0_0_12px_rgba(244,63,94,0.65)]"
                          : isRootTone
                            ? "bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-300 shadow-[0_0_12px_rgba(245,158,11,0.6)]"
                            : "bg-gradient-to-r from-emerald-500 via-emerald-400 to-teal-300 shadow-[0_0_12px_rgba(34,197,94,0.55)]"
                      }`}
                    />
                  )}
                </div>

                {/* Info Nada, Fret, & Hz */}
                <div className="shrink-0 min-w-[128px] sm:min-w-[168px] flex items-center justify-end gap-2 font-mono text-xs tabular-nums">
                  {str.isRinging ? (
                    <>
                      <span
                        translate="no"
                        className={`notranslate rounded px-1.5 py-0.5 font-bold ${
                          isMutedHit
                            ? "bg-rose-500/25 text-rose-200"
                            : isRootTone
                              ? "bg-amber-400/20 text-amber-200"
                              : "bg-emerald-500/20 text-emerald-200"
                        }`}
                      >
                        {str.detectedNote}
                      </span>
                      <span className="text-[11px] text-slate-300">
                        {isMutedHit
                          ? "Ikut Bunyi!"
                          : str.fret === 0
                            ? "Open"
                            : `Fret ${str.fret}`}
                      </span>
                      {str.frequencyHz && !isMutedHit && (
                        <span className="hidden sm:inline text-[10px] text-slate-400">
                          {str.frequencyHz.toFixed(0)}Hz
                        </span>
                      )}
                    </>
                  ) : isExpectedMute ? (
                    <span className="text-[11px] text-rose-400/75">Mute (X)</span>
                  ) : typeof expectedFret === "number" ? (
                    <span className="text-[11px] text-slate-500">
                      Target:{" "}
                      {expectedFret === 0 ? "Open" : `Fret ${expectedFret}`}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-600">Diam</span>
                  )}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

