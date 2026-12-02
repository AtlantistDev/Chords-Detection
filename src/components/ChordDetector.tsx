"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Check,
  Copy,
  Crosshair,
  Disc3,
  Gauge,
  Guitar,
  Home,
  Layers,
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
import { LandingSection, LandingTargetMode } from "@/components/LandingSection";
import { PentatonicTrainer } from "@/components/PentatonicTrainer";
import { ChordFamilyTrainer } from "@/components/ChordFamilyTrainer";

type StudioMode =
  | "landing"
  | "chord"
  | "per-string"
  | "pentatonic"
  | "family"
  | "mp3"
  | "game";
type SimulatorTab = "Populer" | ChordQuality;

interface ProgressionEntry {
  uid: string;
  chord: ChordDefinition;
  source: "mic" | "sim";
}

const EMPTY_CHROMA = new Array<number>(12).fill(0);
const MIN_GATE_DB = -72;
const MAX_GATE_DB = -18;
const DEFAULT_GATE_DB = -30;
const METER_MIN_DB = -72;
const METER_MAX_DB = -6;
const MIN_INPUT_GAIN = 1;
const MAX_INPUT_GAIN = 8;
const DEFAULT_INPUT_GAIN = 1.2;
const CALIBRATION_FRAME_COUNT = 28; // ~450ms sampling sunyi ruangan
const AUTO_WARMUP_FRAMES = 18; // ~300ms kalibrasi otomatis saat mic dinyalakan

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

