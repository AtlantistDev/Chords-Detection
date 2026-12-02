import { CHORD_BY_ID, ChordDefinition, transposeChord } from "./chords";

export interface SongChordSegment {
  id: string;
  chord: ChordDefinition;
  startTime: number;
  endTime: number;
  confidence: number;
  barNumber: number;
  beatNumber: number;
}

export interface ManualChordPlacement {
  label: string;
  colIndex: number;
  chord: ChordDefinition;
}

export interface LyricLine {
  id: string;
  index: number;
  startTime: number;
  endTime: number;
  text: string;
  isSynced: boolean;
  section?: string;
  manualChords?: ManualChordPlacement[];
}

export interface PositionedChordMarker {
  segmentId: string;
  label: string;
  chord: ChordDefinition;
  timeSec: number;
  endTime: number;
  ratio: number; // 0..1 posisi relatif di sepanjang baris lirik
}

export interface AlignedLyricLine extends LyricLine {
  chords: PositionedChordMarker[];
}

export interface ChordSheetSection {
  title: string;
  kind: "lyric" | "instrumental";
  startTime: number;
  lines: AlignedLyricLine[];
  instrumentalChords: Array<{
    segmentId: string;
    label: string;
    chord: ChordDefinition;
    startTime: number;
    endTime: number;
  }>;
}

const LRC_TIMESTAMP_REGEX = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const SECTION_HEADER_REGEX =
  /^\[(Intro|Verse(?:\s*\d+)?|Pre-Chorus|Chorus(?:\s*\d+)?|Reff(?:\s*\d+)?|Bridge|Interlude|Solo|Outro|Coda)\]$/i;

const ENHARMONIC_TO_DISPLAY: Record<string, string> = {
  Db: "C#",
  "D#": "Eb",
  Gb: "F#",
  "G#": "Ab",
  "A#": "Bb",
};

/**
 * Mengubah simbol chord bebas (termasuk enharmonik flat/sharp atau slash chord E/G#) menjadi ChordDefinition.
 */
export function resolveChordToken(token: string): ChordDefinition | null {
  const cleaned = token.trim().replace(/^\[|\]$/g, "");
  if (!cleaned) return null;

  const baseToken = cleaned.split("/")[0].trim();
  if (CHORD_BY_ID[baseToken]) return CHORD_BY_ID[baseToken];

  const normalized = baseToken.replace(
    /^(Db|D#|Gb|G#|A#)/,
    (m) => ENHARMONIC_TO_DISPLAY[m] ?? m
  );
  if (CHORD_BY_ID[normalized]) return CHORD_BY_ID[normalized];

  // Fallback kualitas alternatif umum (mis. Cm7, Fmaj7, Asus4)
  const lowerMatch = Object.keys(CHORD_BY_ID).find(
    (key) => key.toLowerCase() === normalized.toLowerCase()
  );
  return lowerMatch ? CHORD_BY_ID[lowerMatch] : null;
}

function isPureChordLine(rawLine: string): boolean {
  const trimmed = rawLine.trim();
  if (!trimmed) return false;
  const tokens = trimmed.split(/\s+/);
  let validChordCount = 0;
  for (const tok of tokens) {
    if (/^(?:\d+x|x\d+|\||\/)$/i.test(tok)) continue;
    if (!resolveChordToken(tok)) {
      return false;
    }
    validChordCount += 1;
  }
  return validChordCount > 0;
}

function extractManualChordPlacements(chordLine: string): ManualChordPlacement[] {
  const placements: ManualChordPlacement[] = [];
  const tokenRegex = /\S+/g;
  let match: RegExpExecArray | null = tokenRegex.exec(chordLine);
  while (match !== null) {
    const label = match[0];
    const chord = resolveChordToken(label);
    if (chord) {
      placements.push({
        label,
        colIndex: match.index,
        chord,
      });
    }
    match = tokenRegex.exec(chordLine);
  }
  return placements;
}

/**
 * Mengurai format lirik sinkron .lrc ([mm:ss.xx]) menjadi daftar baris terurut waktu.
 */
export function parseLrc(
  lrcContent: string,
  totalDurationSec: number = 240
): LyricLine[] {
  const rawLines = lrcContent.split(/\r?\n/);
  const parsed: Array<{
    startTime: number;
    text: string;
    section?: string;
    manualChords?: ManualChordPlacement[];
  }> = [];

  let currentSection: string | undefined;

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

    const secMatch = SECTION_HEADER_REGEX.exec(cleanText);
    if (secMatch) {
      currentSection = secMatch[1];
      continue;
    }

    for (const timeSec of timestamps) {
      parsed.push({
        startTime: timeSec,
        text: cleanText,
        section: currentSection,
      });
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
      section: item.section,
      manualChords: item.manualChords,
    };
  });
}

