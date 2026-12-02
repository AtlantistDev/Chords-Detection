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

  // Catat senar yang sudah berhasil pas (inTune) agar muncul centang GuitarTuna-style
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

  // Reset checklist jika Capo berubah
  const handleSelectPeg = (idx: number | null) => {
    onSelectLockedString(idx);
  };

  // Sudut jarum SVG arc: -50ct -> -68 deg, 0ct -> 0 deg, +50ct -> +68 deg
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
      {/* Headstock 6-Peg Selector + Reference Tone */}
      <div className="rounded-2xl border border-indigo-400/15 bg-[#111224] p-4 sm:p-5 flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Crosshair className="h-4 w-4 text-sky-400" aria-hidden="true" />
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-100 font-heading">
                Deteksi Per Senar &amp; Tuner Presisi
                {capoFret > 0 ? ` (Capo Fret ${capoFret})` : ""}
              </h2>
              <p className="text-xs text-slate-400">
                Mode Auto mendeteksi senar &amp; fret otomatis, atau pilih 1 senar khusus untuk tuning akurat
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {tunedStrings.size > 0 && (
              <button
                type="button"
                onClick={() => setTunedStrings(new Set())}
                className="rounded-lg border border-slate-800 bg-[#0a0b18] px-2.5 py-1.5 text-[11px] text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                Reset Centang
              </button>
            )}
            {lockedStringIndex !== null && (
              <button
                type="button"
                onClick={() => onPlayReferenceTone(lockedStringIndex, 0)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 transition-colors cursor-pointer"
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
            onClick={() => handleSelectPeg(null)}
            className={`rounded-xl px-3 py-2 text-left border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              lockedStringIndex === null
                ? "bg-sky-500/20 border-sky-400/70 text-sky-100"
                : "bg-[#0a0b18] border-slate-800 text-slate-300 hover:border-indigo-400/40"
            }`}
          >
            <div className="font-heading text-xs font-bold">Auto</div>
            <div className="text-[10px] text-slate-400">6 Senar</div>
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
                onClick={() => handleSelectPeg(peg.idx)}
                className={`rounded-xl px-3 py-2 text-left border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                  isSelected
                    ? "bg-emerald-500/20 border-emerald-400/75 text-emerald-100"
                    : isCurrentlyActive
                      ? "bg-sky-500/15 border-sky-400/60 text-sky-100"
                      : "bg-[#0a0b18] border-slate-800 text-slate-300 hover:border-indigo-400/40"
                }`}
              >
                <div
                  translate="no"
                  className="notranslate font-heading text-xs font-bold flex items-center justify-between"
                >
                  <span>S{peg.stringNum}</span>
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    {peg.noteLabel}
                    {isTuned && (
                      <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                    )}
                  </span>
                </div>
                <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                  {peg.hz} Hz
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* GuitarTuna-Grade Arc Gauge + Live 6-String Monitor */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* SVG Arc Precision Tuner Dial */}
        <div className="lg:col-span-5 rounded-2xl border border-indigo-400/15 bg-gradient-to-br from-[#141630] via-[#111224] to-[#0d0e1c] p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium uppercase tracking-wider text-sky-300">
              Precision Pitch Meter
            </span>
            <span
              className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold border ${
                !reading.isActive
                  ? "bg-slate-900 text-slate-400 border-slate-800"
                  : reading.inTune
                    ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/60 shadow-[0_0_16px_rgba(34,197,94,0.3)]"
                    : "bg-amber-500/15 text-amber-300 border-amber-400/45"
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

          {/* SVG Semi-Circular Dial */}
          <div className="w-full max-w-[300px] mx-auto">
            <svg
              viewBox="0 0 260 155"
              className="w-full h-auto select-none overflow-visible"
              role="img"
              aria-label="Jarum presisi tuner dalam satuan cents"
            >
              {/* Busur dasar */}
              <path
                d="M 28 132 A 102 102 0 0 1 232 132"
                fill="none"
                stroke="rgba(51, 65, 85, 0.55)"
                strokeWidth="12"
                strokeLinecap="round"
              />
              {/* Zona In-Tune Hijau di Puncak Busur */}
              <path
                d="M 116 31 A 102 102 0 0 1 144 31"
                fill="none"
                stroke={
                  reading.isActive && reading.inTune
                    ? "#22c55e"
                    : "rgba(34, 197, 94, 0.45)"
                }
                strokeWidth="12"
                strokeLinecap="round"
              />

              {/* Garis Skala -50 .. 0 .. +50 */}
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
                    stroke={tick === 0 ? "#4ade80" : "rgba(148, 163, 184, 0.45)"}
                    strokeWidth={tick === 0 ? 2.5 : 1.4}
                    strokeLinecap="round"
                  />
                );
              })}

              {/* Jarum Berputar Halus */}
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
                      ? "#475569"
                      : reading.inTune
                        ? "#22c55e"
                        : "#f59e0b"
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
                      ? "#64748b"
                      : reading.inTune
                        ? "#4ade80"
                        : "#fbbf24"
                  }
                />
              </g>

              {/* Poros Tengah */}
              <circle
                cx="130"
                cy="132"
                r="8"
                fill="#0a0b18"
                stroke={
                  reading.isActive && reading.inTune ? "#22c55e" : "#6366f1"
                }
                strokeWidth="3"
              />

              {/* Label -50 / +50 */}
              <text
                x="18"
                y="148"
                className="fill-slate-500 font-mono text-[10px]"
              >
                -50ct
              </text>
              <text
                x="212"
                y="148"
                className="fill-slate-500 font-mono text-[10px]"
              >
                +50ct
              </text>
            </svg>
          </div>

          {/* Readout Nada Besar + Hz + Cents */}
          <div className="flex items-end justify-between gap-3 pt-1 border-t border-slate-800/80">
            <div className="flex items-baseline gap-3">
              <span
                translate="no"
                className={`notranslate font-heading text-5xl font-bold tracking-tight tabular-nums leading-none ${
                  !reading.isActive
                    ? "text-slate-600"
                    : reading.inTune
                      ? "text-emerald-300"
                      : "text-sky-300"
                }`}
              >
                {reading.detectedNote ?? "—"}
              </span>
              {reading.isActive && reading.stringNumber && (
                <div className="flex flex-col">
                  <span className="font-heading text-sm font-semibold text-slate-100">
                    Senar {reading.stringNumber}
                  </span>
                  <span className="font-mono text-[11px] text-slate-400">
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
                    ? "text-emerald-300 font-bold"
                    : "text-amber-300 font-semibold"
                }
              >
                {reading.isActive
                  ? `${reading.centsOff >= 0 ? "+" : ""}${reading.centsOff} ct`
                  : "0 ct"}
              </div>
              <div className="text-slate-400 text-[11px]">
                {reading.frequencyHz ? `${reading.frequencyHz.toFixed(1)}` : "—"} /{" "}
                {reading.targetHz ? `${reading.targetHz.toFixed(1)} Hz` : "— Hz"}
              </div>
            </div>
          </div>
        </div>

        {/* 6-String Monitor */}
        <div className="lg:col-span-7 rounded-2xl border border-indigo-400/15 bg-[#111224] p-5 sm:p-6">
          <StringMonitor
            strings={activeStrings}
            activeChord={null}
            onSelectString={(idx, fret) => onPlayReferenceTone(idx, fret)}
          />
        </div>
      </div>

      {/* Horizontal 12-Fret Interactive Neck Inspector */}
      <div className="rounded-2xl border border-indigo-400/15 bg-[#111224] p-5 sm:p-6 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Music2 className="h-4 w-4 text-amber-400" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-semibold text-slate-100 font-heading">
                Peta Leher Gitar 12 Fret
                {capoFret > 0 ? ` (Relatif Capo Fret ${capoFret})` : ""}
              </h3>
              <p className="text-xs text-slate-400">
                Klik fret mana saja untuk membunyikan nada referensi dan menguji tampilan
              </p>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="min-w-[680px] rounded-xl border border-slate-800 bg-[#0a0b18] p-3">
            <div className="grid grid-cols-[58px_repeat(13,minmax(0,1fr))] gap-1 mb-1.5 text-center font-mono text-[10px] text-slate-500">
              <span>Senar</span>
              {Array.from({ length: 13 }, (_, fret) => (
                <span
                  key={`hdr-${fret}`}
                  className={
                    [0, 3, 5, 7, 9, 12].includes(fret)
                      ? "text-amber-300/85 font-semibold"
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
                  className="grid grid-cols-[58px_repeat(13,minmax(0,1fr))] gap-1 items-center py-1 border-t border-slate-800/60"
                >
                  <span
                    translate="no"
                    className="notranslate font-mono text-[11px] font-semibold text-slate-300 pl-1"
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
                            ? "bg-emerald-500 text-slate-950 border-emerald-300 shadow-[0_0_12px_rgba(34,197,94,0.65)]"
                            : isHit
                              ? "bg-sky-500/30 text-sky-100 border-sky-400"
                              : fret === 0
                                ? "bg-slate-900/90 text-slate-300 border-slate-700/80 hover:border-indigo-400/60"
                                : "bg-slate-950/60 text-slate-500 border-slate-800/70 hover:text-slate-200 hover:border-indigo-400/50"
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
