import { ChordDefinition } from "./chords";

export interface SongChordSegment {
  id: string;
  chord: ChordDefinition;
  startTime: number;
  endTime: number;
  confidence: number;
  barNumber: number;
  beatNumber: number;
}

export interface LyricLine {
  id: string;
  index: number;
  startTime: number;
  endTime: number;
  text: string;
  isSynced: boolean;
}

export interface PositionedChordMarker {
  segmentId: string;
  chord: ChordDefinition;
  timeSec: number;
  endTime: number;
  ratio: number; // 0..1 posisi relatif di sepanjang baris lirik
}

export interface AlignedLyricLine extends LyricLine {
  chords: PositionedChordMarker[];
}

const LRC_TIMESTAMP_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;

/**
 * Mengurai format lirik sinkron .lrc ([mm:ss.xx]) menjadi daftar baris terurut waktu.
 */
export function parseLrc(
  lrcContent: string,
  totalDurationSec: number = 240
): LyricLine[] {
  const rawLines = lrcContent.split(/\r?\n/);
  const parsed: Array<{ startTime: number; text: string }> = [];

  for (const raw of rawLines) {
    const timestamps: number[] = [];
    LRC_TIMESTAMP_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null = LRC_TIMESTAMP_REGEX.exec(raw);

    while (match !== null) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const fracStr = match[3] ?? "0";
      const frac =
        fracStr.length === 3
          ? Number(fracStr) / 1000
          : fracStr.length === 2
            ? Number(fracStr) / 100
            : Number(fracStr) / 10;

      if (Number.isFinite(minutes) && Number.isFinite(seconds)) {
        timestamps.push(minutes * 60 + seconds + frac);
      }
      match = LRC_TIMESTAMP_REGEX.exec(raw);
    }

    if (timestamps.length === 0) continue;

    const cleanText = raw.replace(LRC_TIMESTAMP_REGEX, "").trim();
    if (!cleanText) continue;

    for (const timeSec of timestamps) {
      parsed.push({ startTime: timeSec, text: cleanText });
    }
  }

  parsed.sort((a, b) => a.startTime - b.startTime);

  return parsed.map((item, index) => {
    const next = parsed[index + 1];
    const endTime = next
      ? Math.max(item.startTime + 0.4, next.startTime)
      : Math.max(item.startTime + 4, totalDurationSec);

    return {
      id: `lrc-${index}-${item.startTime.toFixed(2)}`,
      index,
      startTime: item.startTime,
      endTime,
      text: item.text,
      isSynced: true,
    };
  });
}

/**
 * Membagi lirik teks biasa secara proporsional sepanjang durasi lagu jika timestamp .lrc belum tersedia.
 */
export function parsePlainLyrics(
  plainText: string,
  totalDurationSec: number,
  introLeadSec: number = 6
): LyricLine[] {
  const cleanLines = plainText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !/^\[.*\]$/.test(line));

  if (cleanLines.length === 0) return [];

  const safeDuration = Math.max(20, totalDurationSec);
  const startOffset = Math.min(introLeadSec, safeDuration * 0.12);
  const endLimit = Math.max(startOffset + 10, safeDuration * 0.94);
  const span = endLimit - startOffset;
  const step = span / cleanLines.length;

  return cleanLines.map((text, index) => {
    const startTime = startOffset + index * step;
    const endTime = startTime + step;
    return {
      id: `plain-${index}`,
      index,
      startTime,
      endTime,
      text,
      isSynced: false,
    };
  });
}

/**
 * Memetakan segmen chord hasil analisis MP3 ke atas setiap baris lirik berdasarkan rentang waktu.
 */
export function alignChordsWithLyrics(
  lines: LyricLine[],
  segments: SongChordSegment[]
): AlignedLyricLine[] {
  if (lines.length === 0) return [];

  return lines.map((line) => {
    const lineSpan = Math.max(0.5, line.endTime - line.startTime);
    const overlapping = segments.filter(
      (seg) => seg.endTime > line.startTime + 0.15 && seg.startTime < line.endTime - 0.1
    );

    const markers: PositionedChordMarker[] = [];
    for (const seg of overlapping) {
      const clampedStart = Math.max(line.startTime, seg.startTime);
      const ratio = Math.max(
        0,
        Math.min(0.92, (clampedStart - line.startTime) / lineSpan)
      );

      // Hindari penumpukan dua marker identik berdekatan di baris yang sama
      const prev = markers[markers.length - 1];
      if (prev && prev.chord.id === seg.chord.id && ratio - prev.ratio < 0.15) {
        continue;
      }

      markers.push({
        segmentId: seg.id,
        chord: seg.chord,
        timeSec: clampedStart,
        endTime: seg.endTime,
        ratio,
      });
    }

    return {
      ...line,
      chords: markers,
    };
  });
}

export function formatTimeMMSS(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Mengekspor hasil analisis lagu menjadi teks Chord Sheet rapi siap salin.
 */
export function formatChordSheetExport(params: {
  title: string;
  artist?: string;
  bpm: number;
  keyLabel: string;
  capo: number;
  alignedLyrics: AlignedLyricLine[];
  segments: SongChordSegment[];
}): string {
  const headerLines = [
    `Judul : ${params.title}`,
    params.artist ? `Artis : ${params.artist}` : null,
    `Tempo : ${params.bpm} BPM | Nada Dasar: ${params.keyLabel} | Saran Capo: ${
      params.capo === 0 ? "Tanpa Capo" : `Fret ${params.capo}`
    }`,
    "=".repeat(48),
    "",
  ].filter((v): v is string => v !== null);

  if (params.alignedLyrics.length > 0) {
    const body = params.alignedLyrics.map((line) => {
      if (line.chords.length === 0) {
        return `[${formatTimeMMSS(line.startTime)}] ${line.text}`;
      }
      const chordStrip = line.chords
        .map((c) => `[${c.chord.name}]`)
        .join("  ");
      return `          ${chordStrip}\n[${formatTimeMMSS(line.startTime)}] ${line.text}`;
    });
    return [...headerLines, ...body].join("\n");
  }

  const bars = params.segments.map(
    (s) => `[${formatTimeMMSS(s.startTime)}] ${s.chord.name}`
  );
  return [...headerLines, "Progresi Chord Terdeteksi:", bars.join("  |  ")].join(
    "\n"
  );
}

