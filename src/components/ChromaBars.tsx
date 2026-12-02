"use client";

import React from "react";
import { ChordDefinition, NOTE_NAMES } from "@/lib/chords";

interface ChromaBarsProps {
  chroma: number[];
  activeChord: ChordDefinition | null;
  isListening: boolean;
  isSimulating?: boolean;
}

export function ChromaBars({
  chroma,
  activeChord,
  isListening,
  isSimulating = false,
}: ChromaBarsProps) {
  const chordNoteSet = new Set(activeChord?.chromaNotes ?? []);
  const rootPitchClass = activeChord?.root ?? -1;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold tracking-tight text-slate-100 font-heading">
            Chroma Spectrum (C – B)
          </h3>
          <p className="text-xs text-slate-400">
            Energi 12 kelas nada pada rentang 75 Hz – 1100 Hz
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-amber-400/20 border border-amber-400/60 text-[9px] font-bold text-amber-300">
              R
            </span>
            Root
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-emerald-500/20 border border-emerald-400/60 text-[10px] font-bold text-emerald-300">
              •
            </span>
            Nada Chord
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-indigo-400/40" />
            Lainnya
          </span>
        </div>
      </div>

      {/* Equalizer Spectrum Well */}
      <div className="relative rounded-xl border border-indigo-400/15 bg-[#0a0b18]/90 px-2.5 pt-5 pb-3 sm:px-4">
        {/* Garis bantu horizontal studio */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 top-5 bottom-11 flex flex-col justify-between"
        >
          <div className="border-t border-dashed border-slate-800/90" />
          <div className="border-t border-dashed border-slate-800/80" />
          <div className="border-t border-dashed border-slate-800/70" />
        </div>

        <div
          className="relative z-10 grid grid-cols-12 gap-1 sm:gap-2 items-end"
          role="list"
          aria-label="Spektrum 12 nada chroma dari C hingga B"
        >
          {NOTE_NAMES.map((noteName, pc) => {
            const rawValue = chroma[pc] ?? 0;
            const clamped = Math.max(0, Math.min(1, rawValue));
            const percent = Math.round(clamped * 100);
            const isRoot = pc === rootPitchClass;
            const isChordTone = chordNoteSet.has(pc);
            const isHighlighted = isRoot || isChordTone;
            const isActiveSignal = isListening || isSimulating || percent > 4;

            // Tinggi minimum 6% agar track selalu terlihat rapi
            const barHeightPercent = isActiveSignal
              ? Math.max(6, percent)
              : 6;

            return (
              <div
                key={noteName}
                role="listitem"
                aria-label={`Nada ${noteName}: ${percent}%${
                  isRoot ? " (Nada Root)" : isChordTone ? " (Nada Chord)" : ""
                }`}
                className="flex min-w-0 flex-col items-center gap-1.5"
              >
                {/* Indikator angka atau peran nada */}
                <div className="h-4 flex items-center justify-center">
                  {isRoot ? (
                    <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded px-1 bg-amber-400/20 border border-amber-400/60 font-mono text-[9px] font-bold text-amber-300">
                      R
                    </span>
                  ) : isChordTone ? (
                    <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded px-1 bg-emerald-500/20 border border-emerald-400/50 font-mono text-[10px] font-bold text-emerald-300">
                      •
                    </span>
                  ) : (
                    <span className="font-mono text-[9px] text-slate-500 tabular-nums hidden sm:inline">
                      {percent > 8 ? `${percent}` : ""}
                    </span>
                  )}
                </div>

                {/* Kolom Bar Vertikal */}
                <div className="relative flex h-32 sm:h-36 w-full items-end justify-center rounded-md bg-slate-900/80 p-0.5 border border-slate-800/80 overflow-hidden">
                  <div
                    style={{ height: `${barHeightPercent}%` }}
                    className={`w-full rounded-[4px] transition-all duration-100 ease-out motion-reduce:transition-none ${
                      isRoot
                        ? "bg-gradient-to-t from-amber-600 via-amber-400 to-amber-300 shadow-[0_0_16px_rgba(245,158,11,0.45)]"
                        : isChordTone
                          ? "bg-gradient-to-t from-emerald-600 via-emerald-400 to-teal-300 shadow-[0_0_14px_rgba(34,197,94,0.35)]"
                          : clamped > 0.12
                            ? "bg-gradient-to-t from-indigo-900/90 to-indigo-400/70"
                            : "bg-slate-800/70"
                    }`}
                  />
                </div>

                {/* Label Nada */}
                <span
                  translate="no"
                  className={`notranslate mt-0.5 inline-flex h-6 w-full items-center justify-center rounded text-[10px] sm:text-xs font-mono font-semibold transition-colors duration-150 ${
                    isRoot
                      ? "bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/50"
                      : isChordTone
                        ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/40"
                        : isHighlighted
                          ? "text-slate-200"
                          : "text-slate-400"
                  }`}
                >
                  {noteName}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

