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
          <h3 className="text-sm font-semibold tracking-tight text-stone-900 font-heading">
            Spektrum Chroma (C – B)
          </h3>
          <p className="text-xs text-stone-500">
            Energi 12 kelas nada pada rentang 75 Hz – 1100 Hz
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-stone-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-[#FDF3E4] border border-[#D97706]/50 text-[9px] font-bold text-[#B45309]">
              R
            </span>
            Root
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded bg-[#EAF3ED] border border-[#2F6F4E]/50 text-[10px] font-bold text-[#2F6F4E]">
              •
            </span>
            Nada Chord
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-stone-400/70" />
            Lainnya
          </span>
        </div>
      </div>

      {/* Equalizer Spectrum Well */}
      <div className="relative rounded-xl border border-stone-200 bg-[#F4F1EA] px-2.5 pt-5 pb-3 sm:px-4">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 top-5 bottom-11 flex flex-col justify-between"
        >
          <div className="border-t border-dashed border-stone-300/80" />
          <div className="border-t border-dashed border-stone-300/70" />
          <div className="border-t border-dashed border-stone-300/60" />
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
                <div className="h-4 flex items-center justify-center">
                  {isRoot ? (
                    <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded px-1 bg-[#FDF3E4] border border-[#D97706]/50 font-mono text-[9px] font-bold text-[#B45309]">
                      R
                    </span>
                  ) : isChordTone ? (
                    <span className="inline-flex h-4 min-w-[16px] items-center justify-center rounded px-1 bg-[#EAF3ED] border border-[#2F6F4E]/50 font-mono text-[10px] font-bold text-[#2F6F4E]">
                      •
                    </span>
                  ) : (
                    <span className="font-mono text-[9px] text-stone-400 tabular-nums hidden sm:inline">
                      {percent > 8 ? `${percent}` : ""}
                    </span>
                  )}
                </div>

                <div className="relative flex h-28 sm:h-32 w-full items-end justify-center rounded-md bg-white p-0.5 border border-stone-200 overflow-hidden">
                  <div
                    style={{ height: `${barHeightPercent}%` }}
                    className={`w-full rounded-[4px] transition-all duration-100 ease-out motion-reduce:transition-none ${
                      isRoot
                        ? "bg-gradient-to-t from-[#92400E] via-[#D97706] to-[#F59E0B]"
                        : isChordTone
                          ? "bg-gradient-to-t from-[#1F5137] via-[#2F6F4E] to-[#4A936D]"
                          : clamped > 0.12
                            ? "bg-gradient-to-t from-stone-400 to-stone-300"
                            : "bg-stone-200/80"
                    }`}
                  />
                </div>

                <span
                  translate="no"
                  className={`notranslate mt-0.5 inline-flex h-6 w-full items-center justify-center rounded text-[10px] sm:text-xs font-mono font-semibold transition-colors duration-150 ${
                    isRoot
                      ? "bg-[#FDF3E4] text-[#92400E] ring-1 ring-[#D97706]/50"
                      : isChordTone
                        ? "bg-[#EAF3ED] text-[#1F5137] ring-1 ring-[#2F6F4E]/45"
                        : isHighlighted
                          ? "text-stone-800"
                          : "text-stone-500"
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
