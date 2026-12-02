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
          <Waves className="h-4 w-4 text-[#784B2A]" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold tracking-tight text-stone-900 font-heading">
              Detektor 6 Senar Real-Time
            </h3>
            <p className="text-xs text-stone-500">
              Menampilkan senar yang berbunyi, nada, fret, dan frekuensi (klik baris untuk uji petik)
            </p>
          </div>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-mono text-[11px] font-semibold border ${
            ringingCount > 0
              ? "bg-[#EAF3ED] text-[#1F5137] border-[#2F6F4E]/40"
              : "bg-stone-100 text-stone-500 border-stone-200"
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              ringingCount > 0 ? "bg-[#2F6F4E]" : "bg-stone-400"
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
              className={`group w-full rounded-xl border px-3 py-2.5 text-left transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#784B2A] ${
                isMutedHit
                  ? "bg-red-50 border-red-300"
                  : str.isRinging
                    ? isRootTone
                      ? "bg-[#FDF6EC] border-[#D97706]/55"
                      : "bg-[#EEF6F1] border-[#2F6F4E]/45"
                    : "bg-[#FAF8F5] border-stone-200 hover:border-[#92582F]/50"
              }`}
            >
              <div className="flex items-center gap-3">
                <div
                  translate="no"
                  className={`notranslate flex h-8 w-14 shrink-0 items-center justify-between rounded-lg px-2 font-mono text-xs font-bold border ${
                    isMutedHit
                      ? "bg-red-100 border-red-300 text-red-800"
                      : str.isRinging
                        ? isRootTone
                          ? "bg-[#FBEAD2] border-[#D97706]/50 text-[#92400E]"
                          : "bg-[#DCEEE3] border-[#2F6F4E]/45 text-[#1F5137]"
                        : "bg-white border-stone-200 text-stone-700 group-hover:border-[#92582F]/40"
                  }`}
                >
                  <span className="text-[10px] opacity-70">S{str.stringNumber}</span>
                  <span>{str.openNote}</span>
                </div>

                <div className="relative flex-1 h-6 flex items-center">
                  <div
                    style={{ height: `${STRING_THICKNESS_PX[idx]}px` }}
                    className={`w-full rounded-full transition-colors duration-150 ${
                      isExpectedMute && !str.isRinging
                        ? "bg-stone-200"
                        : idx < 3
                          ? "bg-[#C9A87C]/60"
                          : "bg-stone-300"
                    }`}
                  />

                  {str.isRinging && (
                    <div
                      style={{
                        width: `${Math.max(12, percent)}%`,
                        height: `${Math.max(4, STRING_THICKNESS_PX[idx] + 2.5)}px`,
                      }}
                      className={`absolute left-0 rounded-full transition-all duration-75 motion-reduce:transition-none ${
                        isMutedHit
                          ? "bg-gradient-to-r from-red-600 to-red-400"
                          : isRootTone
                            ? "bg-gradient-to-r from-[#92400E] via-[#D97706] to-[#F59E0B]"
                            : "bg-gradient-to-r from-[#1F5137] via-[#2F6F4E] to-[#4A936D]"
                      }`}
                    />
                  )}
                </div>

                <div className="shrink-0 min-w-[128px] sm:min-w-[168px] flex items-center justify-end gap-2 font-mono text-xs tabular-nums">
                  {str.isRinging ? (
                    <>
                      <span
                        translate="no"
                        className={`notranslate rounded px-1.5 py-0.5 font-bold ${
                          isMutedHit
                            ? "bg-red-100 text-red-800"
                            : isRootTone
                              ? "bg-[#FBEAD2] text-[#92400E]"
                              : "bg-[#DCEEE3] text-[#1F5137]"
                        }`}
                      >
                        {str.detectedNote}
                      </span>
                      <span className="text-[11px] text-stone-700">
                        {isMutedHit
                          ? "Ikut Bunyi!"
                          : str.fret === 0
                            ? "Open"
                            : `Fret ${str.fret}`}
                      </span>
                      {str.frequencyHz && !isMutedHit && (
                        <span className="hidden sm:inline text-[10px] text-stone-500">
                          {str.frequencyHz.toFixed(0)}Hz
                        </span>
                      )}
                    </>
                  ) : isExpectedMute ? (
                    <span className="text-[11px] text-[#B91C1C]">Mute (X)</span>
                  ) : typeof expectedFret === "number" ? (
                    <span className="text-[11px] text-stone-500">
                      Target:{" "}
                      {expectedFret === 0 ? "Open" : `Fret ${expectedFret}`}
                    </span>
                  ) : (
                    <span className="text-[11px] text-stone-400">Diam</span>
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
