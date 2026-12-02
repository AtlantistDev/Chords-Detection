export type ChordQuality = "Major" | "Minor" | "7th" | "Min7";

export type FretValue = number | "x";

export type SixStringFrets = [
  FretValue,
  FretValue,
  FretValue,
  FretValue,
  FretValue,
  FretValue,
];

export type SixStringFingers = [number, number, number, number, number, number];

export interface BarreSpec {
  fret: number;
  fromString: number; // 0 = Low E (6th string) .. 5 = High e (1st string)
  toString: number;
}

export interface ChordDefinition {
  id: string;
  name: string;
  fullName: string;
  quality: ChordQuality;
  root: number; // 0..11 (C=0 .. B=11)
  rootName: string;
  intervals: number[];
  chromaNotes: number[];
  template: number[];
  frets: SixStringFrets;
  fingers: SixStringFingers;
  barre?: BarreSpec;
  isOpenPosition: boolean;
  isQuickPick?: boolean;
}

export const NOTE_NAMES = [
  "C",
  "C#",
  "D",
  "D#",
  "E",
  "F",
  "F#",
  "G",
  "G#",
  "A",
  "A#",
  "B",
] as const;

export const DISPLAY_ROOT_NAMES = [
  "C",
  "C#",
  "D",
  "Eb",
  "E",
  "F",
  "F#",
  "G",
  "Ab",
  "A",
  "Bb",
  "B",
] as const;

export const STANDARD_TUNING = ["E", "A", "D", "G", "B", "e"] as const;

/**
 * Pembobotan template chroma agar nada root lebih dominan dibanding nada ke-3/5/7.
 * Ini mencegah chord yang berbagi banyak nada (misalnya C [C-E-G] vs Am7 [A-C-E-G])
 * mudah tertukar saat satu nada teredam atau tertangkap lebih lemah oleh mikrofon.
 */
export const CHORD_WEIGHTS = {
  root: 1.9,
  third: 1.15,
  fifth: 0.95,
  seventh: 1.12,
} as const;

interface RawChordSeed {
  root: number;
  rootLabel: string;
  enharmonicLabel?: string;
  quality: ChordQuality;
  frets: SixStringFrets;
  fingers: SixStringFingers;
  barre?: BarreSpec;
  isQuickPick?: boolean;
}

const QUALITY_CONFIG: Record<
  ChordQuality,
  {
    suffix: string;
    label: string;
    intervals: number[];
    weights: number[];
  }
> = {
  Major: {
    suffix: "",
    label: "Major",
    intervals: [0, 4, 7],
    weights: [CHORD_WEIGHTS.root, CHORD_WEIGHTS.third, CHORD_WEIGHTS.fifth],
  },
  Minor: {
    suffix: "m",
    label: "Minor",
    intervals: [0, 3, 7],
    weights: [CHORD_WEIGHTS.root, CHORD_WEIGHTS.third, CHORD_WEIGHTS.fifth],
  },
  "7th": {
    suffix: "7",
    label: "Dominant 7",
    intervals: [0, 4, 7, 10],
    weights: [
      CHORD_WEIGHTS.root,
      CHORD_WEIGHTS.third,
      CHORD_WEIGHTS.fifth,
      CHORD_WEIGHTS.seventh,
    ],
  },
  Min7: {
    suffix: "m7",
    label: "Minor 7",
    intervals: [0, 3, 7, 10],
    weights: [
      CHORD_WEIGHTS.root,
      CHORD_WEIGHTS.third,
      CHORD_WEIGHTS.fifth,
      CHORD_WEIGHTS.seventh,
    ],
  },
};

function buildWeightedTemplate(root: number, quality: ChordQuality): {
  intervals: number[];
  chromaNotes: number[];
  template: number[];
} {
  const config = QUALITY_CONFIG[quality];
  const template = new Array<number>(12).fill(0);
  const chromaNotes: number[] = [];

  config.intervals.forEach((interval, idx) => {
    const pitchClass = (root + interval) % 12;
    chromaNotes.push(pitchClass);
    template[pitchClass] = config.weights[idx];
  });

  return {
    intervals: [...config.intervals],
    chromaNotes,
    template,
  };
}

