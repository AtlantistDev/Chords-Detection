import {
  CHORD_BY_ID,
  ChordDefinition,
  DISPLAY_ROOT_NAMES,
} from "./chords";
import {
  FFT_SIZE,
  cosineSimilarity,
  extractChromaFromSpectrum,
  matchChord,
} from "./audioEngine";
import { SongChordSegment } from "./lyrics";

export interface Mp3Metadata {
  title: string;
  artist: string;
  album: string;
  embeddedLyrics: string | null;
}

export interface CapoRecommendation {
  capoFret: number; // 0 = tanpa capo
  openChordNames: string[];
  scoreLabel: string;
}

export interface SongAnalysisResult {
  durationSec: number;
  sampleRate: number;
  bpm: number;
  beatIntervalSec: number;
  firstBeatOffsetSec: number;
  beats: number[];
  keyLabel: string;
  shortKey: string;
  tuningLabel: string;
  capoRecommendation: CapoRecommendation;
  segments: SongChordSegment[];
  waveformPeaks: number[];
  chromaProfile: number[];
}

// Krumhansl-Schmuckler tonal hierarchy profiles
const MAJOR_KEY_PROFILE = [
  6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88,
];
const MINOR_KEY_PROFILE = [
  6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17,
];

const OPEN_FRIENDLY_ROOTS = new Set([0, 2, 4, 7, 9]); // C, D, E, G, A

/**
 * Radix-2 Cooley-Tukey in-place complex FFT.
 */
function fftInPlace(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  let j = 0;

  for (let i = 0; i < n; i += 1) {
    if (i < j) {
      const tmpRe = re[i];
      re[i] = re[j];
      re[j] = tmpRe;

      const tmpIm = im[i];
      im[i] = im[j];
      im[j] = tmpIm;
    }
    let m = n >> 1;
    while (m >= 1 && j >= m) {
      j -= m;
      m >>= 1;
    }
    j += m;
  }

  for (let len = 2; len <= n; len <<= 1) {
    const halfLen = len >> 1;
    const angle = (-2 * Math.PI) / len;
    const wStepRe = Math.cos(angle);
    const wStepIm = Math.sin(angle);

    for (let i = 0; i < n; i += len) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < halfLen; k += 1) {
        const evenIdx = i + k;
        const oddIdx = evenIdx + halfLen;

        const oddRe = re[oddIdx] * wRe - im[oddIdx] * wIm;
        const oddIm = re[oddIdx] * wIm + im[oddIdx] * wRe;

        re[oddIdx] = re[evenIdx] - oddRe;
        im[oddIdx] = im[evenIdx] - oddIm;
        re[evenIdx] += oddRe;
        im[evenIdx] += oddIm;

        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
      }
    }
  }
}

