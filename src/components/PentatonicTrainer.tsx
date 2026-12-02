"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Award,
  CheckCircle2,
  Gauge,
  Layers,
  Mic,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { DISPLAY_ROOT_NAMES, STANDARD_TUNING } from "@/lib/chords";
import {
  OPEN_STRING_MIDI,
  PerStringTunerReading,
  StringDetectionInfo,
  createAudioContext,
} from "@/lib/audioEngine";
import {
  PentatonicBoxId,
  PentatonicNoteNode,
  PentatonicScaleType,
  buildPentatonicBoxes,
  buildPentatonicDrillQueue,
  computePentatonicFluency,
  getScaleDefinition,
} from "@/lib/theory";

interface PentatonicTrainerProps {
  tunerReading: PerStringTunerReading;
  activeStrings: StringDetectionInfo[];
  capoFret: number;
  isListening: boolean;
  onStartMicrophone: () => void;
  onPlayReferenceNote: (stringIndex: number, fret: number) => void;
}

type DrillOrder = "ascending" | "descending" | "up-down" | "random";

const STORAGE_KEY = "qchords_pentatonic_progress_v1";

function playMetronomeClick(accent: boolean): void {
  if (typeof window === "undefined") return;
  try {
    const ctx = createAudioContext();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(accent ? 1250 : 880, now);
    gain.gain.setValueAtTime(accent ? 0.14 : 0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.055);
    setTimeout(() => {
      if (ctx.state !== "closed") {
        void ctx.close().catch(() => undefined);
      }
    }, 120);
  } catch {
    // Abaikan jika audio diblokir browser
  }
}

