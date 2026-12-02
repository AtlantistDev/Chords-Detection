"use client";

import React from "react";
import {
  ChordDefinition,
  DISPLAY_ROOT_NAMES,
  STANDARD_TUNING,
} from "@/lib/chords";

interface FretboardDiagramProps {
  chord: ChordDefinition | null;
}

// Pitch class (0..11) untuk senar terbuka standar: E2(4), A2(9), D3(2), G3(7), B3(11), E4(4)
const OPEN_STRING_PITCH_CLASSES = [4, 9, 2, 7, 11, 4] as const;

const STRING_STROKE_WIDTHS = [2.6, 2.2, 1.8, 1.45, 1.15, 0.95] as const;

export function FretboardDiagram({ chord }: FretboardDiagramProps) {
  const stringCount = 6;
  const visibleFrets = 5;

  // Layout geometry dalam koordinat SVG viewBox (280 x 320)
  const leftPad = 48;
  const rightPad = 28;
  const topPad = 48;
  const fretHeight = 42;
  const boardWidth = 280 - leftPad - rightPad; // 204
  const stringSpacing = boardWidth / (stringCount - 1); // 40.8
  const boardHeight = visibleFrets * fretHeight; // 210

  // Tentukan posisi fret awal dinamis untuk chord barre di posisi tinggi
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
        const pc = (OPEN_STRING_PITCH_CLASSES[idx] + fret) % 12;
        return DISPLAY_ROOT_NAMES[pc];
      })
    : ["E", "A", "D", "G", "B", "e"];

  return (
    <div className="flex flex-col items-center justify-between h-full">
      <div className="w-full max-w-[290px] mx-auto">
        <svg
          viewBox="0 0 280 320"
          className="w-full h-auto select-none overflow-visible"
          role="img"
          aria-label={
            chord
              ? `Diagram fretboard kunci gitar ${chord.fullName}`
              : "Diagram fretboard gitar kosong menunggu kunci"
          }
        >
          <defs>
            <linearGradient id="fretboardWood" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#1c192b" />
              <stop offset="50%" stopColor="#141221" />
              <stop offset="100%" stopColor="#0f0e1a" />
            </linearGradient>
            <linearGradient id="nutBone" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#e2e8f0" />
              <stop offset="50%" stopColor="#f8fafc" />
              <stop offset="100%" stopColor="#cbd5e1" />
            </linearGradient>
          </defs>

          {/* Latar papan fret */}
          <rect
            x={leftPad - 8}
            y={topPad}
            width={boardWidth + 16}
            height={boardHeight}
            rx={6}
            fill="url(#fretboardWood)"
            stroke="rgba(148, 163, 184, 0.16)"
            strokeWidth={1}
          />

          {/* Inlay titik penanda fret gitar (fret 3, 5, 7, 9) */}
          {Array.from({ length: visibleFrets }, (_, i) => {
            const actualFret = startFret + i;
            if (![3, 5, 7, 9, 12].includes(actualFret)) return null;
            const cy = topPad + (i + 0.5) * fretHeight;
            const cx = leftPad + boardWidth / 2;
            return (
              <circle
                key={`inlay-${actualFret}`}
                cx={cx}
                cy={cy}
                r={5.5}
                fill="rgba(148, 163, 184, 0.12)"
              />
            );
          })}

          {/* Penanda posisi fret (mis. 3fr, 6fr) saat posisi non-open */}
          {!showNut && (
            <text
              x={leftPad - 16}
              y={topPad + fretHeight * 0.5 + 4}
              textAnchor="end"
              className="fill-amber-400 font-mono text-[12px] font-semibold"
            >
              {startFret}fr
            </text>
          )}

          {/* Garis fret horizontal */}
          {Array.from({ length: visibleFrets + 1 }, (_, i) => {
            const y = getFretLineY(i);
            const isTopNut = i === 0 && showNut;
            if (isTopNut) {
              return (
                <rect
                  key={`fret-${i}`}
                  x={leftPad - 3}
                  y={y - 3}
                  width={boardWidth + 6}
                  height={6}
                  rx={2}
                  fill="url(#nutBone)"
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
                    ? "rgba(226, 232, 240, 0.45)"
                    : "rgba(148, 163, 184, 0.28)"
                }
                strokeWidth={i === 0 ? 2 : 1.4}
              />
            );
          })}

          {/* 6 Senar vertikal */}
          {Array.from({ length: stringCount }, (_, idx) => {
            const x = getStringX(idx);
            const isMuted = chord ? chord.frets[idx] === "x" : false;
            const isWound = idx < 3;
            return (
              <line
                key={`string-${idx}`}
                x1={x}
                y1={topPad}
                x2={x}
                y2={topPad + boardHeight}
                stroke={
                  isMuted
                    ? "rgba(100, 116, 139, 0.28)"
                    : isWound
                      ? "rgba(217, 179, 130, 0.72)"
                      : "rgba(226, 232, 240, 0.78)"
                }
                strokeWidth={STRING_STROKE_WIDTHS[idx]}
              />
            );
          })}

          {/* Penanda senar terbuka (O) dan senar mute (X) di atas nut */}
          {chord &&
            chord.frets.map((fret, idx) => {
              const x = getStringX(idx);
              const markerY = topPad - 18;

              if (fret === "x") {
                return (
                  <g key={`top-${idx}`} aria-label={`Senar ${6 - idx} mute`}>
                    <line
                      x1={x - 5}
                      y1={markerY - 5}
                      x2={x + 5}
                      y2={markerY + 5}
                      stroke="#fb7185"
                      strokeWidth={2.2}
                      strokeLinecap="round"
                    />
                    <line
                      x1={x + 5}
                      y1={markerY - 5}
                      x2={x - 5}
                      y2={markerY + 5}
                      stroke="#fb7185"
                      strokeWidth={2.2}
                      strokeLinecap="round"
                    />
                  </g>
                );
              }

              if (fret === 0) {
                const isRoot =
                  OPEN_STRING_PITCH_CLASSES[idx] === chord.root;
                return (
                  <circle
                    key={`top-${idx}`}
                    cx={x}
                    cy={markerY}
                    r={6}
                    fill={
                      isRoot
                        ? "rgba(245, 158, 11, 0.16)"
                        : "rgba(34, 197, 94, 0.12)"
                    }
                    stroke={isRoot ? "#f59e0b" : "#22c55e"}
                    strokeWidth={2.2}
                  />
                );
              }

              return null;
            })}

          {/* Bar Barre jika chord menggunakan barre */}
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
                fill="rgba(34, 197, 94, 0.24)"
                stroke="#22c55e"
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

              return (
                <g key={`dot-${idx}`}>
                  {isRoot && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={14}
                      fill="rgba(245, 158, 11, 0.22)"
                    />
                  )}
                  <circle
                    cx={cx}
                    cy={cy}
                    r={11}
                    fill={isRoot ? "#f59e0b" : "#22c55e"}
                    stroke="#090914"
                    strokeWidth={1.5}
                  />
                  {finger > 0 && (
                    <text
                      x={cx}
                      y={cy + 4}
                      textAnchor="middle"
                      className="fill-slate-950 font-mono text-[11px] font-bold"
                    >
                      {finger}
                    </text>
                  )}
                </g>
              );
            })}

          {/* Label nama senar & nada yang dibunyikan di bawah papan fret */}
          {STANDARD_TUNING.map((stringName, idx) => {
            const x = getStringX(idx);
            const fretVal = chord?.frets[idx];
            const isMuted = fretVal === "x";
            const isRoot =
              chord &&
              typeof fretVal === "number" &&
              (OPEN_STRING_PITCH_CLASSES[idx] + fretVal) % 12 === chord.root;

            return (
              <g key={`label-${idx}`}>
                <text
                  x={x}
                  y={topPad + boardHeight + 22}
                  textAnchor="middle"
                  className={
                    isMuted
                      ? "notranslate fill-slate-600 font-mono text-[11px]"
                      : "notranslate fill-slate-400 font-mono text-[11px] font-medium"
                  }
                >
                  {stringName}
                </text>
                <text
                  x={x}
                  y={topPad + boardHeight + 40}
                  textAnchor="middle"
                  className={
                    !chord
                      ? "notranslate fill-slate-600 font-mono text-[11px]"
                      : isMuted
                        ? "notranslate fill-rose-400/70 font-mono text-[11px]"
                        : isRoot
                          ? "notranslate fill-amber-400 font-mono text-[12px] font-bold"
                          : "notranslate fill-emerald-400 font-mono text-[11px] font-semibold"
                  }
                >
                  {chord ? soundedNoteNames[idx] : "·"}
                </text>
              </g>
            );
          })}

          {/* Overlay halus saat belum ada chord aktif */}
          {!chord && (
            <g>
              <rect
                x={leftPad + 12}
                y={topPad + boardHeight / 2 - 22}
                width={boardWidth - 24}
                height={44}
                rx={10}
                fill="rgba(9, 9, 20, 0.84)"
                stroke="rgba(99, 102, 241, 0.25)"
              />
              <text
                x={leftPad + boardWidth / 2}
                y={topPad + boardHeight / 2 + 4}
                textAnchor="middle"
                className="fill-slate-300 font-sans text-[12px] font-medium"
              >
                Petik gitar untuk melihat posisi jari
              </text>
            </g>
          )}
        </svg>
      </div>

      {/* Legenda ringkas diagram fretboard */}
      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-slate-400">
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-amber-400" />
          Root
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-2.5 w-2.5 rounded-full bg-emerald-500" />
          Jari / Terbuka
        </span>
        <span className="inline-flex items-center gap-1.5 font-mono">
          <span className="text-rose-400 font-semibold">X</span> Mute
        </span>
        <span className="inline-flex items-center gap-1.5 font-mono">
          <span className="text-emerald-400 font-semibold">O</span> Open
        </span>
      </div>
    </div>
  );
}

