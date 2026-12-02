import { CHORD_DICTIONARY, ChordDefinition } from "./chords";

export const FFT_SIZE = 8192;
export const MIN_ANALYSIS_FREQ_HZ = 75;
export const MAX_ANALYSIS_FREQ_HZ = 1100;
export const BASS_MAX_FREQ_HZ = 230;
export const DEFAULT_MIN_SIMILARITY = 0.54;

export const PRIMARY_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
};

export interface ChromaExtractionResult {
  chroma: number[];
  bassChroma: number[];
  peakDb: number;
  hasSignal: boolean;
}

export interface ChordCandidate {
  chord: ChordDefinition;
  score: number;
  confidence: number; // 0..100
}

export interface ChordMatchResult {
  bestMatch: ChordCandidate | null;
  topCandidates: ChordCandidate[];
}

export interface AudioInputDeviceInfo {
  deviceId: string;
  label: string;
}

export interface MicrophoneErrorInfo {
  code: string;
  title: string;
  message: string;
  hint: string;
}

export interface MicrophoneStreamResult {
  stream: MediaStream;
  usedFallback: boolean;
}

/**
 * Menghitung Cosine Similarity antara dua vektor 12-nada.
 */
export function cosineSimilarity(vecA: number[], vecB: number[]): number {
  const len = Math.min(vecA.length, vecB.length);
  if (len === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < len; i += 1) {
    const a = vecA[i];
    const b = vecB[i];
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }

  if (normA <= 0 || normB <= 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

/**
 * Menghitung RMS (Root Mean Square) dan peak absolut dari buffer time-domain Web Audio API.
 */
export function calculateRms(timeDomainData: Float32Array): number {
  if (timeDomainData.length === 0) return 0;
  let sumSquares = 0;
  for (let i = 0; i < timeDomainData.length; i += 1) {
    const sample = timeDomainData[i];
    sumSquares += sample * sample;
  }
  return Math.sqrt(sumSquares / timeDomainData.length);
}

export function calculatePeakSample(timeDomainData: Float32Array): number {
  let peak = 0;
  for (let i = 0; i < timeDomainData.length; i += 1) {
    const abs = Math.abs(timeDomainData[i]);
    if (abs > peak) peak = abs;
  }
  return peak;
}

export function dbToLinearRms(db: number): number {
  return Math.pow(10, db / 20);
}

export function rmsToDbfs(rms: number): number {
  if (rms <= 0) return -90;
  return Math.max(-90, 20 * Math.log10(rms));
}

function normalizeVector(values: number[]): number[] {
  let maxVal = 0;
  for (let i = 0; i < values.length; i += 1) {
    if (values[i] > maxVal) maxVal = values[i];
  }
  if (maxVal <= 0) return new Array<number>(values.length).fill(0);
  return values.map((v) => v / maxVal);
}

/**
 * Mengekstrak 12-note chroma vector (C=0 .. B=11) dari spektrum FFT (dB)
 * yang difokuskan pada rentang frekuensi gitar 75 Hz - 1100 Hz.
 */
export function extractChromaFromSpectrum(
  freqData: Float32Array,
  sampleRate: number,
  fftSize: number = FFT_SIZE,
  noiseFloorDb: number = -98
): ChromaExtractionResult {
  const fullChroma = new Array<number>(12).fill(0);
  const rawBassChroma = new Array<number>(12).fill(0);

  if (freqData.length === 0 || sampleRate <= 0 || fftSize <= 0) {
    return {
      chroma: fullChroma,
      bassChroma: rawBassChroma,
      peakDb: -120,
      hasSignal: false,
    };
  }

  const binHz = sampleRate / fftSize;
  const minBin = Math.max(1, Math.floor(MIN_ANALYSIS_FREQ_HZ / binHz));
  const maxBin = Math.min(
    freqData.length - 1,
    Math.ceil(MAX_ANALYSIS_FREQ_HZ / binHz)
  );

  let peakDb = -Infinity;
  for (let bin = minBin; bin <= maxBin; bin += 1) {
    const db = freqData[bin];
    if (Number.isFinite(db) && db > peakDb) {
      peakDb = db;
    }
  }

  if (!Number.isFinite(peakDb) || peakDb <= noiseFloorDb) {
    return {
      chroma: fullChroma,
      bassChroma: rawBassChroma,
      peakDb: Number.isFinite(peakDb) ? peakDb : -120,
      hasSignal: false,
    };
  }

  // Ambang dinamis: menjaga nada senar lebih pelan (~40 dB di bawah puncak) sambil meredam noise latar
  const effectiveFloorDb = Math.max(noiseFloorDb, peakDb - 42);

  for (let bin = minBin; bin <= maxBin; bin += 1) {
    const db = freqData[bin];
    if (!Number.isFinite(db) || db <= effectiveFloorDb) continue;

    const freq = bin * binHz;
    if (freq < MIN_ANALYSIS_FREQ_HZ || freq > MAX_ANALYSIS_FREQ_HZ) continue;

    const midi = 69 + 12 * Math.log2(freq / 440);
    const nearestMidi = Math.round(midi);
    const centsDeviation = Math.abs(midi - nearestMidi);

    // Filter toleransi tuning agar kebocoran antar-semitone di frekuensi rendah tetap tajam
    if (centsDeviation > 0.65) continue;

    const tuningWeight = Math.exp(-0.5 * (centsDeviation / 0.38) ** 2);
    const linearAmp = Math.pow(10, db / 20);
    const weightedEnergy = Math.pow(linearAmp, 0.78) * tuningWeight;

    const pitchClass = ((nearestMidi % 12) + 12) % 12;
    fullChroma[pitchClass] += weightedEnergy;

    if (freq <= BASS_MAX_FREQ_HZ) {
      rawBassChroma[pitchClass] += weightedEnergy;
    }
  }

  const normalizedFull = normalizeVector(fullChroma);
  const normalizedBass = normalizeVector(rawBassChroma);

  // Padukan chroma penuh dengan bobot register bass agar nada root lebih menonjol
  const fused = normalizedFull.map((val, idx) => val + 0.24 * normalizedBass[idx]);
  const chroma = normalizeVector(fused);
  const hasSignal = chroma.some((v) => v > 0);

  return {
    chroma,
    bassChroma: normalizedBass,
    peakDb,
    hasSignal,
  };
}

/**
 * Mengambil spektrum langsung dari AnalyserNode Web Audio API.
 */
export function analyzeAnalyserNode(
  analyser: AnalyserNode,
  freqBuffer: Float32Array<ArrayBuffer>,
  timeBuffer: Float32Array<ArrayBuffer>,
  sampleRate: number
): ChromaExtractionResult & { rms: number; peakSample: number; rmsDb: number } {
  analyser.getFloatFrequencyData(freqBuffer);
  analyser.getFloatTimeDomainData(timeBuffer);

  const rms = calculateRms(timeBuffer);
  const peakSample = calculatePeakSample(timeBuffer);
  const rmsDb = rmsToDbfs(rms);
  const extraction = extractChromaFromSpectrum(
    freqBuffer,
    sampleRate,
    analyser.fftSize
  );

  return {
    ...extraction,
    rms,
    peakSample,
    rmsDb,
  };
}

/**
 * Mencocokkan 12-note chroma vector terhadap kamus chord berbobot root
 * menggunakan Cosine Similarity (plus tie-breaker lembut register bass bila tersedia).
 */
export function matchChord(
  chroma: number[],
  minSimilarity: number = DEFAULT_MIN_SIMILARITY,
  bassChroma?: number[]
): ChordMatchResult {
  const hasEnergy = chroma.some((v) => v > 0.01);
  if (!hasEnergy) {
    return { bestMatch: null, topCandidates: [] };
  }

  const scored: ChordCandidate[] = CHORD_DICTIONARY.map((chord) => {
    const similarity = cosineSimilarity(chroma, chord.template);
    const bassBoost = bassChroma ? 0.04 * (bassChroma[chord.root] ?? 0) : 0;
    const score = Math.min(1, Math.max(0, similarity + bassBoost));

    return {
      chord,
      score,
      confidence: Math.round(score * 100),
    };
  }).sort((a, b) => b.score - a.score);

  const topCandidates = scored.slice(0, 4);
  const top = topCandidates[0] ?? null;

  return {
    bestMatch: top && top.score >= minSimilarity ? top : null,
    topCandidates,
  };
}

export interface StabilizerInput {
  chroma: number[];
  bassChroma: number[];
  rms: number;
  noiseGate: number;
  hasSignal: boolean;
  timestampMs: number;
}

export interface StabilizerOutput {
  displayChroma: number[];
  lockedMatch: ChordCandidate | null;
  topCandidates: ChordCandidate[];
  isGated: boolean;
  isSustaining: boolean;
}

/**
 * Stabilizer anti-kedip (hysteresis + EMA smoothing + sustain hold) untuk menjaga
 * pembacaan chord tetap tenang dan akurat selama strumming gitar berlangsung.
 */
export class ChordStabilizer {
  private smoothedChroma = new Array<number>(12).fill(0);
  private smoothedBass = new Array<number>(12).fill(0);
  private recentIds: Array<string | null> = [];
  private lockedCandidate: ChordCandidate | null = null;
  private latestCandidates: ChordCandidate[] = [];
  private lastSignalMs = 0;

  private readonly windowSize: number;
  private readonly initialLockFrames: number;
  private readonly switchLockFrames: number;
  private readonly holdMs: number;
  private readonly releaseMs: number;
  private readonly emaAlpha: number;

  constructor(options?: {
    windowSize?: number;
    initialLockFrames?: number;
    switchLockFrames?: number;
    holdMs?: number;
    releaseMs?: number;
    emaAlpha?: number;
  }) {
    this.windowSize = options?.windowSize ?? 7;
    this.initialLockFrames = options?.initialLockFrames ?? 3;
    this.switchLockFrames = options?.switchLockFrames ?? 5;
    this.holdMs = options?.holdMs ?? 750;
    this.releaseMs = options?.releaseMs ?? 1500;
    this.emaAlpha = options?.emaAlpha ?? 0.34;
  }

  reset(): void {
    this.smoothedChroma.fill(0);
    this.smoothedBass.fill(0);
    this.recentIds = [];
    this.lockedCandidate = null;
    this.latestCandidates = [];
    this.lastSignalMs = 0;
  }

  update(input: StabilizerInput): StabilizerOutput {
    const { chroma, bassChroma, rms, noiseGate, hasSignal, timestampMs } = input;
    const isAboveGate = hasSignal && rms >= noiseGate;

    if (!isAboveGate) {
      // Peluruhan lembut saat senar meredam di antara ketukan strumming
      for (let i = 0; i < 12; i += 1) {
        this.smoothedChroma[i] *= 0.86;
        this.smoothedBass[i] *= 0.86;
      }

      const elapsedSilence =
        this.lastSignalMs > 0 ? timestampMs - this.lastSignalMs : Infinity;

      if (this.lockedCandidate && elapsedSilence < this.holdMs) {
        return {
          displayChroma: [...this.smoothedChroma],
          lockedMatch: this.lockedCandidate,
          topCandidates: this.latestCandidates,
          isGated: true,
          isSustaining: true,
        };
      }

      if (elapsedSilence >= this.releaseMs) {
        this.lockedCandidate = null;
        this.recentIds = [];
        this.latestCandidates = [];
      }

      return {
        displayChroma: [...this.smoothedChroma],
        lockedMatch: this.lockedCandidate,
        topCandidates: this.latestCandidates,
        isGated: true,
        isSustaining: Boolean(this.lockedCandidate),
      };
    }

    this.lastSignalMs = timestampMs;

    for (let i = 0; i < 12; i += 1) {
      this.smoothedChroma[i] =
        this.emaAlpha * (chroma[i] ?? 0) +
        (1 - this.emaAlpha) * this.smoothedChroma[i];
      this.smoothedBass[i] =
        this.emaAlpha * (bassChroma[i] ?? 0) +
        (1 - this.emaAlpha) * this.smoothedBass[i];
    }

    const match = matchChord(
      this.smoothedChroma,
      DEFAULT_MIN_SIMILARITY,
      this.smoothedBass
    );
    this.latestCandidates = match.topCandidates;

    const frameId = match.bestMatch?.chord.id ?? null;
    this.recentIds.push(frameId);
    if (this.recentIds.length > this.windowSize) {
      this.recentIds.shift();
    }

    if (frameId && match.bestMatch) {
      const occurrences = this.recentIds.filter((id) => id === frameId).length;
      const requiredFrames = this.lockedCandidate
        ? frameId === this.lockedCandidate.chord.id
          ? 1
          : this.switchLockFrames
        : this.initialLockFrames;

      if (occurrences >= requiredFrames) {
        this.lockedCandidate = match.bestMatch;
      }
    }

    return {
      displayChroma: [...this.smoothedChroma],
      lockedMatch: this.lockedCandidate,
      topCandidates: this.latestCandidates,
      isGated: false,
      isSustaining: false,
    };
  }
}

const OPEN_STRING_FREQS_HZ = [82.41, 110.0, 146.83, 196.0, 246.94, 329.63] as const;

/**
 * Memainkan pratinjau strumming gitar lembut menggunakan Web Audio API
 * untuk mode simulasi tanpa mikrofon.
 */
export function playSimulatedChordStrum(
  frets: Array<number | "x">,
  previewCtxRef?: { current: AudioContext | null }
): void {
  if (typeof window === "undefined") return;

  try {
    let ctx = previewCtxRef?.current ?? null;
    if (!ctx || ctx.state === "closed") {
      ctx = createAudioContext();
      if (previewCtxRef) previewCtxRef.current = ctx;
    }
    if (ctx.state === "suspended") {
      void ctx.resume();
    }

    const now = ctx.currentTime;
    const masterGain = ctx.createGain();
    masterGain.gain.setValueAtTime(0.22, now);
    masterGain.connect(ctx.destination);

    let strumIndex = 0;
    frets.forEach((fret, stringIdx) => {
      if (fret === "x") return;

      const freq = OPEN_STRING_FREQS_HZ[stringIdx] * Math.pow(2, fret / 12);
      const startTime = now + strumIndex * 0.022;
      strumIndex += 1;

      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, startTime);

      filter.type = "lowpass";
      filter.frequency.setValueAtTime(Math.min(2400, freq * 6), startTime);
      filter.frequency.exponentialRampToValueAtTime(
        Math.max(320, freq * 1.8),
        startTime + 0.9
      );

      gain.gain.setValueAtTime(0.001, startTime);
      gain.gain.linearRampToValueAtTime(0.18, startTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0008, startTime + 1.15);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(masterGain);

      osc.start(startTime);
      osc.stop(startTime + 1.2);
    });
  } catch {
    // Abaikan jika browser memblokir autoplay audio output
  }
}

/**
 * Pemeriksaan SSR-safe untuk dukungan Web Audio + MediaDevices.
 */
export function isAudioCaptureSupported(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  const hasMediaDevices = Boolean(
    navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === "function"
  );
  const hasAudioCtx = Boolean(
    window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext
  );
  return hasMediaDevices && hasAudioCtx;
}

/**
 * Membuat instance AudioContext secara aman di sisi client.
 */
export function createAudioContext(): AudioContext {
  if (typeof window === "undefined") {
    throw new Error("AudioContext tidak tersedia di server.");
  }
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) {
    throw new Error("Browser ini tidak mendukung Web Audio API.");
  }
  return new AudioCtx();
}

