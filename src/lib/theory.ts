import {
  CHORD_BY_ID,
  ChordDefinition,
  DISPLAY_ROOT_NAMES,
} from "./chords";

export type PentatonicScaleType =
  | "minor-pentatonic"
  | "major-pentatonic"
  | "minor-blues";

export type PentatonicBoxId = "box1" | "box2" | "box3" | "box4" | "box5" | "all";

export interface PentatonicNoteNode {
  id: string;
  stringIndex: number; // 0 = Senar 6 (E2) .. 5 = Senar 1 (e4)
  stringNumber: 6 | 5 | 4 | 3 | 2 | 1;
  fret: number; // 0..15
  midi: number;
  noteName: string; // mis. "A2"
  shortNote: string; // mis. "A"
  pitchClass: number;
  intervalLabel: string; // "R", "b3", "4", "5", "b7", dll.
  isRoot: boolean;
}

export interface PentatonicBoxInfo {
  id: PentatonicBoxId;
  label: string;
  subtitle: string;
  fretMin: number;
  fretMax: number;
  notes: PentatonicNoteNode[];
}

export interface PentatonicFluencyStats {
  completedCount: number;
  totalCount: number;
  progressPct: number;
  accuracyPct: number;
  tempoStabilityPct: number;
  fluencyPct: number;
  avgStepMs: number;
  notesPerSec: number;
  estimatedBpm: number;
  gradeLabel: string;
}

export type FamilyMode = "Major" | "Minor";

export interface ChordFamilyMember {
  degree: string; // I, ii, iii, IV, V, vi, V7, dll.
  roleTitle: string;
  description: string;
  chord: ChordDefinition;
}

export interface ChordFamilyProgression {
  name: string;
  numerals: string[];
  chordIds: string[];
}

export interface ChordFamilySet {
  keyId: string;
  keyLabel: string;
  root: number;
  mode: FamilyMode;
  members: ChordFamilyMember[];
  progressions: ChordFamilyProgression[];
}

const OPEN_STRING_MIDI = [40, 45, 50, 55, 59, 64] as const;

const SCALE_DEFINITIONS: Record<
  PentatonicScaleType,
  { label: string; intervals: number[]; labels: string[] }
> = {
  "minor-pentatonic": {
    label: "Minor Pentatonic",
    intervals: [0, 3, 5, 7, 10],
    labels: ["R", "b3", "4", "5", "b7"],
  },
  "major-pentatonic": {
    label: "Major Pentatonic",
    intervals: [0, 2, 4, 7, 9],
    labels: ["R", "2", "3", "5", "6"],
  },
  "minor-blues": {
    label: "Blues Scale (+b5)",
    intervals: [0, 3, 5, 6, 7, 10],
    labels: ["R", "b3", "4", "b5", "5", "b7"],
  },
};

export function getScaleDefinition(scaleType: PentatonicScaleType) {
  return SCALE_DEFINITIONS[scaleType];
}

function midiToLabel(midi: number): { noteName: string; shortNote: string } {
  const pc = ((midi % 12) + 12) % 12;
  const octave = Math.floor(midi / 12) - 1;
  const shortNote = DISPLAY_ROOT_NAMES[pc];
  return { noteName: `${shortNote}${octave}`, shortNote };
}

/**
 * Menghasilkan seluruh posisi 5 Kotak CAGED + Semua Fret (0..15) untuk Pentatonic / Blues di kunci apa saja.
 * Setiap Box 1..5 mengikuti jangkauan fret ergonomis 4-5 fret (2 nada per senar).
 */