export function PentatonicTrainer({
  tunerReading,
  activeStrings,
  capoFret,
  isListening,
  onStartMicrophone,
  onPlayReferenceNote,
}: PentatonicTrainerProps) {
  const [rootPc, setRootPc] = useState<number>(9); // Default A (A Minor Pentatonic paling umum)
  const [scaleType, setScaleType] =
    useState<PentatonicScaleType>("minor-pentatonic");
  const [selectedBoxId, setSelectedBoxId] = useState<PentatonicBoxId>("box1");
  const [drillOrder, setDrillOrder] = useState<DrillOrder>("ascending");
  const [labelMode, setLabelMode] = useState<"note" | "interval">("note");
  const [strictOctave, setStrictOctave] = useState<boolean>(true);
  const [sfxFeedback, setSfxFeedback] = useState<boolean>(false);

  const [metronomeOn, setMetronomeOn] = useState<boolean>(false);
  const [targetBpm, setTargetBpm] = useState<number>(80);
  const [beatTick, setBeatTick] = useState<number>(0);

  // State jalannya latihan
  const [isDrillRunning, setIsDrillRunning] = useState<boolean>(false);
  const [drillQueue, setDrillQueue] = useState<PentatonicNoteNode[]>([]);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [cleanFirstTryHits, setCleanFirstTryHits] = useState<number>(0);
  const [wrongHits, setWrongHits] = useState<number>(0);
  const [stepDurationsMs, setStepDurationsMs] = useState<number[]>([]);
  const [feedbackMsg, setFeedbackMsg] = useState<{
    type: "idle" | "ok" | "wrong" | "done";
    text: string;
  }>({
    type: "idle",
    text: "Pilih kunci & posisi Box, lalu petik nada satu per satu mulai dari yang disorot hijau.",
  });

  // Progres terbaik (%) tersimpan per key+scale+box
  const [savedFluency, setSavedFluency] = useState<Record<string, number>>({});

  const stepStartMsRef = useRef<number>(0);
  const wrongOnCurrentStepRef = useRef<boolean>(false);
  const lastConsumedNoteKeyRef = useRef<string | null>(null);
  const lastConsumedAtMsRef = useRef<number>(0);
  const lastWrongNoteKeyRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, number>;
        if (parsed && typeof parsed === "object") {
          requestAnimationFrame(() => setSavedFluency(parsed));
        }
      }
    } catch {
      // Abaikan bila localStorage tidak tersedia
    }
  }, []);

  // Metronome interval
  useEffect(() => {
    if (!metronomeOn) return;
    let beat = 0;
    const msPerBeat = Math.round(60_000 / Math.max(40, targetBpm));
    const timer = setInterval(() => {
      const isAccent = beat % 4 === 0;
      playMetronomeClick(isAccent);
      setBeatTick(beat % 4);
      beat += 1;
    }, msPerBeat);
    return () => clearInterval(timer);
  }, [metronomeOn, targetBpm]);

  const boxes = useMemo(
    () => buildPentatonicBoxes(rootPc, scaleType, capoFret),
    [capoFret, rootPc, scaleType]
  );

  const activeBox = useMemo(
    () => boxes.find((b) => b.id === selectedBoxId) ?? boxes[0],
    [boxes, selectedBoxId]
  );

  // Sinkronkan antrean latihan ketika setting skala / box / urutan berubah
  const initializeDrill = useCallback(
    (startImmediately: boolean) => {
      const nextQueue = buildPentatonicDrillQueue(activeBox.notes, drillOrder);
      setDrillQueue(nextQueue);
      setStepIndex(0);
      setCleanFirstTryHits(0);
      setWrongHits(0);
      setStepDurationsMs([]);
      wrongOnCurrentStepRef.current = false;
      lastConsumedNoteKeyRef.current = null;
      lastWrongNoteKeyRef.current = null;
      stepStartMsRef.current = performance.now();
      setIsDrillRunning(startImmediately);
      setFeedbackMsg({
        type: "idle",
        text: startImmediately
          ? "Latihan dimulai! Petik nada target pertama yang menyala hijau."
          : "Siap berlatih — klik Mulai Latihan atau petik langsung target pertama.",
      });
    },
    [activeBox.notes, drillOrder]
  );

  useEffect(() => {
    const frame = requestAnimationFrame(() => initializeDrill(false));
    return () => cancelAnimationFrame(frame);
  }, [initializeDrill]);

  const currentTarget =
    stepIndex < drillQueue.length ? drillQueue[stepIndex] : null;
  const isFinished = drillQueue.length > 0 && stepIndex >= drillQueue.length;

  const stats = useMemo(
    () =>
      computePentatonicFluency({
        completedCount: stepIndex,
        totalCount: drillQueue.length,
        cleanFirstTryHits,
        wrongHits,
        stepDurationsMs,
        targetBpm,
      }),
    [cleanFirstTryHits, drillQueue.length, stepDurationsMs, stepIndex, targetBpm, wrongHits]
  );

  const boxStorageKey = useCallback(
    (boxId: PentatonicBoxId) => `${rootPc}-${scaleType}-${boxId}`,
    [rootPc, scaleType]
  );

  const persistBoxScore = useCallback(
    (pct: number) => {
      const k = boxStorageKey(selectedBoxId);
      setSavedFluency((prev) => {
        const best = Math.max(prev[k] ?? 0, pct);
        if (best === prev[k]) return prev;
        const next = { ...prev, [k]: best };
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Abaikan error storage
        }
        return next;
      });
    },
    [boxStorageKey, selectedBoxId]
  );

  // Evaluasi input nada baik dari mikrofon (deteksi senar real-time) maupun klik papan fret
  const evaluatePlayedInput = useCallback(
    (playedMidi: number, playedStringNum: number | null, playedLabel: string) => {
      if (!currentTarget || isFinished) return;

      const playedPc = ((playedMidi % 12) + 12) % 12;
      const isExactMatch = strictOctave
        ? playedMidi === currentTarget.midi
        : playedPc === currentTarget.pitchClass;

      const noteKey = `${playedMidi}-${playedStringNum ?? "x"}`;
      const now = performance.now();

      if (isExactMatch) {
        // Cegah sustain nada yang sama terhitung dua kali secara instan
        if (
          lastConsumedNoteKeyRef.current === noteKey &&
          now - lastConsumedAtMsRef.current < 480
        ) {
          return;
        }

        lastConsumedNoteKeyRef.current = noteKey;
        lastConsumedAtMsRef.current = now;
        lastWrongNoteKeyRef.current = null;

        if (!isDrillRunning) {
          setIsDrillRunning(true);
        }

        const stepDur =
          stepIndex === 0
            ? Math.min(2000, Math.round(60_000 / targetBpm))
            : Math.max(120, Math.round(now - stepStartMsRef.current));
        stepStartMsRef.current = now;

        const nextStep = stepIndex + 1;
        const nextClean =
          cleanFirstTryHits + (wrongOnCurrentStepRef.current ? 0 : 1);
        const nextDurations = [...stepDurationsMs, stepDur];

        wrongOnCurrentStepRef.current = false;
        setStepIndex(nextStep);
        setCleanFirstTryHits(nextClean);
        setStepDurationsMs(nextDurations);

        if (sfxFeedback) {
          playMetronomeClick(true);
        }

        if (nextStep >= drillQueue.length) {
          const finalStats = computePentatonicFluency({
            completedCount: nextStep,
            totalCount: drillQueue.length,
            cleanFirstTryHits: nextClean,
            wrongHits,
            stepDurationsMs: nextDurations,
            targetBpm,
          });
          persistBoxScore(finalStats.fluencyPct);
          setIsDrillRunning(false);
          setFeedbackMsg({
            type: "done",
            text: `Selesai ${activeBox.label}! Kelancaran Anda ${finalStats.fluencyPct}% (${finalStats.gradeLabel}).`,
          });
        } else {
          setFeedbackMsg({
            type: "ok",
            text: `Tepat! ${playedLabel}${
              playedStringNum ? ` · Senar ${playedStringNum}` : ""
            }. Lanjut ke ${drillQueue[nextStep].noteName} (S${
              drillQueue[nextStep].stringNumber
            } Fret ${drillQueue[nextStep].fret}).`,
          });
        }
        return;
      }

      // Tangani nada meleset dengan debounce agar bunyi salah tidak terhitung berulang kali per frame
      if (!isDrillRunning) return;
      if (lastWrongNoteKeyRef.current === noteKey) return;

      lastWrongNoteKeyRef.current = noteKey;
      wrongOnCurrentStepRef.current = true;
      setWrongHits((w) => w + 1);
      setFeedbackMsg({
        type: "wrong",
        text: `Terdengar ${playedLabel}${
          playedStringNum ? ` (S${playedStringNum})` : ""
        } — Target: ${currentTarget.noteName} (Senar ${
          currentTarget.stringNumber
        } Fret ${currentTarget.fret})`,
      });
    },
    [
      activeBox.label,
      cleanFirstTryHits,
      currentTarget,
      drillQueue,
      isDrillRunning,
      isFinished,
      persistBoxScore,
      sfxFeedback,
      stepDurationsMs,
      stepIndex,
      strictOctave,
      targetBpm,
      wrongHits,
    ]
  );

  // Tangkap pembacaan senar real-time dari mikrofon
  const liveDetectedMidi = useMemo(() => {
    if (!isListening) return null;
    if (
      tunerReading.isActive &&
      tunerReading.stringIndex !== null &&
      tunerReading.fret !== null
    ) {
      return {
        midi: OPEN_STRING_MIDI[tunerReading.stringIndex] + capoFret + tunerReading.fret,
        stringNum: tunerReading.stringNumber,
        label: tunerReading.detectedNote ?? "",
      };
    }

    const dominant = activeStrings
      .filter((s) => s.isRinging && s.fret !== null)
      .sort((a, b) => b.level - a.level)[0];
    if (dominant && dominant.fret !== null) {
      return {
        midi: OPEN_STRING_MIDI[dominant.stringIndex] + capoFret + dominant.fret,
        stringNum: dominant.stringNumber,
        label: dominant.detectedNote ?? "",
      };
    }
    return null;
  }, [activeStrings, capoFret, isListening, tunerReading]);

  useEffect(() => {
    if (!liveDetectedMidi) {
      lastConsumedNoteKeyRef.current = null;
      lastWrongNoteKeyRef.current = null;
      return;
    }

    const frame = requestAnimationFrame(() => {
      evaluatePlayedInput(
        liveDetectedMidi.midi,
        liveDetectedMidi.stringNum,
        liveDetectedMidi.label
      );
    });
    return () => cancelAnimationFrame(frame);
  }, [evaluatePlayedInput, liveDetectedMidi]);

  const scaleInfo = getScaleDefinition(scaleType);
  const completedNodeIds = useMemo(
    () => new Set(drillQueue.slice(0, stepIndex).map((n) => n.id)),
    [drillQueue, stepIndex]
  );

  // Seluruh nada skala pada fret 0..15 agar terlihat konteks posisinya di leher gitar
  const allNeckNodes = useMemo(() => {
    const map = new Map<string, PentatonicNoteNode>();
    const allBox = boxes.find((b) => b.id === "all");
    if (allBox) {
      for (const n of allBox.notes) {
        map.set(n.id, n);
      }
    }
    return map;
  }, [boxes]);

  return (
    <div className="flex flex-col gap-6">
      {/* Header Pengaturan Skala & Posisi CAGED */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#F7F3EC] border border-[#E5DAC8] text-[#5C3A21]">
              <Layers className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-heading text-base sm:text-lg font-bold text-stone-900">
                Latihan Pentatonic Lengkap (Semua Key &amp; 5 Posisi Box)
              </h2>
              <p className="text-xs text-stone-500">
                Deteksi senar &amp; fret real-time dari gitarmu lengkap dengan skor persentase kelancaran (%).
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!isListening && (
              <button
                type="button"
                onClick={onStartMicrophone}
                className="h-9 px-3.5 rounded-xl bg-[#2F6F4E] hover:bg-[#23563B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Mic className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Aktifkan Mikrofon Gitar</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => initializeDrill(true)}
              className="h-9 px-4 rounded-xl bg-[#5C3A21] hover:bg-[#4A2E1B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {isDrillRunning ? (
                <>
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ulangi Box</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 fill-current" aria-hidden="true" />
                  <span>Mulai Hitung Kelancaran</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Pilihan 12 Root Key + Scale Type */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-stone-200/80">
          <div className="lg:col-span-6 flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              1. Nada Dasar (12 Key)
            </span>
            <div className="flex flex-wrap gap-1.5">
              {DISPLAY_ROOT_NAMES.map((name, pc) => (
                <button
                  key={`root-${name}`}
                  type="button"
                  onClick={() => setRootPc(pc)}
                  className={`notranslate rounded-lg px-2.5 py-1 font-mono text-xs font-bold border transition-colors cursor-pointer ${
                    rootPc === pc
                      ? "bg-[#5C3A21] border-[#5C3A21] text-white"
                      : "bg-[#FAF8F5] border-stone-200 text-stone-700 hover:border-[#92582F]"
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-6 flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              2. Tipe Skala &amp; Arah Urutan
            </span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  "minor-pentatonic",
                  "major-pentatonic",
                  "minor-blues",
                ] as PentatonicScaleType[]
              ).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setScaleType(st)}
                  className={`rounded-lg px-2.5 py-1 text-xs font-semibold border transition-colors cursor-pointer ${
                    scaleType === st
                      ? "bg-[#784B2A] border-[#784B2A] text-white"
                      : "bg-[#FAF8F5] border-stone-200 text-stone-700 hover:border-[#92582F]"
                  }`}
                >
                  {getScaleDefinition(st).label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-1.5 mt-1">
              {(
                [
                  ["ascending", "Naik (S6→S1)"],
                  ["descending", "Turun (S1→S6)"],
                  ["up-down", "Bolak-Balik"],
                  ["random", "Acak Box"],
                ] as [DrillOrder, string][]
              ).map(([ord, lbl]) => (
                <button
                  key={ord}
                  type="button"
                  onClick={() => setDrillOrder(ord)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-medium border cursor-pointer ${
                    drillOrder === ord
                      ? "bg-amber-50 border-amber-300 text-[#B45309] font-semibold"
                      : "bg-[#FAF8F5] border-stone-200 text-stone-600"
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Pilihan 5 Kotak CAGED + Semua Leher beserta Skor Lancar Tersimpan */}
        <div className="flex flex-col gap-2 pt-3 border-t border-stone-200/80">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              3. Posisi Kotak Pentatonic ({DISPLAY_ROOT_NAMES[rootPc]} {scaleInfo.label})
            </span>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 text-stone-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={strictOctave}
                  onChange={(e) => setStrictOctave(e.target.checked)}
                  className="accent-[#5C3A21]"
                />
                <span>Wajib Senar/Oktaf Sama</span>
              </label>

              <button
                type="button"
                onClick={() =>
                  setLabelMode((m) => (m === "note" ? "interval" : "note"))
                }
                className="rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-1 text-[11px] font-semibold text-stone-700 hover:border-[#92582F] cursor-pointer"
              >
                Label: {labelMode === "note" ? "Nama Nada (A2)" : "Interval (R, b3)"}
              </button>

              <button
                type="button"
                onClick={() => setSfxFeedback((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-1 text-[11px] text-stone-700 cursor-pointer"
              >
                {sfxFeedback ? (
                  <Volume2 className="h-3.5 w-3.5 text-[#2F6F4E]" aria-hidden="true" />
                ) : (
                  <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Bunyi Lulus</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
            {boxes.map((b) => {
              const isSelected = selectedBoxId === b.id;
              const bestPct = savedFluency[boxStorageKey(b.id)] ?? 0;
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setSelectedBoxId(b.id)}
                  className={`rounded-xl border p-2.5 text-left transition-colors cursor-pointer ${
                    isSelected
                      ? "bg-[#5C3A21] border-[#5C3A21] text-white shadow-xs"
                      : "bg-[#FAF8F5] border-stone-200 text-stone-800 hover:border-[#92582F]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-heading text-xs font-bold">
                      {b.label}
                    </span>
                    {bestPct > 0 && (
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                          isSelected
                            ? "bg-white/20 text-amber-200"
                            : bestPct >= 80
                              ? "bg-[#EAF3ED] text-[#2F6F4E]"
                              : "bg-amber-50 text-[#B45309]"
                        }`}
                      >
                        {bestPct}%
                      </span>
                    )}
                  </div>
                  <div
                    className={`font-mono text-[10px] mt-0.5 ${
                      isSelected ? "text-stone-200" : "text-stone-500"
                    }`}
                  >
                    Fret {b.fretMin}–{b.fretMax} · {b.notes.length} nada
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Dashboard Hitungan Persentase Kelancaran (%) + Metronome */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="col-span-2 lg:col-span-1 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              Kelancaran
            </span>
            <Award
              className={`h-4 w-4 ${
                stats.fluencyPct >= 80 ? "text-[#2F6F4E]" : "text-[#B45309]"
              }`}
              aria-hidden="true"
            />
          </div>
          <div className="font-heading text-3xl font-extrabold text-stone-900 tabular-nums">
            {stats.fluencyPct}%
          </div>
          <div className="h-2 w-full rounded-full bg-stone-200 overflow-hidden">
            <div
              style={{ width: `${stats.fluencyPct}%` }}
              className={`h-full rounded-full transition-all duration-150 ${
                stats.fluencyPct >= 80 ? "bg-[#2F6F4E]" : "bg-[#B45309]"
              }`}
            />
          </div>
          <span className="text-[11px] font-semibold text-[#5C3A21]">
            {stats.gradeLabel}
          </span>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Akurasi Senar
          </span>
          <div className="font-heading text-2xl font-bold text-[#2F6F4E] tabular-nums">
            {stats.accuracyPct}%
          </div>
          <span className="font-mono text-[11px] text-stone-500">
            {cleanFirstTryHits} murni · {wrongHits} meleset
          </span>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Kecepatan Nyata
          </span>
          <div className="font-heading text-2xl font-bold text-stone-900 tabular-nums">
            {stats.notesPerSec > 0 ? `${stats.notesPerSec}/dtk` : "—"}
          </div>
          <span className="font-mono text-[11px] text-stone-500">
            {stats.estimatedBpm > 0
              ? `~${stats.estimatedBpm} BPM (${stats.avgStepMs} ms)`
              : "Belum mulai"}
          </span>
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs flex flex-col justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
            Progres Box
          </span>
          <div className="font-heading text-2xl font-bold text-[#5C3A21] tabular-nums">
            {stats.completedCount} / {stats.totalCount}
          </div>
          <span className="font-mono text-[11px] text-stone-500">
            {stats.progressPct}% selesai · Ritme {stats.tempoStabilityPct}%
          </span>
        </div>

        <div className="col-span-2 lg:col-span-1 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              Metronom
            </span>
            <div className="flex items-center gap-1">
              {[0, 1, 2, 3].map((dot) => (
                <span
                  key={dot}
                  className={`h-2 w-2 rounded-full ${
                    metronomeOn && beatTick === dot
                      ? dot === 0
                        ? "bg-[#B45309]"
                        : "bg-[#2F6F4E]"
                      : "bg-stone-300"
                  }`}
                />
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMetronomeOn((v) => !v)}
              className={`rounded-lg px-3 py-1 text-xs font-semibold border cursor-pointer ${
                metronomeOn
                  ? "bg-[#2F6F4E] border-[#2F6F4E] text-white"
                  : "bg-[#FAF8F5] border-stone-200 text-stone-700"
              }`}
            >
              {metronomeOn ? "Stop" : "Bunyikan"}
            </button>
            <span className="font-mono text-xs font-bold text-stone-900">
              <Gauge className="inline h-3.5 w-3.5 mr-1 text-[#784B2A]" aria-hidden="true" />
              {targetBpm} BPM
            </span>
          </div>

          <input
            type="range"
            min={50}
            max={150}
            step={5}
            value={targetBpm}
            onChange={(e) => setTargetBpm(Number(e.target.value))}
            aria-label="Atur tempo metronom latihan pentatonic"
            className="w-full accent-[#5C3A21] h-1.5 cursor-pointer"
          />
        </div>
      </div>

      {/* Papan Target Saat Ini + Status Deteksi Senar Live */}
      <div className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div
            className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl font-heading text-lg font-extrabold border ${
              isFinished
                ? "bg-[#EAF3ED] border-[#2F6F4E] text-[#2F6F4E]"
                : "bg-[#5C3A21] border-[#4A2E1B] text-white"
            }`}
          >
            {isFinished
              ? `${stats.fluencyPct}%`
              : currentTarget
                ? currentTarget.shortNote
                : "—"}
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-[#784B2A]">
                {isFinished
                  ? "Latihan Selesai"
                  : currentTarget
                    ? `Target Nada ${stepIndex + 1}/${drillQueue.length}: Senar ${
                        currentTarget.stringNumber
                      } · Fret ${currentTarget.fret} (${currentTarget.noteName})`
                    : "Siap"}
              </span>
              {currentTarget && (
                <button
                  type="button"
                  onClick={() =>
                    onPlayReferenceNote(
                      currentTarget.stringIndex,
                      currentTarget.fret
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-[#FAF8F5] px-2 py-0.5 text-[11px] font-semibold text-[#5C3A21] hover:bg-stone-100 cursor-pointer"
                >
                  <Volume2 className="h-3 w-3" aria-hidden="true" />
                  <span>Dengar Contoh</span>
                </button>
              )}
            </div>
            <p
              className={`text-xs sm:text-sm mt-0.5 font-medium ${
                feedbackMsg.type === "wrong"
                  ? "text-[#B91C1C]"
                  : feedbackMsg.type === "ok" || feedbackMsg.type === "done"
                    ? "text-[#2F6F4E]"
                    : "text-stone-600"
              }`}
            >
              {feedbackMsg.type === "done" && (
                <CheckCircle2
                  className="inline h-4 w-4 mr-1 align-text-bottom"
                  aria-hidden="true"
                />
              )}
              {feedbackMsg.type === "ok" && (
                <Sparkles
                  className="inline h-4 w-4 mr-1 align-text-bottom"
                  aria-hidden="true"
                />
              )}
              {feedbackMsg.text}
            </p>
          </div>
        </div>

        {/* Status Live Petikan Senar dari Mikrofon */}
        <div className="rounded-xl border border-stone-200 bg-[#FAF8F5] px-3.5 py-2 flex items-center gap-3 shrink-0">
          <Activity
            className={`h-4 w-4 ${
              liveDetectedMidi ? "text-[#2F6F4E]" : "text-stone-400"
            }`}
            aria-hidden="true"
          />
          <div className="font-mono text-xs">
            <div className="text-[10px] text-stone-500">Senar Terdeteksi</div>
            <div className="font-bold text-stone-900">
              {liveDetectedMidi
                ? `S${liveDetectedMidi.stringNum} · ${liveDetectedMidi.label}`
                : isListening
                  ? "Menunggu Petikan..."
                  : "Mic Mati (Klik Nada di Bawah)"}
            </div>
          </div>
        </div>
      </div>

      {/* Peta Leher Gitar 0–15 Interaktif Penuh dengan Sorotan Kotak CAGED */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-heading text-sm sm:text-base font-bold text-stone-900">
              Peta Papan Fret Pentatonic ({activeBox.label} · Fret {activeBox.fretMin}–
              {activeBox.fretMax})
            </h3>
            <p className="text-xs text-stone-500">
              Petik senar gitar asli sesuai titik hijau, atau klik bulatan nada untuk simulasi &amp; dengar suaranya
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-stone-600">
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-[#2F6F4E]" /> Target Aktif
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-[#B45309]" /> Root (R)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full bg-[#5C3A21]" /> Nada Box
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-3 w-3 rounded-full border-2 border-[#2F6F4E] bg-[#EAF3ED]" /> Sudah Lulus
            </span>
          </div>
        </div>

        <div className="overflow-x-auto pb-2">
          <div className="min-w-[820px] rounded-2xl border border-[#3B2213] bg-[#2D1B12] p-4 text-[#FAF8F5]">
            {/* Header Nomor Fret */}
            <div className="grid grid-cols-[62px_repeat(16,minmax(0,1fr))] gap-1 mb-2 text-center font-mono text-[10px]">
              <span className="text-stone-400">Senar</span>
              {Array.from({ length: 16 }, (_, fret) => {
                const inBox =
                  fret >= activeBox.fretMin && fret <= activeBox.fretMax;
                const isMarker = [3, 5, 7, 9, 12, 15].includes(fret);
                return (
                  <span
                    key={`fret-hdr-${fret}`}
                    className={`rounded py-0.5 ${
                      inBox
                        ? "bg-amber-500/25 text-amber-200 font-bold"
                        : isMarker
                          ? "text-amber-400/75"
                          : "text-stone-400"
                    }`}
                  >
                    {fret === 0 ? "Open" : fret}
                  </span>
                );
              })}
            </div>

            {/* 6 Baris Senar: Senar 1 (e4) di atas -> Senar 6 (E2) di bawah */}
            {[5, 4, 3, 2, 1, 0].map((strIdx) => {
              const strNum = (6 - strIdx) as 6 | 5 | 4 | 3 | 2 | 1;
              const strInfo = activeStrings[strIdx];
              const openLabel =
                capoFret === 0
                  ? STANDARD_TUNING[strIdx]
                  : DISPLAY_ROOT_NAMES[(OPEN_STRING_MIDI[strIdx] + capoFret) % 12];

              return (
                <div
                  key={`pent-row-${strNum}`}
                  className="grid grid-cols-[62px_repeat(16,minmax(0,1fr))] gap-1 items-center py-1.5 border-t border-white/10"
                >
                  <div className="font-mono text-xs font-bold text-stone-200 pl-1 flex items-center gap-1.5">
                    <span>S{strNum}</span>
                    <span className="text-amber-300/90">{openLabel}</span>
                  </div>

                  {Array.from({ length: 16 }, (_, fret) => {
                    const node = allNeckNodes.get(`s${strNum}-f${fret}`);
                    const inBox =
                      fret >= activeBox.fretMin && fret <= activeBox.fretMax;
                    const isTarget = currentTarget?.id === node?.id;
                    const isDone = node ? completedNodeIds.has(node.id) : false;
                    const isLiveHit =
                      liveDetectedMidi?.stringNum === strNum &&
                      node &&
                      liveDetectedMidi.midi === node.midi;
                    const isStringRingingHere =
                      strInfo?.isRinging && strInfo.fret === fret;

                    if (!node) {
                      return (
                        <div
                          key={`empty-${strNum}-${fret}`}
                          className={`relative h-8 flex items-center justify-center ${
                            inBox ? "bg-white/[0.06] rounded" : ""
                          }`}
                        >
                          <div
                            className="w-full bg-[#D6C5B3]/45"
                            style={{ height: `${Math.max(1, 3.2 - strIdx * 0.4)}px` }}
                          />
                        </div>
                      );
                    }

                    const labelText =
                      labelMode === "note" ? node.shortNote : node.intervalLabel;

                    return (
                      <div
                        key={node.id}
                        className={`relative h-8 flex items-center justify-center ${
                          inBox ? "bg-white/[0.06] rounded" : ""
                        }`}
                      >
                        {/* Garis senar di belakang bulatan */}
                        <div
                          className="absolute inset-x-0 bg-[#D6C5B3]/50 pointer-events-none"
                          style={{ height: `${Math.max(1, 3.2 - strIdx * 0.4)}px` }}
                        />

                        <button
                          type="button"
                          onClick={() => {
                            onPlayReferenceNote(strIdx, fret);
                            if (inBox) {
                              evaluatePlayedInput(
                                node.midi,
                                node.stringNumber,
                                node.noteName
                              );
                            }
                          }}
                          title={`Senar ${strNum} Fret ${fret}: ${node.noteName} (${node.intervalLabel})`}
                          className={`notranslate relative z-10 h-7 w-7 rounded-full font-mono text-[10px] font-bold flex items-center justify-center border transition-transform cursor-pointer ${
                            isTarget
                              ? "bg-[#2F6F4E] border-emerald-300 text-white scale-115 ring-4 ring-emerald-400/35"
                              : isLiveHit || isStringRingingHere
                                ? "bg-amber-400 border-white text-stone-950 scale-110"
                                : isDone
                                  ? "bg-[#EAF3ED] border-[#2F6F4E] text-[#1F5137]"
                                  : inBox
                                    ? node.isRoot
                                      ? "bg-[#B45309] border-amber-300 text-white hover:scale-105"
                                      : "bg-[#784B2A] border-[#D8CBB8] text-white hover:scale-105"
                                    : "bg-stone-800/75 border-stone-600/70 text-stone-400 hover:text-white"
                          }`}
                        >
                          {labelText}
                        </button>
                      </div>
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