/**
 * Mengurai lirik teks biasa ATAU chord sheet (baris [Intro]/[Verse]/[Chorus] & baris chord di atas lirik).
 */
export function parsePlainLyrics(
  plainText: string,
  totalDurationSec: number,
  introLeadSec: number = 6
): LyricLine[] {
  const rawLines = plainText.split(/\r?\n/);
  const entries: Array<{
    text: string;
    section?: string;
    manualChords?: ManualChordPlacement[];
  }> = [];

  let currentSection: string | undefined;
  let pendingChordLine: string | null = null;

  for (const raw of rawLines) {
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const secMatch = SECTION_HEADER_REGEX.exec(trimmed);
    if (secMatch) {
      if (pendingChordLine) {
        entries.push({
          text: "",
          section: currentSection ?? secMatch[1],
          manualChords: extractManualChordPlacements(pendingChordLine),
        });
        pendingChordLine = null;
      }
      currentSection = secMatch[1];
      continue;
    }

    // Lewati baris metadata seperti [ar:...], [ti:...], atau Tuning: E A D G B E
    if (/^\[(ar|ti|al|by|offset):.*\]$/i.test(trimmed)) continue;
    if (/^tuning\s*:/i.test(trimmed)) continue;

    if (isPureChordLine(raw)) {
      if (pendingChordLine) {
        entries.push({
          text: "",
          section: currentSection,
          manualChords: extractManualChordPlacements(pendingChordLine),
        });
      }
      pendingChordLine = raw;
      continue;
    }

    entries.push({
      text: trimmed,
      section: currentSection,
      manualChords: pendingChordLine
        ? extractManualChordPlacements(pendingChordLine)
        : undefined,
    });
    pendingChordLine = null;
  }

  if (pendingChordLine) {
    entries.push({
      text: "",
      section: currentSection,
      manualChords: extractManualChordPlacements(pendingChordLine),
    });
  }

  if (entries.length === 0) return [];

  const safeDuration = Math.max(20, totalDurationSec);
  const startOffset = Math.min(introLeadSec, safeDuration * 0.12);
  const endLimit = Math.max(startOffset + 10, safeDuration * 0.94);
  const span = endLimit - startOffset;
  const step = span / entries.length;

  return entries.map((entry, index) => {
    const startTime = startOffset + index * step;
    const endTime = startTime + step;
    return {
      id: `plain-${index}`,
      index,
      startTime,
      endTime,
      text: entry.text,
      isSynced: false,
      section: entry.section,
      manualChords: entry.manualChords,
    };
  });
}

/**
 * Memetakan segmen chord hasil analisis MP3 ke atas setiap baris lirik berdasarkan rentang waktu,
 * atau mempertahankan posisi chord manual apabila lirik ditempel dari chord sheet.
 */