export function buildPentatonicBoxes(
  root: number,
  scaleType: PentatonicScaleType,
  capoFret: number = 0
): PentatonicBoxInfo[] {
  const def = SCALE_DEFINITIONS[scaleType];
  const intervalMap = new Map<number, string>();
  def.intervals.forEach((semi, idx) => {
    intervalMap.set((root + semi) % 12, def.labels[idx]);
  });

  // Untuk Major Pentatonic, posisi CAGED-nya ekuivalen dengan relative Minor Pentatonic (root - 3)
  const effectiveMinorRoot =
    scaleType === "major-pentatonic" ? (root + 9) % 12 : root;

  // Fret nada minor root pada Senar 6 terbuka (E = 4) relatif terhadap capoFret
  const baseE6RootFret =
    ((effectiveMinorRoot - ((OPEN_STRING_MIDI[0] + capoFret) % 12) + 12) % 12);

  // Offset posisi 5 kotak CAGED berdasar posisi Box 1 (minor root di senar 6)
  // Agar nyaman dimainkan di area leher 0..15, geser -12 bila jangkauan melewati fret 15
  const rawBoxOffsets: Array<{
    id: PentatonicBoxId;
    label: string;
    subtitle: string;
    offset: number;
    span: number;
  }> = [
    { id: "box1", label: "Box 1", subtitle: "Posisi Em / Utama (Root di S6)", offset: 0, span: 3 },
    { id: "box2", label: "Box 2", subtitle: "Posisi Dm / BB King Extension", offset: 3, span: 3 },
    { id: "box3", label: "Box 3", subtitle: "Posisi Cm / Tengah Leher", offset: 5, span: 4 },
    { id: "box4", label: "Box 4", subtitle: "Posisi Am / Root di S5", offset: 7, span: 4 },
    { id: "box5", label: "Box 5", subtitle: "Posisi Gm / Menghubung ke Box 1", offset: 10, span: 3 },
  ];

  const buildNotesInWindow = (
    fretMin: number,
    fretMax: number
  ): PentatonicNoteNode[] => {
    const nodes: PentatonicNoteNode[] = [];
    for (let sIdx = 0; sIdx < 6; sIdx += 1) {
      const stringNumber = (6 - sIdx) as 6 | 5 | 4 | 3 | 2 | 1;
      for (let fret = fretMin; fret <= fretMax; fret += 1) {
        const midi = OPEN_STRING_MIDI[sIdx] + capoFret + fret;
        const pc = ((midi % 12) + 12) % 12;
        const label = intervalMap.get(pc);
        if (!label) continue;
        const { noteName, shortNote } = midiToLabel(midi);
        nodes.push({
          id: `s${stringNumber}-f${fret}`,
          stringIndex: sIdx,
          stringNumber,
          fret,
          midi,
          noteName,
          shortNote,
          pitchClass: pc,
          intervalLabel: label,
          isRoot: pc === root,
        });
      }
    }
    return nodes;
  };

  const boxes: PentatonicBoxInfo[] = rawBoxOffsets.map((cfg) => {
    let start = baseE6RootFret + cfg.offset;
    while (start + cfg.span > 15 && start - 12 >= 0) {
      start -= 12;
    }
    if (start > 12) start -= 12;
    const fretMin = Math.max(0, start);
    const fretMax = Math.min(15, fretMin + cfg.span);

    return {
      id: cfg.id,
      label: cfg.label,
      subtitle: cfg.subtitle,
      fretMin,
      fretMax,
      notes: buildNotesInWindow(fretMin, fretMax),
    };
  });

  boxes.push({
    id: "all",
    label: "Semua Posisi",
    subtitle: "Peta lengkap seluruh leher gitar (Fret 0–15)",
    fretMin: 0,
    fretMax: 15,
    notes: buildNotesInWindow(0, 15),
  });

  return boxes;
}

/**
 * Mengurutkan nada latihan pentatonic sesuai mode arah: Naik, Turun, Naik-Turun, atau Acak.
 */
export function buildPentatonicDrillQueue(
  notes: PentatonicNoteNode[],
  order: "ascending" | "descending" | "up-down" | "random"
): PentatonicNoteNode[] {
  if (notes.length === 0) return [];
  const asc = [...notes].sort(
    (a, b) => a.stringIndex - b.stringIndex || a.fret - b.fret
  );
  if (order === "ascending") return asc;
  if (order === "descending") return [...asc].reverse();
  if (order === "up-down") {
    const desc = [...asc].reverse().slice(1);
    return [...asc, ...desc];
  }

  const shuffled = [...asc];
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = shuffled[i];
    shuffled[i] = shuffled[j];
    shuffled[j] = tmp;
  }
  return shuffled;
}

/**
 * Menghitung persentase kelancaran (%) gabungan dari akurasi petikan pertama & kelancaran tempo antar-nada.
 */