/**
 * Mengambil daftar perangkat input mikrofon secara aman terhadap SSR.
 */
export async function listAudioInputDevices(): Promise<AudioInputDeviceInfo[]> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.enumerateDevices !== "function"
  ) {
    return [];
  }

  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter((device) => device.kind === "audioinput")
    .map((device, index) => ({
      deviceId: device.deviceId,
      label: device.label?.trim() || `Mikrofon ${index + 1}`,
    }));
}

function isConstraintRejectionError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = (error as { name?: string }).name;
  return name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError";
}

/**
 * Meminta akses mikrofon dengan mematikan pemrosesan suara (echoCancellation,
 * noiseSuppression, autoGainControl) agar karakter akustik gitar terjaga.
 * Otomatis fallback ke `{ audio: true }` bila perangkat menolak constraint khusus.
 */
export async function requestGuitarMicrophoneStream(
  deviceId?: string,
  forceStandardMode: boolean = false
): Promise<MicrophoneStreamResult> {
  if (
    typeof navigator === "undefined" ||
    !navigator.mediaDevices ||
    typeof navigator.mediaDevices.getUserMedia !== "function"
  ) {
    const err = new Error(
      "API mikrofon browser tidak tersedia pada lingkungan ini."
    );
    err.name = "NotSupportedError";
    throw err;
  }

  if (forceStandardMode) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: deviceId ? { deviceId: { ideal: deviceId } } : true,
        video: false,
      });
      return { stream, usedFallback: true };
    } catch (stdError) {
      if (!isConstraintRejectionError(stdError)) {
        throw stdError;
      }
      const fallbackStream = await navigator.mediaDevices.getUserMedia({
        audio: true,
      });
      return { stream: fallbackStream, usedFallback: true };
    }
  }

  const primaryConstraints: MediaTrackConstraints = {
    ...PRIMARY_AUDIO_CONSTRAINTS,
    ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
  };

  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: primaryConstraints,
      video: false,
    });
    return { stream, usedFallback: false };
  } catch (primaryError) {
    if (!isConstraintRejectionError(primaryError)) {
      throw primaryError;
    }

    // Fallback ke audio standar browser sesuai kemampuan perangkat
    if (deviceId) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { deviceId: { ideal: deviceId } },
          video: false,
        });
        return { stream, usedFallback: true };
      } catch (idealError) {
        if (!isConstraintRejectionError(idealError)) {
          throw idealError;
        }
      }
    }

    const fallbackStream = await navigator.mediaDevices.getUserMedia({
      audio: true,
    });
    return { stream: fallbackStream, usedFallback: true };
  }
}