const RAW_CHORD_SEEDS: RawChordSeed[] = [
  // C (root 0)
  {
    root: 0,
    rootLabel: "C",
    quality: "Major",
    frets: ["x", 3, 2, 0, 1, 0],
    fingers: [0, 3, 2, 0, 1, 0],
    isQuickPick: true,
  },
  {
    root: 0,
    rootLabel: "C",
    quality: "Minor",
    frets: ["x", 3, 5, 5, 4, 3],
    fingers: [0, 1, 3, 4, 2, 1],
    barre: { fret: 3, fromString: 1, toString: 5 },
  },
  {
    root: 0,
    rootLabel: "C",
    quality: "7th",
    frets: ["x", 3, 2, 3, 1, 0],
    fingers: [0, 3, 2, 4, 1, 0],
    isQuickPick: true,
  },
  {
    root: 0,
    rootLabel: "C",
    quality: "Min7",
    frets: ["x", 3, 5, 3, 4, 3],
    fingers: [0, 1, 3, 1, 2, 1],
    barre: { fret: 3, fromString: 1, toString: 5 },
  },

  // C# / Db (root 1)
  {
    root: 1,
    rootLabel: "C#",
    enharmonicLabel: "Db",
    quality: "Major",
    frets: ["x", 4, 6, 6, 6, 4],
    fingers: [0, 1, 2, 3, 4, 1],
    barre: { fret: 4, fromString: 1, toString: 5 },
  },
  {
    root: 1,
    rootLabel: "C#",
    enharmonicLabel: "Db",
    quality: "Minor",
    frets: ["x", 4, 6, 6, 5, 4],
    fingers: [0, 1, 3, 4, 2, 1],
    barre: { fret: 4, fromString: 1, toString: 5 },
  },
  {
    root: 1,
    rootLabel: "C#",
    enharmonicLabel: "Db",
    quality: "7th",
    frets: ["x", 4, 6, 4, 6, 4],
    fingers: [0, 1, 3, 1, 4, 1],
    barre: { fret: 4, fromString: 1, toString: 5 },
  },
  {
    root: 1,
    rootLabel: "C#",
    enharmonicLabel: "Db",
    quality: "Min7",
    frets: ["x", 4, 6, 4, 5, 4],
    fingers: [0, 1, 3, 1, 2, 1],
    barre: { fret: 4, fromString: 1, toString: 5 },
  },

  // D (root 2)
  {
    root: 2,
    rootLabel: "D",
    quality: "Major",
    frets: ["x", "x", 0, 2, 3, 2],
    fingers: [0, 0, 0, 1, 3, 2],
    isQuickPick: true,
  },
  {
    root: 2,
    rootLabel: "D",
    quality: "Minor",
    frets: ["x", "x", 0, 2, 3, 1],
    fingers: [0, 0, 0, 2, 3, 1],
    isQuickPick: true,
  },
  {
    root: 2,
    rootLabel: "D",
    quality: "7th",
    frets: ["x", "x", 0, 2, 1, 2],
    fingers: [0, 0, 0, 2, 1, 3],
    isQuickPick: true,
  },
  {
    root: 2,
    rootLabel: "D",
    quality: "Min7",
    frets: ["x", "x", 0, 2, 1, 1],
    fingers: [0, 0, 0, 2, 1, 1],
    barre: { fret: 1, fromString: 4, toString: 5 },
    isQuickPick: true,
  },

  // Eb / D# (root 3)
  {
    root: 3,
    rootLabel: "Eb",
    enharmonicLabel: "D#",
    quality: "Major",
    frets: ["x", 6, 8, 8, 8, 6],
    fingers: [0, 1, 2, 3, 4, 1],
    barre: { fret: 6, fromString: 1, toString: 5 },
  },
  {
    root: 3,
    rootLabel: "Eb",
    enharmonicLabel: "D#",
    quality: "Minor",
    frets: ["x", 6, 8, 8, 7, 6],
    fingers: [0, 1, 3, 4, 2, 1],
    barre: { fret: 6, fromString: 1, toString: 5 },
  },
  {
    root: 3,
    rootLabel: "Eb",
    enharmonicLabel: "D#",
    quality: "7th",
    frets: ["x", 6, 8, 6, 8, 6],
    fingers: [0, 1, 3, 1, 4, 1],
    barre: { fret: 6, fromString: 1, toString: 5 },
  },
  {
    root: 3,
    rootLabel: "Eb",
    enharmonicLabel: "D#",
    quality: "Min7",
    frets: ["x", 6, 8, 6, 7, 6],
    fingers: [0, 1, 3, 1, 2, 1],
    barre: { fret: 6, fromString: 1, toString: 5 },
  },

  // E (root 4)
  {
    root: 4,
    rootLabel: "E",
    quality: "Major",
    frets: [0, 2, 2, 1, 0, 0],
    fingers: [0, 2, 3, 1, 0, 0],
    isQuickPick: true,
  },
  {
    root: 4,
    rootLabel: "E",
    quality: "Minor",
    frets: [0, 2, 2, 0, 0, 0],
    fingers: [0, 2, 3, 0, 0, 0],
    isQuickPick: true,
  },
  {
    root: 4,
    rootLabel: "E",
    quality: "7th",
    frets: [0, 2, 0, 1, 0, 0],
    fingers: [0, 2, 0, 1, 0, 0],
    isQuickPick: true,
  },
  {
    root: 4,
    rootLabel: "E",
    quality: "Min7",
    frets: [0, 2, 2, 0, 3, 0],
    fingers: [0, 1, 2, 0, 3, 0],
    isQuickPick: true,
  },

  // F (root 5)
  {
    root: 5,
    rootLabel: "F",
    quality: "Major",
    frets: [1, 3, 3, 2, 1, 1],
    fingers: [1, 3, 4, 2, 1, 1],
    barre: { fret: 1, fromString: 0, toString: 5 },
    isQuickPick: true,
  },
  {
    root: 5,
    rootLabel: "F",
    quality: "Minor",
    frets: [1, 3, 3, 1, 1, 1],
    fingers: [1, 3, 4, 1, 1, 1],
    barre: { fret: 1, fromString: 0, toString: 5 },
  },
  {
    root: 5,
    rootLabel: "F",
    quality: "7th",
    frets: [1, 3, 1, 2, 1, 1],
    fingers: [1, 3, 1, 2, 1, 1],
    barre: { fret: 1, fromString: 0, toString: 5 },
  },
  {
    root: 5,
    rootLabel: "F",
    quality: "Min7",
    frets: [1, 3, 1, 1, 1, 1],
    fingers: [1, 3, 1, 1, 1, 1],
    barre: { fret: 1, fromString: 0, toString: 5 },
  },

  // F# / Gb (root 6)
  {
    root: 6,
    rootLabel: "F#",
    enharmonicLabel: "Gb",
    quality: "Major",
    frets: [2, 4, 4, 3, 2, 2],
    fingers: [1, 3, 4, 2, 1, 1],
    barre: { fret: 2, fromString: 0, toString: 5 },
  },
  {
    root: 6,
    rootLabel: "F#",
    enharmonicLabel: "Gb",
    quality: "Minor",
    frets: [2, 4, 4, 2, 2, 2],
    fingers: [1, 3, 4, 1, 1, 1],
    barre: { fret: 2, fromString: 0, toString: 5 },
  },
  {
    root: 6,
    rootLabel: "F#",
    enharmonicLabel: "Gb",
    quality: "7th",
    frets: [2, 4, 2, 3, 2, 2],
    fingers: [1, 3, 1, 2, 1, 1],
    barre: { fret: 2, fromString: 0, toString: 5 },
  },
  {
    root: 6,
    rootLabel: "F#",
    enharmonicLabel: "Gb",
    quality: "Min7",
    frets: [2, 4, 2, 2, 2, 2],
    fingers: [1, 3, 1, 1, 1, 1],
    barre: { fret: 2, fromString: 0, toString: 5 },
  },

  // G (root 7)
  {
    root: 7,
    rootLabel: "G",
    quality: "Major",
    frets: [3, 2, 0, 0, 0, 3],
    fingers: [2, 1, 0, 0, 0, 3],
    isQuickPick: true,
  },
  {
    root: 7,
    rootLabel: "G",
    quality: "Minor",
    frets: [3, 5, 5, 3, 3, 3],
    fingers: [1, 3, 4, 1, 1, 1],
    barre: { fret: 3, fromString: 0, toString: 5 },
  },
  {
    root: 7,
    rootLabel: "G",
    quality: "7th",
    frets: [3, 2, 0, 0, 0, 1],
    fingers: [3, 2, 0, 0, 0, 1],
    isQuickPick: true,
  },
  {
    root: 7,
    rootLabel: "G",
    quality: "Min7",
    frets: [3, 5, 3, 3, 3, 3],
    fingers: [1, 3, 1, 1, 1, 1],
    barre: { fret: 3, fromString: 0, toString: 5 },
  },

  // Ab / G# (root 8)
  {
    root: 8,
    rootLabel: "Ab",
    enharmonicLabel: "G#",
    quality: "Major",
    frets: [4, 6, 6, 5, 4, 4],
    fingers: [1, 3, 4, 2, 1, 1],
    barre: { fret: 4, fromString: 0, toString: 5 },
  },
  {
    root: 8,
    rootLabel: "Ab",
    enharmonicLabel: "G#",
    quality: "Minor",
    frets: [4, 6, 6, 4, 4, 4],
    fingers: [1, 3, 4, 1, 1, 1],
    barre: { fret: 4, fromString: 0, toString: 5 },
  },
  {
    root: 8,
    rootLabel: "Ab",
    enharmonicLabel: "G#",
    quality: "7th",
    frets: [4, 6, 4, 5, 4, 4],
    fingers: [1, 3, 1, 2, 1, 1],
    barre: { fret: 4, fromString: 0, toString: 5 },
  },
  {
    root: 8,
    rootLabel: "Ab",
    enharmonicLabel: "G#",
    quality: "Min7",
    frets: [4, 6, 4, 4, 4, 4],
    fingers: [1, 3, 1, 1, 1, 1],
    barre: { fret: 4, fromString: 0, toString: 5 },
  },

  // A (root 9)
  {
    root: 9,
    rootLabel: "A",
    quality: "Major",
    frets: ["x", 0, 2, 2, 2, 0],
    fingers: [0, 0, 1, 2, 3, 0],
    isQuickPick: true,
  },
  {
    root: 9,
    rootLabel: "A",
    quality: "Minor",
    frets: ["x", 0, 2, 2, 1, 0],
    fingers: [0, 0, 2, 3, 1, 0],
    isQuickPick: true,
  },
  {
    root: 9,
    rootLabel: "A",
    quality: "7th",
    frets: ["x", 0, 2, 0, 2, 0],
    fingers: [0, 0, 1, 0, 2, 0],
    isQuickPick: true,
  },
  {
    root: 9,
    rootLabel: "A",
    quality: "Min7",
    frets: ["x", 0, 2, 0, 1, 0],
    fingers: [0, 0, 2, 0, 1, 0],
    isQuickPick: true,
  },

  // Bb / A# (root 10)
  {
    root: 10,
    rootLabel: "Bb",
    enharmonicLabel: "A#",
    quality: "Major",
    frets: ["x", 1, 3, 3, 3, 1],
    fingers: [0, 1, 2, 3, 4, 1],
    barre: { fret: 1, fromString: 1, toString: 5 },
  },
  {
    root: 10,
    rootLabel: "Bb",
    enharmonicLabel: "A#",
    quality: "Minor",
    frets: ["x", 1, 3, 3, 2, 1],
    fingers: [0, 1, 3, 4, 2, 1],
    barre: { fret: 1, fromString: 1, toString: 5 },
  },
  {
    root: 10,
    rootLabel: "Bb",
    enharmonicLabel: "A#",
    quality: "7th",
    frets: ["x", 1, 3, 1, 3, 1],
    fingers: [0, 1, 3, 1, 4, 1],
    barre: { fret: 1, fromString: 1, toString: 5 },
  },
  {
    root: 10,
    rootLabel: "Bb",
    enharmonicLabel: "A#",
    quality: "Min7",
    frets: ["x", 1, 3, 1, 2, 1],
    fingers: [0, 1, 3, 1, 2, 1],
    barre: { fret: 1, fromString: 1, toString: 5 },
  },

  // B (root 11)
  {
    root: 11,
    rootLabel: "B",
    quality: "Major",
    frets: ["x", 2, 4, 4, 4, 2],
    fingers: [0, 1, 2, 3, 4, 1],
    barre: { fret: 2, fromString: 1, toString: 5 },
  },
  {
    root: 11,
    rootLabel: "B",
    quality: "Minor",
    frets: ["x", 2, 4, 4, 3, 2],
    fingers: [0, 1, 3, 4, 2, 1],
    barre: { fret: 2, fromString: 1, toString: 5 },
    isQuickPick: true,
  },
  {
    root: 11,
    rootLabel: "B",
    quality: "7th",
    frets: ["x", 2, 1, 2, 0, 2],
    fingers: [0, 2, 1, 3, 0, 4],
  },
  {
    root: 11,
    rootLabel: "B",
    quality: "Min7",
    frets: ["x", 2, 4, 2, 3, 2],
    fingers: [0, 1, 3, 1, 2, 1],
    barre: { fret: 2, fromString: 1, toString: 5 },
  },
];