export function computePentatonicFluency(params: {
  completedCount: number;
  totalCount: number;
  cleanFirstTryHits: number;
  wrongHits: number;
  stepDurationsMs: number[];
  targetBpm?: number;
}): PentatonicFluencyStats {
  const {
    completedCount,
    totalCount,
    cleanFirstTryHits,
    wrongHits,
    stepDurationsMs,
    targetBpm = 80,
  } = params;

  const progressPct =
    totalCount > 0 ? Math.min(100, Math.round((completedCount / totalCount) * 100)) : 0;

  const totalAttempts = completedCount + wrongHits;
  const accuracyPct =
    totalAttempts > 0
      ? Math.max(0, Math.min(100, Math.round((cleanFirstTryHits / totalAttempts) * 100)))
      : completedCount > 0
        ? 100
        : 0;

  let avgStepMs = 0;
  let tempoStabilityPct = completedCount > 0 ? 85 : 0;
  if (stepDurationsMs.length > 0) {
    const clampedSteps = stepDurationsMs.map((ms) => Math.max(120, Math.min(4500, ms)));
    const sum = clampedSteps.reduce((acc, v) => acc + v, 0);
    avgStepMs = sum / clampedSteps.length;

    // Bandingkan terhadap target seperempat/delapan ketukan wajar untuk latihan lancar
    const idealMaxStepMs = (60_000 / Math.max(40, targetBpm)) * 1.15;
    const speedScore =
      avgStepMs <= idealMaxStepMs
        ? 100
        : Math.max(25, Math.round((idealMaxStepMs / avgStepMs) * 100));

    // Penalti bila terjadi jeda panjang (tersendat-sendat antar perpindahan senar)
    let varianceSum = 0;
    for (const ms of clampedSteps) {
      varianceSum += (ms - avgStepMs) ** 2;
    }
    const stdDev = Math.sqrt(varianceSum / clampedSteps.length);
    const cv = avgStepMs > 0 ? stdDev / avgStepMs : 0;
    const consistencyScore = Math.max(30, Math.min(100, Math.round(100 - cv * 55)));

    tempoStabilityPct = Math.round(0.6 * speedScore + 0.4 * consistencyScore);
  }

  const fluencyPct =
    completedCount === 0
      ? 0
      : Math.max(0, Math.min(100, Math.round(0.65 * accuracyPct + 0.35 * tempoStabilityPct)));

  const notesPerSec = avgStepMs > 0 ? Math.round((1000 / avgStepMs) * 10) / 10 : 0;
  const estimatedBpm =
    avgStepMs > 0 ? Math.min(220, Math.max(30, Math.round(60_000 / avgStepMs))) : 0;

  let gradeLabel = "Siap Latihan";
  if (completedCount > 0) {
    if (fluencyPct >= 90) gradeLabel = "Sangat Lancar (Pro)";
    else if (fluencyPct >= 75) gradeLabel = "Lancar";
    else if (fluencyPct >= 55) gradeLabel = "Mulai Lancar";
    else gradeLabel = "Perlu Pelan & Rapi";
  }

  return {
    completedCount,
    totalCount,
    progressPct,
    accuracyPct,
    tempoStabilityPct,
    fluencyPct,
    avgStepMs: Math.round(avgStepMs),
    notesPerSec,
    estimatedBpm,
    gradeLabel,
  };
}

/**
 * Membangun Chord Family lengkap (derajat I..vi + V7 serta progresi populer)
 * untuk seluruh 12 Major Key dan 12 Natural Minor Key berdasar kamus chord gitar 108 kunci.
 */
