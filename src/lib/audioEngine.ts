import {
  CHORD_DICTIONARY,
  ChordDefinition,
  DISPLAY_ROOT_NAMES,
  STANDARD_TUNING,
  transposeChord,
} from "./chords";

export const FFT_SIZE = 8192;
export const MIN_ANALYSIS_FREQ_HZ = 75;
export const MAX_ANALYSIS_FREQ_HZ = 1100;
export const STRING_HARMONIC_MAX_FREQ_HZ = 2400;
export const BASS_MAX_FREQ_HZ = 235;
export const DEFAULT_MIN_SIMILARITY = 0.78;

export const OPEN_STRING_MIDI = [40, 45, 50, 55, 59, 64] as const; // E2, A2, D3, G3, B3, E4
export const OPEN_STRING_FREQS_HZ = [
  82.41, 110.0, 146.83, 196.0, 246.94, 329.63,
] as const;

export const PRIMARY_AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: false,
  noiseSuppression: false,
  autoGainControl: false,
};

export interface SpectralPeak {
  freqHz: number;
  db: number;
  snrDb: number;
  magnitude: number;
  midi: number;
}

export interface StringDetectionInfo {
  stringNumber: 6 | 5 | 4 | 3 | 2 | 1;
  stringIndex: number; // 0 = Senar 6 (E2) .. 5 = Senar 1 (e4)
  openNote: string;
  isRinging: boolean;
  level: number; // 0..1
  detectedNote: string | null; // mis. "E2", "C3"
  pitchClass: number | null;
  fret: number | null;
  frequencyHz: number | null;
  centsOff: number | null;
  status: "idle" | "ringing" | "chord-tone" | "muted-hit";
}

export interface ChromaExtractionResult {
  chroma: number[];
  bassChroma: number[];
  peaks: SpectralPeak[];
  peakDb: number;
  noiseFloorDb: number;
  prominenceDb: number;
  activePitchClasses: number;
  hasSignal: boolean;
}

export interface ChordCandidate {
  chord: ChordDefinition;
  score: number;
  similarity: number;
  confidence: number; // 0..100
}

export interface ChordMatchResult {
  bestMatch: ChordCandidate | null;
  topCandidates: ChordCandidate[];
  isSingleNoteSignal: boolean;
}