export const CHORD_DICTIONARY: ChordDefinition[] = RAW_CHORD_SEEDS.map(
  (seed) => {
    const config = QUALITY_CONFIG[seed.quality];
    const { intervals, chromaNotes, template } = buildWeightedTemplate(
      seed.root,
      seed.quality
    );
    const name = `${seed.rootLabel}${config.suffix}`;
    const fullRoot = seed.enharmonicLabel
      ? `${seed.rootLabel} / ${seed.enharmonicLabel}`
      : seed.rootLabel;

    return {
      id: name,
      name,
      fullName: `${fullRoot} ${config.label}`,
      quality: seed.quality,
      root: seed.root,
      rootName: seed.rootLabel,
      intervals,
      chromaNotes,
      template,
      frets: seed.frets,
      fingers: seed.fingers,
      barre: seed.barre,
      isOpenPosition: seed.frets.some((fret) => fret === 0),
      isQuickPick: seed.isQuickPick,
    };
  }
);

export const CHORD_BY_ID: Record<string, ChordDefinition> = Object.fromEntries(
  CHORD_DICTIONARY.map((chord) => [chord.id, chord])
);

export const QUICK_PICK_CHORDS: ChordDefinition[] = CHORD_DICTIONARY.filter(
  (chord) => chord.isQuickPick
);