export function buildChordFamily(root: number, mode: FamilyMode): ChordFamilySet {
  const safeRoot = ((root % 12) + 12) % 12;
  const rootName = DISPLAY_ROOT_NAMES[safeRoot];

  const lookupChord = (pc: number, suffix: string): ChordDefinition => {
    const id = `${DISPLAY_ROOT_NAMES[(pc + 12) % 12]}${suffix}`;
    return CHORD_BY_ID[id] ?? CHORD_BY_ID["C"];
  };

  if (mode === "Major") {
    const cI = lookupChord(safeRoot, "");
    const cii = lookupChord(safeRoot + 2, "m");
    const ciii = lookupChord(safeRoot + 4, "m");
    const cIV = lookupChord(safeRoot + 5, "");
    const cV = lookupChord(safeRoot + 7, "");
    const cvi = lookupChord(safeRoot + 9, "m");
    const cV7 = lookupChord(safeRoot + 7, "7");

    return {
      keyId: `${rootName}-Major`,
      keyLabel: `${rootName} Major`,
      root: safeRoot,
      mode: "Major",
      members: [
        {
          degree: "I",
          roleTitle: "Tonic · Pusat Nada",
          description: "Kunci rumah tempat lagu terasa stabil dan pulang.",
          chord: cI,
        },
        {
          degree: "ii",
          roleTitle: "Supertonic · Jembatan",
          description: "Sering mengantar menuju V untuk rasa hangat sebelum reff.",
          chord: cii,
        },
        {
          degree: "iii",
          roleTitle: "Mediant · Warna Lembut",
          description: "Alternatif lembut dari I yang memberi nuansa melankolis ringan.",
          chord: ciii,
        },
        {
          degree: "IV",
          roleTitle: "Subdominant · Pengangkat",
          description: "Membuka alur progresi menuju puncak atau chorus.",
          chord: cIV,
        },
        {
          degree: "V",
          roleTitle: "Dominant · Penarik Pulang",
          description: "Membangun ketegangan musikal yang kuat kembali ke derajat I.",
          chord: cV,
        },
        {
          degree: "vi",
          roleTitle: "Relative Minor · Emosional",
          description: "Kunci minor utama dalam keluarga mayor untuk sentuhan sedih/dalam.",
          chord: cvi,
        },
        {
          degree: "V7",
          roleTitle: "Dominant 7 · Aksentuasi",
          description: "Variasi tegang dari V yang lebih mantap jatuh kembali ke I.",
          chord: cV7,
        },
      ],
      progressions: [
        {
          name: "Pop Klasik (I – V – vi – IV)",
          numerals: ["I", "V", "vi", "IV"],
          chordIds: [cI.id, cV.id, cvi.id, cIV.id],
        },
        {
          name: "Do-Re-Mi / Balada (I – vi – IV – V)",
          numerals: ["I", "vi", "IV", "V"],
          chordIds: [cI.id, cvi.id, cIV.id, cV.id],
        },
        {
          name: "Akustik Hangat (I – IV – V – I)",
          numerals: ["I", "IV", "V", "I"],
          chordIds: [cI.id, cIV.id, cV.id, cI.id],
        },
        {
          name: "Jazz/Pop Jembatan (ii – V – I)",
          numerals: ["ii", "V", "I"],
          chordIds: [cii.id, cV.id, cI.id],
        },
        {
          name: "Pindah Lembut (I – iii – IV – V)",
          numerals: ["I", "iii", "IV", "V"],
          chordIds: [cI.id, ciii.id, cIV.id, cV.id],
        },
      ],
    };
  }

  // Natural Minor Chord Family: i, III, iv, v, VI, VII (+ V7 harmonik)
  const ci = lookupChord(safeRoot, "m");
  const cIII = lookupChord(safeRoot + 3, "");
  const civ = lookupChord(safeRoot + 5, "m");
  const cv = lookupChord(safeRoot + 7, "m");
  const cVI = lookupChord(safeRoot + 8, "");
  const cVII = lookupChord(safeRoot + 10, "");
  const cV7 = lookupChord(safeRoot + 7, "7");

  return {
    keyId: `${rootName}-Minor`,
    keyLabel: `${rootName}m Minor`,
    root: safeRoot,
    mode: "Minor",
    members: [
      {
        degree: "i",
        roleTitle: "Tonic Minor · Pusat Gelap",
        description: "Pusat nada minor tempat seluruh progresi lagu berpijak.",
        chord: ci,
      },
      {
        degree: "III",
        roleTitle: "Relative Major · Cahaya",
        description: "Mengangkat suasana menjadi lebih terang sejenak.",
        chord: cIII,
      },
      {
        degree: "iv",
        roleTitle: "Subdominant Minor · Dalam",
        description: "Memperdalam nuansa emosional sebelum masuk bagian klimaks.",
        chord: civ,
      },
      {
        degree: "v",
        roleTitle: "Dominant Minor · Halus",
        description: "Pergerakan lembut kembali menuju nada dasar i.",
        chord: cv,
      },
      {
        degree: "VI",
        roleTitle: "Submediant · Epik",
        description: "Kunci mayor pembangun klimaks dramatis pada lagu minor.",
        chord: cVI,
      },
      {
        degree: "VII",
        roleTitle: "Subtonic · Jembatan Rock",
        description: "Karakter khas rock/akustik minor sebelum melangkah ke i.",
        chord: cVII,
      },
      {
        degree: "V7",
        roleTitle: "Harmonic V7 · Klasik",
        description: "Alternatif dominan tajam untuk tarikan dramatis kembali ke i.",
        chord: cV7,
      },
    ],
    progressions: [
      {
        name: "Minor Epik (i – VI – III – VII)",
        numerals: ["i", "VI", "III", "VII"],
        chordIds: [ci.id, cVI.id, cIII.id, cVII.id],
      },
      {
        name: "Slow Rock / Akustik (i – iv – VII – III)",
        numerals: ["i", "iv", "VII", "III"],
        chordIds: [ci.id, civ.id, cVII.id, cIII.id],
      },
      {
        name: "Andalusian Minor (i – VII – VI – V7)",
        numerals: ["i", "VII", "VI", "V7"],
        chordIds: [ci.id, cVII.id, cVI.id, cV7.id],
      },
      {
        name: "Balada Sedih (i – v – VI – iv)",
        numerals: ["i", "v", "VI", "iv"],
        chordIds: [ci.id, cv.id, cVI.id, civ.id],
      },
    ],
  };
}