/**
 * Memetakan error getUserMedia menjadi pesan diagnostik yang spesifik dan mudah dipahami.
 */
export function getMicrophoneErrorMessage(error: unknown): MicrophoneErrorInfo {
  const errName =
    error && typeof error === "object" && "name" in error
      ? String((error as { name: unknown }).name)
      : "UnknownError";

  switch (errName) {
    case "NotAllowedError":
    case "PermissionDeniedError":
      return {
        code: "NotAllowedError",
        title: "Izin Mikrofon Ditolak",
        message:
          "Browser memblokir akses mikrofon sehingga deteksi kunci gitar tidak dapat dimulai.",
        hint: "Klik ikon gembok/izin di bilah alamat browser, izinkan akses Mikrofon, lalu klik Mulai lagi.",
      };

    case "NotFoundError":
    case "DevicesNotFoundError":
      return {
        code: "NotFoundError",
        title: "Perangkat Mikrofon Tidak Ditemukan",
        message:
          "Tidak ada input mikrofon atau audio interface yang terdeteksi pada perangkat Anda.",
        hint: "Pastikan mikrofon/audio interface terpasang, atau gunakan tombol Simulasi Chord di bawah untuk mencoba tanpa mikrofon.",
      };

    case "NotReadableError":
    case "TrackStartError":
      return {
        code: "NotReadableError",
        title: "Mikrofon Sedang Digunakan Aplikasi Lain",
        message:
          "Perangkat audio tidak dapat dibaca karena sedang dipakai proses lain atau mengalami gangguan driver.",
        hint: "Tutup aplikasi panggilan/rekaman lain (Zoom, Discord, DAW), atau pilih perangkat input lain dari daftar.",
      };

    case "OverconstrainedError":
    case "ConstraintNotSatisfiedError":
      return {
        code: "OverconstrainedError",
        title: "Konfigurasi Audio Tidak Didukung Perangkat",
        message:
          "Perangkat input yang dipilih tidak memenuhi constraint audio mentah maupun mode fallback standar.",
        hint: "Coba ubah pilihan input ke Default System Microphone atau cabut-pasang kembali perangkat audio.",
      };

    case "SecurityError":
      return {
        code: "SecurityError",
        title: "Koneksi Tidak Aman (Butuh HTTPS / Localhost)",
        message:
          "Browser melarang akses mikrofon di luar konteks aman (HTTPS atau localhost).",
        hint: "Buka aplikasi melalui https:// atau http://localhost untuk mengaktifkan Web Audio API.",
      };

    case "NotSupportedError":
      return {
        code: "NotSupportedError",
        title: "Browser Tidak Mendukung Input Mikrofon",
        message:
          "Peramban Anda tidak menyediakan navigator.mediaDevices.getUserMedia atau Web Audio API.",
        hint: "Gunakan versi terbaru Chrome, Edge, Firefox, atau Safari, atau coba mode Simulasi Chord.",
      };

    default:
      return {
        code: errName,
        title: "Gagal Mengaktifkan Mikrofon",
        message:
          error instanceof Error && error.message
            ? error.message
            : "Terjadi kendala tak terduga saat menginisialisasi stream audio.",
        hint: "Periksa koneksi perangkat audio Anda dan muat ulang halaman jika diperlukan.",
      };
  }
}
