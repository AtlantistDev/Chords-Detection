"use client";

import React from "react";
import {
  ChordDefinition,
  DISPLAY_ROOT_NAMES,
  STANDARD_TUNING,
} from "@/lib/chords";
import { StringDetectionInfo } from "@/lib/audioEngine";

interface FretboardDiagramProps {
  chord: ChordDefinition | null;
  activeStrings?: StringDetectionInfo[];
  capoFret?: number;
}

const OPEN_STRING_PITCH_CLASSES = [4, 9, 2, 7, 11, 4] as const;
const STRING_STROKE_WIDTHS = [2.6, 2.2, 1.8, 1.45, 1.15, 0.95] as const;

export function FretboardDiagram({
  chord,
  activeStrings = [],
  capoFret = 0,
}: FretboardDiagramProps) {
  const stringCount = 6;
  const visibleFrets = 5;

  const leftPad = 48;
  const rightPad = 28;
  const topPad = 48;
  const fretHeight = 42;
  const boardWidth = 280 - leftPad - rightPad; // 204
  const stringSpacing = boardWidth / (stringCount - 1); // 40.8
  const boardHeight = visibleFrets * fretHeight; // 210

  const ringingSingleStrings = !chord
    ? activeStrings.filter((s) => s.isRinging && typeof s.fret === "number")
    : [];

  let startFret = 1;
  if (chord) {
    const positiveFrets = chord.frets.filter(
      (f): f is number => typeof f === "number" && f > 0
    );
    if (positiveFrets.length > 0) {
      const maxFret = Math.max(...positiveFrets);
      const minFret = Math.min(...positiveFrets);
      if (maxFret > visibleFrets) {
        startFret = minFret;
      }
    }
  } else if (ringingSingleStrings.length > 0) {
    const positiveSingleFrets = ringingSingleStrings
      .map((s) => s.fret ?? 0)
      .filter((f) => f > 0);
    if (positiveSingleFrets.length > 0) {
      const maxFret = Math.max(...positiveSingleFrets);
      const minFret = Math.min(...positiveSingleFrets);
      if (maxFret > visibleFrets) {
        startFret = Math.max(1, minFret);
      }
    }
  }

  const showNut = startFret === 1;

  const getStringX = (stringIndex: number) =>
    leftPad + stringIndex * stringSpacing;

  const getFretLineY = (fretOffset: number) =>
    topPad + fretOffset * fretHeight;

  const getDotY = (actualFret: number) => {
    const relativeFret = actualFret - startFret + 1;
    return topPad + (relativeFret - 0.5) * fretHeight;
  };

  const soundedNoteNames = chord
    ? chord.frets.map((fret, idx) => {
        if (fret === "x") return "–";
        const pc = (OPEN_STRING_PITCH_CLASSES[idx] + capoFret + fret) % 12;
        return DISPLAY_ROOT_NAMES[pc];
      })
    : STANDARD_TUNING.map((_, idx) => {
        const st = activeStrings[idx];
        return st?.isRinging && st.detectedNote ? st.detectedNote : "·";
      });

  const hasAnyLiveString = activeStrings.some((s) => s.isRinging);

  return (
    <div className="flex flex-col items-center justify-between h-full w-full">
      <div className="w-full max-w-[285px] mx-auto">
        <svg
          viewBox="0 0 280 325"
          className="w-full h-auto select-none overflow-visible"
          role="img"
          aria-label={
            chord
              ? `Diagram fretboard kunci gitar ${chord.fullName}${
                  capoFret > 0 ? ` dengan Capo di fret ${capoFret}` : ""
                }`
              : hasAnyLiveString
                ? "Diagram fretboard menampilkan senar aktif yang sedang dipetik"
                : "Diagram fretboard gitar kosong menunggu kunci"
          }
        >
          <defs>
            <linearGradient id="rosewoodBoard" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#4A3022" />
              <stop offset="50%" stopColor="#3B251A" />
              <stop offset="100%" stopColor="#2D1B12" />
            </linearGradient>
            <linearGradient id="boneNut" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#E7E0D3" />
              <stop offset="50%" stopColor="#FAF7F2" />
              <stop offset="100%" stopColor="#DFD6C5" />
            </linearGradient>
            <linearGradient id="brassCapo" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#92400E" />
              <stop offset="50%" stopColor="#D97706" />
              <stop offset="100%" stopColor="#92400E" />
            </linearGradient>
          </defs>

          {/* Papan Fret Rosewood */}
          <rect
            x={leftPad - 8}
            y={topPad}
            width={boardWidth + 16}
            height={boardHeight}
            rx={6}
            fill="url(#rosewoodBoard)"
            stroke="#784B2A"
            strokeWidth={1.2}
          />

          {/* Inlay Mutiara Fretboard */}
          {Array.from({ length: visibleFrets }, (_, i) => {
            const actualFret = startFret + i + capoFret;
            if (![3, 5, 7, 9, 12, 15].includes(actualFret)) return null;
            const cy = topPad + (i + 0.5) * fretHeight;
            const cx = leftPad + boardWidth / 2;
            return (
              <circle
                key={`inlay-${actualFret}-${i}`}
                cx={cx}
                cy={cy}
                r={5.5}
                fill="rgba(250, 248, 245, 0.16)"
              />
            );
          })}

          {/* Penanda posisi fret atau Capo */}
          {capoFret > 0 && showNut ? (
            <text
              x={leftPad - 14}
              y={topPad + 4}
              textAnchor="end"
              className="notranslate fill-[#92400E] font-mono text-[10.5px] font-bold"
            >
              C{capoFret}
            </text>
          ) : !showNut ? (
            <text
              x={leftPad - 16}
              y={topPad + fretHeight * 0.5 + 4}
              textAnchor="end"
              className="notranslate fill-[#784B2A] font-mono text-[12px] font-bold"
            >
              {startFret + capoFret}fr
            </text>
          ) : null}

          {/* Garis fret horizontal / Nut / Capo Clamp */}
          {Array.from({ length: visibleFrets + 1 }, (_, i) => {
            const y = getFretLineY(i);
            const isTopNut = i === 0 && showNut;
            if (isTopNut) {
              if (capoFret > 0) {
                return (
                  <rect
                    key={`capo-nut-${i}`}
                    x={leftPad - 9}
                    y={y - 5}
                    width={boardWidth + 18}
                    height={10}
                    rx={5}
                    fill="url(#brassCapo)"
                    stroke="#451A03"
                    strokeWidth={1}
                  />
                );
              }
              return (
                <rect
                  key={`fret-${i}`}
                  x={leftPad - 3}
                  y={y - 3}
                  width={boardWidth + 6}
                  height={6}
                  rx={2}
                  fill="url(#boneNut)"
                  stroke="#A89F91"
                  strokeWidth={0.6}
                />
              );
            }
            return (
              <line
                key={`fret-${i}`}
                x1={leftPad - 2}
                y1={y}
                x2={leftPad + boardWidth + 2}
                y2={y}
                stroke={
                  i === 0
                    ? "rgba(250, 248, 245, 0.55)"
                    : "rgba(231, 224, 211, 0.34)"
                }
                strokeWidth={i === 0 ? 2 : 1.4}
              />
            );
          })}

          {/* 6 Senar Vertikal */}
          {Array.from({ length: stringCount }, (_, idx) => {
            const x = getStringX(idx);
            const isMuted = chord ? chord.frets[idx] === "x" : false;
            const isWound = idx < 3;
            const liveStr = activeStrings[idx];
            const isRinging = Boolean(liveStr?.isRinging);
            const isMutedHit = liveStr?.status === "muted-hit";
            const isRootStr =
              chord !== null &&
              liveStr?.pitchClass !== null &&
              liveStr?.pitchClass === (chord.root + capoFret) % 12;

            return (
              <g key={`string-${idx}`}>
                {isRinging && (
                  <line
                    x1={x}
                    y1={topPad}
                    x2={x}
                    y2={topPad + boardHeight}
                    stroke={
                      isMutedHit
                        ? "rgba(220, 38, 38, 0.55)"
                        : isRootStr
                          ? "rgba(217, 119, 6, 0.55)"
                          : "rgba(52, 211, 153, 0.5)"
                    }
                    strokeWidth={STRING_STROKE_WIDTHS[idx] + 5}
                    strokeLinecap="round"
                  />
                )}

                <line
                  x1={x}
                  y1={topPad}
                  x2={x}
                  y2={topPad + boardHeight}
                  stroke={
                    isMutedHit
                      ? "#F87171"
                      : isRinging
                        ? isRootStr
                          ? "#FBBF24"
                          : "#6EE7B7"
                        : isMuted
                          ? "rgba(168, 162, 158, 0.35)"
                          : isWound
                            ? "#D6B180"
                            : "#E7E5E4"
                  }
                  strokeWidth={
                    isRinging
                      ? STRING_STROKE_WIDTHS[idx] + 0.6
                      : STRING_STROKE_WIDTHS[idx]
                  }
                />
              </g>
            );
          })}

          {/* Penanda senar terbuka (O) dan senar mute (X) di atas nut */}
          {chord &&
            chord.frets.map((fret, idx) => {
              const x = getStringX(idx);
              const markerY = topPad - 18;
              const liveStr = activeStrings[idx];
              const isRinging = Boolean(liveStr?.isRinging);

              if (fret === "x") {
                const hit = liveStr?.status === "muted-hit";
                return (
                  <g key={`top-${idx}`} aria-label={`Senar ${6 - idx} mute`}>
                    {hit && (
                      <circle
                        cx={x}
                        cy={markerY}
                        r={9}
                        fill="rgba(185, 28, 28, 0.2)"
                      />
                    )}
                    <line
                      x1={x - 5}
                      y1={markerY - 5}
                      x2={x + 5}
                      y2={markerY + 5}
                      stroke={hit ? "#B91C1C" : "#DC2626"}
                      strokeWidth={hit ? 2.8 : 2.1}
                      strokeLinecap="round"
                    />
                    <line
                      x1={x + 5}
                      y1={markerY - 5}
                      x2={x - 5}
                      y2={markerY + 5}
                      stroke={hit ? "#B91C1C" : "#DC2626"}
                      strokeWidth={hit ? 2.8 : 2.1}
                      strokeLinecap="round"
                    />
                  </g>
                );
              }

              if (fret === 0) {
                const isRoot = OPEN_STRING_PITCH_CLASSES[idx] === chord.root;
                return (
                  <circle
                    key={`top-${idx}`}
                    cx={x}
                    cy={markerY}
                    r={isRinging ? 7 : 6}
                    fill={
                      isRoot
                        ? isRinging
                          ? "rgba(180, 83, 9, 0.32)"
                          : "rgba(180, 83, 9, 0.14)"
                        : isRinging
                          ? "rgba(47, 111, 78, 0.3)"
                          : "rgba(47, 111, 78, 0.1)"
                    }
                    stroke={isRoot ? "#B45309" : "#2F6F4E"}
                    strokeWidth={isRinging ? 2.6 : 2.1}
                  />
                );
              }

              return null;
            })}

          {/* Titik petik senar tunggal */}
          {!chord &&
            activeStrings.map((liveStr, idx) => {
              if (!liveStr.isRinging || liveStr.fret === null) return null;
              const x = getStringX(idx);

              if (liveStr.fret === 0) {
                const markerY = topPad - 18;
                return (
                  <circle
                    key={`single-open-${idx}`}
                    cx={x}
                    cy={markerY}
                    r={7}
                    fill="rgba(47, 111, 78, 0.25)"
                    stroke="#2F6F4E"
                    strokeWidth={2.5}
                  />
                );
              }

              if (
                liveStr.fret >= startFret &&
                liveStr.fret < startFret + visibleFrets
              ) {
                const cy = getDotY(liveStr.fret);
                return (
                  <g key={`single-dot-${idx}`}>
                    <circle
                      cx={x}
                      cy={cy}
                      r={14}
                      fill="rgba(250, 248, 245, 0.28)"
                    />
                    <circle
                      cx={x}
                      cy={cy}
                      r={11}
                      fill="#FAF8F5"
                      stroke="#5C3A21"
                      strokeWidth={1.6}
                    />
                    <text
                      x={x}
                      y={cy + 3.5}
                      textAnchor="middle"
                      className="notranslate fill-[#3B251A] font-mono text-[9.5px] font-bold"
                    >
                      {liveStr.detectedNote}
                    </text>
                  </g>
                );
              }

              return null;
            })}

          {/* Bar Barre */}
          {chord?.barre &&
            chord.barre.fret >= startFret &&
            chord.barre.fret < startFret + visibleFrets && (
              <rect
                x={getStringX(chord.barre.fromString) - 11}
                y={getDotY(chord.barre.fret) - 11}
                width={
                  getStringX(chord.barre.toString) -
                  getStringX(chord.barre.fromString) +
                  22
                }
                height={22}
                rx={11}
                fill="rgba(250, 248, 245, 0.28)"
                stroke="#FAF8F5"
                strokeWidth={1.6}
              />
            )}

          {/* Titik jari di fret */}
          {chord &&
            chord.frets.map((fret, idx) => {
              if (typeof fret !== "number" || fret <= 0) return null;
              if (fret < startFret || fret >= startFret + visibleFrets) {
                return null;
              }

              const cx = getStringX(idx);
              const cy = getDotY(fret);
              const pc = (OPEN_STRING_PITCH_CLASSES[idx] + fret) % 12;
              const isRoot = pc === chord.root;
              const finger = chord.fingers[idx];
              const isRinging = Boolean(activeStrings[idx]?.isRinging);

              return (
                <g key={`dot-${idx}`}>
                  {(isRoot || isRinging) && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isRinging ? 15 : 13.5}
                      fill={
                        isRoot
                          ? "rgba(245, 158, 11, 0.32)"
                          : "rgba(250, 248, 245, 0.25)"
                      }
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={11}
                    fill={isRoot ? "#D97706" : "#FAF8F5"}
                    stroke={isRinging ? "#4ADE80" : "#2D1B12"}
                    strokeWidth={isRinging ? 2 : 1.4}
                  />
                  {finger > 0 && (
                    <text
                      x={cx}
                      y={cy + 4}
                      textAnchor="middle"
                      className={`notranslate font-mono text-[11px] font-bold ${
                        isRoot ? "fill-white" : "fill-[#2D1B12]"
                      }`}
                    >
                      {finger}
                    </text>
                  )}
                </g>
              );
            })}

          {/* Label senar & nada aktual */}
          {STANDARD_TUNING.map((stringName, idx) => {
            const x = getStringX(idx);
            const fretVal = chord?.frets[idx];
            const isMuted = fretVal === "x";
            const liveStr = activeStrings[idx];
            const isRinging = Boolean(liveStr?.isRinging);
            const isRoot =
              chord &&
              typeof fretVal === "number" &&
              (OPEN_STRING_PITCH_CLASSES[idx] + fretVal) % 12 === chord.root;

            const openDisplay =
              capoFret === 0
                ? stringName
                : DISPLAY_ROOT_NAMES[
                    (OPEN_STRING_PITCH_CLASSES[idx] + capoFret) % 12
                  ];

            return (
              <g key={`label-${idx}`}>
                <text
                  x={x}
                  y={topPad + boardHeight + 22}
                  textAnchor="middle"
                  className={
                    isRinging
                      ? "notranslate fill-[#2F6F4E] font-mono text-[11px] font-bold"
                      : isMuted
                        ? "notranslate fill-stone-400 font-mono text-[11px]"
                        : "notranslate fill-stone-600 font-mono text-[11px] font-medium"
                  }
                >
                  {openDisplay}
                </text>
                <text
                  x={x}
                  y={topPad + boardHeight + 40}
                  textAnchor="middle"
                  className={
                    !chord && !isRinging
                      ? "notranslate fill-stone-400 font-mono text-[11px]"
                      : !chord && isRinging
                        ? "notranslate fill-[#5C3A21] font-mono text-[11px] font-bold"
                        : isMuted
                          ? liveStr?.status === "muted-hit"
                            ? "notranslate fill-[#B91C1C] font-mono text-[11px] font-bold"
                            : "notranslate fill-stone-400 font-mono text-[11px]"
                          : isRoot
                            ? "notranslate fill-[#B45309] font-mono text-[12px] font-bold"
                            : "notranslate fill-[#2F6F4E] font-mono text-[11px] font-semibold"
                  }
                >
                  {soundedNoteNames[idx]}
                </text>
                <circle
                  cx={x}
                  cy={topPad + boardHeight + 51}
                  r={2.8}
                  fill={
                    liveStr?.status === "muted-hit"
                      ? "#B91C1C"
                      : isRinging
                        ? "#2F6F4E"
                        : "#D6D3D1"
                  }
                />
              </g>
            );
          })}

          {!chord && !hasAnyLiveString && (
            <g>
              <rect
                x={leftPad + 10}
                y={topPad + boardHeight / 2 - 22}
                width={boardWidth - 20}
                height={44}
                rx={10}
                fill="rgba(250, 248, 245, 0.94)"
                stroke="#D6CFC2"
              />
              <text
                x={leftPad + boardWidth / 2}
                y={topPad + boardHeight / 2 + 4}
                textAnchor="middle"
                className="fill-stone-700 font-sans text-[11.5px] font-medium"
              >
                Petik senar atau kunci gitar
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Legenda ringkas */}
      <div className="mt-2 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-stone-600">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-[#D97706]" />
          Root
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full border border-stone-400 bg-[#FAF8F5]" />
          Posisi Jari
        </span>
        {capoFret > 0 && (
          <span className="inline-flex items-center gap-1.5 text-[#92400E] font-mono font-semibold">
            Capo Fr {capoFret}
          </span>
        )}
        <span className="inline-flex items-center gap-1.5 font-mono">
          <span className="text-[#B91C1C] font-semibold">X</span> Mute
        </span>
        <span className="inline-flex items-center gap-1.5 font-mono">
          <span className="text-[#2F6F4E] font-semibold">O</span> Open
        </span>
      </div>
    </div>
  );
}