export function alignChordsWithLyrics(
  lines: LyricLine[],
  segments: SongChordSegment[],
  capoFret: number = 0
): AlignedLyricLine[] {
  if (lines.length === 0) return [];

  return lines.map((line) => {
    if (line.manualChords && line.manualChords.length > 0) {
      const charDenom = Math.max(24, line.text.length);
      const markers: PositionedChordMarker[] = line.manualChords.map((m, idx) => {
        const effectiveChord =
          capoFret > 0 ? transposeChord(m.chord, -capoFret) : m.chord;
        return {
          segmentId: `${line.id}-m-${idx}`,
          label: capoFret > 0 ? effectiveChord.name : m.label,
          chord: effectiveChord,
          timeSec: line.startTime,
          endTime: line.endTime,
          ratio: Math.max(0, Math.min(0.92, m.colIndex / charDenom)),
        };
      });
      return { ...line, chords: markers };
    }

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

      const effectiveChord =
        capoFret > 0 ? transposeChord(seg.chord, -capoFret) : seg.chord;

      const prev = markers[markers.length - 1];
      if (prev && prev.chord.id === effectiveChord.id && ratio - prev.ratio < 0.15) {
        continue;
      }

      markers.push({
        segmentId: seg.id,
        label: effectiveChord.name,
        chord: effectiveChord,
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

/**
 * Mengelompokkan Chord Sheet ke dalam seksi [Intro], [Verse], [Chorus], dst.
 * Jika belum ada lirik, otomatis membentuk progresi instrumental dari segmen chord MP3.
 */
export function buildStructuredChordSections(
  alignedLines: AlignedLyricLine[],
  segments: SongChordSegment[],
  capoFret: number = 0
): ChordSheetSection[] {
  const applyCapo = (chord: ChordDefinition) =>
    capoFret > 0 ? transposeChord(chord, -capoFret) : chord;

  if (alignedLines.length === 0) {
    if (segments.length === 0) return [];
    const sections: ChordSheetSection[] = [];
    const chunkSize = 8;

    for (let i = 0; i < segments.length; i += chunkSize) {
      const slice = segments.slice(i, i + chunkSize);
      const secIndex = Math.floor(i / chunkSize);
      const isLast = i + chunkSize >= segments.length && secIndex > 0;
      const title =
        secIndex === 0
          ? "Intro"
          : isLast
            ? "Outro"
            : secIndex % 2 === 1
              ? `Verse ${Math.ceil(secIndex / 2)}`
              : `Chorus ${Math.floor(secIndex / 2)}`;

      sections.push({
        title,
        kind: "instrumental",
        startTime: slice[0].startTime,
        lines: [],
        instrumentalChords: slice.map((seg) => {
          const c = applyCapo(seg.chord);
          return {
            segmentId: seg.id,
            label: c.name,
            chord: c,
            startTime: seg.startTime,
            endTime: seg.endTime,
          };
        }),
      });
    }
    return sections;
  }

  const sections: ChordSheetSection[] = [];
  const firstLyricTime = alignedLines[0]?.startTime ?? 0;

  // Tambahkan [Intro] otomatis jika ada progresi sebelum lirik pertama
  const introSegments = segments.filter((s) => s.startTime + 0.4 < firstLyricTime);
  if (introSegments.length > 0 && !alignedLines[0]?.section) {
    sections.push({
      title: "Intro",
      kind: "instrumental",
      startTime: introSegments[0].startTime,
      lines: [],
      instrumentalChords: introSegments.slice(0, 8).map((seg) => {
        const c = applyCapo(seg.chord);
        return {
          segmentId: seg.id,
          label: c.name,
          chord: c,
          startTime: seg.startTime,
          endTime: seg.endTime,
        };
      }),
    });
  }

  const hasExplicitSections = alignedLines.some((l) => Boolean(l.section));

  for (let i = 0; i < alignedLines.length; i += 1) {
    const line = alignedLines[i];
    const autoTitle =
      hasExplicitSections
        ? line.section ?? "Bagian"
        : i < 4
          ? "Verse 1"
          : i < 8
            ? "Chorus"
            : i < 12
              ? "Verse 2"
              : i < 16
                ? "Chorus"
                : "Outro";

    const lastSec = sections[sections.length - 1];
    if (lastSec && lastSec.kind === "lyric" && lastSec.title === autoTitle) {
      lastSec.lines.push(line);
    } else {
      sections.push({
        title: autoTitle,
        kind: "lyric",
        startTime: line.startTime,
        lines: [line],
        instrumentalChords: [],
      });
    }
  }

  return sections;
}

export function formatTimeMMSS(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

/**
 * Mengekspor hasil analisis lagu menjadi teks Chord Sheet bergaya Ultimate Guitar siap salin.
 */
export function formatChordSheetExport(params: {
  title: string;
  artist?: string;
  bpm: number;
  tuning?: string;
  keyLabel: string;
  capo: number;
  alignedLyrics: AlignedLyricLine[];
  segments: SongChordSegment[];
}): string {
  const tuningText = params.tuning ?? "E A D G B E";
  const capoText = params.capo === 0 ? "No capo" : `Capo fret ${params.capo}`;
  const headerLines = [
    `${params.title}${params.artist ? ` — ${params.artist}` : ""}`,
    `Tuning: ${tuningText} · Key: ${params.keyLabel} · Capo: ${capoText} · Tempo: ${params.bpm} BPM`,
    "",
  ];

  const sections = buildStructuredChordSections(
    params.alignedLyrics,
    params.segments,
    params.capo
  );

  const lines: string[] = [];
  for (const sec of sections) {
    lines.push(`[${sec.title}]`);
    if (sec.kind === "instrumental") {
      lines.push(sec.instrumentalChords.map((c) => c.label).join("  "));
      lines.push("");
      continue;
    }

    for (const line of sec.lines) {
      if (line.chords.length > 0) {
        const textLen = Math.max(26, line.text.length);
        let chordRow = "";
        for (const marker of line.chords) {
          const targetCol = Math.min(textLen, Math.round(marker.ratio * textLen));
          while (chordRow.length < targetCol) chordRow += " ";
          if (chordRow.length > 0 && !chordRow.endsWith(" ")) {
            chordRow += " ";
          }
          chordRow += marker.label;
        }
        lines.push(chordRow);
      }
      if (line.text) {
        lines.push(line.text);
      }
    }
    lines.push("");
  }

  return [...headerLines, ...lines].join("\n");
}