function buildHannWindow(size: number): Float32Array {
  const win = new Float32Array(size);
  for (let i = 0; i < size; i += 1) {
    win[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
  }
  return win;
}

/**
 * Mengurai nama file audio menjadi judul dan artis fallback.
 */
export function parseTitleArtistFromFilename(filename: string): {
  title: string;
  artist: string;
} {
  const base = filename
    .replace(/\.[^/.]+$/, "")
    .replace(/^(?:y2mate\.com|snapsave\.app|spotidown\.com|ssstik\.io)\s*[-–_]?\s*/i, "")
    .replace(/^\d{1,2}\s*[.\-_)]\s*/, "")
    .replace(/\[.*?\]|\(.*?\)/g, " ")
    .replace(/\b(?:official\s*(?:music\s*)?video|official\s*audio|lyric\s*video|lyrics|lirik|hd|hq|mp3|320kbps|128kbps)\b/gi, " ")
    .replace(/_/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const parts = base.split(/\s+[-–]\s+/);
  if (parts.length >= 2) {
    return {
      artist: parts[0].trim(),
      title: parts.slice(1).join(" - ").trim(),
    };
  }

  return {
    artist: "",
    title: base || "Lagu Tanpa Judul",
  };
}

function decodeId3Text(bytes: Uint8Array, encodingByte: number): string {
  try {
    if (encodingByte === 1 || encodingByte === 2) {
      const decoder = new TextDecoder(
        encodingByte === 1 ? "utf-16" : "utf-16be"
      );
      return decoder.decode(bytes).replace(/\0/g, "").trim();
    }
    if (encodingByte === 3) {
      return new TextDecoder("utf-8").decode(bytes).replace(/\0/g, "").trim();
    }
    return new TextDecoder("latin1").decode(bytes).replace(/\0/g, "").trim();
  } catch {
    return "";
  }
}

/**
 * Membaca tag ID3v2 (TIT2, TPE1, TALB, dan USLT lirik bawaan) dari buffer MP3.
 */
export function parseMp3Id3Metadata(
  buffer: ArrayBuffer,
  filename: string
): Mp3Metadata {
  const fallback = parseTitleArtistFromFilename(filename);
  const result: Mp3Metadata = {
    title: fallback.title,
    artist: fallback.artist,
    album: "",
    embeddedLyrics: null,
  };

  if (buffer.byteLength < 10) return result;
  const view = new Uint8Array(buffer);

  // Cek header "ID3"
  if (view[0] !== 0x49 || view[1] !== 0x44 || view[2] !== 0x33) {
    return result;
  }

  const version = view[3];
  if (version < 3 || version > 4) return result;

  // Synchsafe 28-bit size
  const tagSize =
    ((view[6] & 0x7f) << 21) |
    ((view[7] & 0x7f) << 14) |
    ((view[8] & 0x7f) << 7) |
    (view[9] & 0x7f);

  const tagEnd = Math.min(view.length, 10 + tagSize);
  let offset = 10;

  while (offset + 10 <= tagEnd) {
    const frameId = String.fromCharCode(
      view[offset],
      view[offset + 1],
      view[offset + 2],
      view[offset + 3]
    );
    if (!/^[A-Z0-9]{4}$/.test(frameId)) break;

    const frameSize =
      version === 4
        ? ((view[offset + 4] & 0x7f) << 21) |
          ((view[offset + 5] & 0x7f) << 14) |
          ((view[offset + 6] & 0x7f) << 7) |
          (view[offset + 7] & 0x7f)
        : (view[offset + 4] << 24) |
          (view[offset + 5] << 16) |
          (view[offset + 6] << 8) |
          view[offset + 7];

    if (frameSize <= 0 || offset + 10 + frameSize > tagEnd) break;

    const payload = view.subarray(offset + 10, offset + 10 + frameSize);
    if (payload.length > 1) {
      const encoding = payload[0];
      if (frameId === "TIT2") {
        const txt = decodeId3Text(payload.subarray(1), encoding);
        if (txt) result.title = txt;
      } else if (frameId === "TPE1") {
        const txt = decodeId3Text(payload.subarray(1), encoding);
        if (txt) result.artist = txt;
      } else if (frameId === "TALB") {
        const txt = decodeId3Text(payload.subarray(1), encoding);
        if (txt) result.album = txt;
      } else if (frameId === "USLT" && payload.length > 5) {
        // Lewati 3 byte kode bahasa + content descriptor null-terminated
        let descEnd = 4;
        const isUtf16 = encoding === 1 || encoding === 2;
        if (isUtf16) {
          while (descEnd + 1 < payload.length) {
            if (payload[descEnd] === 0 && payload[descEnd + 1] === 0) {
              descEnd += 2;
              break;
            }
            descEnd += 2;
          }
        } else {
          while (descEnd < payload.length) {
            if (payload[descEnd] === 0) {
              descEnd += 1;
              break;
            }
            descEnd += 1;
          }
        }
        const lyricsTxt = decodeId3Text(payload.subarray(descEnd), encoding);
        if (lyricsTxt.length > 12) {
          result.embeddedLyrics = lyricsTxt;
        }
      }
    }

    offset += 10 + frameSize;
  }

  return result;
}

/**
 * Mengestimasi tempo (BPM) dan grid ketukan (beat grid) dari sinyal mono audio
 * menggunakan onset flux envelope + autocorrelation berprior musikal (60–180 BPM).
 */
export function detectBpmAndBeatGrid(
  mono: Float32Array,
  sampleRate: number
): {
  bpm: number;
  beatIntervalSec: number;
  firstBeatOffsetSec: number;
  beats: number[];
} {
  const durationSec = mono.length / sampleRate;
  const hopSamples = Math.max(256, Math.round(sampleRate / 86)); // ~11.6 ms per frame
  const frameSize = hopSamples * 2;
  const frameCount = Math.floor((mono.length - frameSize) / hopSamples);

  if (frameCount < 40) {
    const fallbackBpm = 120;
    const interval = 60 / fallbackBpm;
    const beats: number[] = [];
    for (let t = 0; t < durationSec; t += interval) beats.push(t);
    return {
      bpm: fallbackBpm,
      beatIntervalSec: interval,
      firstBeatOffsetSec: 0,
      beats,
    };
  }

  // Hitung energi RMS per frame dan turunan positifnya (onset strength)
  const energy = new Float32Array(frameCount);
  for (let f = 0; f < frameCount; f += 1) {
    const start = f * hopSamples;
    let sumSq = 0;
    for (let i = 0; i < frameSize; i += 1) {
      const s = mono[start + i];
      sumSq += s * s;
    }
    energy[f] = Math.sqrt(sumSq / frameSize);
  }

  const onset = new Float32Array(frameCount);
  const localWin = 12;
  for (let f = 1; f < frameCount; f += 1) {
    let localSum = 0;
    const lo = Math.max(0, f - localWin);
    for (let k = lo; k < f; k += 1) localSum += energy[k];
    const localAvg = localSum / Math.max(1, f - lo);
    const diff = energy[f] - energy[f - 1];
    onset[f] = diff > 0 && energy[f] > localAvg * 1.04 ? diff : 0;
  }

  const framesPerSec = sampleRate / hopSamples;
  const minBpm = 62;
  const maxBpm = 180;

  let bestBpm = 120;
  let bestScore = -1;

  for (let bpm = minBpm; bpm <= maxBpm; bpm += 1) {
    const lag = Math.round((60 / bpm) * framesPerSec);
    if (lag <= 0 || lag >= frameCount - 1) continue;

    let corr = 0;
    const limit = frameCount - lag;
    for (let i = 0; i < limit; i += 1) {
      corr += onset[i] * onset[i + lag];
    }

    // Beri sedikit penguatan harmonik 2x lag (bar consistency) + prior musikal sekitar 114 BPM
    const doubleLag = lag * 2;
    if (doubleLag < frameCount) {
      let corr2 = 0;
      const limit2 = frameCount - doubleLag;
      for (let i = 0; i < limit2; i += 1) {
        corr2 += onset[i] * onset[i + doubleLag];
      }
      corr += 0.45 * corr2;
    }

    const prior = Math.exp(-0.5 * ((bpm - 114) / 42) ** 2);
    const weightedScore = (corr / Math.max(1, limit)) * (0.7 + 0.3 * prior);

    if (weightedScore > bestScore) {
      bestScore = weightedScore;
      bestBpm = bpm;
    }
  }

  const beatIntervalSec = 60 / bestBpm;
  const beatFrames = Math.max(1, Math.round(beatIntervalSec * framesPerSec));

  // Cari fase ketukan pertama yang paling berimpit dengan puncak onset
  let bestPhaseFrame = 0;
  let bestPhaseEnergy = -1;
  for (let phase = 0; phase < beatFrames; phase += 1) {
    let sum = 0;
    for (let f = phase; f < frameCount; f += beatFrames) {
      sum += onset[f];
    }
    if (sum > bestPhaseEnergy) {
      bestPhaseEnergy = sum;
      bestPhaseFrame = phase;
    }
  }

  const firstBeatOffsetSec = bestPhaseFrame / framesPerSec;
  const beats: number[] = [];
  for (let t = firstBeatOffsetSec; t < durationSec; t += beatIntervalSec) {
    beats.push(t);
  }

  return {
    bpm: bestBpm,
    beatIntervalSec,
    firstBeatOffsetSec,
    beats,
  };
}

/**
 * Mengestimasi nada dasar (Key) lagu dari profil chroma global menggunakan profil Krumhansl-Schmuckler.
 */
export function detectSongKey(chromaProfile: number[]): {
  keyLabel: string;
  root: number;
  mode: "Major" | "Minor";
} {
  let bestRoot = 0;
  let bestMode: "Major" | "Minor" = "Major";
  let bestCorr = -Infinity;

  for (let root = 0; root < 12; root += 1) {
    const rotatedMajor = new Array<number>(12);
    const rotatedMinor = new Array<number>(12);
    for (let i = 0; i < 12; i += 1) {
      rotatedMajor[(root + i) % 12] = MAJOR_KEY_PROFILE[i];
      rotatedMinor[(root + i) % 12] = MINOR_KEY_PROFILE[i];
    }

    const majCorr = cosineSimilarity(chromaProfile, rotatedMajor);
    if (majCorr > bestCorr) {
      bestCorr = majCorr;
      bestRoot = root;
      bestMode = "Major";
    }

    const minCorr = cosineSimilarity(chromaProfile, rotatedMinor);
    if (minCorr > bestCorr) {
      bestCorr = minCorr;
      bestRoot = root;
      bestMode = "Minor";
    }
  }

  return {
    keyLabel: `${DISPLAY_ROOT_NAMES[bestRoot]} ${bestMode}`,
    root: bestRoot,
    mode: bestMode,
  };
}

/**
 * Merekomendasikan posisi Capo (Fret 0..7) agar progresi chord lagu mudah dimainkan dengan open chords.
 */
export function recommendCapo(segments: SongChordSegment[]): CapoRecommendation {
  if (segments.length === 0) {
    return {
      capoFret: 0,
      openChordNames: [],
      scoreLabel: "Tanpa Capo",
    };
  }

  const evaluateCapo = (capo: number) => {
    let score = 0;
    const names = new Set<string>();

    for (const seg of segments) {
      const shiftedRoot = (seg.chord.root - capo + 12) % 12;
      const suffix = seg.chord.name.slice(seg.chord.rootName.length);
      const shiftedName = `${DISPLAY_ROOT_NAMES[shiftedRoot]}${suffix}`;
      const shiftedChord = CHORD_BY_ID[shiftedName];
      const dur = Math.max(0.5, seg.endTime - seg.startTime);

      if (shiftedChord?.isOpenPosition) {
        score += dur * 1.4;
      } else if (OPEN_FRIENDLY_ROOTS.has(shiftedRoot)) {
        score += dur * 0.9;
      }
      names.add(shiftedName);
    }

    return { score, names: [...names].slice(0, 8) };
  };

  const base = evaluateCapo(0);
  let bestCapo = 0;
  let bestResult = base;

  for (let capo = 1; capo <= 7; capo += 1) {
    const candidate = evaluateCapo(capo);
    // Hanya sarankan capo jika jauh lebih mudah daripada tanpa capo (+20% skor open chord)
    if (candidate.score > bestResult.score && candidate.score > base.score * 1.2) {
      bestCapo = capo;
      bestResult = candidate;
    }
  }

  return {
    capoFret: bestCapo,
    openChordNames: bestResult.names,
    scoreLabel: bestCapo === 0 ? "Tanpa Capo" : `Capo Fret ${bestCapo}`,
  };
}

function mixAudioBufferToMono(audioBuffer: AudioBuffer): Float32Array {
  const length = audioBuffer.length;
  const numChannels = audioBuffer.numberOfChannels;
  if (numChannels === 1) {
    return new Float32Array(audioBuffer.getChannelData(0));
  }

  const mono = new Float32Array(length);
  for (let ch = 0; ch < numChannels; ch += 1) {
    const data = audioBuffer.getChannelData(ch);
    for (let i = 0; i < length; i += 1) {
      mono[i] += data[i] / numChannels;
    }
  }
  return mono;
}

function buildWaveformPeaks(mono: Float32Array, bins: number = 140): number[] {
  const peaks = new Array<number>(bins).fill(0);
  const blockSize = Math.max(1, Math.floor(mono.length / bins));
  let maxPeak = 0;

  for (let b = 0; b < bins; b += 1) {
    const start = b * blockSize;
    const end = Math.min(mono.length, start + blockSize);
    let peak = 0;
    for (let i = start; i < end; i += 4) {
      const abs = Math.abs(mono[i]);
      if (abs > peak) peak = abs;
    }
    peaks[b] = peak;
    if (peak > maxPeak) maxPeak = peak;
  }

  if (maxPeak <= 0) return peaks;
  return peaks.map((p) => Math.max(0.06, p / maxPeak));
}

function computeDensePolyphonicChroma(
  re: Float32Array,
  im: Float32Array,
  sampleRate: number,
  fftSize: number
): { chroma: number[]; bassChroma: number[]; hasSignal: boolean } {
  const chroma = new Array<number>(12).fill(0);
  const bassChroma = new Array<number>(12).fill(0);
  const binHz = sampleRate / fftSize;
  const minBin = Math.max(2, Math.floor(75 / binHz));
  const maxBin = Math.min(fftSize / 2 - 1, Math.ceil(1250 / binHz));

  let totalEnergy = 0;
  for (let b = minBin; b <= maxBin; b += 1) {
    const power = (re[b] * re[b] + im[b] * im[b]) / (fftSize * fftSize);
    if (power <= 1e-10) continue;
    const freq = b * binHz;
    const midiFloat = 69 + 12 * Math.log2(freq / 440);
    const midi = Math.round(midiFloat);
    const dist = Math.abs(midiFloat - midi);
    if (dist > 0.42) continue;

    const pc = ((midi % 12) + 12) % 12;
    const weight = Math.sqrt(power) * (1 - dist);
    chroma[pc] += weight;
    totalEnergy += weight;
    if (freq <= 240) {
      bassChroma[pc] += weight;
    }
  }

  if (totalEnergy <= 1e-5) {
    return { chroma, bassChroma, hasSignal: false };
  }
  const maxC = Math.max(...chroma, 1e-9);
  const maxB = Math.max(...bassChroma, 1e-9);
  return {
    chroma: chroma.map((v) => v / maxC),
    bassChroma: bassChroma.map((v) => v / maxB),
    hasSignal: true,
  };
}

/**
 * Menganalisis keseluruhan AudioBuffer (MP3/WAV/OGG) untuk menghasilkan tempo BPM,
 * beat grid, nada dasar, saran Capo, waveform, dan timeline chord per bar secara sinkron.
 */
export async function analyzeAudioBuffer(
  audioBuffer: AudioBuffer,
  onProgress?: (percent: number) => void
): Promise<SongAnalysisResult> {
  const sampleRate = audioBuffer.sampleRate;
  const durationSec = audioBuffer.duration;
  const mono = mixAudioBufferToMono(audioBuffer);
  const waveformPeaks = buildWaveformPeaks(mono, 140);

  onProgress?.(8);
  const tempo = detectBpmAndBeatGrid(mono, sampleRate);
  onProgress?.(18);

  const hann = buildHannWindow(FFT_SIZE);
  const re = new Float32Array(FFT_SIZE);
  const im = new Float32Array(FFT_SIZE);
  const dbSpectrum = new Float32Array(FFT_SIZE / 2);

  // Gunakan jendela analisis per ketukan (atau ~0.4s minimum) agar progresi rapi sesuai tempo
  const windowSec = Math.max(0.38, tempo.beatIntervalSec);
  const subStepSec = windowSec / 2;
  const totalSteps = Math.max(1, Math.floor(durationSec / subStepSec));

  const frameChromas: Array<{
    timeSec: number;
    chroma: number[];
    bassChroma: number[];
  }> = [];
  const globalChroma = new Array<number>(12).fill(0);

  const normScale = 2 / FFT_SIZE;

  for (let step = 0; step < totalSteps; step += 1) {
    const centerSec = step * subStepSec + subStepSec * 0.5;
    const startSample = Math.max(
      0,
      Math.min(
        mono.length - FFT_SIZE,
        Math.round(centerSec * sampleRate - FFT_SIZE / 2)
      )
    );

    if (mono.length < FFT_SIZE) break;

    for (let i = 0; i < FFT_SIZE; i += 1) {
      re[i] = mono[startSample + i] * hann[i];
      im[i] = 0;
    }

    fftInPlace(re, im);

    for (let b = 0; b < FFT_SIZE / 2; b += 1) {
      const mag = Math.sqrt(re[b] * re[b] + im[b] * im[b]) * normScale;
      dbSpectrum[b] = 20 * Math.log10(Math.max(1e-7, mag));
    }

    const extracted = extractChromaFromSpectrum(
      dbSpectrum,
      sampleRate,
      FFT_SIZE,
      -88,
      null,
      { minProminenceDb: 4.5, minSnrDb: 4.0 }
    );

    const activeFrame = extracted.hasSignal
      ? extracted
      : computeDensePolyphonicChroma(re, im, sampleRate, FFT_SIZE);

    if (activeFrame.hasSignal) {
      frameChromas.push({
        timeSec: centerSec,
        chroma: activeFrame.chroma,
        bassChroma: activeFrame.bassChroma,
      });
      for (let c = 0; c < 12; c += 1) {
        globalChroma[c] += activeFrame.chroma[c];
      }
    } else {
      frameChromas.push({
        timeSec: centerSec,
        chroma: new Array<number>(12).fill(0),
        bassChroma: new Array<number>(12).fill(0),
      });
    }

    // Yield ke event loop tiap 60 frame supaya UI tetap responsif saat decode lagu panjang
    if (step % 60 === 0) {
      onProgress?.(18 + Math.round((step / totalSteps) * 74));
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  // Agregasi beat-synchronous per ketukan (2 sub-frame per beat) + smoothing 3-frame
  const rawSegments: Array<{
    chord: ChordDefinition;
    startTime: number;
    endTime: number;
    confidence: number;
    beatNumber: number;
  }> = [];

  for (let i = 0; i < frameChromas.length; i += 2) {
    const avgChroma = new Array<number>(12).fill(0);
    const avgBass = new Array<number>(12).fill(0);
    const lo = Math.max(0, i - 1);
    const hi = Math.min(frameChromas.length - 1, i + 2);

    for (let k = lo; k <= hi; k += 1) {
      const weight = k === i || k === i + 1 ? 1.0 : 0.45;
      for (let c = 0; c < 12; c += 1) {
        avgChroma[c] += frameChromas[k].chroma[c] * weight;
        avgBass[c] += frameChromas[k].bassChroma[c] * weight;
      }
    }

    const maxC = Math.max(...avgChroma);
    if (maxC <= 0) continue;
    const normChroma = avgChroma.map((v) => v / maxC);
    const maxB = Math.max(...avgBass);
    const normBass = maxB > 0 ? avgBass.map((v) => v / maxB) : avgBass;

    const match = matchChord(normChroma, 0.5, normBass);
    const best = match.bestMatch ?? match.topCandidates[0] ?? null;
    if (!best || best.score < 0.45) continue;

    const startTime = i * subStepSec;
    const endTime = Math.min(durationSec, (i + 2) * subStepSec);
    const beatIndex = Math.max(
      1,
      Math.round((startTime - tempo.firstBeatOffsetSec) / tempo.beatIntervalSec) + 1
    );

    rawSegments.push({
      chord: best.chord,
      startTime,
      endTime,
      confidence: best.confidence,
      beatNumber: beatIndex,
    });
  }

  // Gabungkan segmen berurutan dengan chord identik dan rapikan glitch 1-ketukan terisolasi
  const smoothedRaw = rawSegments.map((seg, idx) => {
    const prev = rawSegments[idx - 1];
    const next = rawSegments[idx + 1];
    if (
      prev &&
      next &&
      prev.chord.id === next.chord.id &&
      seg.chord.id !== prev.chord.id
    ) {
      return { ...seg, chord: prev.chord };
    }
    return seg;
  });

  const mergedSegments: SongChordSegment[] = [];
  for (const seg of smoothedRaw) {
    const last = mergedSegments[mergedSegments.length - 1];
    if (
      last &&
      last.chord.id === seg.chord.id &&
      seg.startTime - last.endTime <= windowSec * 1.1
    ) {
      last.endTime = seg.endTime;
      last.confidence = Math.round((last.confidence + seg.confidence) / 2);
    } else {
      mergedSegments.push({
        id: `seg-${mergedSegments.length}-${seg.startTime.toFixed(2)}`,
        chord: seg.chord,
        startTime: seg.startTime,
        endTime: seg.endTime,
        confidence: seg.confidence,
        beatNumber: seg.beatNumber,
        barNumber: Math.floor((seg.beatNumber - 1) / 4) + 1,
      });
    }
  }

  const maxGlobal = Math.max(...globalChroma, 1e-6);
  const chromaProfile = globalChroma.map((v) => v / maxGlobal);
  const keyInfo = detectSongKey(chromaProfile);
  const shortKey =
    keyInfo.mode === "Minor"
      ? `${DISPLAY_ROOT_NAMES[keyInfo.root]}m`
      : DISPLAY_ROOT_NAMES[keyInfo.root];
  const capoRecommendation = recommendCapo(mergedSegments);

  onProgress?.(100);

  return {
    durationSec,
    sampleRate,
    bpm: tempo.bpm,
    beatIntervalSec: tempo.beatIntervalSec,
    firstBeatOffsetSec: tempo.firstBeatOffsetSec,
    beats: tempo.beats,
    keyLabel: keyInfo.keyLabel,
    shortKey,
    tuningLabel: "E A D G B E",
    capoRecommendation,
    segments: mergedSegments,
    waveformPeaks,
    chromaProfile,
  };
}

/**
 * Membuat file audio demo akustik WAV (Key E: A - E - F#m - D - C#m - E - A) beserta lirik LRC
 * untuk menguji ekstraksi chord, tempo, Key, Capo, dan sheet interaktif dalam 1 klik.
 */
export function buildDemoSongAssets(): {
  wavBlob: Blob;
  fileName: string;
  title: string;
  artist: string;
  lrcLyrics: string;
} {
  const sampleRate = 22050;
  const openMidis = [40, 45, 50, 55, 59, 64];
  const progression: Array<{ chordId: string; beats: number }> = [
    { chordId: "A", beats: 2 },
    { chordId: "E", beats: 2 },
    { chordId: "F#m", beats: 2 },
    { chordId: "D", beats: 2 },
    { chordId: "C#m", beats: 2 },
    { chordId: "E", beats: 2 },
    { chordId: "D", beats: 2 },
    { chordId: "A", beats: 2 },
    { chordId: "A", beats: 2 },
    { chordId: "E", beats: 2 },
    { chordId: "F#m", beats: 2 },
    { chordId: "D", beats: 2 },
    { chordId: "E", beats: 2 },
    { chordId: "A", beats: 2 },
    { chordId: "D", beats: 2 },
    { chordId: "C#m", beats: 2 },
    { chordId: "G", beats: 2 },
    { chordId: "E", beats: 2 },
    { chordId: "D", beats: 2 },
    { chordId: "E", beats: 2 },
    { chordId: "A", beats: 4 },
  ];

  const bpm = 104;
  const beatSec = 60 / bpm;
  const totalBeats = progression.reduce((acc, item) => acc + item.beats, 0);
  const durationSec = totalBeats * beatSec;
  const totalSamples = Math.floor(durationSec * sampleRate);
  const samples = new Float32Array(totalSamples);

  let cursorBeat = 0;
  for (const step of progression) {
    const chord = CHORD_BY_ID[step.chordId] ?? CHORD_BY_ID["A"];
    const startSec = cursorBeat * beatSec;
    const segDurSec = step.beats * beatSec;
    const startSample = Math.floor(startSec * sampleRate);
    const segSamples = Math.min(
      totalSamples - startSample,
      Math.floor(segDurSec * sampleRate)
    );

    chord.frets.forEach((fret, stringIdx) => {
      if (fret === "x") return;
      const midi = openMidis[stringIdx] + fret;
      const f0 = 440 * Math.pow(2, (midi - 69) / 12);
      const strumDelay = Math.floor(stringIdx * 0.012 * sampleRate);

      for (let i = strumDelay; i < segSamples; i += 1) {
        const t = (i - strumDelay) / sampleRate;
        const env = Math.min(1, t / 0.008) * Math.exp(-t * 2.1);
        const wave =
          Math.sin(2 * Math.PI * f0 * t) +
          0.45 * Math.sin(2 * Math.PI * f0 * 2 * t) +
          0.2 * Math.sin(2 * Math.PI * f0 * 3 * t);
        samples[startSample + i] += 0.085 * env * wave;
      }
    });

    cursorBeat += step.beats;
  }

  // Encode ke PCM 16-bit mono WAV
  const buffer = new ArrayBuffer(44 + totalSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + totalSamples * 2, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, totalSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < totalSamples; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, Math.round(clamped * 32767), true);
    offset += 2;
  }

  const lrcLyrics = `[00:00.00] [Intro]
[00:04.60] [Verse]
[00:04.62] Di ujung jalan ini menanti senja
[00:09.23] Alunan suara hati mengulas jejak
[00:13.85] [Chorus]
[00:13.86] Kembalikan hangatnya kisah kita di sini
[00:18.46] Agar semua nada terasa abadi selamanya`;

  return {
    wavBlob: new Blob([buffer], { type: "audio/wav" }),
    fileName: "QChords Demo - Lagu Akustik (Key E).wav",
    title: "Lagu Akustik Demo (Key E)",
    artist: "QChords Studio",
    lrcLyrics,
  };
}

