"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Check,
  Copy,
  Crosshair,
  Disc3,
  Gauge,
  Guitar,
  Mic,
  MicOff,
  Radio,
  ShieldCheck,
  Sliders,
  Sparkles,
  Swords,
  Trash2,
  Volume2,
  VolumeX,
  Wand2,
} from "lucide-react";
import {
  CHORD_DICTIONARY,
  ChordDefinition,
  ChordQuality,
  QUICK_PICK_CHORDS,
  buildSimulatedChroma,
  getChordNoteNames,
  transposeChord,
} from "@/lib/chords";
import {
  AudioInputDeviceInfo,
  ChordCandidate,
  ChordStabilizer,
  FFT_SIZE,
  MAX_ANALYSIS_FREQ_HZ,
  MIN_ANALYSIS_FREQ_HZ,
  MicrophoneErrorInfo,
  PerStringTunerReading,
  StringDetectionInfo,
  analyzeAnalyserNode,
  buildSimulatedChordStrings,
  buildSimulatedSingleString,
  createAudioContext,
  createIdleStrings,
  dbToLinearRms,
  detectPerStringTuner,
  getMicrophoneErrorMessage,
  isAudioCaptureSupported,
  listAudioInputDevices,
  matchChord,
  playSimulatedChordStrum,
  playSingleStringPluck,
  requestGuitarMicrophoneStream,
  rmsToDbfs,
} from "@/lib/audioEngine";
import { FretboardDiagram } from "@/components/FretboardDiagram";
import { ChromaBars } from "@/components/ChromaBars";
import { StringMonitor } from "@/components/StringMonitor";
import { PerStringTuner } from "@/components/PerStringTuner";
import { SongAnalyzer } from "@/components/SongAnalyzer";
import { ChordNinjaGame } from "@/components/ChordNinjaGame";

type StudioMode = "chord" | "per-string" | "mp3" | "game";
type SimulatorTab = "Populer" | ChordQuality;

interface ProgressionEntry {
  uid: string;
  chord: ChordDefinition;
  source: "mic" | "sim";
}

const EMPTY_CHROMA = new Array<number>(12).fill(0);
const MIN_GATE_DB = -72;
const MAX_GATE_DB = -18;
const DEFAULT_GATE_DB = -44;
const METER_MIN_DB = -72;
const METER_MAX_DB = -6;
const MIN_INPUT_GAIN = 1;
const MAX_INPUT_GAIN = 12;
const DEFAULT_INPUT_GAIN = 2.5;

const SIMULATOR_TABS: SimulatorTab[] = [
  "Populer",
  "Major",
  "Minor",
  "7th",
  "Min7",
  "Maj7",
  "Sus2",
  "Sus4",
  "Add9",
  "5",
];

function dbToMeterPercent(db: number): number {
  const clamped = Math.max(METER_MIN_DB, Math.min(METER_MAX_DB, db));
  return Math.round(
    ((clamped - METER_MIN_DB) / (METER_MAX_DB - METER_MIN_DB)) * 100
  );
}

