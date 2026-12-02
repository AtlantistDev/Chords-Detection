"use client";

import React from "react";
import { Crosshair, Music2, Volume2 } from "lucide-react";
import { DISPLAY_ROOT_NAMES, STANDARD_TUNING } from "@/lib/chords";
import {
  OPEN_STRING_FREQS_HZ,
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
  onSelectLockedString: (idx: number | null) => void;
  onPlayReferenceTone: (stringIndex: number, fret?: number) => void;
  isListening: boolean;
}

const STRING_BUTTONS: Array<{
  idx: number;
  stringNum: 6 | 5 | 4 | 3 | 2 | 1;
  label: string;
  hz: string;
}> = [
  { idx: 0, stringNum: 6, label: "E2", hz: "82.4 Hz" },
  { idx: 1, stringNum: 5, label: "A2", hz: "110.0 Hz" },
  { idx: 2, stringNum: 4, label: "D3", hz: "146.8 Hz" },
  { idx: 3, stringNum: 3, label: "G3", hz: "196.0 Hz" },
  { idx: 4, stringNum: 2, label: "B3", hz: "246.9 Hz" },
  { idx: 5, stringNum: 1, label: "E4", hz: "329.6 Hz" },
];

export function PerStringTuner({
  reading,
  activeStrings,
  lockedStringIndex,
  onSelectLockedString,
  onPlayReferenceTone,
  isListening,
}: PerStringTunerProps) {
  // Posisi jarum cents: -50ct -> 0%, 0ct -> 50%, +50ct -> 100%
  const needlePercent = reading.isActive
    ? Math.max(4, Math.min(96, ((reading.centsOff + 50) / 100) * 100))
    : 50;

  return (
    <div className="flex flex-col gap-6">
      {/* Bar Pilih Fokus Senar */}
      <div className="rounded-2xl border border-indigo-400/15 bg-[#111224] p-4 sm:p-5 flex flex-col gap-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Crosshair className="h-4 w-4 text-sky-400" aria-hidden="true" />
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-slate-100 font-heading">
                Target Deteksi Per Senar
              </h2>
              <p className="text-xs text-slate-400">
                Pilih Auto untuk mendeteksi senar &amp; fret otomatis, atau kunci 1 senar khusus untuk tuning presisi
              </p>
            </div>
          </div>

          {lockedStringIndex !== null && (
            <button
              type="button"
              onClick={() => onPlayReferenceTone(lockedStringIndex, 0)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 transition-colors cursor-pointer"
            >
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Bunyikan Nada Senar {6 - lockedStringIndex} (
                {OPEN_STRING_FREQS_HZ[lockedStringIndex]} Hz)
              </span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-7 gap-2">
          <button
            type="button"
            onClick={() => onSelectLockedString(null)}
            className={`rounded-xl px-3 py-2 text-left border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              lockedStringIndex === null
                ? "bg-sky-500/20 border-sky-400/70 text-sky-100"
                : "bg-[#0a0b18] border-slate-800 text-slate-300 hover:border-indigo-400/40"
            }`}
          >
            <div className="font-heading text-xs font-bold">Auto</div>
            <div className="text-[10px] text-slate-400">Semua Senar</div>
          </button>

          {STRING_BUTTONS.map((btn) => {
            const isSelected = lockedStringIndex === btn.idx;
            return (
              <button
                key={btn.stringNum}
                type="button"
                onClick={() => onSelectLockedString(btn.idx)}
                className={`rounded-xl px-3 py-2 text-left border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                  isSelected
                    ? "bg-emerald-500/20 border-emerald-400/70 text-emerald-100"
                    : "bg-[#0a0b18] border-slate-800 text-slate-300 hover:border-indigo-400/40"
                }`}
              >
                <div
                  translate="no"
                  className="notranslate font-heading text-xs font-bold flex items-center justify-between"
                >
                  <span>S{btn.stringNum}</span>
                  <span className="text-emerald-300">{btn.label}</span>
                </div>
                <div className="font-mono text-[10px] text-slate-400 mt-0.5">
                  {btn.hz}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Panel Tuner Presisi + Monitor 6 Senar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Precision Cents Gauge */}
        <div className="lg:col-span-5 rounded-2xl border border-indigo-400/15 bg-gradient-to-br from-[#141630] via-[#111224] to-[#0d0e1c] p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium uppercase tracking-wider text-sky-300">
                Pembacaan Nada &amp; Cents
              </span>
              <span
                className={`rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold border ${
                  !reading.isActive
                    ? "bg-slate-900 text-slate-400 border-slate-800"
                    : reading.inTune
                      ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/50"
                      : "bg-amber-500/15 text-amber-300 border-amber-400/45"
                }`}
              >
                {reading.isActive
                  ? reading.tuningHint === "Pas"
                    ? "Pas! (In Tune)"
                    : reading.tuningHint === "Naikkan"
                      ? "Terlalu Rendah · Kencangkan"
                      : "Terlalu Tinggi · Kendurkan"
                  : isListening
                    ? "Petik 1 Senar..."
                    : "Siap"}
              </span>
            </div>

            <div className="mt-4 flex items-baseline gap-4">
              <span
                translate="no"
                className={`notranslate font-heading text-6xl font-bold tracking-tight tabular-nums leading-none ${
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
                  <span className="font-heading text-base font-semibold text-slate-100">
                    Senar {reading.stringNumber} ({reading.openNote})
                  </span>
                  <span className="font-mono text-xs text-slate-400">
                    {reading.fret === 0
                      ? "Senar Terbuka (Open)"
                      : `Fret ${reading.fret}`}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Cents Scale Meter (-50 .. 0 .. +50) */}
          <div className="flex flex-col gap-2">
            <div className="flex justify-between font-mono text-[11px] text-slate-400 tabular-nums">
              <span>-50 ct (Flat)</span>
              <span
                className={
                  reading.isActive && reading.inTune
                    ? "text-emerald-300 font-bold"
                    : "text-slate-200 font-semibold"
                }
              >
                {reading.isActive
                  ? `${reading.centsOff >= 0 ? "+" : ""}${reading.centsOff} cents`
                  : "0 cents"}
              </span>
              <span>+50 ct (Sharp)</span>
            </div>

            <div className="relative h-8 rounded-xl bg-[#090a16] border border-slate-800 px-3 flex items-center overflow-hidden">
              {/* Zona Pas di Tengah */}
              <div className="absolute left-1/2 -translate-x-1/2 top-0 bottom-0 w-10 bg-emerald-500/10 border-x border-emerald-400/25" />
              {/* Garis Tengah 0 ct */}
              <div className="absolute left-1/2 -translate-x-1/2 top-1 bottom-1 w-0.5 bg-emerald-400/70" />

              {/* Jarum Indikator */}
              <div
                style={{ left: `${needlePercent}%` }}
                className={`absolute top-1.5 bottom-1.5 w-1.5 -translate-x-1/2 rounded-full transition-all duration-75 motion-reduce:transition-none ${
                  !reading.isActive
                    ? "bg-slate-600"
                    : reading.inTune
                      ? "bg-emerald-400 shadow-[0_0_12px_rgba(34,197,94,0.9)]"
                      : "bg-amber-400 shadow-[0_0_12px_rgba(245,158,11,0.9)]"
                }`}
              />
            </div>

            <div className="flex items-center justify-between font-mono text-xs text-slate-400 pt-1 tabular-nums">
              <span>
                Terukur:{" "}
                <strong className="text-slate-200">
                  {reading.frequencyHz ? `${reading.frequencyHz.toFixed(1)} Hz` : "— Hz"}
                </strong>
              </span>
              <span>
                Target:{" "}
                <strong className="text-slate-200">
                  {reading.targetHz ? `${reading.targetHz.toFixed(1)} Hz` : "— Hz"}
                </strong>
              </span>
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
                Peta Leher Gitar 12 Fret (Klik Fret untuk Uji Nada)
              </h3>
              <p className="text-xs text-slate-400">
                Menampilkan posisi pasti senar dan fret yang sedang berbunyi
              </p>
            </div>
          </div>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="min-w-[680px] rounded-xl border border-slate-800 bg-[#0a0b18] p-3">
            {/* Nomor Fret Header */}
            <div className="grid grid-cols-[54px_repeat(13,minmax(0,1fr))] gap-1 mb-1.5 text-center font-mono text-[10px] text-slate-500">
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
                  {fret === 0 ? "Open" : fret}
                </span>
              ))}
            </div>

            {/* Baris Senar 1 (atas) ke Senar 6 (bawah) mengikuti pandangan gitaris */}
            {[5, 4, 3, 2, 1, 0].map((strIdx) => {
              const strInfo = activeStrings[strIdx];
              const strNum = 6 - strIdx;
              return (
                <div
                  key={`neck-row-${strNum}`}
                  className="grid grid-cols-[54px_repeat(13,minmax(0,1fr))] gap-1 items-center py-1 border-t border-slate-800/60"
                >
                  <span
                    translate="no"
                    className="notranslate font-mono text-[11px] font-semibold text-slate-300 pl-1"
                  >
                    S{strNum} {STANDARD_TUNING[strIdx]}
                  </span>

                  {Array.from({ length: 13 }, (_, fret) => {
                    const midi = OPEN_STRING_MIDI[strIdx] + fret;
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

