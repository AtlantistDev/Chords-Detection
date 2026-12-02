"use client";

import React, { useEffect, useState } from "react";
import { Check, Crosshair, Music2, Volume2 } from "lucide-react";
import { DISPLAY_ROOT_NAMES, STANDARD_TUNING } from "@/lib/chords";
import {
  OPEN_STRING_MIDI,
  PerStringTunerReading,
  StringDetectionInfo,
  midiToNoteLabel,
} from "@/lib/audioEngine";
import { StringMonitor } from "@/components/StringMonitor";

interface PerStringTunerProps {
  reading: PerStringTunerReading;
  activeStrings: StringDetectionInfo[];
  lockedStringIndex: number | null;
  capoFret: number;
  onSelectLockedString: (idx: number | null) => void;
  onPlayReferenceTone: (stringIndex: number, fret?: number) => void;
  isListening: boolean;
}

export function PerStringTuner({
  reading,
  activeStrings,
  lockedStringIndex,
  capoFret,
  onSelectLockedString,
  onPlayReferenceTone,
  isListening,
}: PerStringTunerProps) {
  const [tunedStrings, setTunedStrings] = useState<Set<number>>(new Set());

  useEffect(() => {
    if (
      reading.isActive &&
      reading.inTune &&
      reading.fret === 0 &&
      reading.stringIndex !== null
    ) {
      const idx = reading.stringIndex;
      const frame = requestAnimationFrame(() => {
        setTunedStrings((prev) => {
          if (prev.has(idx)) return prev;
          const next = new Set(prev);
          next.add(idx);
          return next;
        });
      });
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, [reading.isActive, reading.inTune, reading.fret, reading.stringIndex]);

  const needleAngleDeg = reading.isActive
    ? Math.max(-68, Math.min(68, (reading.centsOff / 50) * 68))
    : 0;

  const pegStrings = [0, 1, 2, 3, 4, 5].map((idx) => {
    const midi = OPEN_STRING_MIDI[idx] + capoFret;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    return {
      idx,
      stringNum: (6 - idx) as 6 | 5 | 4 | 3 | 2 | 1,
      noteLabel: midiToNoteLabel(midi),
      hz: freq.toFixed(1),
    };
  });

  return (
    <div className="flex flex-col gap-6">
      {/* Headstock 6-Peg Selector */}
      <div className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 flex flex-col gap-3.5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Crosshair className="h-4 w-4 text-[#784B2A]" aria-hidden="true" />
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-stone-900 font-heading">
                Deteksi Per Senar &amp; Tuner Presisi
                {capoFret > 0 ? ` (Capo Fret ${capoFret})` : ""}
              </h2>
              <p className="text-xs text-stone-500">
                Pilih Auto untuk mendeteksi senar &amp; fret otomatis, atau kunci 1 senar untuk stem presisi
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {tunedStrings.size > 0 && (
              <button
                type="button"
                onClick={() => setTunedStrings(new Set())}
                className="rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-1.5 text-[11px] text-stone-600 hover:text-stone-900 cursor-pointer"
              >
                Reset Centang
              </button>
            )}
            {lockedStringIndex !== null && (
              <button
                type="button"
                onClick={() => onPlayReferenceTone(lockedStringIndex, 0)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8CBB8] bg-[#F7F3EC] px-3 py-1.5 text-xs font-semibold text-[#5C3A21] hover:bg-[#EFE7DA] transition-colors cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Nada Senar {6 - lockedStringIndex} (
                  {pegStrings[lockedStringIndex].hz} Hz)
                </span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-7 gap-2">
          <button
            type="button"
            onClick={() => onSelectLockedString(null)}
            className={`rounded-xl px-3 py-2 text-left border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#784B2A] ${
              lockedStringIndex === null
                ? "bg-[#5C3A21] border-[#5C3A21] text-white"
                : "bg-[#FAF8F5] border-stone-200 text-stone-700 hover:border-[#92582F]"
            }`}
          >
            <div className="font-heading text-xs font-bold">Auto</div>
            <div
              className={`text-[10px] ${
                lockedStringIndex === null ? "text-stone-200" : "text-stone-500"
              }`}
            >
              6 Senar
            </div>
          </button>

          {pegStrings.map((peg) => {
            const isSelected = lockedStringIndex === peg.idx;
            const isCurrentlyActive =
              reading.isActive && reading.stringIndex === peg.idx;
            const isTuned = tunedStrings.has(peg.idx);

            return (
              <button
                key={peg.stringNum}
                type="button"
                onClick={() => onSelectLockedString(peg.idx)}
                className={`rounded-xl px-3 py-2 text-left border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2F6F4E] ${
                  isSelected
                    ? "bg-[#2F6F4E] border-[#2F6F4E] text-white"
                    : isCurrentlyActive
                      ? "bg-[#F7F3EC] border-[#92582F] text-stone-900"
                      : "bg-[#FAF8F5] border-stone-200 text-stone-700 hover:border-[#92582F]"
                }`}
              >
                <div
                  translate="no"
                  className="notranslate font-heading text-xs font-bold flex items-center justify-between"
                >
                  <span>S{peg.stringNum}</span>
                  <span
                    className={`inline-flex items-center gap-1 ${
                      isSelected ? "text-emerald-100" : "text-[#2F6F4E]"
                    }`}
                  >
                    {peg.noteLabel}
                    {isTuned && <Check className="h-3 w-3" aria-hidden="true" />}
                  </span>
                </div>
                <div
                  className={`font-mono text-[10px] mt-0.5 ${
                    isSelected ? "text-emerald-100/85" : "text-stone-500"
                  }`}
                >
                  {peg.hz} Hz
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Arc Precision Gauge + 6-String Monitor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-5 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 flex flex-col justify-between gap-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#784B2A]">
              Precision Pitch Meter
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold border ${
                !reading.isActive
                  ? "bg-stone-100 text-stone-500 border-stone-200"
                  : reading.inTune
                    ? "bg-[#EAF3ED] text-[#1F5137] border-[#2F6F4E]/45"
                    : "bg-[#FDF6EC] text-[#B45309] border-[#D97706]/45"
              }`}
            >
              {reading.isActive
                ? reading.tuningHint === "Pas"
                  ? "PAS! (IN TUNE)"
                  : reading.tuningHint === "Naikkan"
                    ? "Terlalu Rendah · Kencangkan"
                    : "Terlalu Tinggi · Kendurkan"
                : isListening
                  ? "Petik 1 Senar..."
                  : "Siap"}
            </span>
          </div>

          <div className="w-full max-w-[300px] mx-auto">
            <svg
              viewBox="0 0 260 155"
              className="w-full h-auto select-none overflow-visible"
              role="img"
              aria-label="Jarum presisi tuner dalam satuan cents"
            >
              <path
                d="M 28 132 A 102 102 0 0 1 232 132"
                fill="none"
                stroke="#E7E2D8"
                strokeWidth="12"
                strokeLinecap="round"
              />
              <path
                d="M 116 31 A 102 102 0 0 1 144 31"
                fill="none"
                stroke={
                  reading.isActive && reading.inTune
                    ? "#2F6F4E"
                    : "rgba(47, 111, 78, 0.35)"
                }
                strokeWidth="12"
                strokeLinecap="round"
              />

              {[-50, -25, 0, 25, 50].map((tick) => {
                const rad = (((tick / 50) * 68 - 90) * Math.PI) / 180;
                const x1 = 130 + 84 * Math.cos(rad);
                const y1 = 132 + 84 * Math.sin(rad);
                const x2 = 130 + 96 * Math.cos(rad);
                const y2 = 132 + 96 * Math.sin(rad);
                return (
                  <line
                    key={tick}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    stroke={tick === 0 ? "#2F6F4E" : "#A8A29E"}
                    strokeWidth={tick === 0 ? 2.5 : 1.4}
                    strokeLinecap="round"
                  />
                );
              })}

              <g
                transform={`rotate(${needleAngleDeg} 130 132)`}
                className="transition-transform duration-100 ease-out motion-reduce:transition-none"
              >
                <line
                  x1="130"
                  y1="132"
                  x2="130"
                  y2="38"
                  stroke={
                    !reading.isActive
                      ? "#A8A29E"
                      : reading.inTune
                        ? "#2F6F4E"
                        : "#B45309"
                  }
                  strokeWidth="3.5"
                  strokeLinecap="round"
                />
                <circle
                  cx="130"
                  cy="38"
                  r="4.5"
                  fill={
                    !reading.isActive
                      ? "#A8A29E"
                      : reading.inTune
                        ? "#2F6F4E"
                        : "#D97706"
                  }
                />
              </g>

              <circle
                cx="130"
                cy="132"
                r="8"
                fill="#FAF8F5"
                stroke={
                  reading.isActive && reading.inTune ? "#2F6F4E" : "#5C3A21"
                }
                strokeWidth="3"
              />

              <text
                x="18"
                y="148"
                className="fill-stone-500 font-mono text-[10px]"
              >
                -50ct
              </text>
              <text
                x="212"
                y="148"
                className="fill-stone-500 font-mono text-[10px]"
              >
                +50ct
              </text>
            </svg>
          </div>

          <div className="flex items-end justify-between gap-3 pt-2 border-t border-stone-200">
            <div className="flex items-baseline gap-3">
              <span
                translate="no"
                className={`notranslate font-heading text-5xl font-bold tracking-tight tabular-nums leading-none ${
                  !reading.isActive
                    ? "text-stone-300"
                    : reading.inTune
                      ? "text-[#2F6F4E]"
                      : "text-[#5C3A21]"
                }`}
              >
                {reading.detectedNote ?? "—"}
              </span>
              {reading.isActive && reading.stringNumber && (
                <div className="flex flex-col">
                  <span className="font-heading text-sm font-semibold text-stone-900">
                    Senar {reading.stringNumber}
                  </span>
                  <span className="font-mono text-[11px] text-stone-500">
                    {reading.fret === 0
                      ? capoFret > 0
                        ? `Open (Capo ${capoFret})`
                        : "Open"
                      : `Fret ${reading.fret}${
                          capoFret > 0 ? ` (+Capo ${capoFret})` : ""
                        }`}
                  </span>
                </div>
              )}
            </div>

            <div className="text-right font-mono text-xs tabular-nums">
              <div
                className={
                  reading.isActive && reading.inTune
                    ? "text-[#2F6F4E] font-bold"
                    : "text-[#B45309] font-semibold"
                }
              >
                {reading.isActive
                  ? `${reading.centsOff >= 0 ? "+" : ""}${reading.centsOff} ct`
                  : "0 ct"}
              </div>
              <div className="text-stone-500 text-[11px]">
                {reading.frequencyHz ? `${reading.frequencyHz.toFixed(1)}` : "—"} /{" "}
                {reading.targetHz ? `${reading.targetHz.toFixed(1)} Hz` : "— Hz"}
              </div>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-xs">
          <StringMonitor
            strings={activeStrings}
            activeChord={null}
            onSelectString={(idx, fret) => onPlayReferenceTone(idx, fret)}
          />
        </div>
      </div>

      {/* Horizontal 12-Fret Interactive Neck Inspector */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 flex flex-col gap-3 shadow-xs">
        <div className="flex items-center gap-2">
          <Music2 className="h-4 w-4 text-[#784B2A]" aria-hidden="true" />
          <div>
            <h3 className="text-sm font-semibold text-stone-900 font-heading">
              Peta Leher Gitar 12 Fret
              {capoFret > 0 ? ` (Relatif Capo Fret ${capoFret})` : ""}
            </h3>
            <p className="text-xs text-stone-500">
              Klik fret mana saja untuk membunyikan nada referensi
            </p>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="min-w-[680px] rounded-xl border border-stone-200 bg-[#FAF8F5] p-3">
            <div className="grid grid-cols-[58px_repeat(13,minmax(0,1fr))] gap-1 mb-1.5 text-center font-mono text-[10px] text-stone-500">
              <span>Senar</span>
              {Array.from({ length: 13 }, (_, fret) => (
                <span
                  key={`hdr-${fret}`}
                  className={
                    [0, 3, 5, 7, 9, 12].includes(fret)
                      ? "text-[#784B2A] font-bold"
                      : ""
                  }
                >
                  {fret === 0 ? (capoFret > 0 ? `C${capoFret}` : "Open") : fret}
                </span>
              ))}
            </div>

            {[5, 4, 3, 2, 1, 0].map((strIdx) => {
              const strInfo = activeStrings[strIdx];
              const strNum = 6 - strIdx;
              const openLabel =
                capoFret === 0
                  ? STANDARD_TUNING[strIdx]
                  : DISPLAY_ROOT_NAMES[(OPEN_STRING_MIDI[strIdx] + capoFret) % 12];

              return (
                <div
                  key={`neck-row-${strNum}`}
                  className="grid grid-cols-[58px_repeat(13,minmax(0,1fr))] gap-1 items-center py-1 border-t border-stone-200/80"
                >
                  <span
                    translate="no"
                    className="notranslate font-mono text-[11px] font-semibold text-stone-700 pl-1"
                  >
                    S{strNum} {openLabel}
                  </span>

                  {Array.from({ length: 13 }, (_, fret) => {
                    const midi = OPEN_STRING_MIDI[strIdx] + capoFret + fret;
                    const noteName =
                      DISPLAY_ROOT_NAMES[((midi % 12) + 12) % 12];
                    const isHit =
                      strInfo?.isRinging && strInfo.fret === fret;
                    const isTunerMatch =
                      reading.isActive &&
                      reading.stringIndex === strIdx &&
                      reading.fret === fret;

                    return (
                      <button
                        key={`cell-${strIdx}-${fret}`}
                        type="button"
                        onClick={() => onPlayReferenceTone(strIdx, fret)}
                        title={`Senar ${strNum} Fret ${fret}: ${midiToNoteLabel(midi)}`}
                        className={`notranslate h-7 rounded-md font-mono text-[10px] font-semibold border transition-colors cursor-pointer ${
                          isTunerMatch
                            ? "bg-[#2F6F4E] text-white border-[#1F5137]"
                            : isHit
                              ? "bg-[#5C3A21] text-white border-[#5C3A21]"
                              : fret === 0
                                ? "bg-white text-stone-800 border-stone-300 hover:border-[#784B2A]"
                                : "bg-white/70 text-stone-500 border-stone-200 hover:text-stone-900 hover:border-[#784B2A]"
                        }`}
                      >
                        {noteName}
                      </button>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