function QChordsLogoMark() {
  return (
    <svg
      viewBox="0 0 40 40"
      className="h-9 w-9 shrink-0"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="qc-wood" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#784B2A" />
          <stop offset="100%" stopColor="#4A2E1B" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill="url(#qc-wood)" />
      {/* Rosette & lubang suara gitar */}
      <circle
        cx="20"
        cy="20"
        r="12"
        fill="none"
        stroke="#E7D8C3"
        strokeWidth="1.4"
        strokeOpacity="0.65"
      />
      <circle cx="20" cy="20" r="8.2" fill="#2A180D" stroke="#D97706" strokeWidth="1.2" />
      {/* 3 garis senar melintang */}
      <line x1="12.5" y1="16.5" x2="27.5" y2="16.5" stroke="#FAF8F5" strokeWidth="0.9" strokeOpacity="0.85" />
      <line x1="12.5" y1="20" x2="27.5" y2="20" stroke="#FAF8F5" strokeWidth="0.9" strokeOpacity="0.85" />
      <line x1="12.5" y1="23.5" x2="27.5" y2="23.5" stroke="#FAF8F5" strokeWidth="0.9" strokeOpacity="0.85" />
      {/* Aksen ekor huruf Q */}
      <path
        d="M24.5 24.5 L31 31"
        stroke="#F59E0B"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function ChordDetector() {
  const [studioMode, setStudioMode] = useState<StudioMode>("landing");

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
  const [calibrationStatus, setCalibrationStatus] = useState<
    "idle" | "sampling" | "done"
  >("idle");
  const [hasAmbientProfile, setHasAmbientProfile] = useState<boolean>(false);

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

  // Profil kebisingan spektrum ruangan saat sunyi (kipas, AC, dengung 50/60Hz)
  const ambientSpectrumRef = useRef<Float32Array | null>(null);
  const calibFramesLeftRef = useRef<number>(0);
  const calibAccumSpectrumRef = useRef<Float32Array | null>(null);
  const calibPeakRmsDbRef = useRef<number>(-90);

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
    ambientSpectrumRef.current = null;
    calibFramesLeftRef.current = 0;
    calibAccumSpectrumRef.current = null;
    lastLockedIdRef.current = null;
    zeroSignalStartRef.current = null;

    setHasAmbientProfile(false);
    setCalibrationStatus("idle");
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
      ambientSpectrumRef.current = null;
      calibFramesLeftRef.current = 0;
      calibAccumSpectrumRef.current = null;
      lastLockedIdRef.current = null;
      zeroSignalStartRef.current = null;

      setHasAmbientProfile(false);
      setCalibrationStatus("idle");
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
        analyser.smoothingTimeConstant = 0.62;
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

        // Kalibrasi lantai derau ruangan otomatis ~300ms saat mikrofon mulai aktif
        calibPeakRmsDbRef.current = -90;
        calibAccumSpectrumRef.current = new Float32Array(freqBuffer.length).fill(-120);
        calibFramesLeftRef.current = AUTO_WARMUP_FRAMES;
        setCalibrationStatus("sampling");

        const processFrame = () => {
          if (
            !isMountedRef.current ||
            !analyserNodeRef.current ||
            !audioContextRef.current
          ) {
            return;
          }

          const now = performance.now();
          const isCalibratingNow = calibFramesLeftRef.current > 0;
          const analysis = analyzeAnalyserNode(
            analyserNodeRef.current,
            freqBuffer,
            timeBuffer,
            audioContextRef.current.sampleRate,
            ambientSpectrumRef.current
          );
          latestRmsDbRef.current = analysis.rmsDb;

          // Akumulasi profil spektrum ruangan bila sedang kalibrasi sunyi / warmup otomatis
          if (isCalibratingNow) {
            // Hindari mencemari profil sunyi bila pengguna sudah langsung menggenjreng keras saat warmup
            if (analysis.rmsDb < -18 || analysis.prominenceDb < 14) {
              const acc =
                calibAccumSpectrumRef.current ??
                new Float32Array(freqBuffer.length).fill(-120);
              for (let i = 0; i < freqBuffer.length; i += 1) {
                if (freqBuffer[i] > acc[i]) {
                  acc[i] = freqBuffer[i];
                }
              }
              calibAccumSpectrumRef.current = acc;
              if (analysis.rmsDb > calibPeakRmsDbRef.current) {
                calibPeakRmsDbRef.current = analysis.rmsDb;
              }
            }
            calibFramesLeftRef.current -= 1;

            if (calibFramesLeftRef.current === 0) {
              if (calibAccumSpectrumRef.current) {
                ambientSpectrumRef.current = calibAccumSpectrumRef.current;
              }
              calibAccumSpectrumRef.current = null;
              const peakRoomDb = calibPeakRmsDbRef.current;
              const targetDb =
                peakRoomDb <= -80
                  ? DEFAULT_GATE_DB
                  : Math.max(DEFAULT_GATE_DB, Math.min(-20, Math.round(peakRoomDb + 7)));

              setNoiseGateDb(targetDb);
              noiseGateRmsRef.current = dbToLinearRms(targetDb);
              stabilizerRef.current.reset(capoRef.current);
              setHasAmbientProfile(true);
              setCalibrationStatus("done");

              if (calibrateTimerRef.current) {
                clearTimeout(calibrateTimerRef.current);
              }
              calibrateTimerRef.current = setTimeout(() => {
                if (isMountedRef.current) {
                  setCalibrationStatus("idle");
                }
                calibrateTimerRef.current = null;
              }, 2000);
            }
          }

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
            hasSignal: isCalibratingNow ? false : analysis.hasSignal,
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
    if ((mode === "mp3" || mode === "landing") && (isListening || isStarting)) {
      stopMicrophone();
    }
  };

  const handleNavigateFromLanding = (target: LandingTargetMode) => {
    setStudioMode(target);
  };

  const handleStartMicrophoneAndGo = () => {
    setStudioMode("chord");
    void startMicrophone(undefined, false);
  };

  const handleToggleMicrophone = () => {
    if (isListening || isStarting) {
      stopMicrophone();
    } else {
      if (studioMode === "mp3" || studioMode === "landing") {
        setStudioMode("chord");
      }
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
    if (!isListening || !analyserNodeRef.current) return;

    calibPeakRmsDbRef.current = latestRmsDbRef.current;
    calibAccumSpectrumRef.current = new Float32Array(
      analyserNodeRef.current.frequencyBinCount
    ).fill(-120);
    calibFramesLeftRef.current = CALIBRATION_FRAME_COUNT;
    setCalibrationStatus("sampling");

    stabilizerRef.current.reset(capoRef.current);
    lastLockedIdRef.current = null;
    setActiveMatch(null);
    setShapeMatch(null);
    setCandidates([]);
    setActiveStrings(createIdleStrings(capoRef.current));
    setTunerReading(
      detectPerStringTuner([], lockedStringRef.current, capoRef.current)
    );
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

  // Bunyikan nada referensi 1 senar tanpa mematikan mikrofon aktif (dipakai latihan Pentatonic)
  const handlePlayReferenceNoteOnly = (stringIndex: number, fret: number) => {
    playSingleStringPluck(stringIndex, fret, previewAudioCtxRef, capoRef.current);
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

  const showLiveMicControls =
    studioMode !== "mp3" && studioMode !== "landing";

  return (
    <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-7 flex flex-col gap-6">
      {/* Header & Top Navigation QChords */}
      <header className="sticky top-3 z-30 rounded-2xl border border-stone-200/90 bg-white/95 backdrop-blur-md p-4 sm:px-5 sm:py-4 shadow-[0_8px_28px_rgba(68,46,29,0.06)]">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          {/* Logo QChords */}
          <button
            type="button"
            onClick={() => handleModeSwitch("landing")}
            className="flex items-center gap-3 text-left cursor-pointer group"
          >
            <QChordsLogoMark />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  translate="no"
                  className="notranslate text-xl sm:text-2xl font-bold tracking-tight text-stone-900 font-heading group-hover:text-[#5C3A21] transition-colors"
                >
                  QChords
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                    studioMode === "mp3"
                      ? "bg-stone-100 text-stone-700 border-stone-200"
                      : isListening
                        ? isSustaining
                          ? "bg-amber-50 text-[#B45309] border-amber-200"
                          : "bg-emerald-50 text-[#2F6F4E] border-emerald-200"
                        : isSimulating
                          ? "bg-amber-50 text-[#784B2A] border-amber-200"
                          : "bg-[#FAF8F5] text-stone-600 border-stone-200"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      studioMode === "mp3"
                        ? "bg-stone-500"
                        : isListening
                          ? isSustaining
                            ? "bg-[#B45309]"
                            : "bg-[#2F6F4E] animate-pulse motion-reduce:animate-none"
                          : isSimulating
                            ? "bg-[#784B2A]"
                            : "bg-stone-400"
                    }`}
                  />
                  {studioMode === "landing"
                    ? "Studio Gitar"
                    : studioMode === "mp3"
                      ? "Analisis Lagu"
                      : studioMode === "game"
                        ? "Dojo Game"
                        : isListening
                          ? isSustaining
                            ? "Menahan Sustain"
                            : "Mikrofon Aktif"
                          : isSimulating
                            ? "Simulasi Aktif"
                            : "Siap Deteksi"}
                </span>
              </div>
              <p className="text-xs text-stone-500 mt-0.5 truncate">
                {CHORD_DICTIONARY.length} kamus chord · Tuner Per Senar · Analisis MP3 · Chord Ninja
              </p>
            </div>
          </button>

          {/* Controls: Device Picker + Start/Stop Button */}
          {showLiveMicControls ? (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
              <div>
                <label htmlFor="audio-input-select" className="sr-only">
                  Perangkat Input Mikrofon
                </label>
                <select
                  id="audio-input-select"
                  value={selectedDeviceId}
                  onChange={handleDeviceChange}
                  disabled={!isMounted || !isSupported || isStarting}
                  className="h-10 w-full sm:max-w-[225px] rounded-xl border border-stone-200 bg-[#FAF8F5] px-3 text-xs sm:text-sm text-stone-800 outline-none focus-visible:ring-2 focus-visible:ring-[#5C3A21] disabled:opacity-50 cursor-pointer"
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
                className={`h-10 px-5 rounded-xl font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-white disabled:opacity-50 disabled:cursor-not-allowed ${
                  isListening
                    ? "bg-[#B91C1C] hover:bg-red-800 text-white focus-visible:ring-red-400"
                    : "bg-[#5C3A21] hover:bg-[#4A2E1B] text-white focus-visible:ring-[#5C3A21]"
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
          ) : (
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleStartMicrophoneAndGo}
                className="h-10 px-4 rounded-xl bg-[#5C3A21] hover:bg-[#4A2E1B] text-white font-semibold text-xs sm:text-sm inline-flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Mic className="h-4 w-4" aria-hidden="true" />
                <span>Mulai Deteksi Gitar</span>
              </button>
            </div>
          )}
        </div>

        {/* Navigation Bar: Beranda + 4 Fitur Studio */}
        <nav
          aria-label="Navigasi utama QChords"
          className="mt-3.5 pt-3.5 border-t border-stone-200/80 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
        >
          <div
            role="tablist"
            aria-label="Pilih halaman studio QChords"
            className="flex flex-wrap gap-1.5 rounded-xl bg-[#F2EFE9] p-1 border border-stone-200/80"
          >
            <button
              type="button"
              role="tab"
              aria-selected={studioMode === "landing"}
              onClick={() => handleModeSwitch("landing")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                studioMode === "landing"
                  ? "bg-[#5C3A21] text-white shadow-sm"
                  : "text-stone-600 hover:text-stone-900 hover:bg-white/60"
              }`}
            >
              <Home className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Beranda</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={studioMode === "chord"}
              onClick={() => handleModeSwitch("chord")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                studioMode === "chord"
                  ? "bg-[#5C3A21] text-white shadow-sm"
                  : "text-stone-600 hover:text-stone-900 hover:bg-white/60"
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
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                studioMode === "per-string"
                  ? "bg-[#5C3A21] text-white shadow-sm"
                  : "text-stone-600 hover:text-stone-900 hover:bg-white/60"
              }`}
            >
              <Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Tuner &amp; Senar</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={studioMode === "pentatonic"}
              onClick={() => handleModeSwitch("pentatonic")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                studioMode === "pentatonic"
                  ? "bg-[#5C3A21] text-white shadow-sm"
                  : "text-stone-600 hover:text-stone-900 hover:bg-white/60"
              }`}
            >
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Pentatonic</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={studioMode === "family"}
              onClick={() => handleModeSwitch("family")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                studioMode === "family"
                  ? "bg-[#2F6F4E] text-white shadow-sm"
                  : "text-stone-600 hover:text-stone-900 hover:bg-white/60"
              }`}
            >
              <BookOpen className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chord Family</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={studioMode === "mp3"}
              onClick={() => handleModeSwitch("mp3")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                studioMode === "mp3"
                  ? "bg-[#5C3A21] text-white shadow-sm"
                  : "text-stone-600 hover:text-stone-900 hover:bg-white/60"
              }`}
            >
              <Disc3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>MP3 &amp; Lirik</span>
            </button>

            <button
              type="button"
              role="tab"
              aria-selected={studioMode === "game"}
              onClick={() => handleModeSwitch("game")}
              className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                studioMode === "game"
                  ? "bg-[#784B2A] text-white shadow-sm"
                  : "text-[#784B2A] hover:text-[#5C3A21] hover:bg-amber-50/70"
              }`}
            >
              <Swords className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Chord Ninja</span>
              <span
                className={`rounded px-1 py-0.5 font-mono text-[9px] font-bold ${
                  studioMode === "game"
                    ? "bg-white/20 text-white"
                    : "bg-amber-100 text-[#B45309]"
                }`}
              >
                GAME
              </span>
            </button>
          </div>

          {showLiveMicControls && (
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[11px] text-stone-600">
              <div className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1">
                <label
                  htmlFor="capo-select"
                  className="font-semibold text-[#B45309]"
                >
                  Capo:
                </label>
                <select
                  id="capo-select"
                  value={capoFret}
                  onChange={handleCapoChange}
                  className="bg-transparent text-stone-900 font-mono text-[11px] font-semibold outline-none cursor-pointer"
                >
                  <option value={0}>Off (0)</option>
                  {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((fret) => (
                    <option key={fret} value={fret}>
                      Fret {fret}
                    </option>
                  ))}
                </select>
              </div>

              <span className="inline-flex items-center gap-1.5">
                <Radio className="h-3.5 w-3.5 text-[#784B2A]" aria-hidden="true" />
                {isListening
                  ? usedFallbackAudio
                    ? "Mode Standar Browser"
                    : "Raw Guitar Mode"
                  : `FFT ${FFT_SIZE} · ${MIN_ANALYSIS_FREQ_HZ}–${MAX_ANALYSIS_FREQ_HZ} Hz`}
              </span>
              <span className="hidden sm:inline-flex items-center gap-1.5">
                <ShieldCheck
                  className="h-3.5 w-3.5 text-[#2F6F4E]"
                  aria-hidden="true"
                />
                {hasAmbientProfile ? "Profil Sunyi Aktif" : "Anti-Noise"}
              </span>
              {isListening && (
                <button
                  type="button"
                  onClick={() =>
                    void startMicrophone(undefined, !usedFallbackAudio)
                  }
                  className="font-semibold text-[#5C3A21] hover:text-[#784B2A] underline underline-offset-2 cursor-pointer"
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

      {/* Banner Error Mikrofon */}
      {micError && showLiveMicControls && (
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 p-4 sm:p-5 flex items-start gap-3.5"
        >
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-red-100 text-[#B91C1C]">
            <AlertTriangle className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold text-stone-900 font-heading">
                {micError.title}
              </h2>
              <span className="rounded bg-red-100 px-1.5 py-0.5 font-mono text-[10px] text-[#B91C1C]">
                {micError.code}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-stone-700 mt-1">
              {micError.message}
            </p>
            <p className="text-xs text-stone-600 mt-1.5">
              Saran: {micError.hint}
            </p>
          </div>
        </div>
      )}

      {/* Banner Peringatan Sinyal Nol */}
      {isListening && zeroSignalWarning !== "none" && showLiveMicControls && (
        <div
          role="status"
          className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <AlertTriangle
              className="h-5 w-5 text-[#B45309] shrink-0 mt-0.5"
              aria-hidden="true"
            />
            <div className="text-xs sm:text-sm">
              <p className="font-semibold text-stone-900">
                {zeroSignalWarning === "muted"
                  ? "Mikrofon terdeteksi dalam status Mute oleh sistem/perangkat."
                  : "Belum ada sinyal audio masuk dari mikrofon (-∞ dB)."}
              </p>
              <p className="text-stone-600 mt-0.5 text-xs">
                Periksa apakah mikrofon tidak di-mute di Windows atau pilih
                perangkat lain. Sebagian webcam USB perlu Mode Standar Browser.
              </p>
            </div>
          </div>
          {!usedFallbackAudio && (
            <button
              type="button"
              onClick={() => void startMicrophone(undefined, true)}
              className="shrink-0 rounded-xl bg-[#B45309] hover:bg-amber-800 px-3.5 py-2 text-xs font-semibold text-white transition-colors cursor-pointer"
            >
              Coba Mode Standar Browser
            </button>
          )}
        </div>
      )}

      {/* ==================== LANDING PAGE: BERANDA QCHORDS ==================== */}
      {studioMode === "landing" && (
        <LandingSection
          onNavigateMode={handleNavigateFromLanding}
          onStartMicrophoneAndGo={handleStartMicrophoneAndGo}
        />
      )}

      {/* ==================== MODE GAME: CHORD NINJA ==================== */}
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

      {/* ==================== MODE MP3 & LIRIK ==================== */}
      {studioMode === "mp3" && <SongAnalyzer />}

      {/* ==================== MODE PER SENAR & TUNER ==================== */}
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

      {/* ==================== MODE PENTATONIC (% KELANCARAN) ==================== */}
      {studioMode === "pentatonic" && (
        <PentatonicTrainer
          tunerReading={tunerReading}
          activeStrings={activeStrings}
          capoFret={capoFret}
          isListening={isListening}
          onStartMicrophone={() => void startMicrophone(undefined, false)}
          onPlayReferenceNote={handlePlayReferenceNoteOnly}
        />
      )}

      {/* ==================== MODE HAFAL CHORD FAMILY ==================== */}
      {studioMode === "family" && (
        <ChordFamilyTrainer
          detectedChord={activeChord}
          capoFret={capoFret}
          isListening={isListening}
          onStartMicrophone={() => void startMicrophone(undefined, false)}
        />
      )}

      {/* ==================== MODE DETEKSI CHORD & 6 SENAR ==================== */}
      {studioMode === "chord" && (
        <>
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Kolom Kiri: Chord Aktif + Noise Gate + Monitor 6 Senar */}
            <div className="lg:col-span-7 flex flex-col gap-6">
              {/* Active Chord Card */}
              <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#784B2A]">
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
                            ? "text-stone-900"
                            : primarySingleString
                              ? "text-[#784B2A]"
                              : "text-stone-300"
                        }`}
                      >
                        {activeChord
                          ? activeChord.name
                          : primarySingleString
                            ? primarySingleString.detectedNote
                            : "—"}
                      </span>

                      {activeMatch && (
                        <span className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 font-mono text-xs font-semibold text-[#2F6F4E] tabular-nums">
                          {activeMatch.confidence}% cocok
                        </span>
                      )}

                      {capoFret > 0 && activeChord && concertChord && (
                        <span
                          translate="no"
                          className="notranslate inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-3 py-1 font-mono text-xs font-semibold text-[#B45309]"
                        >
                          Capo {capoFret} · Nada Asli {concertChord.name}
                        </span>
                      )}

                      {!activeChord && primarySingleString && (
                        <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-3 py-1 font-mono text-xs font-semibold text-[#784B2A] tabular-nums">
                          Senar {primarySingleString.stringNumber} (
                          {primarySingleString.fret === 0
                            ? "Open"
                            : `Fret ${primarySingleString.fret}`}
                          )
                        </span>
                      )}
                    </div>

                    <p className="mt-2 text-sm text-stone-600">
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
                              ? `Mendengarkan dengan saksama: kandidat ${topLiveCandidate.chord.name} (${topLiveCandidate.confidence}%)...`
                              : "Hening — menunggu petikan senar gitar yang jelas."
                            : "Klik Mulai Deteksi atau uji salah satu chord pada kamus di bawah."}
                    </p>
                  </div>

                  {/* Susunan Nada */}
                  <div className="flex flex-col sm:items-end gap-2">
                    <span className="text-[11px] uppercase tracking-wider text-stone-500 font-semibold">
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
                                ? "bg-amber-50 border-amber-300 text-[#B45309]"
                                : "bg-emerald-50 border-emerald-200 text-[#2F6F4E]"
                            }`}
                          >
                            {index === 0 && (
                              <span className="text-[9px] uppercase text-amber-700/80">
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
                              className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 font-mono text-xs font-semibold bg-amber-50 border border-amber-200 text-[#784B2A]"
                            >
                              <span className="text-[10px] text-[#B45309]">
                                S{s.stringNumber}
                              </span>
                              {s.detectedNote}
                            </span>
                          ))}
                      </div>
                    ) : (
                      <span className="font-mono text-xs text-stone-400">
                        – · – · –
                      </span>
                    )}
                  </div>
                </div>

                {/* Kandidat Terdekat */}
                {candidates.length > 1 && activeChord && (
                  <div className="mt-4 pt-3.5 border-t border-stone-200/80 flex flex-wrap items-center gap-2">
                    <span className="text-[11px] text-stone-500 mr-1">
                      Kandidat terdekat:
                    </span>
                    {candidates.slice(1, 4).map((cand) => (
                      <span
                        key={cand.chord.id}
                        translate="no"
                        className="notranslate inline-flex items-center gap-1.5 rounded-lg bg-[#FAF8F5] border border-stone-200 px-2.5 py-1 text-xs font-mono text-stone-700 tabular-nums"
                      >
                        <span className="font-semibold text-stone-900">
                          {cand.chord.name}
                        </span>
                        <span className="text-stone-500">
                          {cand.confidence}%
                        </span>
                      </span>
                    ))}
                  </div>
                )}

                {/* Noise Gate & Input Gain Controls */}
                <div className="mt-5 pt-4 border-t border-stone-200/80 flex flex-col gap-4">
                  <div className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-2">
                        <label
                          htmlFor="noise-gate-slider"
                          className="inline-flex items-center gap-1.5 font-semibold text-stone-800"
                        >
                          <Sliders
                            className="h-3.5 w-3.5 text-[#5C3A21]"
                            aria-hidden="true"
                          />
                          Noise Gate
                        </label>
                        <button
                          type="button"
                          onClick={handleAutoCalibrateGate}
                          disabled={!isListening || calibrationStatus === "sampling"}
                          title="Diam 0,5 detik saat mengklik untuk merekam profil dengung kipas/ruangan agar tidak salah deteksi"
                          className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-[#784B2A] hover:bg-amber-100 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                        >
                          <Wand2 className="h-3 w-3" aria-hidden="true" />
                          <span>
                            {calibrationStatus === "sampling"
                              ? "Merekam Sunyi..."
                              : calibrationStatus === "done"
                                ? "Terkalibrasi!"
                                : "Kalibrasi Sunyi"}
                          </span>
                        </button>
                      </div>

                      <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums">
                        <span className="text-stone-500">
                          Input:{" "}
                          <span
                            className={
                              isGated && isListening
                                ? "text-stone-500"
                                : "text-[#2F6F4E] font-semibold"
                            }
                          >
                            {rmsDb <= -89 ? "-∞ dB" : `${rmsDb.toFixed(0)} dB`}
                          </span>
                        </span>
                        <span className="text-stone-600">
                          Gate:{" "}
                          <span className="text-[#B45309] font-semibold">
                            {noiseGateDb} dB
                          </span>
                        </span>
                      </div>
                    </div>

                    <div
                      aria-hidden="true"
                      className="relative h-2.5 w-full rounded-full bg-[#F2EFE9] border border-stone-200 overflow-hidden"
                    >
                      <div
                        style={{ width: `${meterPercent}%` }}
                        className={`h-full rounded-full transition-all duration-75 motion-reduce:transition-none ${
                          !isGated && rmsDb >= noiseGateDb
                            ? "bg-gradient-to-r from-[#784B2A] to-[#2F6F4E]"
                            : "bg-stone-300"
                        }`}
                      />
                      <div
                        style={{ left: `${gateMarkerPercent}%` }}
                        className="absolute top-0 bottom-0 w-0.5 bg-[#B45309]"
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
                      className="w-full accent-[#5C3A21] cursor-pointer h-2 rounded-lg bg-stone-200"
                    />
                  </div>

                  <div className="flex flex-col gap-1.5 pt-2 border-t border-stone-200/70">
                    <div className="flex items-center justify-between text-xs">
                      <label
                        htmlFor="input-gain-slider"
                        className="inline-flex items-center gap-1.5 font-semibold text-stone-700"
                      >
                        <Gauge
                          className="h-3.5 w-3.5 text-[#2F6F4E]"
                          aria-hidden="true"
                        />
                        Penguatan Mikrofon (Pre-Amp)
                      </label>
                      <span className="font-mono text-[11px] font-semibold text-[#2F6F4E] tabular-nums">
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
                      className="w-full accent-[#2F6F4E] cursor-pointer h-2 rounded-lg bg-stone-200"
                    />
                  </div>
                </div>
              </div>

              {/* 6-String Real-Time Detector */}
              <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm">
                <StringMonitor
                  strings={activeStrings}
                  activeChord={activeChord}
                  onSelectString={handleSimulateSingleString}
                />
              </div>
            </div>

            {/* Kolom Kanan: Fretboard Diagram + Chroma Spectrum */}
            <div className="lg:col-span-5 flex flex-col gap-6">
              <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm flex flex-col justify-between">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h2 className="text-base font-semibold text-stone-900 font-heading">
                      Diagram Fretboard Live
                    </h2>
                    <p className="text-xs text-stone-500">
                      Menyorot posisi jari &amp; senar yang aktif berbunyi
                    </p>
                  </div>
                  {activeChord && (
                    <span
                      translate="no"
                      className="notranslate rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-1 font-mono text-xs font-semibold text-stone-800 tracking-wider"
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

              <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm flex-1">
                <ChromaBars
                  chroma={chroma}
                  activeChord={concertChord}
                  isListening={isListening}
                  isSimulating={isSimulating}
                />
              </div>
            </div>
          </section>

          {/* Bottom Rack: Riwayat Progresi & Kamus Simulasi 108 Chord */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-stone-900 font-heading">
                    Riwayat Progresi Chord
                  </h2>
                  <p className="text-xs text-stone-500">
                    Klik chord pada riwayat untuk meninjau posisi jarinya kembali
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={handleCopyProgression}
                    disabled={progression.length === 0}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-100 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {copiedProgression ? (
                      <>
                        <Check
                          className="h-3.5 w-3.5 text-[#2F6F4E]"
                          aria-hidden="true"
                        />
                        <span className="text-[#2F6F4E] font-semibold">Tersalin</span>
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
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-medium text-stone-500 hover:text-[#B91C1C] hover:border-red-200 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Hapus</span>
                  </button>
                </div>
              </div>

              {progression.length === 0 ? (
                <div className="flex-1 min-h-[120px] rounded-xl border border-dashed border-stone-300 bg-[#FAF8F5] flex items-center justify-center p-4 text-center">
                  <p className="text-xs text-stone-500">
                    Belum ada progresi terekam. Mainkan kunci gitar atau klik
                    kunci simulasi di sebelah kanan.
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
                          className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-heading text-sm font-semibold border transition-colors duration-150 cursor-pointer ${
                            isSelected
                              ? "bg-[#2F6F4E] border-[#2F6F4E] text-white"
                              : "bg-[#FAF8F5] border-stone-200 text-stone-800 hover:border-[#784B2A]"
                          }`}
                        >
                          <span translate="no" className="notranslate">
                            {item.chord.name}
                          </span>
                          <span
                            className={`font-mono text-[10px] ${
                              isSelected ? "text-emerald-100" : "text-stone-400"
                            }`}
                          >
                            {item.source === "mic" ? "MIC" : "SIM"}
                          </span>
                        </button>
                        {idx < progression.length - 1 && (
                          <span
                            aria-hidden="true"
                            className="text-stone-400 text-xs select-none"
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

            {/* Kamus & Simulasi 108 Chord */}
            <div className="lg:col-span-7 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-sm flex flex-col gap-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Sparkles
                      className="h-4 w-4 text-[#B45309]"
                      aria-hidden="true"
                    />
                    <h2 className="text-base font-semibold text-stone-900 font-heading">
                      Kamus &amp; Simulasi 108 Kunci Gitar
                    </h2>
                  </div>
                  <p className="text-xs text-stone-500 mt-0.5">
                    Pilih kategori kualitas chord untuk uji posisi jari, spektrum, dan bunyi
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setIsAudioPreviewEnabled((prev) => !prev)}
                  aria-pressed={isAudioPreviewEnabled}
                  className={`inline-flex items-center gap-1.5 self-start sm:self-auto rounded-lg px-3 py-1.5 text-xs font-semibold border transition-colors cursor-pointer ${
                    isAudioPreviewEnabled
                      ? "bg-amber-50 border-amber-200 text-[#784B2A]"
                      : "bg-[#FAF8F5] border-stone-200 text-stone-500"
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
                      className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        active
                          ? "bg-[#5C3A21] text-white"
                          : "bg-[#FAF8F5] text-stone-600 border border-stone-200 hover:text-stone-900 hover:bg-stone-100"
                      }`}
                    >
                      {tab === "5" ? "Power (5)" : tab}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
                {simulatorChords.map((chord) => {
                  const isSelected = activeChord?.id === chord.id && isSimulating;
                  return (
                    <button
                      key={chord.id}
                      type="button"
                      onClick={() => handleSimulateChord(chord, true)}
                      className={`rounded-xl px-3 py-2.5 text-left border transition-colors duration-150 cursor-pointer ${
                        isSelected
                          ? "bg-[#2F6F4E] border-[#2F6F4E] text-white shadow-sm"
                          : "bg-[#FAF8F5] border-stone-200 text-stone-800 hover:border-[#784B2A] hover:bg-amber-50/50"
                      }`}
                    >
                      <div
                        translate="no"
                        className="notranslate font-heading text-sm font-bold leading-tight"
                      >
                        {chord.name}
                      </div>
                      <div
                        className={`text-[10px] truncate mt-0.5 ${
                          isSelected ? "text-emerald-100" : "text-stone-500"
                        }`}
                      >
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
