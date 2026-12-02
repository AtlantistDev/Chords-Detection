"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  BookOpen,
  CheckCircle2,
  Ear,
  Eye,
  EyeOff,
  Guitar,
  HelpCircle,
  Mic,
  Play,
  RotateCcw,
  Sparkles,
  Square,
  Volume2,
} from "lucide-react";
import {
  CHORD_BY_ID,
  ChordDefinition,
  DISPLAY_ROOT_NAMES,
  getChordNoteNames,
  transposeChord,
} from "@/lib/chords";
import { playSimulatedChordStrum } from "@/lib/audioEngine";
import {
  ChordFamilyMember,
  ChordFamilyProgression,
  FamilyMode,
  buildChordFamily,
} from "@/lib/theory";
import { FretboardDiagram } from "@/components/FretboardDiagram";

interface ChordFamilyTrainerProps {
  detectedChord: ChordDefinition | null; // Sudah disesuaikan Capo bila aktif
  capoFret: number;
  isListening: boolean;
  onStartMicrophone: () => void;
}

type FamilyTabMode = "explore" | "guitar-memory" | "ear-training";

const STORAGE_KEY = "qchords_family_mastery_v1";

export function ChordFamilyTrainer({
  detectedChord,
  capoFret,
  isListening,
  onStartMicrophone,
}: ChordFamilyTrainerProps) {
  const [keyRoot, setKeyRoot] = useState<number>(0); // Default C Major
  const [familyMode, setFamilyMode] = useState<FamilyMode>("Major");
  const [tabMode, setTabMode] = useState<FamilyTabMode>("explore");
  const [hideDiagramsInExplore, setHideDiagramsInExplore] =
    useState<boolean>(false);

  // State Explore & Auto-Play Progresi
  const [selectedMemberDegree, setSelectedMemberDegree] = useState<string>("I");
  const [autoPlayStep, setAutoPlayStep] = useState<{
    progName: string;
    stepIdx: number;
  } | null>(null);

  // State Mode 2: Latihan Hafal dengan Gitar (Blind Degree atau Named Chord)
  const [blindMemoryMode, setBlindMemoryMode] = useState<boolean>(true);
  const [drillMembers, setDrillMembers] = useState<ChordFamilyMember[]>([]);
  const [drillIdx, setDrillIdx] = useState<number>(0);
  const [revealedHint, setRevealedHint] = useState<boolean>(false);
  const [solvedWithoutHint, setSolvedWithoutHint] = useState<number>(0);
  const [drillCompletedTotal, setDrillCompletedTotal] = useState<number>(0);
  const [masteredDegrees, setMasteredDegrees] = useState<Set<string>>(
    () => new Set()
  );
  const [guitarDrillFeedback, setGuitarDrillFeedback] = useState<string>(
    "Mainkan chord yang diminta menggunakan gitarmu (atau dengarkan contoh suara bila lupa)."
  );

  // State Mode 3: Tebak Suara Gitar (Ear Training)
  const [mysteryMember, setMysteryMember] = useState<ChordFamilyMember | null>(
    null
  );
  const [earCorrectCount, setEarCorrectCount] = useState<number>(0);
  const [earAttemptCount, setEarAttemptCount] = useState<number>(0);
  const [earFeedback, setEarFeedback] = useState<{
    status: "waiting" | "correct" | "wrong";
    text: string;
  }>({
    status: "waiting",
    text: "Tekan 'Mainkan Suara Misteri', dengarkan baik-baik, lalu genjreng ulang di gitar atau klik jawabannya.",
  });

  const [savedMastery, setSavedMastery] = useState<Record<string, number>>({});

  const previewCtxRef = useRef<AudioContext | null>(null);
  const autoPlayTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastConsumedChordRef = useRef<string | null>(null);
  const lastConsumedAtRef = useRef<number>(0);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Record<string, number>;
        if (parsed && typeof parsed === "object") {
          requestAnimationFrame(() => setSavedMastery(parsed));
        }
      }
    } catch {
      // Abaikan error storage
    }

    return () => {
      if (autoPlayTimerRef.current) {
        clearInterval(autoPlayTimerRef.current);
        autoPlayTimerRef.current = null;
      }
      if (previewCtxRef.current) {
        const ctx = previewCtxRef.current;
        previewCtxRef.current = null;
        if (ctx.state !== "closed") {
          void ctx.close().catch(() => undefined);
        }
      }
    };
  }, []);

  const family = useMemo(
    () => buildChordFamily(keyRoot, familyMode),
    [familyMode, keyRoot]
  );

  // Anggota inti 6 derajat diatonis utama (tanpa V7 tambahan untuk kuis standar)
  const coreMembers = useMemo(() => family.members.slice(0, 6), [family.members]);

  const activeExploreMember = useMemo(
    () =>
      family.members.find((m) => m.degree === selectedMemberDegree) ??
      family.members[0],
    [family.members, selectedMemberDegree]
  );

  const stopAutoProgression = useCallback(() => {
    if (autoPlayTimerRef.current) {
      clearInterval(autoPlayTimerRef.current);
      autoPlayTimerRef.current = null;
    }
    setAutoPlayStep(null);
  }, []);

  const persistMastery = useCallback(
    (pct: number) => {
      setSavedMastery((prev) => {
        const best = Math.max(prev[family.keyId] ?? 0, pct);
        if (best === prev[family.keyId]) return prev;
        const next = { ...prev, [family.keyId]: best };
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          // Abaikan
        }
        return next;
      });
    },
    [family.keyId]
  );

  // Inisialisasi antrean latihan saat key/mode berubah
  const startGuitarMemorySession = useCallback(
    (customSequence?: ChordFamilyProgression) => {
      let seq: ChordFamilyMember[];
      if (customSequence) {
        seq = customSequence.numerals.map(
          (deg, idx) =>
            family.members.find((m) => m.degree === deg) ??
            ({
              degree: deg,
              roleTitle: customSequence.name,
              description: "Bagian progresi latihan",
              chord: CHORD_BY_ID[customSequence.chordIds[idx]] ?? family.members[0].chord,
            } as ChordFamilyMember)
        );
      } else {
        // Acak 6 anggota inti family
        seq = [...coreMembers];
        for (let i = seq.length - 1; i > 0; i -= 1) {
          const j = Math.floor(Math.random() * (i + 1));
          const tmp = seq[i];
          seq[i] = seq[j];
          seq[j] = tmp;
        }
      }

      setDrillMembers(seq);
      setDrillIdx(0);
      setRevealedHint(false);
      setSolvedWithoutHint(0);
      setDrillCompletedTotal(0);
      setMasteredDegrees(new Set());
      lastConsumedChordRef.current = null;
      setGuitarDrillFeedback(
        customSequence
          ? `Latihan progresi "${customSequence.name}". Genjreng kunci pertama di gitar!`
          : `Hafalan acak ${family.keyLabel}. Genjreng derajat ${seq[0].degree} di gitar!`
      );
    },
    [coreMembers, family.keyLabel, family.members]
  );

  const startNewEarQuestion = useCallback(
    (playNow: boolean = true) => {
      const pick =
        coreMembers[Math.floor(Math.random() * coreMembers.length)] ??
        coreMembers[0];
      setMysteryMember(pick);
      lastConsumedChordRef.current = null;
      setEarFeedback({
        status: "waiting",
        text: "Dengarkan karakter suaranya — mainkan kunci yang sama di gitarmu atau klik jawaban!",
      });
      if (playNow && pick) {
        playSimulatedChordStrum(pick.chord.frets, previewCtxRef, capoFret);
      }
    },
    [capoFret, coreMembers]
  );

  // Reset saat berpindah Key atau Major/Minor
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      stopAutoProgression();
      setSelectedMemberDegree(familyMode === "Major" ? "I" : "i");
      startGuitarMemorySession();
      startNewEarQuestion(false);
    });
    return () => cancelAnimationFrame(frame);
  }, [
    familyMode,
    startGuitarMemorySession,
    startNewEarQuestion,
    stopAutoProgression,
  ]);

  const handlePlayProgression = (prog: ChordFamilyProgression) => {
    if (autoPlayStep?.progName === prog.name) {
      stopAutoProgression();
      return;
    }
    stopAutoProgression();

    let step = 0;
    const playStep = (idx: number) => {
      const chordId = prog.chordIds[idx];
      const deg = prog.numerals[idx];
      const chord = CHORD_BY_ID[chordId];
      if (!chord) return;
      setSelectedMemberDegree(deg);
      setAutoPlayStep({ progName: prog.name, stepIdx: idx });
      playSimulatedChordStrum(chord.frets, previewCtxRef, capoFret);
    };

    playStep(0);
    autoPlayTimerRef.current = setInterval(() => {
      step = (step + 1) % prog.chordIds.length;
      playStep(step);
    }, 1350);
  };

  // Hitung skor % hafalan Chord Family saat ini
  const currentTargetMember =
    drillIdx < drillMembers.length ? drillMembers[drillIdx] : null;
  const isMemoryDone =
    drillMembers.length > 0 && drillIdx >= drillMembers.length;

  const memoryFluencyPct = useMemo(() => {
    if (drillCompletedTotal === 0) return 0;
    return Math.round((solvedWithoutHint / drillCompletedTotal) * 100);
  }, [drillCompletedTotal, solvedWithoutHint]);

  const submitMemoryAnswer = useCallback(
    (playedChord: ChordDefinition) => {
      if (!currentTargetMember || isMemoryDone) return;
      const now = performance.now();
      if (
        lastConsumedChordRef.current === playedChord.id &&
        now - lastConsumedAtRef.current < 850
      ) {
        return;
      }

      if (playedChord.id === currentTargetMember.chord.id) {
        lastConsumedChordRef.current = playedChord.id;
        lastConsumedAtRef.current = now;

        const nextClean = solvedWithoutHint + (revealedHint ? 0 : 1);
        const nextTotal = drillCompletedTotal + 1;
        const nextIdx = drillIdx + 1;

        setSolvedWithoutHint(nextClean);
        setDrillCompletedTotal(nextTotal);
        setMasteredDegrees((prev) => {
          const next = new Set(prev);
          next.add(currentTargetMember.degree);
          return next;
        });

        const pct = Math.round((nextClean / nextTotal) * 100);
        persistMastery(pct);

        setDrillIdx(nextIdx);
        setRevealedHint(false);

        if (nextIdx >= drillMembers.length) {
          setGuitarDrillFeedback(
            `Mantap! Sesi hafalan ${family.keyLabel} selesai · Hafal murni tanpa intip: ${pct}%.`
          );
        } else {
          setGuitarDrillFeedback(
            `Benar (${currentTargetMember.degree} = ${currentTargetMember.chord.name})! Lanjut ke derajat ${drillMembers[nextIdx].degree}.`
          );
        }
      }
    },
    [
      currentTargetMember,
      drillCompletedTotal,
      drillIdx,
      drillMembers,
      family.keyLabel,
      isMemoryDone,
      persistMastery,
      revealedHint,
      solvedWithoutHint,
    ]
  );

  const submitEarAnswer = useCallback(
    (chosenChord: ChordDefinition, chosenDegree?: string) => {
      if (!mysteryMember || earFeedback.status === "correct") return;
      const now = performance.now();
      if (
        lastConsumedChordRef.current === chosenChord.id &&
        now - lastConsumedAtRef.current < 850
      ) {
        return;
      }
      lastConsumedChordRef.current = chosenChord.id;
      lastConsumedAtRef.current = now;

      setEarAttemptCount((a) => a + 1);
      if (chosenChord.id === mysteryMember.chord.id) {
        setEarCorrectCount((c) => c + 1);
        setEarFeedback({
          status: "correct",
          text: `Tepat! Suara tadi adalah ${mysteryMember.degree} (${mysteryMember.chord.name}).`,
        });
      } else {
        setEarFeedback({
          status: "wrong",
          text: `Itu terdengar seperti ${
            chosenDegree ? `${chosenDegree} · ` : ""
          }${chosenChord.name}. Coba dengarkan ulang dan bandingkan dengan Root I!`,
        });
      }
    },
    [earFeedback.status, mysteryMember]
  );

  // Dengarkan deteksi chord real-time dari mikrofon di Mode 2 & Mode 3
  useEffect(() => {
    if (!isListening || !detectedChord) return;
    if (tabMode === "guitar-memory") {
      const frame = requestAnimationFrame(() => submitMemoryAnswer(detectedChord));
      return () => cancelAnimationFrame(frame);
    }
    if (tabMode === "ear-training") {
      const matched = coreMembers.find((m) => m.chord.id === detectedChord.id);
      const frame = requestAnimationFrame(() =>
        submitEarAnswer(detectedChord, matched?.degree)
      );
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, [coreMembers, detectedChord, isListening, submitEarAnswer, submitMemoryAnswer, tabMode]);

  const effectiveInspectChord = useMemo(() => {
    const base =
      tabMode === "explore"
        ? activeExploreMember.chord
        : tabMode === "guitar-memory" && currentTargetMember
          ? revealedHint || !blindMemoryMode
            ? currentTargetMember.chord
            : null
          : tabMode === "ear-training" && earFeedback.status === "correct" && mysteryMember
            ? mysteryMember.chord
            : null;
    if (!base) return null;
    return capoFret > 0 ? transposeChord(base, -capoFret) : base;
  }, [
    activeExploreMember.chord,
    blindMemoryMode,
    capoFret,
    currentTargetMember,
    earFeedback.status,
    mysteryMember,
    revealedHint,
    tabMode,
  ]);

  const inspectNotes = useMemo(
    () => (effectiveInspectChord ? getChordNoteNames(effectiveInspectChord) : []),
    [effectiveInspectChord]
  );

  const earPct =
    earAttemptCount > 0 ? Math.round((earCorrectCount / earAttemptCount) * 100) : 0;

  return (
    <div className="flex flex-col gap-6">
      {/* Header Pemilihan Kunci & 3 Mode Belajar Chord Family */}
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EEF6F1] border border-[#CFE3D6] text-[#2F6F4E]">
              <BookOpen className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-heading text-base sm:text-lg font-bold text-stone-900">
                Hafalin Chord Family (Keluarga Kunci &amp; Suara Gitar)
              </h2>
              <p className="text-xs text-stone-500">
                Pelajari hubungan derajat I–vi, dengarkan progresi aslinya, lalu uji hafalan &amp; pendengaran langsung dengan gitarmu.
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
                <span>Hubungkan Gitar (Mic)</span>
              </button>
            )}

            <div className="rounded-xl bg-[#FAF8F5] border border-stone-200 px-3 py-1.5 font-mono text-xs flex items-center gap-1.5">
              <Award className="h-3.5 w-3.5 text-[#B45309]" aria-hidden="true" />
              <span className="text-stone-500">Rekor {family.keyLabel}:</span>
              <strong className="text-[#5C3A21]">
                {savedMastery[family.keyId] ?? 0}%
              </strong>
            </div>
          </div>
        </div>

        {/* Picker Key + Major/Minor */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-stone-200/80">
          <div className="lg:col-span-8 flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              Pilih Nada Dasar Family
            </span>
            <div className="flex flex-wrap gap-1.5">
              {DISPLAY_ROOT_NAMES.map((name, pc) => {
                const keyId = `${name}-${familyMode}`;
                const score = savedMastery[keyId] ?? 0;
                return (
                  <button
                    key={`fam-root-${name}`}
                    type="button"
                    onClick={() => setKeyRoot(pc)}
                    className={`notranslate rounded-lg px-2.5 py-1 font-mono text-xs font-bold border transition-colors cursor-pointer inline-flex items-center gap-1 ${
                      keyRoot === pc
                        ? "bg-[#5C3A21] border-[#5C3A21] text-white"
                        : "bg-[#FAF8F5] border-stone-200 text-stone-700 hover:border-[#92582F]"
                    }`}
                  >
                    <span>
                      {name}
                      {familyMode === "Minor" ? "m" : ""}
                    </span>
                    {score > 0 && (
                      <span
                        className={`text-[9px] ${
                          keyRoot === pc ? "text-amber-200" : "text-[#2F6F4E]"
                        }`}
                      >
                        {score}%
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-4 flex flex-col gap-1.5">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">
              Skala Family
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(["Major", "Minor"] as FamilyMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setFamilyMode(m)}
                  className={`rounded-xl px-3 py-1.5 text-xs font-semibold border cursor-pointer ${
                    familyMode === m
                      ? "bg-[#784B2A] border-[#784B2A] text-white"
                      : "bg-[#FAF8F5] border-stone-200 text-stone-700"
                  }`}
                >
                  {m === "Major" ? "Family Mayor (I–vi)" : "Family Minor (i–VII)"}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 3 Tab Mode Latihan */}
        <div
          role="tablist"
          aria-label="Mode belajar Chord Family"
          className="flex flex-wrap gap-2 pt-3 border-t border-stone-200/80"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tabMode === "explore"}
            onClick={() => setTabMode("explore")}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold border cursor-pointer transition-colors ${
              tabMode === "explore"
                ? "bg-[#5C3A21] border-[#5C3A21] text-white"
                : "bg-[#FAF8F5] border-stone-200 text-stone-700 hover:border-[#92582F]"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
            <span>1. Peta Family &amp; Progresi</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tabMode === "guitar-memory"}
            onClick={() => {
              stopAutoProgression();
              setTabMode("guitar-memory");
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold border cursor-pointer transition-colors ${
              tabMode === "guitar-memory"
                ? "bg-[#2F6F4E] border-[#2F6F4E] text-white"
                : "bg-[#FAF8F5] border-stone-200 text-stone-700 hover:border-[#2F6F4E]"
            }`}
          >
            <Guitar className="h-3.5 w-3.5" aria-hidden="true" />
            <span>2. Ujian Hafalan Pakai Gitar</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={tabMode === "ear-training"}
            onClick={() => {
              stopAutoProgression();
              setTabMode("ear-training");
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold border cursor-pointer transition-colors ${
              tabMode === "ear-training"
                ? "bg-[#B45309] border-[#B45309] text-white"
                : "bg-[#FAF8F5] border-stone-200 text-stone-700 hover:border-[#B45309]"
            }`}
          >
            <Ear className="h-3.5 w-3.5" aria-hidden="true" />
            <span>3. Tebak Suara Gitar Family</span>
          </button>
        </div>
      </div>

      {/* Konten Utama Kiri (Interactive Deck) + Kanan (Fretboard Diagram & Info) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 flex flex-col gap-5">
          {/* ============ TAB 1: EKSPLORASI PETA FAMILY & PROGRESI ============ */}
          {tabMode === "explore" && (
            <>
              <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-heading text-sm sm:text-base font-bold text-stone-900">
                      Anggota Chord Family {family.keyLabel}
                    </h3>
                    <p className="text-xs text-stone-500">
                      Klik kartu untuk melihat posisi jari dan mendengar suara gitarnya
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setHideDiagramsInExplore((v) => !v)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-semibold text-stone-700 hover:border-[#92582F] cursor-pointer"
                  >
                    {hideDiagramsInExplore ? (
                      <>
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tampilkan Nama</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Mode Flashcard Tertutup</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2.5">
                  {family.members.map((member) => {
                    const isSelected = selectedMemberDegree === member.degree;
                    const displayChord =
                      capoFret > 0
                        ? transposeChord(member.chord, -capoFret)
                        : member.chord;
                    return (
                      <button
                        key={member.degree}
                        type="button"
                        onClick={() => {
                          setSelectedMemberDegree(member.degree);
                          playSimulatedChordStrum(
                            member.chord.frets,
                            previewCtxRef,
                            0
                          );
                        }}
                        className={`rounded-xl border p-3 text-left transition-all cursor-pointer flex flex-col gap-1 ${
                          isSelected
                            ? "bg-[#5C3A21] border-[#5C3A21] text-white shadow-sm"
                            : "bg-[#FAF8F5] border-stone-200 text-stone-900 hover:border-[#92582F]"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                              isSelected
                                ? "bg-white/20 text-amber-200"
                                : "bg-amber-50 text-[#B45309] border border-amber-200"
                            }`}
                          >
                            {member.degree}
                          </span>
                          <Volume2
                            className={`h-3.5 w-3.5 ${
                              isSelected ? "text-amber-200" : "text-stone-400"
                            }`}
                            aria-hidden="true"
                          />
                        </div>

                        <div className="notranslate font-heading text-xl font-extrabold mt-0.5">
                          {hideDiagramsInExplore && !isSelected
                            ? "?"
                            : displayChord.name}
                        </div>

                        <div
                          className={`text-[10px] leading-tight line-clamp-2 ${
                            isSelected ? "text-stone-200" : "text-stone-500"
                          }`}
                        >
                          {member.roleTitle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Progresi Populer untuk Dihafal Rasanya */}
              <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs flex flex-col gap-3">
                <div>
                  <h3 className="font-heading text-sm font-bold text-stone-900">
                    Progresi Populer di Family {family.keyLabel}
                  </h3>
                  <p className="text-xs text-stone-500">
                    Putar berurutan untuk menghafal perpindahan rasa suaranya, atau langsung latih pakai gitarmu
                  </p>
                </div>

                <div className="flex flex-col gap-2.5">
                  {family.progressions.map((prog) => {
                    const isPlayingThis = autoPlayStep?.progName === prog.name;
                    return (
                      <div
                        key={prog.name}
                        className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <div className="text-xs font-semibold text-stone-800">
                            {prog.name}
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                            {prog.chordIds.map((cid, cIdx) => {
                              const activeNow =
                                isPlayingThis && autoPlayStep.stepIdx === cIdx;
                              const chordObj = CHORD_BY_ID[cid];
                              const label = chordObj
                                ? capoFret > 0
                                  ? transposeChord(chordObj, -capoFret).name
                                  : chordObj.name
                                : cid;
                              return (
                                <span
                                  key={`${prog.name}-${cIdx}`}
                                  className={`notranslate rounded-lg px-2 py-0.5 font-mono text-xs font-bold border ${
                                    activeNow
                                      ? "bg-[#2F6F4E] border-[#2F6F4E] text-white"
                                      : "bg-white border-stone-200 text-stone-800"
                                  }`}
                                >
                                  {prog.numerals[cIdx]} · {label}
                                </span>
                              );
                            })}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => handlePlayProgression(prog)}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold border cursor-pointer ${
                              isPlayingThis
                                ? "bg-[#B91C1C] border-[#B91C1C] text-white"
                                : "bg-white border-stone-300 text-stone-800 hover:border-[#5C3A21]"
                            }`}
                          >
                            {isPlayingThis ? (
                              <>
                                <Square className="h-3 w-3 fill-current" aria-hidden="true" />
                                <span>Stop</span>
                              </>
                            ) : (
                              <>
                                <Play className="h-3 w-3 fill-current" aria-hidden="true" />
                                <span>Dengar</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              stopAutoProgression();
                              startGuitarMemorySession(prog);
                              setTabMode("guitar-memory");
                            }}
                            className="inline-flex items-center gap-1 rounded-lg bg-[#5C3A21] hover:bg-[#4A2E1B] px-2.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                          >
                            <Guitar className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Latih di Gitar</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* ============ TAB 2: UJIAN HAFALAN DENGAN GITAR ============ */}
          {tabMode === "guitar-memory" && (
            <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-xs flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-heading text-base font-bold text-stone-900">
                    Ujian Hafalan Family {family.keyLabel} (Deteksi Gitar)
                  </h3>
                  <p className="text-xs text-stone-500">
                    Genjreng kunci gitar yang tepat pada gitarmu untuk menyelesaikan seluruh anggota family!
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBlindMemoryMode((v) => !v)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                      blindMemoryMode
                        ? "bg-amber-50 border-amber-300 text-[#B45309]"
                        : "bg-[#FAF8F5] border-stone-200 text-stone-700"
                    }`}
                  >
                    {blindMemoryMode ? "Mode Hafal: Tebak Nama" : "Mode Nama Terlihat"}
                  </button>
                  <button
                    type="button"
                    onClick={() => startGuitarMemorySession()}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-1 text-xs font-semibold text-stone-700 hover:border-[#5C3A21] cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Acak Baru</span>
                  </button>
                </div>
              </div>

              {/* Strip Kemajuan & Persentase Hafalan */}
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-xl bg-[#FAF8F5] border border-stone-200 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-stone-500">
                    Hafal Tanpa Intip
                  </div>
                  <div className="font-heading text-2xl font-bold text-[#2F6F4E] tabular-nums">
                    {memoryFluencyPct}%
                  </div>
                </div>
                <div className="rounded-xl bg-[#FAF8F5] border border-stone-200 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-stone-500">
                    Urutan Target
                  </div>
                  <div className="font-heading text-2xl font-bold text-stone-900 tabular-nums">
                    {Math.min(drillIdx, drillMembers.length)} / {drillMembers.length}
                  </div>
                </div>
                <div className="rounded-xl bg-[#FAF8F5] border border-stone-200 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-stone-500">
                    Terdengar di Mic
                  </div>
                  <div className="notranslate font-heading text-2xl font-bold text-[#5C3A21]">
                    {detectedChord ? detectedChord.name : isListening ? "..." : "Off"}
                  </div>
                </div>
              </div>

              {/* Kartu Target Saat Ini */}
              <div className="rounded-2xl border-2 border-[#D8CBB8] bg-[#FAF8F5] p-6 text-center flex flex-col items-center gap-3">
                {isMemoryDone ? (
                  <>
                    <CheckCircle2
                      className="h-10 w-10 text-[#2F6F4E]"
                      aria-hidden="true"
                    />
                    <h4 className="font-heading text-2xl font-extrabold text-stone-900">
                      Sesi Hafalan Selesai · {memoryFluencyPct}% Lancar!
                    </h4>
                    <button
                      type="button"
                      onClick={() => startGuitarMemorySession()}
                      className="mt-1 inline-flex items-center gap-2 rounded-xl bg-[#5C3A21] hover:bg-[#4A2E1B] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
                    >
                      <RotateCcw className="h-4 w-4" aria-hidden="true" />
                      <span>Latih Lagi</span>
                    </button>
                  </>
                ) : currentTargetMember ? (
                  <>
                    <span className="rounded-full bg-amber-100 border border-amber-300 px-3 py-1 font-mono text-xs font-bold text-[#B45309]">
                      Family {family.keyLabel} · Derajat {currentTargetMember.degree}
                    </span>

                    <div className="notranslate font-heading text-5xl font-extrabold text-stone-900 tracking-tight">
                      {blindMemoryMode && !revealedHint
                        ? `${currentTargetMember.degree} = ?`
                        : capoFret > 0
                          ? transposeChord(currentTargetMember.chord, -capoFret).name
                          : currentTargetMember.chord.name}
                    </div>

                    <p className="text-xs text-stone-600 max-w-md">
                      {currentTargetMember.roleTitle} — {currentTargetMember.description}
                    </p>

                    <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
                      <button
                        type="button"
                        onClick={() =>
                          playSimulatedChordStrum(
                            currentTargetMember.chord.frets,
                            previewCtxRef,
                            0
                          )
                        }
                        className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 px-3 py-1.5 text-xs font-semibold text-stone-800 cursor-pointer"
                      >
                        <Volume2 className="h-3.5 w-3.5 text-[#5C3A21]" aria-hidden="true" />
                        <span>Hint Suara Gitar</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setRevealedHint(true)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3 py-1.5 text-xs font-semibold text-[#B45309] cursor-pointer"
                      >
                        <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Intip Kunci &amp; Jari</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => submitMemoryAnswer(currentTargetMember.chord)}
                        className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 bg-[#EAF3ED] hover:bg-[#DCEEE3] px-3 py-1.5 text-xs font-semibold text-[#1F5137] cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Simulasi Lulus</span>
                      </button>
                    </div>
                  </>
                ) : null}

                <p className="text-xs font-medium text-[#2F6F4E] mt-1">
                  {guitarDrillFeedback}
                </p>
              </div>

              {/* Chip Progres Derajat I .. vi */}
              <div className="flex flex-wrap items-center gap-2">
                {coreMembers.map((m) => {
                  const done = masteredDegrees.has(m.degree);
                  return (
                    <span
                      key={`deg-pill-${m.degree}`}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono text-xs font-semibold border ${
                        done
                          ? "bg-[#EAF3ED] border-[#2F6F4E] text-[#1F5137]"
                          : "bg-stone-100 border-stone-200 text-stone-500"
                      }`}
                    >
                      {done && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
                      {m.degree}
                    </span>
                  );
                })}
              </div>
            </div>
          )}

          {/* ============ TAB 3: TEBAK SUARA GITAR CHORD FAMILY ============ */}
          {tabMode === "ear-training" && (
            <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-xs flex flex-col gap-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-heading text-base font-bold text-stone-900">
                    Tebak Suara Gitar Family {family.keyLabel}
                  </h3>
                  <p className="text-xs text-stone-500">
                    Dengarkan suara chord gitarnya, lalu tirukan di gitarmu (Mic) atau pilih jawabannya di bawah!
                  </p>
                </div>

                <div className="rounded-xl bg-[#FAF8F5] border border-stone-200 px-3 py-1.5 font-mono text-xs">
                  Akurasi Telinga: <strong className="text-[#2F6F4E]">{earPct}%</strong>{" "}
                  <span className="text-stone-400">
                    ({earCorrectCount}/{earAttemptCount})
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-stone-200 bg-[#FAF8F5] p-5 flex flex-col items-center text-center gap-3">
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (!mysteryMember) {
                        startNewEarQuestion(true);
                      } else {
                        playSimulatedChordStrum(
                          mysteryMember.chord.frets,
                          previewCtxRef,
                          capoFret
                        );
                      }
                    }}
                    className="h-11 px-5 rounded-xl bg-[#B45309] hover:bg-amber-800 text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Volume2 className="h-4 w-4" aria-hidden="true" />
                    <span>Putar Suara Misteri</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      playSimulatedChordStrum(
                        coreMembers[0].chord.frets,
                        previewCtxRef,
                        capoFret
                      )
                    }
                    className="h-11 px-4 rounded-xl border border-stone-300 bg-white hover:bg-stone-100 text-stone-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      Patokan Root ({coreMembers[0].degree} · {coreMembers[0].chord.name})
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => startNewEarQuestion(true)}
                    className="h-11 px-4 rounded-xl bg-[#5C3A21] hover:bg-[#4A2E1B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Soal Baru</span>
                  </button>
                </div>

                <p
                  className={`text-xs sm:text-sm font-medium mt-1 ${
                    earFeedback.status === "correct"
                      ? "text-[#2F6F4E]"
                      : earFeedback.status === "wrong"
                        ? "text-[#B91C1C]"
                        : "text-stone-600"
                  }`}
                >
                  {earFeedback.text}
                </p>

                {isListening && (
                  <div className="font-mono text-xs text-stone-600">
                    Deteksi gitar aktif:{" "}
                    <strong className="text-[#5C3A21]">
                      {detectedChord ? detectedChord.name : "menunggu genjrengan..."}
                    </strong>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {coreMembers.map((m) => (
                  <button
                    key={`ear-choice-${m.degree}`}
                    type="button"
                    onClick={() => {
                      playSimulatedChordStrum(m.chord.frets, previewCtxRef, capoFret);
                      submitEarAnswer(m.chord, m.degree);
                    }}
                    className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      earFeedback.status === "correct" &&
                      mysteryMember?.degree === m.degree
                        ? "bg-[#2F6F4E] border-[#2F6F4E] text-white"
                        : "bg-[#FAF8F5] border-stone-200 text-stone-900 hover:border-[#B45309]"
                    }`}
                  >
                    <div className="font-mono text-[11px] opacity-80">
                      Derajat {m.degree}
                    </div>
                    <div className="notranslate font-heading text-lg font-bold">
                      {capoFret > 0
                        ? transposeChord(m.chord, -capoFret).name
                        : m.chord.name}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Kolom Kanan: Diagram Bentuk Jari + Detail Nada */}
        <div className="lg:col-span-5 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-xs flex flex-col gap-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#784B2A]">
                {tabMode === "explore"
                  ? `Derajat ${activeExploreMember.degree} · ${family.keyLabel}`
                  : "Bentuk Kunci Target"}
              </span>
              <h3
                translate="no"
                className="notranslate font-heading text-3xl font-bold text-stone-900 mt-0.5"
              >
                {effectiveInspectChord ? effectiveInspectChord.name : "— (Tersembunyi)"}
              </h3>
              <p className="text-xs text-stone-500 mt-0.5">
                {effectiveInspectChord
                  ? `${effectiveInspectChord.fullName} · ${
                      effectiveInspectChord.isOpenPosition
                        ? "Open Position"
                        : "Barre Position"
                    }`
                  : "Coba ingat & genjreng dulu di gitar, atau klik Intip Kunci"}
              </p>
            </div>

            {effectiveInspectChord && (
              <button
                type="button"
                onClick={() =>
                  playSimulatedChordStrum(
                    effectiveInspectChord.frets,
                    previewCtxRef,
                    capoFret
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#5C3A21] hover:bg-[#4A2E1B] px-3 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Bunyikan</span>
              </button>
            )}
          </div>

          {effectiveInspectChord && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FAF8F5] border border-stone-200 px-3 py-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[10px] font-semibold uppercase text-stone-500 mr-1">
                  Nada:
                </span>
                {inspectNotes.map((note, idx) => (
                  <span
                    key={`${note}-${idx}`}
                    className={`notranslate rounded px-2 py-0.5 font-mono text-xs font-semibold border ${
                      idx === 0
                        ? "bg-amber-50 border-amber-300 text-[#B45309]"
                        : "bg-emerald-50 border-emerald-200 text-[#2F6F4E]"
                    }`}
                  >
                    {note}
                  </span>
                ))}
              </div>
              <span className="font-mono text-xs text-stone-700">
                {effectiveInspectChord.frets.join(" ")}
              </span>
            </div>
          )}

          <div className="flex justify-center">
            <FretboardDiagram
              chord={effectiveInspectChord}
              capoFret={capoFret}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

