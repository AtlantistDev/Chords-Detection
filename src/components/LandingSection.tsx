"use client";

import React, { useState } from "react";
import {
  ArrowRight,
  BookOpen,
  Crosshair,
  Disc3,
  Guitar,
  Layers,
  Mic,
  Swords,
} from "lucide-react";
import { CHORD_BY_ID } from "@/lib/chords";
import { FretboardDiagram } from "@/components/FretboardDiagram";

export type LandingTargetMode =
  | "chord"
  | "per-string"
  | "pentatonic"
  | "family"
  | "mp3"
  | "game";

interface LandingSectionProps {
  onNavigateMode: (mode: LandingTargetMode) => void;
  onStartMicrophoneAndGo: () => void;
}

const PREVIEW_CHORD_IDS = ["C", "G", "Am", "F", "Dm7", "G7"] as const;

export function LandingSection({
  onNavigateMode,
  onStartMicrophoneAndGo,
}: LandingSectionProps) {
  const [previewId, setPreviewId] = useState<string>("C");
  const previewChord = CHORD_BY_ID[previewId] ?? CHORD_BY_ID["C"];

  return (
    <div className="flex flex-col gap-10">
      {/* Hero Section: Editorial Luthiery Two-Column */}
      <section className="rounded-3xl border border-stone-200/90 bg-white p-6 sm:p-10 shadow-[0_18px_50px_rgba(92,58,33,0.06)]">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
          {/* Left Editorial Column */}
          <div className="lg:col-span-7 flex flex-col gap-5">
            <div className="inline-flex items-center gap-2 self-start rounded-full border border-[#D8CBB8] bg-[#F7F3EC] px-3.5 py-1 text-xs font-medium text-[#5C3A21]">
              <span className="h-2 w-2 rounded-full bg-[#784B2A]" />
              <span>Studio Gitar Akustik · Web Audio API</span>
            </div>

            <h2 className="font-heading text-3xl sm:text-4xl lg:text-[42px] font-extrabold tracking-tight text-stone-900 leading-[1.15]">
              Baca kunci gitar, stem per senar, dan pelajari progresi lagu di satu tempat.
            </h2>

            <p className="text-sm sm:text-base text-stone-600 leading-relaxed max-w-xl">
              QChords mendengarkan petikan gitar langsung dari mikrofon Anda—lengkap
              dengan dukungan Capo, tuner jarum presisi, pembacaan chord dan lirik
              dari file MP3, serta latihan refleks lewat game tebas buah.
            </p>

            {/* Primary & Secondary Actions */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={onStartMicrophoneAndGo}
                className="h-12 px-6 rounded-xl bg-[#5C3A21] hover:bg-[#4A2E1B] text-white font-semibold text-sm inline-flex items-center gap-2.5 shadow-[0_10px_24px_rgba(92,58,33,0.22)] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#784B2A]"
              >
                <Mic className="h-4 w-4" aria-hidden="true" />
                <span>Mulai Deteksi Mikrofon</span>
              </button>

              <button
                type="button"
                onClick={() => onNavigateMode("chord")}
                className="h-12 px-5 rounded-xl border border-stone-300 bg-[#FAF8F5] hover:bg-[#F2EFE9] text-stone-800 font-semibold text-sm inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <span>Buka Studio</span>
                <ArrowRight className="h-4 w-4 text-[#784B2A]" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => onNavigateMode("game")}
                className="h-12 px-5 rounded-xl border border-[#D8CBB8] bg-[#F7F3EC] hover:bg-[#EFE7DA] text-[#5C3A21] font-semibold text-sm inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Swords className="h-4 w-4" aria-hidden="true" />
                <span>Main Chord Ninja</span>
              </button>
            </div>

            {/* Key Specs Row */}
            <div className="grid grid-cols-3 gap-4 pt-4 mt-2 border-t border-stone-200/80 max-w-md">
              <div>
                <div className="font-heading text-xl font-bold text-[#5C3A21] tabular-nums">
                  108
                </div>
                <div className="text-xs text-stone-500">Kunci Gitar</div>
              </div>
              <div>
                <div className="font-heading text-xl font-bold text-[#5C3A21] tabular-nums">
                  6 Senar
                </div>
                <div className="text-xs text-stone-500">Deteksi &amp; Tuner</div>
              </div>
              <div>
                <div className="font-heading text-xl font-bold text-[#5C3A21] tabular-nums">
                  Capo 1–9
                </div>
                <div className="text-xs text-stone-500">Transposisi Otomatis</div>
              </div>
            </div>
          </div>

          {/* Right Column: Interactive Mini Chord Preview */}
          <div className="lg:col-span-5 rounded-2xl border border-stone-200 bg-[#FAF8F5] p-5 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#784B2A]">
                  Pratinjau Diagram
                </span>
                <h3
                  translate="no"
                  className="notranslate font-heading text-2xl font-bold text-stone-900"
                >
                  {previewChord.name}{" "}
                  <span className="text-sm font-normal text-stone-500">
                    ({previewChord.fullName})
                  </span>
                </h3>
              </div>
              <span
                translate="no"
                className="notranslate rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-mono text-xs text-stone-700"
              >
                {previewChord.frets.join(" ")}
              </span>
            </div>

            <div className="flex justify-center py-1">
              <FretboardDiagram chord={previewChord} />
            </div>

            <div className="flex flex-wrap justify-center gap-1.5 pt-1 border-t border-stone-200/80">
              {PREVIEW_CHORD_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPreviewId(id)}
                  className={`notranslate rounded-lg px-3 py-1.5 font-heading text-xs font-bold border transition-colors cursor-pointer ${
                    previewId === id
                      ? "bg-[#5C3A21] border-[#5C3A21] text-white"
                      : "bg-white border-stone-200 text-stone-700 hover:border-[#92582F]"
                  }`}
                >
                  {id}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 6 Workspace Modules */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigateMode("chord")}
          className="group rounded-2xl border border-stone-200 bg-white hover:border-[#92582F] p-5 text-left transition-colors cursor-pointer flex flex-col justify-between gap-4 shadow-xs"
        >
          <div className="flex flex-col gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F7F3EC] text-[#5C3A21] border border-[#E5DAC8]">
              <Guitar className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="font-heading text-base font-bold text-stone-900">
              Detektor Kunci Gitar
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Mengenali 108 kunci dasar hingga ekstensi beserta posisi Capo dan filter dengung ruangan saat diam.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#784B2A] group-hover:underline">
            Buka detektor <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigateMode("per-string")}
          className="group rounded-2xl border border-stone-200 bg-white hover:border-[#92582F] p-5 text-left transition-colors cursor-pointer flex flex-col justify-between gap-4 shadow-xs"
        >
          <div className="flex flex-col gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#F2EFE9] text-stone-700 border border-stone-300/70">
              <Crosshair className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="font-heading text-base font-bold text-stone-900">
              Per Senar &amp; Tuner (3+3 / 6-in-Line)
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Pantau 1 senar yang dipetik, pilih headstock 3+3 atau 6-in-Line, serta mode stem Auto atau Manual.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#784B2A] group-hover:underline">
            Buka tuner <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigateMode("pentatonic")}
          className="group rounded-2xl border border-stone-200 bg-white hover:border-[#92582F] p-5 text-left transition-colors cursor-pointer flex flex-col justify-between gap-4 shadow-xs"
        >
          <div className="flex flex-col gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDF6EC] text-[#5C3A21] border border-[#F0D9B5]">
              <Layers className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="font-heading text-base font-bold text-stone-900">
              Pentatonic &amp; Skala (% Lancar)
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Latih semua 12 key, Box 1–5 CAGED, deteksi senar real-time, metronom, dan skor persentase kelancaran (%).
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#784B2A] group-hover:underline">
            Mulai latihan <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigateMode("family")}
          className="group rounded-2xl border border-stone-200 bg-white hover:border-[#92582F] p-5 text-left transition-colors cursor-pointer flex flex-col justify-between gap-4 shadow-xs"
        >
          <div className="flex flex-col gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF6F1] text-[#2F6F4E] border border-[#CFE3D6]">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="font-heading text-base font-bold text-stone-900">
              Hafal Chord Family
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Kuasai derajat I–vi tiap nada dasar dengan progresi suara gitar asli, ujian hafalan mic, dan tebak nada.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#784B2A] group-hover:underline">
            Pelajari family <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigateMode("mp3")}
          className="group rounded-2xl border border-stone-200 bg-white hover:border-[#92582F] p-5 text-left transition-colors cursor-pointer flex flex-col justify-between gap-4 shadow-xs"
        >
          <div className="flex flex-col gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF5F0] text-[#2F6F4E] border border-[#CFE3D6]">
              <Disc3 className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="font-heading text-base font-bold text-stone-900">
              Analisis MP3 &amp; Lirik
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Unggah file lagu untuk membaca Tuning, Key, Capo, tempo BPM, sheet chord interaktif, dan lirik sinkron.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#784B2A] group-hover:underline">
            Unggah lagu <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>

        <button
          type="button"
          onClick={() => onNavigateMode("game")}
          className="group rounded-2xl border border-stone-200 bg-white hover:border-[#92582F] p-5 text-left transition-colors cursor-pointer flex flex-col justify-between gap-4 shadow-xs"
        >
          <div className="flex flex-col gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FDF6EC] text-[#B45309] border border-[#F0D9B5]">
              <Swords className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="font-heading text-base font-bold text-stone-900">
              Chord Ninja
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed">
              Latih kecepatan pindah kunci dengan memotong buah di udara memakai chord acak atau pilihan sendiri.
            </p>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#784B2A] group-hover:underline">
            Main sekarang <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>
      </section>

      {/* 3-Step Clean Calibration Guide */}
      <section className="rounded-2xl border border-stone-200 bg-[#F2EFE9]/75 p-5 sm:p-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#5C3A21] text-white font-mono text-xs font-bold">
              1
            </span>
            <div>
              <h4 className="font-heading text-sm font-bold text-stone-900">
                Aktifkan Mikrofon
              </h4>
              <p className="text-xs text-stone-600 mt-0.5">
                Pilih mikrofon yang terhubung lalu tekan Mulai Deteksi di bilah atas.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#5C3A21] text-white font-mono text-xs font-bold">
              2
            </span>
            <div>
              <h4 className="font-heading text-sm font-bold text-stone-900">
                Kalibrasi Sunyi 1x
              </h4>
              <p className="text-xs text-stone-600 mt-0.5">
                Diam sejenak dan tekan Kalibrasi Sunyi agar dengung kipas ruangan tidak ikut terbaca.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#5C3A21] text-white font-mono text-xs font-bold">
              3
            </span>
            <div>
              <h4 className="font-heading text-sm font-bold text-stone-900">
                Petik Mantap &amp; Rapi
              </h4>
              <p className="text-xs text-stone-600 mt-0.5">
                Atur Capo bila perlu. Kunci tampil setelah nada senar terdengar jelas dan stabil.
              </p>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