export interface PerStringTunerReading {
  isActive: boolean;
  stringIndex: number | null; // 0 = Senar 6 .. 5 = Senar 1
  stringNumber: 6 | 5 | 4 | 3 | 2 | 1 | null;
  openNote: string | null;
  detectedNote: string | null; // mis. "E2", "G3"
  fret: number | null;
  frequencyHz: number | null;
  targetHz: number | null;
  centsOff: number; // -50..+50
  inTune: boolean; // |centsOff| <= 6
  tuningHint: "Pas" | "Naikkan" | "Turunkan" | "Diam";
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

export function createIdleStrings(capoFret: number = 0): StringDetectionInfo[] {
  const numbers: Array<6 | 5 | 4 | 3 | 2 | 1> = [6, 5, 4, 3, 2, 1];
  return numbers.map((stringNumber, idx) => {
    const pc = (OPEN_STRING_MIDI[idx] + capoFret) % 12;
    const openNote =
      capoFret === 0 ? STANDARD_TUNING[idx] : DISPLAY_ROOT_NAMES[pc];
    return {
      stringNumber,
      stringIndex: idx,
      openNote,
      isRinging: false,
      level: 0,
      detectedNote: null,
      pitchClass: null,
      fret: null,
      frequencyHz: null,
      centsOff: null,
      status: "idle",
    };
  });
}

export function midiToNoteLabel(midi: number): string {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  return `${DISPLAY_ROOT_NAMES[pc]}${octave}`;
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

function computeMedian(sortedValues: number[]): number {
  if (sortedValues.length === 0) return -120;
  const mid = Math.floor(sortedValues.length / 2);
  if (sortedValues.length % 2 === 1) return sortedValues[mid];
  return 0.5 * (sortedValues[mid - 1] + sortedValues[mid]);
}

/**
 * Mengekstrak puncak-puncak harmonik dengan interpolasi parabolik sub-bin,
 * pengurangan noise floor spektral (kebal derau ruangan/kipas saat diam),
 * dan tapis harmonik ke-3/ke-5 untuk menghasilkan 12-note chroma vector pada 75–1100 Hz.
 */
export interface ChromaExtractionOptions {
  minProminenceDb?: number;
  minSnrDb?: number;
}

export function extractChromaFromSpectrum(
  freqData: Float32Array,
  sampleRate: number,
  fftSize: number = FFT_SIZE,
  minAbsolutePeakDb: number = -62,
  ambientSpectrumDb?: Float32Array | null,
  options?: ChromaExtractionOptions
): ChromaExtractionResult {
  const emptyChroma = new Array<number>(12).fill(0);
  const emptyBass = new Array<number>(12).fill(0);

  if (freqData.length === 0 || sampleRate <= 0 || fftSize <= 0) {
    return {
      chroma: emptyChroma,
      bassChroma: emptyBass,
      peaks: [],
      peakDb: -120,
      noiseFloorDb: -120,
      prominenceDb: 0,
      activePitchClasses: 0,
      hasSignal: false,
    };
  }

  const binHz = sampleRate / fftSize;
  const chromaMinBin = Math.max(2, Math.floor(MIN_ANALYSIS_FREQ_HZ / binHz));
  const chromaMaxBin = Math.min(
    freqData.length - 2,
    Math.ceil(MAX_ANALYSIS_FREQ_HZ / binHz)
  );
  const stringMaxBin = Math.min(
    freqData.length - 2,
    Math.ceil(STRING_HARMONIC_MAX_FREQ_HZ / binHz)
  );

  // Hitung distribusi spektral pada rentang utama 75 - 1100 Hz
  const bandDbValues: number[] = [];
  let peakDb = -Infinity;

  for (let b = chromaMinBin; b <= chromaMaxBin; b += 1) {
    const db = freqData[b];
    if (Number.isFinite(db)) {
      bandDbValues.push(db);
      if (db > peakDb) peakDb = db;
    }
  }

  if (bandDbValues.length < 8 || !Number.isFinite(peakDb) || peakDb <= minAbsolutePeakDb) {
    return {
      chroma: emptyChroma,
      bassChroma: emptyBass,
      peaks: [],
      peakDb: Number.isFinite(peakDb) ? peakDb : -120,
      noiseFloorDb: -120,
      prominenceDb: 0,
      activePitchClasses: 0,
      hasSignal: false,
    };
  }

  bandDbValues.sort((a, b) => a - b);
  const medianFloorDb = computeMedian(bandDbValues);
  const prominenceDb = peakDb - medianFloorDb;

  const minProminenceDb = options?.minProminenceDb ?? 15.0;
  const minSnrDb = options?.minSnrDb ?? 12.5;

  // Tolak noise ruangan / kipas / hiss broadband.
  // Sinyal petikan gitar asli punya puncak harmonik tajam >= 13.0 dB di atas median spektrum.
  if (prominenceDb < minProminenceDb) {
    return {
      chroma: emptyChroma,
      bassChroma: emptyBass,
      peaks: [],
      peakDb,
      noiseFloorDb: medianFloorDb,
      prominenceDb,
      activePitchClasses: 0,
      hasSignal: false,
    };
  }

  const dynamicCeilingFloorDb = peakDb - 38;
  const peaks: SpectralPeak[] = [];

  for (let b = chromaMinBin; b <= stringMaxBin; b += 1) {
    const beta = freqData[b];
    if (!Number.isFinite(beta) || beta <= dynamicCeilingFloorDb) continue;

    // Jika profil dengung ruangan (hasil Kalibrasi Sunyi) tersedia, wajib melampauinya min. +9 dB
    if (
      ambientSpectrumDb &&
      b < ambientSpectrumDb.length &&
      Number.isFinite(ambientSpectrumDb[b]) &&
      beta < ambientSpectrumDb[b] + 9.0
    ) {
      continue;
    }

    const alpha = freqData[b - 1];
    const gamma = freqData[b + 1];
    if (!Number.isFinite(alpha) || !Number.isFinite(gamma)) continue;

    // Hanya ambil puncak spektral lokal
    if (beta <= alpha || beta < gamma) continue;

    // Hitung local noise floor di sekitar bin (jendela +-10 bin)
    const localVals: number[] = [];
    const lo = Math.max(1, b - 10);
    const hi = Math.min(freqData.length - 1, b + 10);
    for (let j = lo; j <= hi; j += 2) {
      if (Math.abs(j - b) <= 1) continue;
      const v = freqData[j];
      if (Number.isFinite(v)) localVals.push(v);
    }
    localVals.sort((x, y) => x - y);
    const localFloor = localVals.length > 0 ? computeMedian(localVals) : medianFloorDb;
    const referenceFloor = Math.max(medianFloorDb - 2, Math.min(medianFloorDb + 8, localFloor));

    // Interpolasi parabolik untuk presisi sub-bin (~0.3 Hz)
    const denom = alpha - 2 * beta + gamma;
    const delta =
      Math.abs(denom) > 1e-6
        ? Math.max(-0.5, Math.min(0.5, (0.5 * (alpha - gamma)) / denom))
        : 0;
    const exactFreq = (b + delta) * binHz;
    const exactDb = beta - 0.25 * (alpha - gamma) * delta;
    const snrDb = exactDb - referenceFloor;

    if (snrDb < minSnrDb) continue;

    const signalAmp = Math.pow(10, exactDb / 20);
    const floorAmp = Math.pow(10, referenceFloor / 20);
    const cleanAmp = Math.max(0, signalAmp - floorAmp);
    if (cleanAmp <= 0) continue;

    const midi = 69 + 12 * Math.log2(exactFreq / 440);
    peaks.push({
      freqHz: exactFreq,
      db: exactDb,
      snrDb,
      magnitude: Math.pow(cleanAmp, 0.8),
      midi,
    });
  }

  if (peaks.length === 0) {
    return {
      chroma: emptyChroma,
      bassChroma: emptyBass,
      peaks: [],
      peakDb,
      noiseFloorDb: medianFloorDb,
      prominenceDb,
      activePitchClasses: 0,
      hasSignal: false,
    };
  }

  // Tapis overtone harmonik ke-3 (3*f0 = fifth) dan ke-5 (5*f0 = major 3rd) untuk akumulasi chroma
  // pada rentang wajib 75 Hz - 1100 Hz agar petikan 1 senar tidak memunculkan chord palsu.
  const chromaPeaks = peaks
    .filter(
      (p) => p.freqHz >= MIN_ANALYSIS_FREQ_HZ && p.freqHz <= MAX_ANALYSIS_FREQ_HZ
    )
    .map((p) => ({ ...p, adjustedMag: p.magnitude }));

  for (let i = 0; i < chromaPeaks.length; i += 1) {
    const fund = chromaPeaks[i];
    for (let j = i + 1; j < chromaPeaks.length; j += 1) {
      const upper = chromaPeaks[j];
      const ratio3 = upper.freqHz / (3 * fund.freqHz);
      const ratio5 = upper.freqHz / (5 * fund.freqHz);
      if (Math.abs(ratio3 - 1) <= 0.018) {
        upper.adjustedMag = Math.max(0, upper.adjustedMag - 0.45 * fund.magnitude);
      } else if (Math.abs(ratio5 - 1) <= 0.018) {
        upper.adjustedMag = Math.max(0, upper.adjustedMag - 0.3 * fund.magnitude);
      }
    }
  }

  const fullChroma = new Array<number>(12).fill(0);
  const rawBassChroma = new Array<number>(12).fill(0);

  for (const p of chromaPeaks) {
    if (p.adjustedMag <= 0) continue;
    const nearestMidi = Math.round(p.midi);
    const semitoneDiff = Math.abs(p.midi - nearestMidi);
    if (semitoneDiff > 0.46) continue;

    const tuningWeight = Math.exp(-0.5 * (semitoneDiff / 0.32) ** 2);
    const energy = p.adjustedMag * tuningWeight;
    const pc = ((nearestMidi % 12) + 12) % 12;

    fullChroma[pc] += energy;
    if (p.freqHz <= BASS_MAX_FREQ_HZ) {
      // Beri bobot lebih tinggi pada nada paling rendah (lowest bass fundamental)
      // agar pasangan inversi seperti Csus2 [C-D-G] vs Gsus4 [G-C-D] terpisah mutlak.
      const lowestRegisterBias = Math.pow(240 / Math.max(75, p.freqHz), 2.1);
      rawBassChroma[pc] += energy * lowestRegisterBias;
    }
  }

  // Kompresi halus lintas-oktaf (pangkat 0.58) agar nada tipis pada senar tinggi (seperti F4 di Dm / E4 di Fmaj7)
  // tidak tenggelam di bawah senar bass D3/F3/A3, sehingga chord 4-senar terbaca utuh.
  const compressedFull = fullChroma.map((v) => (v > 0 ? Math.pow(v, 0.58) : 0));
  const normalizedFull = normalizeVector(compressedFull);
  const normalizedBass = normalizeVector(rawBassChroma);

  const fused = normalizedFull.map(
    (val, idx) => val + 0.2 * normalizedBass[idx]
  );
  const chroma = normalizeVector(fused);

  // Gitar fisik hanya memiliki 6 senar: jika >6 kelas nada kuat sekaligus (>=0.36),
  // itu adalah suara ketukan bodi, gesekan pick kasar, atau percakapan — tolak frame tersebut!
  const loudPitchClasses = chroma.filter((v) => v >= 0.36).length;
  if (loudPitchClasses > 6) {
    return {
      chroma: emptyChroma,
      bassChroma: emptyBass,
      peaks: [],
      peakDb,
      noiseFloorDb: medianFloorDb,
      prominenceDb,
      activePitchClasses: 0,
      hasSignal: false,
    };
  }

  const activePitchClasses = chroma.filter((v) => v >= 0.14).length;
  const hasSignal = activePitchClasses > 0;

  return {
    chroma,
    bassChroma: normalizedBass,
    peaks,
    peakDb,
    noiseFloorDb: medianFloorDb,
    prominenceDb,
    activePitchClasses,
    hasSignal,
  };
}

export interface MonophonicEstimate {
  isMonophonic: boolean;
  midi: number;
  freqHz: number;
  centsOff: number;
  coverage: number;
}

/**
 * Menguji apakah seluruh puncak spektrum berasal dari SATU deret harmonik tunggal
 * (mis. petikan 1 senar E2 dengan harmonik 164 Hz, 247 Hz, 329 Hz, 412 Hz).
 * Mencegah harmonik senar E menyalakan senar B, G, atau E tinggi secara keliru.
 */
export function detectMonophonicFundamental(
  peaks: SpectralPeak[],
  minMidi: number = 40,
  maxMidi: number = 76
): MonophonicEstimate | null {
  if (peaks.length === 0) return null;

  let totalEnergy = 0;
  let maxPeakMag = 0;
  for (const p of peaks) {
    totalEnergy += p.magnitude * p.magnitude;
    if (p.magnitude > maxPeakMag) maxPeakMag = p.magnitude;
  }
  if (totalEnergy <= 0 || maxPeakMag <= 0) return null;

  let bestScore = -1;
  let bestCandidate: MonophonicEstimate | null = null;

  for (let m = minMidi; m <= maxMidi; m += 1) {
    const f0 = 440 * Math.pow(2, (m - 69) / 12);
    let explainedEnergy = 0;
    let h1Peak: SpectralPeak | null = null;
    let h2Peak: SpectralPeak | null = null;
    let h3Peak: SpectralPeak | null = null;
    let harmonicHits = 0;

    const matchedIndices = new Set<number>();

    for (let k = 1; k <= 8; k += 1) {
      const targetHz = f0 * k;
      if (targetHz > STRING_HARMONIC_MAX_FREQ_HZ) break;

      let bestIdx = -1;
      let bestMag = 0;
      for (let i = 0; i < peaks.length; i += 1) {
        if (matchedIndices.has(i)) continue;
        const p = peaks[i];
        const cents = Math.abs(1200 * Math.log2(p.freqHz / targetHz));
        if (cents <= 45 && p.magnitude > bestMag) {
          bestMag = p.magnitude;
          bestIdx = i;
        }
      }

      if (bestIdx !== -1) {
        matchedIndices.add(bestIdx);
        const p = peaks[bestIdx];
        explainedEnergy += p.magnitude * p.magnitude;
        harmonicHits += 1;
        if (k === 1) h1Peak = p;
        if (k === 2) h2Peak = p;
        if (k === 3) h3Peak = p;
      }
    }

    // Tolak sub-oktaf palsu: wajib ada H1 (fundamental nyata), atau untuk bass rendah (<= C3) wajib H2 + H3
    if (!h1Peak && !(m <= 48 && h2Peak && h3Peak)) continue;
    if (harmonicHits < 1) continue;

    // Jika ada puncak nada jelas pada 75-900 Hz di luar deret harmonik f0 (mis. A3/F4 di Dm atau C#4 di A),
    // itu menandakan lebih dari 1 senar berbunyi (chord/polifonik, BUKAN petik 1 senar).
    let maxUnexplainedMag = 0;
    let unexplainedSignificantCount = 0;
    for (let i = 0; i < peaks.length; i += 1) {
      if (matchedIndices.has(i)) continue;
      const p = peaks[i];
      if (p.freqHz < 75 || p.freqHz > 900) continue;
      if (p.magnitude > maxUnexplainedMag) maxUnexplainedMag = p.magnitude;
      if (p.magnitude >= 0.2 * maxPeakMag) unexplainedSignificantCount += 1;
    }
    const hasPolyphonicNote =
      maxUnexplainedMag >= 0.26 * maxPeakMag || unexplainedSignificantCount >= 2;

    const coverage = explainedEnergy / totalEnergy;
    // Prioritaskan fundamental yang benar-benar memiliki H1 kuat dan juga menjelaskan harmonik ganjil (H3)
    const h1Bonus = h1Peak ? 1.0 + 0.25 * (h1Peak.magnitude / Math.sqrt(totalEnergy)) : 0.72;
    const oddBonus = h3Peak ? 1.12 : 0.96;
    const score = coverage * h1Bonus * oddBonus;

    if (score > bestScore) {
      bestScore = score;
      const exactHz = h1Peak
        ? h1Peak.freqHz
        : h2Peak
          ? h2Peak.freqHz / 2
          : f0;
      const centsOff = Math.round(1200 * Math.log2(exactHz / f0));
      bestCandidate = {
        isMonophonic: coverage >= 0.62 && !hasPolyphonicNote,
        midi: m,
        freqHz: exactHz,
        centsOff,
        coverage,
      };
    }
  }

  return bestCandidate;
}

function mapMidiToNaturalString(
  midi: number,
  capoFret: number = 0
): { stringIndex: number; fret: number } | null {
  const effectiveOpen = OPEN_STRING_MIDI.map((m) => m + capoFret);
  // Batas wajar fret terbuka/alami untuk masing-masing senar
  let preferredIdx = 5;
  if (midi < effectiveOpen[1]) preferredIdx = 0;
  else if (midi < effectiveOpen[2]) preferredIdx = 1;
  else if (midi < effectiveOpen[3]) preferredIdx = 2;
  else if (midi < effectiveOpen[4]) preferredIdx = 3;
  else if (midi < effectiveOpen[5]) preferredIdx = 4;
  else preferredIdx = 5;

  const fret = midi - effectiveOpen[preferredIdx];
  if (fret >= 0 && fret <= 15) {
    return { stringIndex: preferredIdx, fret };
  }

  // Fallback jika nada lebih rendah dari Capo atau sangat tinggi
  for (let i = 5; i >= 0; i -= 1) {
    const f = midi - effectiveOpen[i];
    if (f >= 0 && f <= 18) {
      return { stringIndex: i, fret: f };
    }
  }
  return null;
}

/**
 * Mendeteksi senar gitar mana saja (Senar 6 E s/d Senar 1 e) yang sedang berbunyi.
 * Menggunakan klasifikasi deret harmonik tunggal agar petikan 1 senar (mis. E)
 * HANYA menyalakan 1 senar yang dipetik, bukan seluruh 6 senar.
 */
export function detectActiveStrings(
  peaks: SpectralPeak[],
  activeShapeChord: ChordDefinition | null,
  capoFret: number = 0
): StringDetectionInfo[] {
  const strings = createIdleStrings(capoFret);
  if (peaks.length === 0) return strings;

  const minMidi = 40 + capoFret;
  const maxMidi = 76;

  // 1. Cek apakah sinyal berasal dari 1 senar tunggal (monophonic harmonic series)
  const mono = detectMonophonicFundamental(peaks, 40, maxMidi);
  if (mono && mono.isMonophonic) {
    const mapped = mapMidiToNaturalString(mono.midi, capoFret);
    if (mapped) {
      strings[mapped.stringIndex] = {
        ...strings[mapped.stringIndex],
        isRinging: true,
        level: 1.0,
        detectedNote: midiToNoteLabel(mono.midi),
        pitchClass: ((mono.midi % 12) + 12) % 12,
        fret: mapped.fret,
        frequencyHz: Math.round(mono.freqHz * 10) / 10,
        centsOff: mono.centsOff,
        status: "ringing",
      };
      return strings;
    }
  }

  // 2. Mode Polifonik (beberapa senar dipetik bersamaan)
  const cleanFund = new Array<number>(maxMidi + 1).fill(0);
  const h2Mag = new Array<number>(maxMidi + 1).fill(0);
  const h3Mag = new Array<number>(maxMidi + 1).fill(0);
  const salience = new Array<number>(maxMidi + 1).fill(0);
  const detectedFreq = new Array<number>(maxMidi + 1).fill(0);
  const detectedCents = new Array<number>(maxMidi + 1).fill(0);

  const findBestPeakNear = (targetHz: number, maxCents: number): {
    peak: SpectralPeak | null;
    cents: number;
  } => {
    let best: SpectralPeak | null = null;
    let bestCents = 0;
    for (const p of peaks) {
      if (p.freqHz < targetHz * 0.94 || p.freqHz > targetHz * 1.06) continue;
      const cents = 1200 * Math.log2(p.freqHz / targetHz);
      if (Math.abs(cents) <= maxCents && (!best || p.magnitude > best.magnitude)) {
        best = p;
        bestCents = cents;
      }
    }
    return { peak: best, cents: bestCents };
  };

  let maxInitFund = 0;
  for (let m = 40; m <= maxMidi; m += 1) {
    const f0 = 440 * Math.pow(2, (m - 69) / 12);
    const h1 = findBestPeakNear(f0, 44);
    const h2 = findBestPeakNear(2 * f0, 44);
    const h3 = findBestPeakNear(3 * f0, 44);

    // Pada mode polifonik, wajib ada puncak fundamental H1 agar dua senar tinggi (mis. F3+C4 di Fmaj7) tidak dianggap sub-oktaf F2
    if (!h1.peak) continue;

    cleanFund[m] = h1.peak.magnitude;
    h2Mag[m] = h2.peak ? h2.peak.magnitude : 0;
    h3Mag[m] = h3.peak ? h3.peak.magnitude : 0;
    if (cleanFund[m] > maxInitFund) maxInitFund = cleanFund[m];

    detectedFreq[m] = h1.peak.freqHz;
    detectedCents[m] = Math.round(h1.cents);
  }

  if (maxInitFund <= 0) return strings;

  for (let m = 40; m <= maxMidi; m += 1) {
    const fMag = cleanFund[m];
    if (fMag < 0.08 * maxInitFund) continue;

    if (m + 12 <= maxMidi) cleanFund[m + 12] = Math.max(0, cleanFund[m + 12] - 0.42 * fMag);
    if (m + 19 <= maxMidi) cleanFund[m + 19] = Math.max(0, cleanFund[m + 19] - 0.2 * fMag);
    if (m + 24 <= maxMidi) cleanFund[m + 24] = Math.max(0, cleanFund[m + 24] - 0.14 * fMag);
  }

  let maxCleanSalience = 0;
  for (let m = minMidi; m <= maxMidi; m += 1) {
    if (cleanFund[m] <= 0.08 * maxInitFund) {
      salience[m] = 0;
      continue;
    }
    salience[m] = cleanFund[m] + 0.45 * h2Mag[m] + 0.25 * h3Mag[m];
    if (salience[m] > maxCleanSalience) maxCleanSalience = salience[m];
  }
  if (maxCleanSalience <= 0) return strings;

  if (activeShapeChord) {
    activeShapeChord.frets.forEach((fretVal, idx) => {
      const effectiveOpenMidi = OPEN_STRING_MIDI[idx] + capoFret;
      if (fretVal !== "x") {
        const expectedMidi = effectiveOpenMidi + fretVal;
        if (expectedMidi >= minMidi && expectedMidi <= maxMidi) {
          const normLevel = salience[expectedMidi] / maxCleanSalience;
          if (normLevel >= 0.22) {
            strings[idx] = {
              ...strings[idx],
              isRinging: true,
              level: Math.min(1, normLevel),
              detectedNote: midiToNoteLabel(expectedMidi),
              pitchClass: ((expectedMidi % 12) + 12) % 12,
              fret: fretVal,
              frequencyHz: Math.round(detectedFreq[expectedMidi] * 10) / 10,
              centsOff: detectedCents[expectedMidi],
              status: "chord-tone",
            };
          }
        }
      } else {
        const normOpen = salience[effectiveOpenMidi] / maxCleanSalience;
        if (normOpen >= 0.42) {
          strings[idx] = {
            ...strings[idx],
            isRinging: true,
            level: Math.min(1, normOpen),
            detectedNote: midiToNoteLabel(effectiveOpenMidi),
            pitchClass: ((effectiveOpenMidi % 12) + 12) % 12,
            fret: 0,
            frequencyHz: Math.round(detectedFreq[effectiveOpenMidi] * 10) / 10,
            centsOff: detectedCents[effectiveOpenMidi],
            status: "muted-hit",
          };
        }
      }
    });

    return strings;
  }

  const activeMidis: Array<{ midi: number; level: number }> = [];
  for (let m = minMidi; m <= maxMidi; m += 1) {
    const level = salience[m] / maxCleanSalience;
    if (level >= 0.22) {
      activeMidis.push({ midi: m, level });
    }
  }
  activeMidis.sort((a, b) => b.level - a.level);

  for (const item of activeMidis.slice(0, 6)) {
    const mapped = mapMidiToNaturalString(item.midi, capoFret);
    if (!mapped) continue;
    let chosenIdx = mapped.stringIndex;
    let chosenFret = mapped.fret;

    if (strings[chosenIdx].isRinging) {
      chosenIdx = -1;
      for (let offset = 1; offset <= 5; offset += 1) {
        const lowerIdx = mapped.stringIndex - offset;
        const f =
          lowerIdx >= 0
            ? item.midi - (OPEN_STRING_MIDI[lowerIdx] + capoFret)
            : -1;
        if (lowerIdx >= 0 && !strings[lowerIdx].isRinging && f >= 0 && f <= 14) {
          chosenIdx = lowerIdx;
          chosenFret = f;
          break;
        }
      }
    }

    if (chosenIdx !== -1) {
      strings[chosenIdx] = {
        ...strings[chosenIdx],
        isRinging: true,
        level: Math.min(1, item.level),
        detectedNote: midiToNoteLabel(item.midi),
        pitchClass: ((item.midi % 12) + 12) % 12,
        fret: chosenFret,
        frequencyHz: Math.round(detectedFreq[item.midi] * 10) / 10,
        centsOff: detectedCents[item.midi],
        status: "ringing",
      };
    }
  }

  return strings;
}

/**
 * Detektor presisi tinggi khusus mode Per-Senar & Tuner.
 * Mendukung mode Auto (menentukan senar + fret otomatis dari petikan)
 * maupun mode Kunci Senar (fokus pada Senar 6..1 tertentu untuk tuning / cek nada).
 */
export function detectPerStringTuner(
  peaks: SpectralPeak[],
  lockedStringIndex: number | null = null,
  capoFret: number = 0
): PerStringTunerReading {
  const effectiveLockedMidi =
    lockedStringIndex !== null
      ? OPEN_STRING_MIDI[lockedStringIndex] + capoFret
      : null;
  const effectiveLockedFreq =
    effectiveLockedMidi !== null
      ? 440 * Math.pow(2, (effectiveLockedMidi - 69) / 12)
      : null;

  const idle: PerStringTunerReading = {
    isActive: false,
    stringIndex: lockedStringIndex,
    stringNumber:
      lockedStringIndex !== null
        ? ([6, 5, 4, 3, 2, 1][lockedStringIndex] as 6 | 5 | 4 | 3 | 2 | 1)
        : null,
    openNote:
      effectiveLockedMidi !== null
        ? capoFret === 0 && lockedStringIndex !== null
          ? STANDARD_TUNING[lockedStringIndex]
          : DISPLAY_ROOT_NAMES[effectiveLockedMidi % 12]
        : null,
    detectedNote: null,
    fret: null,
    frequencyHz: null,
    targetHz:
      effectiveLockedFreq !== null
        ? Math.round(effectiveLockedFreq * 10) / 10
        : null,
    centsOff: 0,
    inTune: false,
    tuningHint: "Diam",
  };

  if (peaks.length === 0) return idle;

  const findPeakInWindow = (targetHz: number, maxCents: number) => {
    let best: SpectralPeak | null = null;
    let bestCents = 0;
    const ratioRange = Math.pow(2, maxCents / 1200);
    for (const p of peaks) {
      if (p.freqHz < targetHz / ratioRange || p.freqHz > targetHz * ratioRange) continue;
      const cents = 1200 * Math.log2(p.freqHz / targetHz);
      if (Math.abs(cents) <= maxCents && (!best || p.magnitude > best.magnitude)) {
        best = p;
        bestCents = cents;
      }
    }
    return { peak: best, cents: bestCents };
  };

  // Mode Manual (Kunci 1 Senar): tangkap rentang stem lebar +-450 cents (ala GuitarTuna Manual)
  if (
    lockedStringIndex !== null &&
    lockedStringIndex >= 0 &&
    lockedStringIndex < 6 &&
    effectiveLockedMidi !== null &&
    effectiveLockedFreq !== null
  ) {
    const openH1 = findPeakInWindow(effectiveLockedFreq, 450);
    const openH2 = findPeakInWindow(2 * effectiveLockedFreq, 380);
    if (openH1.peak || (lockedStringIndex <= 2 && openH2.peak)) {
      const freq = openH1.peak
        ? openH1.peak.freqHz
        : (openH2.peak?.freqHz ?? effectiveLockedFreq) / 2;
      const centsRaw = 1200 * Math.log2(freq / effectiveLockedFreq);
      const cents = Math.max(-50, Math.min(50, Math.round(centsRaw)));
      const inTune = Math.abs(centsRaw) <= 5;
      return {
        isActive: true,
        stringIndex: lockedStringIndex,
        stringNumber: [6, 5, 4, 3, 2, 1][lockedStringIndex] as 6 | 5 | 4 | 3 | 2 | 1,
        openNote: idle.openNote,
        detectedNote: midiToNoteLabel(effectiveLockedMidi),
        fret: 0,
        frequencyHz: Math.round(freq * 10) / 10,
        targetHz: Math.round(effectiveLockedFreq * 10) / 10,
        centsOff: cents,
        inTune,
        tuningHint: inTune ? "Pas" : centsRaw < 0 ? "Naikkan" : "Turunkan",
      };
    }

    // Jika di luar rentang open +-450 cents, cek fret 1..15 relatif terhadap Capo
    let bestFret = -1;
    let bestScore = 0;
    let bestFreq = 0;
    let bestCents = 0;
    for (let fret = 1; fret <= 15; fret += 1) {
      const midi = effectiveLockedMidi + fret;
      const f0 = 440 * Math.pow(2, (midi - 69) / 12);
      const h1 = findPeakInWindow(f0, 48);
      if (!h1.peak) continue;
      const h2 = findPeakInWindow(2 * f0, 48);
      const score = h1.peak.magnitude + 0.4 * (h2.peak?.magnitude ?? 0);
      if (score > bestScore) {
        bestScore = score;
        bestFret = fret;
        bestFreq = h1.peak.freqHz;
        bestCents = Math.round(h1.cents);
      }
    }

    if (bestFret !== -1) {
      const midi = effectiveLockedMidi + bestFret;
      const targetHz = 440 * Math.pow(2, (midi - 69) / 12);
      const clampedCents = Math.max(-50, Math.min(50, bestCents));
      const inTune = Math.abs(bestCents) <= 5;
      return {
        isActive: true,
        stringIndex: lockedStringIndex,
        stringNumber: [6, 5, 4, 3, 2, 1][lockedStringIndex] as 6 | 5 | 4 | 3 | 2 | 1,
        openNote: idle.openNote,
        detectedNote: midiToNoteLabel(midi),
        fret: bestFret,
        frequencyHz: Math.round(bestFreq * 10) / 10,
        targetHz: Math.round(targetHz * 10) / 10,
        centsOff: clampedCents,
        inTune,
        tuningHint: inTune ? "Pas" : bestCents < 0 ? "Naikkan" : "Turunkan",
      };
    }

    return idle;
  }

  // Mode Auto: prioritaskan fundamental monophonic murni agar tidak loncat ke senar harmonik
  const mono = detectMonophonicFundamental(peaks, 40, 76);
  if (mono && mono.isMonophonic) {
    const mapped = mapMidiToNaturalString(mono.midi, capoFret);
    if (mapped) {
      const targetHz = 440 * Math.pow(2, (mono.midi - 69) / 12);
      const cents = Math.max(-50, Math.min(50, mono.centsOff));
      const inTune = Math.abs(mono.centsOff) <= 5;
      const strNum = [6, 5, 4, 3, 2, 1][mapped.stringIndex] as 6 | 5 | 4 | 3 | 2 | 1;
      const openPc = (OPEN_STRING_MIDI[mapped.stringIndex] + capoFret) % 12;
      return {
        isActive: true,
        stringIndex: mapped.stringIndex,
        stringNumber: strNum,
        openNote: capoFret === 0 ? STANDARD_TUNING[mapped.stringIndex] : DISPLAY_ROOT_NAMES[openPc],
        detectedNote: midiToNoteLabel(mono.midi),
        fret: mapped.fret,
        frequencyHz: Math.round(mono.freqHz * 10) / 10,
        targetHz: Math.round(targetHz * 10) / 10,
        centsOff: cents,
        inTune,
        tuningHint: inTune ? "Pas" : mono.centsOff < 0 ? "Naikkan" : "Turunkan",
      };
    }
  }

  // Mode Auto: pilih senar paling dominan dari deteksi aktif 6 senar
  const activeStrings = detectActiveStrings(peaks, null, capoFret).filter(
    (s) => s.isRinging
  );
  if (activeStrings.length === 0) return idle;

  activeStrings.sort((a, b) => b.level - a.level);
  const top = activeStrings[0];
  const fret = top.fret ?? 0;
  const midi = OPEN_STRING_MIDI[top.stringIndex] + capoFret + fret;
  const targetHz = 440 * Math.pow(2, (midi - 69) / 12);
  const centsRaw = top.centsOff ?? 0;
  const cents = Math.max(-50, Math.min(50, centsRaw));
  const inTune = Math.abs(centsRaw) <= 5;

  return {
    isActive: true,
    stringIndex: top.stringIndex,
    stringNumber: top.stringNumber,
    openNote: top.openNote,
    detectedNote: top.detectedNote,
    fret,
    frequencyHz: top.frequencyHz,
    targetHz: Math.round(targetHz * 10) / 10,
    centsOff: cents,
    inTune,
    tuningHint: inTune ? "Pas" : centsRaw < 0 ? "Naikkan" : "Turunkan",
  };
}

/**
 * Mengambil spektrum langsung dari AnalyserNode Web Audio API.
 */
export function analyzeAnalyserNode(
  analyser: AnalyserNode,
  freqBuffer: Float32Array<ArrayBuffer>,
  timeBuffer: Float32Array<ArrayBuffer>,
  sampleRate: number,
  ambientSpectrumDb?: Float32Array | null
): ChromaExtractionResult & { rms: number; peakSample: number; rmsDb: number } {
  analyser.getFloatFrequencyData(freqBuffer);
  analyser.getFloatTimeDomainData(timeBuffer);

  const rms = calculateRms(timeBuffer);
  const peakSample = calculatePeakSample(timeBuffer);
  const rmsDb = rmsToDbfs(rms);
  const extraction = extractChromaFromSpectrum(
    freqBuffer,
    sampleRate,
    analyser.fftSize,
    -62,
    ambientSpectrumDb
  );

  return {
    ...extraction,
    rms,
    peakSample,
    rmsDb,
  };
}

/**
 * Mencocokkan 12-note chroma vector terhadap kamus chord berbobot root menggunakan
 * Cosine Similarity, penalti nada luar chord (out-of-chord penalty), dan validasi nada ke-3/ke-7
 * agar chord akurat dan tidak menebak sembarangan saat hanya 1 senar dipetik atau derau masuk.
 */
export function matchChord(
  rawChroma: number[],
  minSimilarity: number = DEFAULT_MIN_SIMILARITY,
  rawBassChroma?: number[]
): ChordMatchResult {
  const peakVal = Math.max(...rawChroma, 0);
  if (peakVal <= 0.01) {
    return { bestMatch: null, topCandidates: [], isSingleNoteSignal: false };
  }
  const chroma = peakVal < 0.999 ? rawChroma.map((v) => v / peakVal) : rawChroma;
  const bassPeak = rawBassChroma ? Math.max(...rawBassChroma, 0) : 0;
  const bassChroma =
    rawBassChroma && bassPeak > 0.01 && bassPeak < 0.999
      ? rawBassChroma.map((v) => v / bassPeak)
      : rawBassChroma;

  const strongNotes = chroma.filter((v) => v >= 0.22).length;
  const presentNotes = chroma.filter((v) => v >= 0.12).length;

  if (presentNotes === 0) {
    return { bestMatch: null, topCandidates: [], isSingleNoteSignal: false };
  }

  // Petikan 1 senar tunggal tidak boleh menebak chord.
  // Izinkan 2 nada kuat hanya jika cocok dengan Power Chord ("5", interval [0, 7]).
  if (presentNotes < 2 || strongNotes < 2) {
    return { bestMatch: null, topCandidates: [], isSingleNoteSignal: true };
  }
  const allowOnlyPowerChords = presentNotes === 2;

  // Tolak vektor datar/bising bila lebih dari 8 pitch class sama-sama tinggi (>0.55)
  const saturatedCount = chroma.filter((v) => v >= 0.55).length;
  if (saturatedCount >= 8) {
    return { bestMatch: null, topCandidates: [], isSingleNoteSignal: false };
  }

  let dominantBassPc = -1;
  let dominantBassVal = 0;
  if (bassChroma) {
    for (let i = 0; i < 12; i += 1) {
      if (bassChroma[i] > dominantBassVal) {
        dominantBassVal = bassChroma[i];
        dominantBassPc = i;
      }
    }
  }

  const scored: ChordCandidate[] = CHORD_DICTIONARY.filter((chord) =>
    allowOnlyPowerChords ? chord.quality === "5" : true
  )
    .map((chord) => {
      const similarity = cosineSimilarity(chroma, chord.template);
      const noteSet = new Set(chord.chromaNotes);

      // Hitung kebocoran energi di luar nada penyusun chord
      let outSum = 0;
      let outCount = 0;
      let maxOut = 0;
      for (let pc = 0; pc < 12; pc += 1) {
        if (!noteSet.has(pc)) {
          const val = chroma[pc] ?? 0;
          outSum += val;
          outCount += 1;
          if (val > maxOut) maxOut = val;
        }
      }
      const outAvg = outCount > 0 ? outSum / outCount : 0;
      const outPenalty = 0.16 * outAvg + 0.28 * maxOut;

      // Validasi ketercukupan nada karakteristik setiap jenis chord
      let missingPenalty = 0;
      const rootEnergy = chroma[chord.root] ?? 0;
      const charPc = chord.chromaNotes[1];
      const charEnergy = chroma[charPc] ?? 0;

      if (rootEnergy < 0.24) missingPenalty += 0.2;
      if (charEnergy < 0.16) missingPenalty += 0.2;

      // Triad 3-nada (Major/Minor/Sus2/Sus4) wajib punya nada ke-5; chord 4-nada (7th/Min7/Maj7) boleh omit 5th sesuai voicing gitar
      if (chord.chromaNotes.length === 3 && chord.quality !== "5") {
        const fifthPc = chord.chromaNotes[2];
        const fifthEnergy = chroma[fifthPc] ?? 0;
        if (fifthEnergy < 0.12) missingPenalty += 0.16;
      }

      // Guard khusus Power Chord ("5"): tolak jika nada 3rd (major/minor) hadir
      if (chord.quality === "5") {
        const maj3 = chroma[(chord.root + 4) % 12] ?? 0;
        const min3 = chroma[(chord.root + 3) % 12] ?? 0;
        if (Math.max(maj3, min3) >= 0.2) {
          missingPenalty += 0.28;
        }
      }

      // Guard khusus triad 3-nada vs chord 4-nada:
      // 4-note chord (Fmaj7, C7, Am7, Cadd9) wajib memiliki nada ke-4 yang hadir (>= 0.14),
      // dan bila keempat nadanya hadir lengkap (mis. F-A-C-E pada Fmaj7), unggulkan dari subset triad (Am / F).
      let parsimonyBonus = 0;
      if (chord.chromaNotes.length === 4) {
        const extPc = chord.chromaNotes[3];
        const extEnergy = chroma[extPc] ?? 0;
        if (extEnergy < 0.14) {
          missingPenalty += 0.22;
        } else if (rootEnergy >= 0.24 && charEnergy >= 0.18 && extEnergy >= 0.18) {
          parsimonyBonus = 0.025;
        }
      } else if (chord.chromaNotes.length === 3) {
        // Keunggulan kecil hanya saat triad murni tidak memiliki nada luar yang kuat
        parsimonyBonus = maxOut < 0.18 ? 0.018 : 0;
      }

      // Penguatan register bass untuk disambiguasi C vs Am7, F vs Dm7, G vs Em7
      let bassBonus = 0;
      if (bassChroma) {
        bassBonus += 0.055 * (bassChroma[chord.root] ?? 0);
        if (dominantBassVal >= 0.7 && dominantBassPc === chord.root) {
          bassBonus += 0.045;
        }
      } else {
        bassBonus += 0.04 * (chroma[chord.root] ?? 0);
      }

      const rawScore =
        0.9 * similarity +
        bassBonus +
        parsimonyBonus -
        outPenalty -
        missingPenalty;
      const score = Math.min(1, Math.max(0, rawScore));

      return {
        chord,
        similarity,
        rawScore,
        score,
        confidence: Math.round(score * 100),
      };
    })
    .sort((a, b) => b.rawScore - a.rawScore)
    .map(({ rawScore: _raw, ...candidate }) => {
      void _raw;
      return candidate;
    });

  const topCandidates = scored.slice(0, 4);
  const top = topCandidates[0] ?? null;
  const bestMatch = top && top.score >= minSimilarity ? top : null;

  return {
    bestMatch,
    topCandidates,
    isSingleNoteSignal: allowOnlyPowerChords && !bestMatch,
  };
}

export interface StabilizerInput {
  chroma: number[];
  bassChroma: number[];
  peaks: SpectralPeak[];
  rms: number;
  noiseGate: number;
  hasSignal: boolean;
  timestampMs: number;
  lockedStringIndex?: number | null;
  capoFret?: number;
}

export interface StabilizerOutput {
  displayChroma: number[];
  lockedMatch: ChordCandidate | null; // Concert chord (bunyi aktual)
  shapeMatch: ChordCandidate | null;  // Bentuk chord relatif Capo (-capoFret)
  topCandidates: ChordCandidate[];
  activeStrings: StringDetectionInfo[];
  tunerReading: PerStringTunerReading;
  isSingleNoteMode: boolean;
  isGated: boolean;
  isSustaining: boolean;
}

/**
 * Stabilizer anti-kedip untuk chord, detektor 6 senar, dan jarum tuner GuitarTuna-grade.
 */
export class ChordStabilizer {
  private smoothedChroma = new Array<number>(12).fill(0);
  private smoothedBass = new Array<number>(12).fill(0);
  private smoothedStrings: StringDetectionInfo[] = createIdleStrings();
  private recentIds: Array<string | null> = [];
  private lockedCandidate: ChordCandidate | null = null;
  private latestCandidates: ChordCandidate[] = [];
  private lastChordSignalMs = 0;
  private lastAnySignalMs = 0;
  private strumPeakRms = 0;
  private prevRms = 0;
  private ambientRmsFloor = 0;
  private singleNoteActive = false;
  private smoothedTunerCents: number | null = null;
  private smoothedTunerNoteKey: string | null = null;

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
    this.windowSize = options?.windowSize ?? 10;
    this.initialLockFrames = options?.initialLockFrames ?? 7;
    this.switchLockFrames = options?.switchLockFrames ?? 7;
    this.holdMs = options?.holdMs ?? 480;
    this.releaseMs = options?.releaseMs ?? 950;
    this.emaAlpha = options?.emaAlpha ?? 0.34;
  }

  reset(capoFret: number = 0): void {
    this.smoothedChroma.fill(0);
    this.smoothedBass.fill(0);
    this.smoothedStrings = createIdleStrings(capoFret);
    this.recentIds = [];
    this.lockedCandidate = null;
    this.latestCandidates = [];
    this.lastChordSignalMs = 0;
    this.lastAnySignalMs = 0;
    this.strumPeakRms = 0;
    this.prevRms = 0;
    this.ambientRmsFloor = 0;
    this.singleNoteActive = false;
    this.smoothedTunerCents = null;
    this.smoothedTunerNoteKey = null;
  }

  private toShapeMatch(
    concert: ChordCandidate | null,
    capoFret: number
  ): ChordCandidate | null {
    if (!concert) return null;
    if (capoFret === 0) return concert;
    return {
      ...concert,
      chord: transposeChord(concert.chord, -capoFret),
    };
  }

  private decayStrings(factor: number, capoFret: number): void {
    const idleTemplate = createIdleStrings(capoFret);
    this.smoothedStrings = this.smoothedStrings.map((prev, idx) => {
      const nextLevel = prev.level * factor;
      if (nextLevel < 0.08) {
        return idleTemplate[idx];
      }
      return {
        ...prev,
        openNote: idleTemplate[idx].openNote,
        level: nextLevel,
      };
    });
  }

  private blendStrings(
    rawStrings: StringDetectionInfo[],
    isMonophonic: boolean
  ): void {
    this.smoothedStrings = rawStrings.map((curr, idx) => {
      const prev = this.smoothedStrings[idx];
      if (curr.isRinging) {
        const blendedLevel = prev.isRinging
          ? 0.55 * curr.level + 0.45 * prev.level
          : curr.level;
        return {
          ...curr,
          level: Math.min(1, blendedLevel),
        };
      }

      // Saat mode petik tunggal (monophonic), langsung padamkan senar lain agar akurat 1 senar
      if (isMonophonic) {
        return {
          ...curr,
          isRinging: false,
          level: 0,
          status: "idle",
        };
      }

      const decayed = prev.level * 0.65;
      if (decayed < 0.14) {
        return {
          ...curr,
          isRinging: false,
          level: 0,
          status: "idle",
        };
      }
      return {
        ...prev,
        level: decayed,
      };
    });
  }

  private smoothTuner(reading: PerStringTunerReading): PerStringTunerReading {
    if (!reading.isActive || !reading.detectedNote) {
      this.smoothedTunerCents = null;
      this.smoothedTunerNoteKey = null;
      return reading;
    }

    const key = `${reading.stringIndex}-${reading.detectedNote}-${reading.fret}`;
    if (this.smoothedTunerNoteKey !== key || this.smoothedTunerCents === null) {
      this.smoothedTunerNoteKey = key;
      this.smoothedTunerCents = reading.centsOff;
      return reading;
    }

    const smoothedCents = Math.round(
      0.42 * reading.centsOff + 0.58 * this.smoothedTunerCents
    );
    this.smoothedTunerCents = smoothedCents;
    const inTune = Math.abs(smoothedCents) <= 5;
    return {
      ...reading,
      centsOff: smoothedCents,
      inTune,
      tuningHint: inTune ? "Pas" : smoothedCents < 0 ? "Naikkan" : "Turunkan",
    };
  }

  update(input: StabilizerInput): StabilizerOutput {
    const {
      chroma,
      bassChroma,
      peaks,
      rms,
      noiseGate,
      hasSignal,
      timestampMs,
      lockedStringIndex = null,
      capoFret = 0,
    } = input;
    const isAboveManualGate = hasSignal && rms >= noiseGate;
    const isAboveAmbient =
      this.ambientRmsFloor <= 0 ||
      Boolean(this.lockedCandidate) ||
      rms >= this.ambientRmsFloor * 2.25;
    const isBroadbandClutter = !this.lockedCandidate && peaks.length > 26;
    const isAboveGate = isAboveManualGate && isAboveAmbient && !isBroadbandClutter;
    const idleTuner = detectPerStringTuner([], lockedStringIndex, capoFret);

    if (!isAboveGate) {
      // Pelajari lantai derau ruangan perlahan saat tidak ada petikan gitar
      if (!hasSignal || rms < noiseGate) {
        this.ambientRmsFloor =
          this.ambientRmsFloor === 0
            ? rms
            : 0.94 * this.ambientRmsFloor + 0.06 * rms;
      }

      for (let i = 0; i < 12; i += 1) {
        this.smoothedChroma[i] *= 0.78;
        this.smoothedBass[i] *= 0.78;
        if (this.smoothedChroma[i] < 0.01) this.smoothedChroma[i] = 0;
        if (this.smoothedBass[i] < 0.01) this.smoothedBass[i] = 0;
      }
      this.decayStrings(0.7, capoFret);

      const elapsedChordSilence =
        this.lastChordSignalMs > 0
          ? timestampMs - this.lastChordSignalMs
          : Infinity;
      const elapsedAnySilence =
        this.lastAnySignalMs > 0 ? timestampMs - this.lastAnySignalMs : Infinity;

      // Bersihkan antrean frame kandidat jika diam > 250ms agar noise sesekali tidak menumpuk
      if (elapsedAnySilence > 250) {
        this.recentIds = [];
        this.singleNoteActive = false;
        this.smoothedTunerCents = null;
        this.smoothedTunerNoteKey = null;
      }

      if (this.lockedCandidate && elapsedChordSilence < this.holdMs) {
        return {
          displayChroma: [...this.smoothedChroma],
          lockedMatch: this.lockedCandidate,
          shapeMatch: this.toShapeMatch(this.lockedCandidate, capoFret),
          topCandidates: this.latestCandidates,
          activeStrings: [...this.smoothedStrings],
          tunerReading: idleTuner,
          isSingleNoteMode: false,
          isGated: true,
          isSustaining: true,
        };
      }

      if (elapsedChordSilence >= this.releaseMs) {
        this.lockedCandidate = null;
        this.recentIds = [];
        this.latestCandidates = [];
        this.strumPeakRms = 0;
      }
      this.prevRms = rms;

      return {
        displayChroma: [...this.smoothedChroma],
        lockedMatch: this.lockedCandidate,
        shapeMatch: this.toShapeMatch(this.lockedCandidate, capoFret),
        topCandidates: this.latestCandidates,
        activeStrings: [...this.smoothedStrings],
        tunerReading: idleTuner,
        isSingleNoteMode: this.singleNoteActive && !this.lockedCandidate,
        isGated: true,
        isSustaining: Boolean(this.lockedCandidate),
      };
    }

    const isAttackSpike =
      !this.lockedCandidate &&
      this.prevRms < noiseGate * 1.4 &&
      rms > Math.max(noiseGate * 2.2, this.prevRms * 2.6);

    const isNewStrumOnset = rms > this.prevRms * 1.35 || rms > this.strumPeakRms;
    if (isNewStrumOnset) {
      this.strumPeakRms = Math.max(rms, this.strumPeakRms * 0.85);
    } else {
      this.strumPeakRms = Math.max(rms, this.strumPeakRms * 0.985);
    }
    const isInDecayTail =
      Boolean(this.lockedCandidate) &&
      this.strumPeakRms > 0 &&
      rms < 0.45 * this.strumPeakRms &&
      !isNewStrumOnset;
    this.prevRms = rms;
    this.lastAnySignalMs = timestampMs;

    // Cek apakah sinyal murni petikan 1 senar (deret harmonik tunggal)
    const monoCheck = detectMonophonicFundamental(peaks, 40, 76);
    const isMonophonicPluck = Boolean(monoCheck?.isMonophonic);

    // Lewati frame awal attack pick slap agar tidak mengotori chroma sebelum senar bergetar stabil
    if (!isAttackSpike) {
      for (let i = 0; i < 12; i += 1) {
        this.smoothedChroma[i] =
          this.emaAlpha * (chroma[i] ?? 0) +
          (1 - this.emaAlpha) * this.smoothedChroma[i];
        this.smoothedBass[i] =
          this.emaAlpha * (bassChroma[i] ?? 0) +
          (1 - this.emaAlpha) * this.smoothedBass[i];
      }
    }

    // Hitung aktivitas 6 senar terlebih dahulu agar verifikasi chord punya bukti fisik senar bunyi
    const tentativeShape = this.toShapeMatch(this.lockedCandidate, capoFret)?.chord ?? null;
    const rawStrings = detectActiveStrings(peaks, tentativeShape, capoFret);
    const rawRingingCount = rawStrings.filter((s) => s.isRinging).length;

    if (isMonophonicPluck) {
      this.singleNoteActive = true;
      this.latestCandidates = [];
      this.recentIds = [];
      if (
        this.lockedCandidate &&
        timestampMs - this.lastChordSignalMs > 300
      ) {
        this.lockedCandidate = null;
      }
    } else if (!isAttackSpike) {
      const match = matchChord(
        this.smoothedChroma,
        DEFAULT_MIN_SIMILARITY,
        this.smoothedBass
      );
      this.latestCandidates = match.topCandidates;
      this.singleNoteActive = match.isSingleNoteSignal;

      if (match.isSingleNoteSignal) {
        if (
          this.lockedCandidate &&
          timestampMs - this.lastChordSignalMs > this.holdMs
        ) {
          this.lockedCandidate = null;
          this.recentIds = [];
        }
      } else {
        // Wajib benar-benar terdengar seperti genjrengan chord (>= 3 senar bergetar untuk triad/tetrad)
        // dan skor kuat serta unggul jelas dari kandidat runner-up
        const runnerUp = match.topCandidates[1];
        const margin =
          match.bestMatch && runnerUp
            ? match.bestMatch.score - runnerUp.score
            : 1;
        const chromaPeak = Math.max(...this.smoothedChroma, 1e-6);
        const chromaStrongNotes = this.smoothedChroma.filter(
          (v) => v >= 0.22 * chromaPeak
        ).length;
        const hasEnoughRingingStrings =
          !match.bestMatch ||
          match.bestMatch.chord.quality === "5" ||
          rawRingingCount >= 3 ||
          (rawRingingCount >= 2 && chromaStrongNotes >= 3);
        const isClearFrame =
          Boolean(match.bestMatch) &&
          hasEnoughRingingStrings &&
          (match.bestMatch!.score >= 0.81 ||
            (match.bestMatch!.score >= 0.78 && margin >= 0.04));

        const frameId = isClearFrame ? match.bestMatch!.chord.id : null;
        this.recentIds.push(frameId);
        if (this.recentIds.length > this.windowSize) {
          this.recentIds.shift();
        }

        if (frameId && match.bestMatch) {
          const occurrences = this.recentIds.filter(
            (id) => id === frameId
          ).length;
          if (occurrences >= 2) {
            this.lastChordSignalMs = timestampMs;
          }
          const requiredFrames = this.lockedCandidate
            ? frameId === this.lockedCandidate.chord.id
              ? 1
              : isInDecayTail
                ? this.windowSize
                : this.switchLockFrames
            : this.initialLockFrames;

          if (occurrences >= requiredFrames) {
            this.lockedCandidate = match.bestMatch;
            this.lastChordSignalMs = timestampMs;
          }
        } else if (
          this.lockedCandidate &&
          timestampMs - this.lastChordSignalMs >= this.releaseMs
        ) {
          this.lockedCandidate = null;
        }
      }
    }

    const shapeMatch = this.toShapeMatch(this.lockedCandidate, capoFret);
    const finalStrings =
      shapeMatch?.chord && shapeMatch.chord !== tentativeShape
        ? detectActiveStrings(peaks, shapeMatch.chord, capoFret)
        : rawStrings;
    this.blendStrings(finalStrings, isMonophonicPluck);
    const tunerReading = this.smoothTuner(
      detectPerStringTuner(peaks, lockedStringIndex, capoFret)
    );

    return {
      displayChroma: [...this.smoothedChroma],
      lockedMatch: this.lockedCandidate,
      shapeMatch,
      topCandidates: this.latestCandidates,
      activeStrings: [...this.smoothedStrings],
      tunerReading,
      isSingleNoteMode: this.singleNoteActive && !this.lockedCandidate,
      isGated: false,
      isSustaining: false,
    };
  }
}

/**
 * Membangun status 6 senar simulasi untuk chord aktif.
 */
export function buildSimulatedChordStrings(
  chord: ChordDefinition,
  capoFret: number = 0
): StringDetectionInfo[] {
  const strings = createIdleStrings(capoFret);
  chord.frets.forEach((fret, idx) => {
    if (fret === "x") return;
    const midi = OPEN_STRING_MIDI[idx] + capoFret + fret;
    const freq =
      OPEN_STRING_FREQS_HZ[idx] * Math.pow(2, (capoFret + fret) / 12);
    strings[idx] = {
      ...strings[idx],
      isRinging: true,
      level: idx === 0 || idx === 1 ? 0.96 : 0.86,
      detectedNote: midiToNoteLabel(midi),
      pitchClass: ((midi % 12) + 12) % 12,
      fret,
      frequencyHz: Math.round(freq * 10) / 10,
      centsOff: 0,
      status: "chord-tone",
    };
  });
  return strings;
}

/**
 * Membangun status simulasi saat pengguna memetik 1 senar tunggal.
 */
export function buildSimulatedSingleString(
  stringIndex: number,
  fret: number = 0,
  capoFret: number = 0
): {
  strings: StringDetectionInfo[];
  chroma: number[];
} {
  const strings = createIdleStrings(capoFret);
  const midi = OPEN_STRING_MIDI[stringIndex] + capoFret + fret;
  const pc = ((midi % 12) + 12) % 12;
  const freq =
    OPEN_STRING_FREQS_HZ[stringIndex] * Math.pow(2, (capoFret + fret) / 12);

  strings[stringIndex] = {
    ...strings[stringIndex],
    isRinging: true,
    level: 1,
    detectedNote: midiToNoteLabel(midi),
    pitchClass: pc,
    fret,
    frequencyHz: Math.round(freq * 10) / 10,
    centsOff: 0,
    status: "ringing",
  };

  const chroma = new Array<number>(12).fill(0);
  chroma[pc] = 1.0;

  return { strings, chroma };
}

/**
 * Memainkan pratinjau strumming chord atau petikan 1 senar menggunakan Web Audio API.
 */
export function playSimulatedChordStrum(
  frets: Array<number | "x">,
  previewCtxRef?: { current: AudioContext | null },
  capoFret: number = 0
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

      const freq =
        OPEN_STRING_FREQS_HZ[stringIdx] * Math.pow(2, (capoFret + fret) / 12);
      const startTime = now + strumIndex * 0.024;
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

export function playSingleStringPluck(
  stringIndex: number,
  fret: number = 0,
  previewCtxRef?: { current: AudioContext | null },
  capoFret: number = 0
): void {
  const frets: Array<number | "x"> = ["x", "x", "x", "x", "x", "x"];
  if (stringIndex >= 0 && stringIndex < 6) {
    frets[stringIndex] = fret;
  }
  playSimulatedChordStrum(frets, previewCtxRef, capoFret);
}

/**
 * Pemeriksaan SSR-safe untuk dukungan Web Audio + MediaDevices.
 */
export function isAudioCaptureSupported(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  const hasMediaDevices = Boolean(
    navigator.mediaDevices &&
      typeof navigator.mediaDevices.getUserMedia === "function"
  );
  const hasAudioCtx = Boolean(
    window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext
  );
  return hasMediaDevices && hasAudioCtx;
}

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
