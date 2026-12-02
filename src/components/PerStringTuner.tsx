"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  Crosshair,
  Hand,
  Music2,
  RotateCcw,
  Sparkles,
  Volume2,
} from "lucide-react";
import { DISPLAY_ROOT_NAMES, STANDARD_TUNING } from "@/lib/chords";
import {
  OPEN_STRING_MIDI,
  PerStringTunerReading,
  StringDetectionInfo,
  midiToNoteLabel,
} from "@/lib/audioEngine";
import { StringMonitor } from "@/components/StringMonitor";

type HeadstockLayout = "3+3" | "6-in-line";

interface PerStringTunerProps {
  reading: PerStringTunerReading;
  activeStrings: StringDetectionInfo[];
  lockedStringIndex: number | null;
  capoFret: number;
  onSelectLockedString: (idx: number | null) => void;
  onPlayReferenceTone: (stringIndex: number, fret?: number) => void;
  isListening: boolean;
}

interface PegMeta {
  idx: number;
  stringNum: 6 | 5 | 4 | 3 | 2 | 1;
  noteLabel: string;
  hz: string;
}

function GuitarHeadstockInteractive({
  layout,
  pegs,
  lockedStringIndex,
  activeStringIndex,
  tunedStrings,
  isInTune,
  onSelectPeg,
}: {
  layout: HeadstockLayout;
  pegs: PegMeta[];
  lockedStringIndex: number | null;
  activeStringIndex: number | null;
  tunedStrings: Set<number>;
  isInTune: boolean;
  onSelectPeg: (idx: number) => void;
}) {
  if (layout === "3+3") {
    // 3 kiri: S6 (E2 bawah), S5 (A2 tengah), S4 (D3 atas)
    // 3 kanan: S3 (G3 atas), S2 (B3 tengah), S1 (E4 bawah)
    const pegCoords: Array<{
      idx: number;
      postX: number;
      postY: number;
      nutX: number;
      knobX: number;
      labelX: number;
      side: "left" | "right";
    }> = [
      { idx: 0, postX: 112, postY: 162, nutX: 132, knobX: 54, labelX: 46, side: "left" },
      { idx: 1, postX: 112, postY: 108, nutX: 141, knobX: 54, labelX: 46, side: "left" },
      { idx: 2, postX: 114, postY: 54, nutX: 150, knobX: 54, labelX: 46, side: "left" },
      { idx: 3, postX: 206, postY: 54, nutX: 170, knobX: 266, labelX: 274, side: "right" },
      { idx: 4, postX: 208, postY: 108, nutX: 179, knobX: 266, labelX: 274, side: "right" },
      { idx: 5, postX: 208, postY: 162, nutX: 188, knobX: 266, labelX: 274, side: "right" },
    ];

    return (
      <svg
        viewBox="0 0 320 262"
        className="w-full max-w-[320px] h-auto mx-auto select-none"
        role="img"
        aria-label="Headstock gitar 3 tambah 3 interaktif"
      >
        <defs>
          <linearGradient id="hs33-wood" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#653E24" />
            <stop offset="55%" stopColor="#4A2B18" />
            <stop offset="100%" stopColor="#2F1A0E" />
          </linearGradient>
        </defs>

        {/* Leher masuk ke nut */}
        <path
          d="M 124 260 L 124 218 L 196 218 L 196 260 Z"
          fill="#3B2213"
        />
        {/* Badan headstock klasik 3+3 */}
        <path
          d="M 124 220 C 110 206, 94 188, 92 162 L 94 40 C 96 24, 114 16, 160 18 C 206 16, 224 24, 226 40 L 228 162 C 226 188, 210 206, 196 220 Z"
          fill="url(#hs33-wood)"
          stroke="#2A170C"
          strokeWidth="2.5"
        />
        {/* Tulang Nut */}
        <rect
          x="122"
          y="214"
          width="76"
          height="9"
          rx="2.5"
          fill="#FAF7F2"
          stroke="#D6D3D1"
          strokeWidth="1"
        />

        {/* 6 Senar meruncing dari nut ke tuning post */}
        {pegCoords.map((p) => {
          const isLocked = lockedStringIndex === p.idx;
          const isAct = activeStringIndex === p.idx;
          const strokeCol =
            isAct && isInTune
              ? "#34D399"
              : isLocked || isAct
                ? "#FBBF24"
                : "#E7E2D8";
          return (
            <g key={`str33-${p.idx}`}>
              <line
                x1={p.nutX}
                y1="260"
                x2={p.nutX}
                y2="220"
                stroke={strokeCol}
                strokeWidth={Math.max(1.1, 2.7 - p.idx * 0.3)}
                strokeOpacity={isLocked || isAct ? 1 : 0.72}
              />
              <line
                x1={p.nutX}
                y1="215"
                x2={p.postX}
                y2={p.postY}
                stroke={strokeCol}
                strokeWidth={Math.max(1.1, 2.7 - p.idx * 0.3)}
                strokeOpacity={isLocked || isAct ? 1 : 0.78}
              />
            </g>
          );
        })}

        {/* 6 Tuning Peg & Knob Interaktif */}
        {pegCoords.map((p) => {
          const peg = pegs[p.idx];
          const isLocked = lockedStringIndex === p.idx;
          const isAct = activeStringIndex === p.idx;
          const isTuned = tunedStrings.has(p.idx);

          const fillBadge =
            isAct && isInTune
              ? "#2F6F4E"
              : isLocked
                ? "#5C3A21"
                : isAct
                  ? "#B45309"
                  : isTuned
                    ? "#EEF6F1"
                    : "#FAF8F5";
          const strokeBadge =
            isAct && isInTune
              ? "#1F5137"
              : isLocked
                ? "#D97706"
                : isAct
                  ? "#F59E0B"
                  : isTuned
                    ? "#2F6F4E"
                    : "#D6D3D1";
          const textFill =
            isLocked || isAct
              ? "#FFFFFF"
              : isTuned
                ? "#1F5137"
                : "#1C1917";

          return (
            <g
              key={`peg33-${p.idx}`}
              onClick={() => onSelectPeg(p.idx)}
              className="cursor-pointer group"
              role="button"
              tabIndex={0}
              aria-label={`Pilih Senar ${peg.stringNum} nada ${peg.noteLabel}`}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectPeg(p.idx);
                }
              }}
            >
              {/* Shaft mekanik peg */}
              <line
                x1={p.side === "left" ? p.knobX + 18 : p.knobX - 18}
                y1={p.postY}
                x2={p.postX}
                y2={p.postY}
                stroke="#D6D3D1"
                strokeWidth="4.5"
                strokeLinecap="round"
              />
              {/* Post di kayu */}
              <circle
                cx={p.postX}
                cy={p.postY}
                r="7"
                fill="#E7E5E4"
                stroke="#78716C"
                strokeWidth="1.5"
              />
              <circle
                cx={p.postX}
                cy={p.postY}
                r="2.8"
                fill={isLocked || isAct ? "#D97706" : "#57534E"}
              />

              {/* Tombol/Badge Peg Interaktif */}
              <circle
                cx={p.labelX}
                cy={p.postY}
                r="21"
                fill={fillBadge}
                stroke={strokeBadge}
                strokeWidth={isLocked || isAct ? 2.5 : 1.6}
              />
              <text
                x={p.labelX}
                y={p.postY - 2}
                textAnchor="middle"
                fontSize="12"
                fontWeight="800"
                fill={textFill}
                fontFamily="var(--font-heading), sans-serif"
              >
                {peg.noteLabel}
              </text>
              <text
                x={p.labelX}
                y={p.postY + 11}
                textAnchor="middle"
                fontSize="8.5"
                fontWeight="600"
                fill={isLocked || isAct ? "#FDE68A" : "#78716C"}
                fontFamily="var(--font-mono), monospace"
              >
                {isTuned ? "✓ OK" : `S${peg.stringNum}`}
              </text>
            </g>
          );
        })}
      </svg>
    );
  }

  // Layout 6-in-Line (Fender Stratocaster / Elektrik style)
  // Semua 6 peg di sisi kiri dari bawah (S6 E2 dekat nut) ke atas (S1 E4 di ujung)
  const pegs6 = [0, 1, 2, 3, 4, 5].map((idx) => ({
    idx,
    postX: 152 + idx * 9.5,
    postY: 192 - idx * 30,
    nutX: 150 + idx * 11,
    knobX: 66,
  }));

  return (
    <svg
      viewBox="0 0 320 262"
      className="w-full max-w-[320px] h-auto mx-auto select-none"
      role="img"
      aria-label="Headstock gitar 6 in line interaktif"
    >
      <defs>
        <linearGradient id="hs6l-maple" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#D6A96E" />
          <stop offset="60%" stopColor="#B8864B" />
          <stop offset="100%" stopColor="#8B5E2E" />
        </linearGradient>
      </defs>

      {/* Leher masuk ke nut */}
      <path d="M 140 260 L 140 218 L 216 218 L 216 260 Z" fill="#A1723E" />

      {/* Kontur Headstock 6-in-Line */}
      <path
        d="M 140 220 C 132 204, 128 182, 134 152 L 178 30 C 185 12, 214 10, 224 26 C 232 40, 216 64, 214 96 C 212 138, 224 188, 216 220 Z"
        fill="url(#hs6l-maple)"
        stroke="#6B4423"
        strokeWidth="2.5"
      />

      {/* Tulang Nut */}
      <rect
        x="139"
        y="214"
        width="78"
        height="9"
        rx="2.5"
        fill="#FAF7F2"
        stroke="#D6D3D1"
        strokeWidth="1"
      />

      {/* 6 Senar sejajar lurus ke peg */}
      {pegs6.map((p) => {
        const isLocked = lockedStringIndex === p.idx;
        const isAct = activeStringIndex === p.idx;
        const strokeCol =
          isAct && isInTune
            ? "#16A34A"
            : isLocked || isAct
              ? "#B45309"
              : "#44403C";
        return (
          <g key={`str6-${p.idx}`}>
            <line
              x1={p.nutX}
              y1="260"
              x2={p.nutX}
              y2="220"
              stroke={strokeCol}
              strokeWidth={Math.max(1.1, 2.7 - p.idx * 0.3)}
            />
            <line
              x1={p.nutX}
              y1="215"
              x2={p.postX}
              y2={p.postY}
              stroke={strokeCol}
              strokeWidth={Math.max(1.1, 2.7 - p.idx * 0.3)}
            />
          </g>
        );
      })}

      {/* 6 Tuning Peg sebaris di sisi kiri */}
      {pegs6.map((p) => {
        const peg = pegs[p.idx];
        const isLocked = lockedStringIndex === p.idx;
        const isAct = activeStringIndex === p.idx;
        const isTuned = tunedStrings.has(p.idx);

        const fillBadge =
          isAct && isInTune
            ? "#2F6F4E"
            : isLocked
              ? "#5C3A21"
              : isAct
                ? "#B45309"
                : isTuned
                  ? "#EEF6F1"
                  : "#FAF8F5";
        const strokeBadge =
          isAct && isInTune
            ? "#1F5137"
            : isLocked
              ? "#D97706"
              : isAct
                ? "#F59E0B"
                : isTuned
                  ? "#2F6F4E"
                  : "#D6D3D1";
        const textFill =
          isLocked || isAct ? "#FFFFFF" : isTuned ? "#1F5137" : "#1C1917";

        return (
          <g
            key={`peg6-${p.idx}`}
            onClick={() => onSelectPeg(p.idx)}
            className="cursor-pointer"
            role="button"
            tabIndex={0}
            aria-label={`Pilih Senar ${peg.stringNum} nada ${peg.noteLabel}`}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onSelectPeg(p.idx);
              }
            }}
          >
            <line
              x1={p.knobX + 18}
              y1={p.postY}
              x2={p.postX}
              y2={p.postY}
              stroke="#E7E5E4"
              strokeWidth="4"
              strokeLinecap="round"
            />
            <circle
              cx={p.postX}
              cy={p.postY}
              r="6"
              fill="#F5F5F4"
              stroke="#57534E"
              strokeWidth="1.4"
            />
            <circle
              cx={p.postX}
              cy={p.postY}
              r="2.4"
              fill={isLocked || isAct ? "#D97706" : "#44403C"}
            />

            {/* Badge Tombol Peg */}
            <rect
              x={p.knobX - 38}
              y={p.postY - 12}
              width="66"
              height="24"
              rx="12"
              fill={fillBadge}
              stroke={strokeBadge}
              strokeWidth={isLocked || isAct ? 2.2 : 1.5}
            />
            <text
              x={p.knobX - 12}
              y={p.postY + 4}
              textAnchor="middle"
              fontSize="11"
              fontWeight="800"
              fill={textFill}
              fontFamily="var(--font-heading), sans-serif"
            >
              {peg.noteLabel}
            </text>
            <text
              x={p.knobX + 14}
              y={p.postY + 3.5}
              textAnchor="middle"
              fontSize="8.5"
              fontWeight="700"
              fill={isLocked || isAct ? "#FDE68A" : isTuned ? "#2F6F4E" : "#78716C"}
              fontFamily="var(--font-mono), monospace"
            >
              {isTuned ? "✓" : `S${peg.stringNum}`}
            </text>
          </g>
        );
      })}
    </svg>
  );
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
  const [headstockLayout, setHeadstockLayout] =
    useState<HeadstockLayout>("3+3");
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

  const isManualMode = lockedStringIndex !== null;
  const needleAngleDeg = reading.isActive
    ? Math.max(-68, Math.min(68, (reading.centsOff / 50) * 68))
    : 0;

  const pegStrings: PegMeta[] = [0, 1, 2, 3, 4, 5].map((idx) => {
    const midi = OPEN_STRING_MIDI[idx] + capoFret;
    const freq = 440 * Math.pow(2, (midi - 69) / 12);
    return {
      idx,
      stringNum: (6 - idx) as 6 | 5 | 4 | 3 | 2 | 1,
      noteLabel: midiToNoteLabel(midi),
      hz: freq.toFixed(1),
    };
  });

  const handleToggleAutoManual = (mode: "auto" | "manual") => {
    if (mode === "auto") {
      onSelectLockedString(null);
    } else if (lockedStringIndex === null) {
      onSelectLockedString(0); // Default pilih Senar 6 E2 saat masuk mode Manual
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Header Kontrol Tuner: Auto/Manual + 3+3 / 6-in-Line */}
      <div className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 flex flex-col gap-4 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F7F3EC] border border-[#E5DAC8] text-[#5C3A21]">
              <Crosshair className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-semibold text-stone-900 font-heading">
                Tuner Gitar Presisi (Ala GuitarTuna)
                {capoFret > 0 ? ` · Capo Fret ${capoFret}` : ""}
              </h2>
              <p className="text-xs text-stone-500">
                Pilih mode <strong>Auto</strong> atau <strong>Manual</strong>{" "}
                serta bentuk headstock <strong>3+3</strong> atau{" "}
                <strong>6-in-Line</strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Switch AUTO vs MANUAL */}
            <div
              role="group"
              aria-label="Mode stem otomatis atau manual"
              className="inline-flex rounded-xl bg-[#F2EFE9] p-1 border border-stone-200"
            >
              <button
                type="button"
                onClick={() => handleToggleAutoManual("auto")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  !isManualMode
                    ? "bg-[#5C3A21] text-white shadow-xs"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Auto</span>
              </button>
              <button
                type="button"
                onClick={() => handleToggleAutoManual("manual")}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  isManualMode
                    ? "bg-[#2F6F4E] text-white shadow-xs"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                <Hand className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Manual</span>
              </button>
            </div>

            {/* Switch 3+3 vs 6-in-Line */}
            <div
              role="group"
              aria-label="Bentuk headstock gitar"
              className="inline-flex rounded-xl bg-[#F2EFE9] p-1 border border-stone-200"
            >
              <button
                type="button"
                onClick={() => setHeadstockLayout("3+3")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  headstockLayout === "3+3"
                    ? "bg-white text-[#5C3A21] border border-stone-200 shadow-xs"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                3+3 Akustik
              </button>
              <button
                type="button"
                onClick={() => setHeadstockLayout("6-in-line")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  headstockLayout === "6-in-line"
                    ? "bg-white text-[#5C3A21] border border-stone-200 shadow-xs"
                    : "text-stone-600 hover:text-stone-900"
                }`}
              >
                6-in-Line Elektrik
              </button>
            </div>
          </div>
        </div>

        {/* Bar Pil Senar Cepat + Nada Referensi + Reset */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-stone-200/80">
          <div className="flex flex-wrap items-center gap-1.5">
            {pegStrings.map((peg) => {
              const isSelected = lockedStringIndex === peg.idx;
              const isAct = reading.isActive && reading.stringIndex === peg.idx;
              const isTuned = tunedStrings.has(peg.idx);

              return (
                <button
                  key={`pill-${peg.stringNum}`}
                  type="button"
                  onClick={() => onSelectLockedString(peg.idx)}
                  className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-mono text-xs font-semibold border transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-[#2F6F4E] border-[#2F6F4E] text-white"
                      : isAct
                        ? "bg-amber-50 border-amber-300 text-[#B45309]"
                        : "bg-[#FAF8F5] border-stone-200 text-stone-700 hover:border-[#92582F]"
                  }`}
                >
                  <span>S{peg.stringNum}</span>
                  <span className="notranslate font-bold">{peg.noteLabel}</span>
                  {isTuned && <Check className="h-3 w-3" aria-hidden="true" />}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {lockedStringIndex !== null && (
              <button
                type="button"
                onClick={() => onPlayReferenceTone(lockedStringIndex, 0)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[#D8CBB8] bg-[#F7F3EC] px-3 py-1.5 text-xs font-semibold text-[#5C3A21] hover:bg-[#EFE7DA] transition-colors cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>
                  Nada S{6 - lockedStringIndex} ({pegStrings[lockedStringIndex].hz} Hz)
                </span>
              </button>
            )}
            {tunedStrings.size > 0 && (
              <button
                type="button"
                onClick={() => setTunedStrings(new Set())}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-1.5 text-[11px] text-stone-600 hover:text-stone-900 cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Tengah: GuitarTuna Headstock + Arc Meter (Kiri) | Detektor 6 Senar (Kanan) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-6 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 flex flex-col justify-between gap-4 shadow-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#784B2A]">
              {isManualMode && lockedStringIndex !== null
                ? `Mode Manual · Senar ${6 - lockedStringIndex} (${pegStrings[lockedStringIndex].noteLabel})`
                : "Mode Auto · Semua Senar"}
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
                  ? isManualMode
                    ? "Petik Senar Terpilih..."
                    : "Petik 1 Senar..."
                  : "Siap"}
            </span>
          </div>

          {/* Dial Jarum Presisi */}
          <div className="w-full max-w-[290px] mx-auto">
            <svg
              viewBox="0 0 260 150"
              className="w-full h-auto select-none overflow-visible"
              role="img"
              aria-label="Jarum presisi tuner dalam satuan cents"
            >
              <path
                d="M 28 128 A 102 102 0 0 1 232 128"
                fill="none"
                stroke="#E7E2D8"
                strokeWidth="12"
                strokeLinecap="round"
              />
              <path
                d="M 116 27 A 102 102 0 0 1 144 27"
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
                const y1 = 128 + 84 * Math.sin(rad);
                const x2 = 130 + 96 * Math.cos(rad);
                const y2 = 128 + 96 * Math.sin(rad);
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
                transform={`rotate(${needleAngleDeg} 130 128)`}
                className="transition-transform duration-100 ease-out motion-reduce:transition-none"
              >
                <line
                  x1="130"
                  y1="128"
                  x2="130"
                  y2="34"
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
                  cy="34"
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
                cy="128"
                r="8"
                fill="#FAF8F5"
                stroke={
                  reading.isActive && reading.inTune ? "#2F6F4E" : "#5C3A21"
                }
                strokeWidth="3"
              />

              <text
                x="18"
                y="144"
                className="fill-stone-500 font-mono text-[10px]"
              >
                -50ct
              </text>
              <text
                x="212"
                y="144"
                className="fill-stone-500 font-mono text-[10px]"
              >
                +50ct
              </text>
            </svg>
          </div>

          {/* Readout Angka Pitch */}
          <div className="flex items-end justify-between gap-3 py-2.5 border-y border-stone-200">
            <div className="flex items-baseline gap-3">
              <span
                translate="no"
                className={`notranslate font-heading text-4xl font-bold tracking-tight tabular-nums leading-none ${
                  !reading.isActive
                    ? "text-stone-300"
                    : reading.inTune
                      ? "text-[#2F6F4E]"
                      : "text-[#5C3A21]"
                }`}
              >
                {reading.detectedNote ??
                  (lockedStringIndex !== null
                    ? pegStrings[lockedStringIndex].noteLabel
                    : "—")}
              </span>
              {reading.isActive && reading.stringNumber && (
                <div className="flex flex-col">
                  <span className="font-heading text-xs font-semibold text-stone-900">
                    Senar {reading.stringNumber}
                  </span>
                  <span className="font-mono text-[10px] text-stone-500">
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
                {reading.targetHz
                  ? `${reading.targetHz.toFixed(1)} Hz`
                  : lockedStringIndex !== null
                    ? `${pegStrings[lockedStringIndex].hz} Hz`
                    : "— Hz"}
              </div>
            </div>
          </div>

          {/* Headstock Interaktif 3+3 / 6-in-Line */}
          <div className="rounded-xl bg-[#FAF8F5] border border-stone-200 p-3">
            <div className="flex items-center justify-between text-[11px] text-stone-500 mb-1">
              <span>
                Klik tuning peg pada headstock untuk mode <strong>Manual</strong>
              </span>
              <span className="font-mono font-semibold text-[#5C3A21]">
                {headstockLayout}
              </span>
            </div>
            <GuitarHeadstockInteractive
              layout={headstockLayout}
              pegs={pegStrings}
              lockedStringIndex={lockedStringIndex}
              activeStringIndex={reading.isActive ? reading.stringIndex : null}
              tunedStrings={tunedStrings}
              isInTune={reading.inTune}
              onSelectPeg={(idx) => onSelectLockedString(idx)}
            />
          </div>
        </div>

        {/* Kolom Kanan: Detektor 6 Senar Real-Time */}
        <div className="lg:col-span-6 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-xs flex flex-col justify-between">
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
              Klik fret mana saja untuk membunyikan nada referensi per senar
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