export function getChordNoteNames(chord: ChordDefinition): string[] {
  return chord.chromaNotes.map((pc) => DISPLAY_ROOT_NAMES[pc]);
}

/**
 * Menghasilkan vektor chroma realistis (0..1) untuk simulasi chord tanpa mikrofon.
 * Menambahkan sedikit bleed harmonik ke-3 (fifth) agar perilaku pencocokan
 * tetap konsisten dengan karakteristik akustik senar gitar.
 */
export function buildSimulatedChroma(chord: ChordDefinition): number[] {
  const chroma = new Array<number>(12).fill(0.03);

  chord.chromaNotes.forEach((pc, idx) => {
    if (idx === 0) {
      chroma[pc] = 1.0; // Root paling kuat
    } else if (idx === 1) {
      chroma[pc] = 0.84; // 3rd
    } else if (idx === 2) {
      chroma[pc] = 0.78; // 5th
    } else {
      chroma[pc] = 0.74; // 7th
    }

    // Harmonik ke-3 alami (+7 semitone) dari nada penyusun chord
    const harmonicFifth = (pc + 7) % 12;
    if (!chord.chromaNotes.includes(harmonicFifth)) {
      chroma[harmonicFifth] = Math.max(chroma[harmonicFifth], 0.14);
    }
  });

  return chroma;
}