export function ChordDetector() {
  const [studioMode, setStudioMode] = useState<StudioMode>("chord");

  const [isMounted, setIsMounted] = useState(false);
  const [isSupported, setIsSupported] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [usedFallbackAudio, setUsedFallbackAudio] = useState(false);

  const [devices, setDevices] = useState<AudioInputDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>("");
  const [micError, setMicError] = useState<MicrophoneErrorInfo | null>(null);

  const [noiseGateDb, setNoiseGateDb] = useState<number>(DEFAULT_GATE_DB);
  const noiseGateRmsRef = useRef<number>(dbToLinearRms(DEFAULT_GATE_DB));
  const [calibratedFeedback, setCalibratedFeedback] = useState<boolean>(false);

  const [inputGain, setInputGain] = useState<number>(DEFAULT_INPUT_GAIN);
  const inputGainRef = useRef<number>(DEFAULT_INPUT_GAIN);

  const [rmsDb, setRmsDb] = useState<number>(-90);
  const latestRmsDbRef = useRef<number>(-90);
  const [isGated, setIsGated] = useState<boolean>(true);
  const [isSustaining, setIsSustaining] = useState<boolean>(false);
  const [zeroSignalWarning, setZeroSignalWarning] = useState<
    "none" | "muted" | "silent"
  >("none");

  const [chroma, setChroma] = useState<number[]>(EMPTY_CHROMA);
  const [activeMatch, setActiveMatch] = useState<ChordCandidate | null>(null);
  const [shapeMatch, setShapeMatch] = useState<ChordCandidate | null>(null);
  const [candidates, setCandidates] = useState<ChordCandidate[]>([]);
  const [capoFret, setCapoFret] = useState<number>(0);
  const capoRef = useRef<number>(0);
  const [activeStrings, setActiveStrings] = useState<StringDetectionInfo[]>(() =>
    createIdleStrings()
  );

  const [lockedStringIndex, setLockedStringIndex] = useState<number | null>(
    null
  );
  const lockedStringRef = useRef<number | null>(null);
  const [tunerReading, setTunerReading] = useState<PerStringTunerReading>(() =>
    detectPerStringTuner([], null)
  );

  const [isSimulating, setIsSimulating] = useState<boolean>(false);
  const [simulatorTab, setSimulatorTab] = useState<SimulatorTab>("Populer");
  const [isAudioPreviewEnabled, setIsAudioPreviewEnabled] =
    useState<boolean>(true);

  const [progression, setProgression] = useState<ProgressionEntry[]>([]);
  const [copiedProgression, setCopiedProgression] = useState<boolean>(false);

  const audioContextRef = useRef<AudioContext | null>(null);
  const previewAudioCtxRef = useRef<AudioContext | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const gainNodeRef = useRef<GainNode | null>(null);
  const analyserNodeRef = useRef<AnalyserNode | null>(null);
  const silentSinkRef = useRef<GainNode | null>(null);
  const rafIdRef = useRef<number | null>(null);
  const stabilizerRef = useRef<ChordStabilizer>(new ChordStabilizer());
  const lastUiSyncRef = useRef<number>(0);
  const lastLockedIdRef = useRef<string | null>(null);
  const zeroSignalStartRef = useRef<number | null>(null);
  const isMountedRef = useRef<boolean>(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const calibrateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const appendToProgression = useCallback(
    (chord: ChordDefinition, source: "mic" | "sim") => {
      setProgression((prev) => {
        const last = prev[prev.length - 1];
        if (last && last.chord.id === chord.id) {
          return prev;
        }
        const entry: ProgressionEntry = {
          uid: `${chord.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          chord,
          source,
        };
        const updated = [...prev, entry];
        return updated.slice(-24);
      });
    },
    []
  );

  const releaseAudioResources = useCallback(() => {
    if (rafIdRef.current !== null) {
      cancelAnimationFrame(rafIdRef.current);
      rafIdRef.current = null;
    }

    for (const nodeRef of [
      sourceNodeRef,
      gainNodeRef,
      analyserNodeRef,
      silentSinkRef,
    ]) {
      if (nodeRef.current) {
        try {
          nodeRef.current.disconnect();
        } catch {
          // Abaikan jika node sudah terputus
        }
        nodeRef.current = null;
      }
    }

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Abaikan kesalahan stop track
        }
      });
      mediaStreamRef.current = null;
    }

    if (audioContextRef.current) {
      const ctx = audioContextRef.current;
      audioContextRef.current = null;
      if (ctx.state !== "closed") {
        void ctx.close().catch(() => undefined);
      }
    }
  }, []);

  const stopMicrophone = useCallback(() => {
    releaseAudioResources();
    stabilizerRef.current.reset(capoRef.current);
    lastLockedIdRef.current = null;
    zeroSignalStartRef.current = null;
    setIsListening(false);
    setIsStarting(false);
    setRmsDb(-90);
    latestRmsDbRef.current = -90;
    setIsGated(true);
    setIsSustaining(false);
    setZeroSignalWarning("none");
    setShapeMatch(null);
    setActiveStrings(createIdleStrings(capoRef.current));
    setTunerReading(
      detectPerStringTuner([], lockedStringRef.current, capoRef.current)
    );
  }, [releaseAudioResources]);

  const refreshDevices = useCallback(async () => {
    try {
      const list = await listAudioInputDevices();
      if (isMountedRef.current) {
        setDevices(list);
      }
    } catch {
      // Abaikan jika enumerateDevices ditolak sebelum izin diberikan
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    const supported = isAudioCaptureSupported();

    const frame = requestAnimationFrame(() => {
      if (!isMountedRef.current) return;
      setIsMounted(true);
      setIsSupported(supported);
      if (supported) {
        void refreshDevices();
      }
    });

    const handleDeviceChange = () => {
      void refreshDevices();
    };

    const mediaDevices =
      typeof navigator !== "undefined" ? navigator.mediaDevices : undefined;
    if (mediaDevices && typeof mediaDevices.addEventListener === "function") {
      mediaDevices.addEventListener("devicechange", handleDeviceChange);
    }

    return () => {
      isMountedRef.current = false;
      cancelAnimationFrame(frame);
      if (
        mediaDevices &&
        typeof mediaDevices.removeEventListener === "function"
      ) {
        mediaDevices.removeEventListener("devicechange", handleDeviceChange);
      }
      releaseAudioResources();
      if (copyTimerRef.current) {
        clearTimeout(copyTimerRef.current);
        copyTimerRef.current = null;
      }
      if (calibrateTimerRef.current) {
        clearTimeout(calibrateTimerRef.current);
        calibrateTimerRef.current = null;
      }
      if (previewAudioCtxRef.current) {
        const previewCtx = previewAudioCtxRef.current;
        previewAudioCtxRef.current = null;
        if (previewCtx.state !== "closed") {
          void previewCtx.close().catch(() => undefined);
        }
      }
    };
  }, [refreshDevices, releaseAudioResources]);

  const startMicrophone = useCallback(
    async (overrideDeviceId?: string, forceStandardMode: boolean = false) => {
      const targetDeviceId =
        overrideDeviceId !== undefined ? overrideDeviceId : selectedDeviceId;

      if (!isAudioCaptureSupported()) {
        setMicError(
          getMicrophoneErrorMessage(
            Object.assign(new Error("Web Audio API tidak tersedia"), {
              name: "NotSupportedError",
            })
          )
        );
        return;
      }

      releaseAudioResources();
      stabilizerRef.current.reset(capoRef.current);
      lastLockedIdRef.current = null;
      zeroSignalStartRef.current = null;

      setIsStarting(true);
      setMicError(null);
      setZeroSignalWarning("none");
      setIsSimulating(false);
      setActiveMatch(null);
      setShapeMatch(null);
      setCandidates([]);
      setChroma(EMPTY_CHROMA);
      setActiveStrings(createIdleStrings(capoRef.current));
      setTunerReading(
        detectPerStringTuner([], lockedStringRef.current, capoRef.current)
      );

      let ctx: AudioContext | null = null;
      try {
        ctx = createAudioContext();
        audioContextRef.current = ctx;
        if (ctx.state === "suspended") {
          void ctx.resume().catch(() => undefined);
        }

        const { stream, usedFallback } = await requestGuitarMicrophoneStream(
          targetDeviceId || undefined,
          forceStandardMode
        );

        if (!isMountedRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          void ctx.close().catch(() => undefined);
          return;
        }

        if (ctx.state === "suspended") {
          await ctx.resume();
        }

        const audioTrack = stream.getAudioTracks()[0];
        if (audioTrack) {
          audioTrack.enabled = true;
          if (audioTrack.muted) {
            setZeroSignalWarning("muted");
          }
          audioTrack.onmute = () => {
            if (isMountedRef.current) setZeroSignalWarning("muted");
          };
          audioTrack.onunmute = () => {
            if (isMountedRef.current) setZeroSignalWarning("none");
          };
        }

        const source = ctx.createMediaStreamSource(stream);
        const inputGainNode = ctx.createGain();
        inputGainNode.gain.value = inputGainRef.current;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = FFT_SIZE;
        analyser.smoothingTimeConstant = 0.6;
        analyser.minDecibels = -105;
        analyser.maxDecibels = -10;

        const silentSink = ctx.createGain();
        silentSink.gain.value = 0;

        source.connect(inputGainNode);
        inputGainNode.connect(analyser);
        analyser.connect(silentSink);
        silentSink.connect(ctx.destination);

        mediaStreamRef.current = stream;
        sourceNodeRef.current = source;
        gainNodeRef.current = inputGainNode;
        analyserNodeRef.current = analyser;
        silentSinkRef.current = silentSink;

        setUsedFallbackAudio(usedFallback);
        setIsListening(true);
        setIsStarting(false);

        void refreshDevices();

        const freqBuffer = new Float32Array(analyser.frequencyBinCount);
        const timeBuffer = new Float32Array(analyser.fftSize);

        const processFrame = () => {
          if (
            !isMountedRef.current ||
            !analyserNodeRef.current ||
            !audioContextRef.current
          ) {
            return;
          }

          const now = performance.now();
          const analysis = analyzeAnalyserNode(
            analyserNodeRef.current,
            freqBuffer,
            timeBuffer,
            audioContextRef.current.sampleRate
          );
          latestRmsDbRef.current = analysis.rmsDb;

          if (analysis.peakSample <= 1e-6) {
            if (zeroSignalStartRef.current === null) {
              zeroSignalStartRef.current = now;
            } else if (now - zeroSignalStartRef.current > 2500) {
              setZeroSignalWarning((prev) =>
                prev === "muted" ? "muted" : "silent"
              );
            }
          } else {
            zeroSignalStartRef.current = null;
            setZeroSignalWarning((prev) => (prev === "none" ? prev : "none"));
          }

          const stabilized = stabilizerRef.current.update({
            chroma: analysis.chroma,
            bassChroma: analysis.bassChroma,
            peaks: analysis.peaks,
            rms: analysis.rms,
            noiseGate: noiseGateRmsRef.current,
            hasSignal: analysis.hasSignal,
            timestampMs: now,
            lockedStringIndex: lockedStringRef.current,
            capoFret: capoRef.current,
          });

          const nextLockedId = stabilized.shapeMatch?.chord.id ?? null;
          const lockChanged = nextLockedId !== lastLockedIdRef.current;

          if (lockChanged) {
            lastLockedIdRef.current = nextLockedId;
            if (stabilized.shapeMatch) {
              appendToProgression(stabilized.shapeMatch.chord, "mic");
            }
          }

          if (lockChanged || now - lastUiSyncRef.current >= 35) {
            lastUiSyncRef.current = now;
            setRmsDb(analysis.rmsDb);
            setIsGated(stabilized.isGated);
            setIsSustaining(stabilized.isSustaining);
            setChroma(stabilized.displayChroma);
            setActiveMatch(stabilized.lockedMatch);
            setShapeMatch(stabilized.shapeMatch);
            setCandidates(stabilized.topCandidates);
            setActiveStrings(stabilized.activeStrings);
            setTunerReading(stabilized.tunerReading);
          }

          rafIdRef.current = requestAnimationFrame(processFrame);
        };

        rafIdRef.current = requestAnimationFrame(processFrame);
      } catch (err) {
        releaseAudioResources();
        setIsListening(false);
        setIsStarting(false);
        setMicError(getMicrophoneErrorMessage(err));
      }
    },
    [
      appendToProgression,
      refreshDevices,
      releaseAudioResources,
      selectedDeviceId,
    ]
  );

  const handleModeSwitch = (mode: StudioMode) => {
    setStudioMode(mode);
    if (mode === "mp3" && (isListening || isStarting)) {
      stopMicrophone();
    }
  };

  const handleToggleMicrophone = () => {
    if (isListening || isStarting) {
      stopMicrophone();
    } else {
      if (studioMode === "mp3") setStudioMode("chord");
      void startMicrophone(undefined, false);
    }
  };

  const handleDeviceChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const nextDeviceId = event.target.value;
    setSelectedDeviceId(nextDeviceId);
    if (isListening) {
      void startMicrophone(nextDeviceId, usedFallbackAudio);
    }
  };

  const handleNoiseGateChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const db = Number(event.target.value);
    setNoiseGateDb(db);
    noiseGateRmsRef.current = dbToLinearRms(db);
  };

  const handleAutoCalibrateGate = () => {
    const measuredDb = latestRmsDbRef.current;
    const targetDb =
      measuredDb <= -80
        ? DEFAULT_GATE_DB
        : Math.max(-64, Math.min(-20, Math.round(measuredDb + 7)));

    setNoiseGateDb(targetDb);
    noiseGateRmsRef.current = dbToLinearRms(targetDb);
    stabilizerRef.current.reset();
    lastLockedIdRef.current = null;
    setActiveMatch(null);
    setCandidates([]);
    setActiveStrings(createIdleStrings());
    setTunerReading(detectPerStringTuner([], lockedStringRef.current));
    setCalibratedFeedback(true);

    if (calibrateTimerRef.current) {
      clearTimeout(calibrateTimerRef.current);
    }
    calibrateTimerRef.current = setTimeout(() => {
      setCalibratedFeedback(false);
      calibrateTimerRef.current = null;
    }, 1800);
  };

  const handleInputGainChange = (
    event: React.ChangeEvent<HTMLInputElement>
  ) => {
    const gainVal = Number(event.target.value);
    setInputGain(gainVal);
    inputGainRef.current = gainVal;
    if (gainNodeRef.current && audioContextRef.current) {
      gainNodeRef.current.gain.setTargetAtTime(
        gainVal,
        audioContextRef.current.currentTime,
        0.02
      );
    }
  };

  const handleSelectLockedString = (idx: number | null) => {
    setLockedStringIndex(idx);
    lockedStringRef.current = idx;
    if (!isListening) {
      setTunerReading(detectPerStringTuner([], idx, capoRef.current));
    }
  };

  const handleCapoChange = (event: React.ChangeEvent<HTMLSelectElement>) => {
    const nextCapo = Number(event.target.value);
    setCapoFret(nextCapo);
    capoRef.current = nextCapo;
    lastLockedIdRef.current = null;
    if (!isListening) {
      setActiveStrings(createIdleStrings(nextCapo));
      setTunerReading(detectPerStringTuner([], lockedStringRef.current, nextCapo));
    }
    if (activeMatch) {
      setShapeMatch({
        ...activeMatch,
        chord: transposeChord(activeMatch.chord, -nextCapo),
      });
    }
  };

  const handleSimulateChord = (
    shapeChord: ChordDefinition,
    recordHistory: boolean = true
  ) => {
    if (isListening || isStarting) {
      stopMicrophone();
    }

    setMicError(null);
    setZeroSignalWarning("none");
    setIsSimulating(true);
    setIsGated(false);
    setIsSustaining(false);

    const currentCapo = capoRef.current;
    const concertChord = transposeChord(shapeChord, currentCapo);
    const simChroma = buildSimulatedChroma(concertChord);
    const result = matchChord(simChroma);
    const simStrings = buildSimulatedChordStrings(shapeChord, currentCapo);

    const concertCand: ChordCandidate = result.bestMatch ?? {
      chord: concertChord,
      similarity: 0.99,
      score: 0.99,
      confidence: 99,
    };

    setChroma(simChroma);
    setRmsDb(rmsToDbfs(0.055));
    setActiveStrings(simStrings);
    setActiveMatch(concertCand);
    setShapeMatch({
      ...concertCand,
      chord: shapeChord,
    });
    setCandidates(result.topCandidates);

    if (recordHistory) {
      appendToProgression(shapeChord, "sim");
    }

    if (isAudioPreviewEnabled) {
      playSimulatedChordStrum(
        shapeChord.frets,
        previewAudioCtxRef,
        currentCapo
      );
    }
  };

  const handleSimulateSingleString = (
    stringIndex: number,
    fret: number = 0
  ) => {
    if (isListening || isStarting) {
      stopMicrophone();
    }

    setMicError(null);
    setZeroSignalWarning("none");
    setIsSimulating(true);
    setIsGated(false);
    setIsSustaining(false);

    const currentCapo = capoRef.current;
    const { strings, chroma: singleChroma } = buildSimulatedSingleString(
      stringIndex,
      fret,
      currentCapo
    );
    const simString = strings[stringIndex];
    setActiveMatch(null);
    setShapeMatch(null);
    setCandidates([]);
    setChroma(singleChroma);
    setActiveStrings(strings);
    setRmsDb(rmsToDbfs(0.045));
    setTunerReading({
      isActive: true,
      stringIndex,
      stringNumber: simString.stringNumber,
      openNote: simString.openNote,
      detectedNote: simString.detectedNote,
      fret,
      frequencyHz: simString.frequencyHz,
      targetHz: simString.frequencyHz,
      centsOff: 0,
      inTune: true,
      tuningHint: "Pas",
    });

    if (isAudioPreviewEnabled) {
      playSingleStringPluck(stringIndex, fret, previewAudioCtxRef, currentCapo);
    }
  };

  const handleCopyProgression = async () => {
    if (progression.length === 0) return;
    const text = progression.map((item) => item.chord.name).join(" - ");
    try {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        await navigator.clipboard.writeText(text);
        setCopiedProgression(true);
        if (copyTimerRef.current) {
          clearTimeout(copyTimerRef.current);
        }
        copyTimerRef.current = setTimeout(() => {
          setCopiedProgression(false);
          copyTimerRef.current = null;
        }, 1800);
      }
    } catch {
      // Abaikan jika akses clipboard tidak diizinkan
    }
  };

  const simulatorChords = useMemo(() => {
    if (simulatorTab === "Populer") {
      return QUICK_PICK_CHORDS;
    }
    return CHORD_DICTIONARY.filter((c) => c.quality === simulatorTab);
  }, [simulatorTab]);

  const concertChord = activeMatch?.chord ?? null;
  const activeChord =
    (capoFret > 0 ? shapeMatch?.chord : concertChord) ?? concertChord;
  const activeNotes = concertChord ? getChordNoteNames(concertChord) : [];
  const meterPercent = dbToMeterPercent(rmsDb);
  const gateMarkerPercent = dbToMeterPercent(noiseGateDb);
  const topLiveCandidate = candidates[0] ?? null;

  const primarySingleString = useMemo(() => {
    if (activeChord) return null;
    const ringing = activeStrings
      .filter((s) => s.isRinging)
      .sort((a, b) => b.level - a.level);
    return ringing[0] ?? null;
  }, [activeChord, activeStrings]);

  const ringingStringCount = useMemo(
    () => activeStrings.filter((s) => s.isRinging).length,
    [activeStrings]
  );

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 flex flex-col gap-6">
      {/* Studio Top Control Bar */}
      <header className="rounded-2xl border border-indigo-400/15 bg-[#111224]/95 backdrop-blur-md p-4 sm:p-5 shadow-[0_18px_50px_rgba(3,4,15,0.65)]">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          {/* Brand & Live Status */}
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 via-indigo-700 to-violet-900 border border-indigo-400/30 shadow-inner">
              <Guitar className="h-5 w-5 text-emerald-300" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1
                  translate="no"
                  className="notranslate text-xl sm:text-2xl font-bold tracking-tight text-slate-50 font-heading"
                >
                  FretSense
                </h1>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-medium border ${
                    studioMode === "mp3"
                      ? "bg-violet-500/15 text-violet-200 border-violet-400/40"
                      : isListening
                        ? isSustaining
                          ? "bg-amber-500/15 text-amber-300 border-amber-400/40"
                          : "bg-emerald-500/15 text-emerald-300 border-emerald-400/40"
                        : isSimulating
                          ? "bg-indigo-500/20 text-indigo-200 border-indigo-400/40"
                          : "bg-slate-800/80 text-slate-300 border-slate-700"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      studioMode === "mp3"
                        ? "bg-violet-400"
                        : isListening
                          ? isSustaining
                            ? "bg-amber-400"
                            : "bg-emerald-400 animate-pulse motion-reduce:animate-none"
                          : isSimulating
                            ? "bg-indigo-400"
                            : "bg-slate-500"
                    }`}
                  />
                  {studioMode === "mp3"
                    ? "Mode Analisis Lagu"
                    : studioMode === "game"
                      ? "Mode Game"
                      : isListening
                        ? isSustaining
                          ? "Menahan Sustain"
                          : "Mikrofon Aktif"
                        : isSimulating
                          ? "Mode Simulasi"
                          : "Siap Deteksi"}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-slate-400 mt-0.5">
                {CHORD_DICTIONARY.length} kamus chord · Per-Senar &amp; Tuner ·
                MP3 &amp; Lirik · Game Chord Ninja
              </p>
            </div>
          </div>

          {/* Controls: Device Picker + Start/Stop Button */}
          {studioMode !== "mp3" && (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5">
                <label htmlFor="audio-input-select" className="sr-only">
                  Perangkat Input Mikrofon
                </label>
                <select
                  id="audio-input-select"
                  value={selectedDeviceId}
                  onChange={handleDeviceChange}
                  disabled={!isMounted || !isSupported || isStarting}
                  className="h-11 rounded-xl border border-indigo-400/20 bg-[#0a0b18] px-3 text-xs sm:text-sm text-slate-200 outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:opacity-50 cursor-pointer sm:max-w-[230px]"
                >
                  <option value="">Mikrofon Default Sistem</option>
                  {devices.map((device) => (
                    <option key={device.deviceId} value={device.deviceId}>
                      {device.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleToggleMicrophone}
                disabled={!isMounted || isStarting || !isSupported}
                className={`h-11 px-5 rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-[#111224] disabled:opacity-50 disabled:cursor-not-allowed ${
                  isListening
                    ? "bg-rose-600 hover:bg-rose-500 text-white focus-visible:ring-rose-400 shadow-[0_0_24px_rgba(225,29,72,0.35)]"
                    : "bg-emerald-500 hover:bg-emerald-400 text-slate-950 focus-visible:ring-emerald-300 shadow-[0_0_24px_rgba(34,197,94,0.3)]"
                }`}
              >
                {isListening ? (
                  <>
                    <MicOff className="h-4 w-4" aria-hidden="true" />
                    <span>Stop Mikrofon</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" aria-hidden="true" />
                    <span>{isStarting ? "Menghubungkan..." : "Mulai Deteksi"}</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Top Navbar: 4 Mode Navigasi Utama + Kontrol Capo & Teknis */}
        <nav
          aria-label="Navigasi utama studio gitar"
          className="mt-4 pt-3.5 border-t border-slate-800/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
        >
          <div
            role="tablist"
            aria-label="Pilih mode studio"
            className="grid grid-cols-2 sm:inline-flex gap-1.5 rounded-xl bg-[#090a16] p-1 border border-slate-800/90"
          >
            <button
              type="button"
              role="tab"
              aria-selected={studioMode === "chord"}
              onClick={() => handleModeSwitch("chord")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                studioMode === "chord"
                  ? "bg-indigo-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Guitar className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Deteksi Chord</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={studioMode === "per-string"}
              onClick={() => handleModeSwitch("per-string")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                studioMode === "per-string"
                  ? "bg-sky-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Per Senar &amp; Tuner</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={studioMode === "mp3"}
              onClick={() => handleModeSwitch("mp3")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                studioMode === "mp3"
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Disc3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>MP3 + Lirik &amp; BPM</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={studioMode === "game"}
              onClick={() => handleModeSwitch("game")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                studioMode === "game"
                  ? "bg-amber-500 text-slate-950 shadow-sm"
                  : "text-amber-300/90 hover:text-amber-200 hover:bg-amber-500/10"
              }`}
            >
              <Swords className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chord Ninja</span>
              <span
                className={`rounded px-1 py-0.5 font-mono text-[9px] font-bold ${
                  studioMode === "game"
                    ? "bg-slate-950/20 text-slate-950"
                    : "bg-amber-500/20 text-amber-300"
                }`}
              >
                GAME
              </span>
            </button>
          </div>

          {studioMode !== "mp3" && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[11px] text-slate-400">
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/25 bg-[#0a0b18] px-2.5 py-1">
                <label
                  htmlFor="capo-select"
                  className="font-semibold text-amber-300"
                >
                  Capo:
                </label>
                <select
                  id="capo-select"
                  value={capoFret}
                  onChange={handleCapoChange}
                  className="bg-transparent text-slate-100 font-mono text-[11px] outline-none cursor-pointer"
                >
                  <option value={0} className="bg-[#0a0b18]">
                    Off (0)
                  </option>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((fret) => (
                    <option key={fret} value={fret} className="bg-[#0a0b18]">
                      Fret {fret}
                    </option>
                  ))}
                </select>
              </div>

              <span className="inline-flex items-center gap-1.5">
                <Radio className="h-3.5 w-3.5 text-indigo-400" aria-hidden="true" />
                {isListening
                  ? usedFallbackAudio
                    ? "Mode Standar Browser"
                    : "Raw Guitar Mode"
                  : `FFT ${FFT_SIZE} · ${MIN_ANALYSIS_FREQ_HZ}–${MAX_ANALYSIS_FREQ_HZ} Hz`}
              </span>
              <span className="hidden sm:inline-flex items-center gap-1.5">
                <ShieldCheck
                  className="h-3.5 w-3.5 text-emerald-400"
                  aria-hidden="true"
                />
                Anti-Noise
              </span>
              {isListening && (
                <button
                  type="button"
                  onClick={() =>
                    void startMicrophone(undefined, !usedFallbackAudio)
                  }
                  className="font-medium text-indigo-300 hover:text-indigo-200 underline underline-offset-2 cursor-pointer"
                >
                  {usedFallbackAudio
                    ? "Pakai Raw Guitar Mode"
                    : "Pakai Mode Standar Browser"}
                </button>
              )}
            </div>
          )}
        </nav>
      </header>

      {/* Specific Microphone Error Banner */}
      {micError && studioMode !== "mp3" && (
        <div
          role="alert"
          className="rounded-2xl border border-rose-500/40 bg-rose-950/35 p-4 sm:p-5 flex items-start gap-3.5"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-500/20 text-rose-300">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-rose-200 font-heading">
                {micError.title}
              </h2>
              <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-mono text-[10px] text-rose-300">
                {micError.code}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-rose-100/90 mt-1">
              {micError.message}
            </p>
            <p className="text-xs text-rose-200/75 mt-1.5">
              Saran: {micError.hint}
            </p>
          </div>
        </div>
      )}

      {/* Zero-Signal Watchdog Diagnostic Banner */}
      {isListening && zeroSignalWarning !== "none" && studioMode !== "mp3" && (
        <div
          role="status"
          className="rounded-2xl border border-amber-500/40 bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="h-5 w-5 text-amber-400 shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="text-xs sm:text-sm">
              <p className="font-semibold text-amber-200">
                {zeroSignalWarning === "muted"
                  ? "Mikrofon terdeteksi dalam status Mute oleh sistem/perangkat."
                  : "Belum ada sinyal audio masuk dari mikrofon (-∞ dB)."}
              </p>
              <p className="text-amber-100/80 mt-0.5 text-xs">
                Periksa apakah mikrofon tidak di-mute di Windows atau pilih
                perangkat lain. Sebagian webcam USB perlu Mode Standar Browser.
              </p>
            </div>
          </div>
          {!usedFallbackAudio && (
            <button
              type="button"
              onClick={() => void startMicrophone(undefined, true)}
              className="shrink-0 rounded-xl bg-amber-400 hover:bg-amber-300 px-3.5 py-2 text-xs font-semibold text-slate-950 transition-colors cursor-pointer"
            >
              Coba Mode Standar Browser
            </button>
          )}
        </div>
      )}

      {/* ==================== MODE 4: GAME CHORD NINJA ==================== */}
      {studioMode === "game" && (
        <ChordNinjaGame
          detectedChord={activeChord}
          concertChord={concertChord}
          capoFret={capoFret}
          isListening={isListening}
          onStartMicrophone={() => void startMicrophone(undefined, false)}
          onSimulateChord={(chord) => handleSimulateChord(chord, false)}
        />
      )}

      {/* ==================== MODE 3: ANALISIS MP3 + LIRIK & BPM ==================== */}
      {studioMode === "mp3" && <SongAnalyzer />}

      {/* ==================== MODE 2: DETEKSI PER SENAR & TUNER ==================== */}
      {studioMode === "per-string" && (
        <PerStringTuner
          reading={tunerReading}
          activeStrings={activeStrings}
          lockedStringIndex={lockedStringIndex}
          capoFret={capoFret}
          onSelectLockedString={handleSelectLockedString}
          onPlayReferenceTone={handleSimulateSingleString}
          isListening={isListening}
        />
      )}

      {/* ==================== MODE 1: DETEKSI CHORD & 6 SENAR ==================== */}
      {studioMode === "chord" && (
        <>
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Left Column: Active Chord/Single-String + Noise Gate + 6-String Monitor */}
            <div className="lg:col-span-7 flex flex-col gap-6">
              {/* Active Chord Display Card */}
              <div className="rounded-2xl border border-indigo-400/15 bg-gradient-to-br from-[#141630] via-[#111224] to-[#0d0e1c] p-5 sm:p-6 shadow-[0_18px_45px_rgba(3,4,15,0.55)]">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-medium uppercase tracking-wider text-indigo-300/90">
                      <Activity className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {activeChord
                          ? "Kunci Gitar Terdeteksi"
                          : primarySingleString
                            ? "Petikan Senar Tunggal"
                            : "Status Deteksi"}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-baseline gap-3">
                      <span
                        translate="no"
                        className={`notranslate font-heading text-6xl sm:text-7xl font-bold tracking-tight tabular-nums leading-none ${
                          activeChord
                            ? "text-slate-50"
                            : primarySingleString
                              ? "text-sky-300"
                              : "text-slate-600"
                        }`}
                      >
                        {activeChord
                          ? activeChord.name
                          : primarySingleString
                            ? primarySingleString.detectedNote
                            : "—"}
                      </span>

                      {activeMatch && (
                        <span className="inline-flex items-center rounded-full bg-emerald-500/15 border border-emerald-400/40 px-3 py-1 font-mono text-xs font-semibold text-emerald-300 tabular-nums">
                          {activeMatch.confidence}% cocok
                        </span>
                      )}

                      {capoFret > 0 && activeChord && concertChord && (
                        <span
                          translate="no"
                          className="notranslate inline-flex items-center rounded-full bg-amber-500/15 border border-amber-400/45 px-3 py-1 font-mono text-xs font-semibold text-amber-200"
                        >
                          Capo {capoFret} · Nada Asli {concertChord.name}
                        </span>
                      )}

                      {!activeChord && primarySingleString && (
                        <span className="inline-flex items-center rounded-full bg-sky-500/15 border border-sky-400/40 px-3 py-1 font-mono text-xs font-semibold text-sky-200 tabular-nums">
                          Senar {primarySingleString.stringNumber} (
                          {primarySingleString.fret === 0
                            ? "Open"
                            : `Fret ${primarySingleString.fret}`}
                          )
                        </span>
                      )}
                    </div>

                    <p className="mt-2 text-sm text-slate-300">
                      {activeChord
                        ? `${activeChord.fullName} · ${
                            activeChord.isOpenPosition
                              ? "Open Position"
                              : "Barre Position"
                          } · ${ringingStringCount} senar aktif`
                        : primarySingleString
                          ? `Nada tunggal pada Senar ${primarySingleString.stringNumber} (${
                              primarySingleString.frequencyHz?.toFixed(1) ?? ""
                            } Hz) — petik >= 3 senar untuk kunci penuh.`
                          : isListening
                            ? !isGated && topLiveCandidate
                              ? `Menganalisis harmoni: kandidat ${topLiveCandidate.chord.name} (${topLiveCandidate.confidence}%)...`
                              : "Diam / Menunggu petikan senar gitar Anda."
                            : "Klik Mulai Deteksi atau pilih tombol Simulasi di bawah."}
                    </p>
                  </div>

                  {/* Susunan Nada */}
                  <div className="flex flex-col sm:items-end gap-2">
                    <span className="text-[11px] uppercase tracking-wider text-slate-400">
                      {activeChord ? "Susunan Nada" : "Nada Aktif"}
                    </span>
                    {activeChord ? (
                      <div
                        translate="no"
                        className="notranslate flex flex-wrap gap-1.5"
                      >
                        {activeNotes.map((noteName, index) => (
                          <span
                            key={`${noteName}-${index}`}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono text-xs font-semibold border ${
                              index === 0
                                ? "bg-amber-400/15 border-amber-400/50 text-amber-300"
                                : "bg-emerald-500/10 border-emerald-400/35 text-emerald-300"
                            }`}
                          >
                            {index === 0 && (
                              <span className="text-[9px] uppercase text-amber-300/80">
                                R
                              </span>
                            )}
                            {noteName}
                          </span>
                        ))}
                      </div>
                    ) : ringingStringCount > 0 ? (
                      <div
                        translate="no"
                        className="notranslate flex flex-wrap gap-1.5"
                      >
                        {activeStrings
                          .filter((s) => s.isRinging && s.detectedNote)
                          .map((s) => (
                            <span
                              key={`ring-${s.stringNumber}`}
                              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono text-xs font-semibold bg-sky-500/15 border border-sky-400/40 text-sky-200"
                            >
                              <span className="text-[10px] text-sky-300/75">
                                S{s.stringNumber}
                              </span>
                              {s.detectedNote}
                            </span>
                          ))}
                      </div>
                    ) : (
                      <span className="font-mono text-xs text-slate-500">
                        – · – · –
                      </span>
                    )}
                  </div>
                </div>

                {/* Kandidat Terdekat */}
                {candidates.length > 1 && activeChord && (
                  <div className="mt-4 pt-3.5 border-t border-indigo-400/10 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-slate-400 mr-1">
                      Kandidat terdekat:
                    </span>
                    {candidates.slice(1, 4).map((cand) => (
                      <span
                        key={cand.chord.id}
                        translate="no"
                        className="notranslate inline-flex items-center gap-1.5 rounded-lg bg-[#0b0c1a] border border-slate-800 px-2.5 py-1 text-xs font-mono text-slate-300 tabular-nums"
                      >
                        <span className="font-semibold text-slate-200">
                          {cand.chord.name}
                        </span>
                        <span className="text-slate-500">
                          {cand.confidence}%
                        </span>
                      </span>
                    ))}
                  </div>
                )}

                {/* Noise Gate & Input Gain Controls */}
                <div className="mt-5 pt-4 border-t border-slate-800/80 flex flex-col gap-4">
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor="noise-gate-slider"
                          className="inline-flex items-center gap-1.5 font-medium text-slate-200"
                        >
                          <Sliders
                            className="h-3.5 w-3.5 text-indigo-400"
                            aria-hidden="true"
                          />
                          Noise Gate
                        </label>
                        <button
                          type="button"
                          onClick={handleAutoCalibrateGate}
                          disabled={!isListening}
                          title="Sesuaikan Noise Gate otomatis +7 dB di atas suara ruangan saat diam"
                          className="inline-flex items-center gap-1 rounded-md border border-indigo-400/25 bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-200 hover:bg-indigo-500/20 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        >
                          <Wand2 className="h-3 w-3" aria-hidden="true" />
                          <span>
                            {calibratedFeedback
                              ? "Terkalibrasi!"
                              : "Kalibrasi Sunyi"}
                          </span>
                        </button>
                      </div>

                      <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
                        <span className="text-slate-400">
                          Input:{" "}
                          <span
                            className={
                              isGated && isListening
                                ? "text-slate-400"
                                : "text-emerald-300"
                            }
                          >
                            {rmsDb <= -89 ? "-∞ dB" : `${rmsDb.toFixed(0)} dB`}
                          </span>
                        </span>
                        <span className="text-slate-300">
                          Gate:{" "}
                          <span className="text-amber-300 font-semibold">
                            {noiseGateDb} dB
                          </span>
                        </span>
                      </div>
                    </div>

                    <div
                      aria-hidden="true"
                      className="relative h-2.5 w-full rounded-full bg-[#090a16] border border-slate-800 overflow-hidden"
                    >
                      <div
                        style={{ width: `${meterPercent}%` }}
                        className={`h-full rounded-full transition-all duration-75 motion-reduce:transition-none ${
                          !isGated && rmsDb >= noiseGateDb
                            ? "bg-gradient-to-r from-indigo-500 via-emerald-400 to-emerald-300"
                            : "bg-slate-600"
                        }`}
                      />
                      <div
                        style={{ left: `${gateMarkerPercent}%` }}
                        className="absolute top-0 bottom-0 w-0.5 bg-amber-400 shadow-[0_0_8px_rgba(245,158,11,0.9)]"
                      />
                    </div>

                    <input
                      id="noise-gate-slider"
                      type="range"
                      min={MIN_GATE_DB}
                      max={MAX_GATE_DB}
                      step={1}
                      value={noiseGateDb}
                      onChange={handleNoiseGateChange}
                      aria-label="Atur ambang Noise Gate mikrofon dalam desibel"
                      className="w-full accent-indigo-500 cursor-pointer h-2 rounded-lg bg-slate-800"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5 pt-2 border-t border-slate-800/60">
                    <div className="flex items-center justify-between text-xs">
                      <label
                        htmlFor="input-gain-slider"
                        className="inline-flex items-center gap-1.5 font-medium text-slate-300"
                      >
                        <Gauge
                          className="h-3.5 w-3.5 text-emerald-400"
                          aria-hidden="true"
                        />
                        Penguatan Mikrofon (Pre-Amp)
                      </label>
                      <span className="font-mono text-[11px] font-semibold text-emerald-300 tabular-nums">
                        {inputGain.toFixed(1)}x
                      </span>
                    </div>
                    <input
                      id="input-gain-slider"
                      type="range"
                      min={MIN_INPUT_GAIN}
                      max={MAX_INPUT_GAIN}
                      step={0.5}
                      value={inputGain}
                      onChange={handleInputGainChange}
                      aria-label="Atur penguatan sinyal mikrofon"
                      className="w-full accent-emerald-500 cursor-pointer h-2 rounded-lg bg-slate-800"
                    />
                  </div>
                </div>
              </div>

              {/* 6-String Real-Time Detector */}
              <div className="rounded-2xl border border-indigo-400/15 bg-[#111224] p-5 sm:p-6 shadow-[0_18px_45px_rgba(3,4,15,0.45)]">
                <StringMonitor
                  strings={activeStrings}
                  activeChord={activeChord}
                  onSelectString={handleSimulateSingleString}
                />
              </div>
            </div>

            {/* Right Column: Live Fretboard + Chroma Spectrum */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              <div className="rounded-2xl border border-indigo-400/15 bg-[#111224] p-5 sm:p-6 shadow-[0_18px_45px_rgba(3,4,15,0.45)] flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="text-base font-semibold text-slate-100 font-heading">
                      Diagram Fretboard Live
                    </h2>
                    <p className="text-xs text-slate-400">
                      Menyorot posisi jari &amp; senar yang aktif berbunyi
                    </p>
                  </div>
                  {activeChord && (
                    <span
                      translate="no"
                      className="notranslate rounded-lg border border-indigo-400/20 bg-[#0a0b18] px-2.5 py-1 font-mono text-xs text-slate-200 tracking-wider"
                    >
                      {activeChord.frets.join(" ")}
                    </span>
                  )}
                </div>

                <div className="flex-1 flex items-center justify-center py-2">
                  <FretboardDiagram
                    chord={activeChord}
                    activeStrings={activeStrings}
                    capoFret={capoFret}
                  />
                </div>
              </div>

              <div className="rounded-2xl border border-indigo-400/15 bg-[#111224] p-5 sm:p-6 shadow-[0_18px_45px_rgba(3,4,15,0.45)] flex-1">
                <ChromaBars
                  chroma={chroma}
                  activeChord={concertChord}
                  isListening={isListening}
                  isSimulating={isSimulating}
                />
              </div>
            </div>
          </section>

          {/* Bottom Studio Rack: Progression History + 108-Chord Simulator */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            {/* Progression History */}
            <div className="lg:col-span-5 rounded-2xl border border-indigo-400/15 bg-[#111224] p-5 sm:p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-slate-100 font-heading">
                    Riwayat Progresi Chord
                  </h2>
                  <p className="text-xs text-slate-400">
                    Klik chord di riwayat untuk meninjau posisinya kembali
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyProgression}
                    disabled={progression.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-400/20 bg-[#0b0c1a] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-indigo-500/15 hover:border-indigo-400/40 transition-colors duration-200 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                  >
                    {copiedProgression ? (
                      <>
                        <Check
                          className="h-3.5 w-3.5 text-emerald-400"
                          aria-hidden="true"
                        />
                        <span className="text-emerald-300">Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Salin</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => setProgression([])}
                    disabled={progression.length === 0}
                    aria-label="Hapus riwayat progresi chord"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-800 bg-[#0b0c1a] px-2.5 py-1.5 text-xs font-medium text-slate-400 hover:text-rose-300 hover:border-rose-500/40 transition-colors duration-200 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Hapus</span>
                  </button>
                </div>
              </div>

              {progression.length === 0 ? (
                <div className="flex-1 min-h-[120px] rounded-xl border border-dashed border-slate-800 bg-[#0a0b18]/70 flex items-center justify-center p-4 text-center">
                  <p className="text-xs text-slate-500">
                    Belum ada progresi terekam. Mainkan kunci secara berurutan atau
                    klik tombol Simulasi Chord.
                  </p>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2 content-start">
                  {progression.map((item, idx) => {
                    const isSelected = activeChord?.id === item.chord.id;
                    return (
                      <React.Fragment key={item.uid}>
                        <button
                          type="button"
                          onClick={() => handleSimulateChord(item.chord, false)}
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-heading text-sm font-semibold border transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                            isSelected
                              ? "bg-emerald-500/20 border-emerald-400/60 text-emerald-200"
                              : "bg-[#0b0c1a] border-indigo-400/20 text-slate-200 hover:border-indigo-400/50 hover:bg-indigo-500/10"
                          }`}
                        >
                          <span translate="no" className="notranslate">
                            {item.chord.name}
                          </span>
                          <span className="font-mono text-[10px] text-slate-500">
                            {item.source === "mic" ? "MIC" : "SIM"}
                          </span>
                        </button>
                        {idx < progression.length - 1 && (
                          <span
                            aria-hidden="true"
                            className="text-slate-600 text-xs select-none"
                          >
                            →
                          </span>
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 108-Chord Simulator */}
            <div className="lg:col-span-7 rounded-2xl border border-indigo-400/15 bg-[#111224] p-5 sm:p-6 flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Sparkles
                      className="h-4 w-4 text-amber-400"
                      aria-hidden="true"
                    />
                    <h2 className="text-base font-semibold text-slate-100 font-heading">
                      Kamus &amp; Simulasi 108 Kunci Gitar
                    </h2>
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">
                    Pilih kategori kualitas chord untuk uji posisi jari, spektrum, dan bunyi
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setIsAudioPreviewEnabled((prev) => !prev)}
                  aria-pressed={isAudioPreviewEnabled}
                  className={`inline-flex items-center gap-1.5 self-start sm:self-auto rounded-lg px-3 py-1.5 text-xs font-medium border transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                    isAudioPreviewEnabled
                      ? "bg-indigo-500/20 border-indigo-400/40 text-indigo-200"
                      : "bg-[#0b0c1a] border-slate-800 text-slate-400"
                  }`}
                >
                  {isAudioPreviewEnabled ? (
                    <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    Suara Strum: {isAudioPreviewEnabled ? "Aktif" : "Mati"}
                  </span>
                </button>
              </div>

              {/* Quality Tabs */}
              <div
                role="tablist"
                aria-label="Kategori kualitas chord simulasi"
                className="flex flex-wrap gap-1.5"
              >
                {SIMULATOR_TABS.map((tab) => {
                  const active = simulatorTab === tab;
                  return (
                    <button
                      key={tab}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setSimulatorTab(tab)}
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                        active
                          ? "bg-indigo-600 text-white"
                          : "bg-[#0b0c1a] text-slate-400 border border-slate-800 hover:text-slate-200 hover:border-indigo-400/30"
                      }`}
                    >
                      {tab === "5" ? "Power (5)" : tab}
                    </button>
                  );
                })}
              </div>

              {/* Chord Buttons Grid */}
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                {simulatorChords.map((chord) => {
                  const isSelected = activeChord?.id === chord.id && isSimulating;
                  return (
                    <button
                      key={chord.id}
                      type="button"
                      onClick={() => handleSimulateChord(chord, true)}
                      className={`rounded-xl px-3 py-2.5 text-left border transition-colors duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                        isSelected
                          ? "bg-emerald-500/20 border-emerald-400/70 text-emerald-100 shadow-[0_0_18px_rgba(34,197,94,0.2)]"
                          : "bg-[#0b0c1a] border-slate-800/90 text-slate-200 hover:border-indigo-400/45 hover:bg-indigo-500/10"
                      }`}
                    >
                      <div
                        translate="no"
                        className="notranslate font-heading text-sm font-bold leading-tight"
                      >
                        {chord.name}
                      </div>
                      <div className="text-[10px] text-slate-400 truncate mt-0.5">
                        {chord.quality === "5" ? "Power 5" : chord.quality}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
