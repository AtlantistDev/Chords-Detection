export type ChordQuality =
  | "Major"
  | "Minor"
  | "7th"
  | "Min7"
  | "Maj7"
  | "Sus2"
  | "Sus4"
  | "Add9"
  | "5";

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
  fromString: number; // 0 = Senar 6 (E) .. 5 = Senar 1 (e)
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
 * Pembobotan template chroma agar nada root lebih dominan dan mencegah
 * chord dasar (seperti C) tertukar dengan chord superset (seperti Am7, Cmaj7, Cadd9).
 */
export const CHORD_WEIGHTS = {
  root: 2.05,
  character: 1.22, // 3rd, 2nd (sus2), atau 4th (sus4)
  fifth: 0.95,
  extension: 1.16, // 7th / maj7 / add9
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
    weights: [CHORD_WEIGHTS.root, CHORD_WEIGHTS.character, CHORD_WEIGHTS.fifth],
  },
  Minor: {
    suffix: "m",
    label: "Minor",
    intervals: [0, 3, 7],
    weights: [CHORD_WEIGHTS.root, CHORD_WEIGHTS.character, CHORD_WEIGHTS.fifth],
  },
  "7th": {
    suffix: "7",
    label: "Dominant 7",
    intervals: [0, 4, 7, 10],
    weights: [
      CHORD_WEIGHTS.root,
      CHORD_WEIGHTS.character,
      CHORD_WEIGHTS.fifth,
      CHORD_WEIGHTS.extension,
    ],
  },
  Min7: {
    suffix: "m7",
    label: "Minor 7",
    intervals: [0, 3, 7, 10],
    weights: [
      CHORD_WEIGHTS.root,
      CHORD_WEIGHTS.character,
      CHORD_WEIGHTS.fifth,
      CHORD_WEIGHTS.extension,
    ],
  },
  Maj7: {
    suffix: "maj7",
    label: "Major 7",
    intervals: [0, 4, 7, 11],
    weights: [
      CHORD_WEIGHTS.root,
      CHORD_WEIGHTS.character,
      CHORD_WEIGHTS.fifth,
      CHORD_WEIGHTS.extension,
    ],
  },
  Sus2: {
    suffix: "sus2",
    label: "Suspended 2",
    intervals: [0, 2, 7],
    weights: [CHORD_WEIGHTS.root, CHORD_WEIGHTS.character, CHORD_WEIGHTS.fifth],
  },
  Sus4: {
    suffix: "sus4",
    label: "Suspended 4",
    intervals: [0, 5, 7],
    weights: [CHORD_WEIGHTS.root, CHORD_WEIGHTS.character, CHORD_WEIGHTS.fifth],
  },
  Add9: {
    suffix: "add9",
    label: "Add 9",
    intervals: [0, 4, 7, 2],
    weights: [
      CHORD_WEIGHTS.root,
      CHORD_WEIGHTS.character,
      CHORD_WEIGHTS.fifth,
      CHORD_WEIGHTS.extension,
    ],
  },
  "5": {
    suffix: "5",
    label: "Power Chord",
    intervals: [0, 7],
    weights: [CHORD_WEIGHTS.root, CHORD_WEIGHTS.fifth],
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
  // ================= C (0) =================
  { root: 0, rootLabel: "C", quality: "Major", frets: ["x", 3, 2, 0, 1, 0], fingers: [0, 3, 2, 0, 1, 0], isQuickPick: true },
  { root: 0, rootLabel: "C", quality: "Minor", frets: ["x", 3, 5, 5, 4, 3], fingers: [0, 1, 3, 4, 2, 1], barre: { fret: 3, fromString: 1, toString: 5 } },
  { root: 0, rootLabel: "C", quality: "7th", frets: ["x", 3, 2, 3, 1, 0], fingers: [0, 3, 2, 4, 1, 0], isQuickPick: true },
  { root: 0, rootLabel: "C", quality: "Min7", frets: ["x", 3, 5, 3, 4, 3], fingers: [0, 1, 3, 1, 2, 1], barre: { fret: 3, fromString: 1, toString: 5 } },
  { root: 0, rootLabel: "C", quality: "Maj7", frets: ["x", 3, 2, 0, 0, 0], fingers: [0, 3, 2, 0, 0, 0], isQuickPick: true },
  { root: 0, rootLabel: "C", quality: "Sus2", frets: ["x", 3, 5, 5, 3, 3], fingers: [0, 1, 3, 4, 1, 1], barre: { fret: 3, fromString: 1, toString: 5 } },
  { root: 0, rootLabel: "C", quality: "Sus4", frets: ["x", 3, 3, 0, 1, 1], fingers: [0, 3, 4, 0, 1, 1], barre: { fret: 1, fromString: 4, toString: 5 } },
  { root: 0, rootLabel: "C", quality: "Add9", frets: ["x", 3, 2, 0, 3, 0], fingers: [0, 2, 1, 0, 3, 0], isQuickPick: true },
  { root: 0, rootLabel: "C", quality: "5", frets: ["x", 3, 5, 5, "x", "x"], fingers: [0, 1, 3, 4, 0, 0] },

  // ================= C# / Db (1) =================
  { root: 1, rootLabel: "C#", enharmonicLabel: "Db", quality: "Major", frets: ["x", 4, 6, 6, 6, 4], fingers: [0, 1, 2, 3, 4, 1], barre: { fret: 4, fromString: 1, toString: 5 } },
  { root: 1, rootLabel: "C#", enharmonicLabel: "Db", quality: "Minor", frets: ["x", 4, 6, 6, 5, 4], fingers: [0, 1, 3, 4, 2, 1], barre: { fret: 4, fromString: 1, toString: 5 } },
  { root: 1, rootLabel: "C#", enharmonicLabel: "Db", quality: "7th", frets: ["x", 4, 6, 4, 6, 4], fingers: [0, 1, 3, 1, 4, 1], barre: { fret: 4, fromString: 1, toString: 5 } },
  { root: 1, rootLabel: "C#", enharmonicLabel: "Db", quality: "Min7", frets: ["x", 4, 6, 4, 5, 4], fingers: [0, 1, 3, 1, 2, 1], barre: { fret: 4, fromString: 1, toString: 5 } },
  { root: 1, rootLabel: "C#", enharmonicLabel: "Db", quality: "Maj7", frets: ["x", 4, 6, 5, 6, 4], fingers: [0, 1, 3, 2, 4, 1], barre: { fret: 4, fromString: 1, toString: 5 } },
  { root: 1, rootLabel: "C#", enharmonicLabel: "Db", quality: "Sus2", frets: ["x", 4, 6, 6, 4, 4], fingers: [0, 1, 3, 4, 1, 1], barre: { fret: 4, fromString: 1, toString: 5 } },
  { root: 1, rootLabel: "C#", enharmonicLabel: "Db", quality: "Sus4", frets: ["x", 4, 6, 6, 7, 4], fingers: [0, 1, 2, 3, 4, 1], barre: { fret: 4, fromString: 1, toString: 5 } },
  { root: 1, rootLabel: "C#", enharmonicLabel: "Db", quality: "Add9", frets: ["x", 4, 3, 1, 4, "x"], fingers: [0, 3, 2, 1, 4, 0] },
  { root: 1, rootLabel: "C#", enharmonicLabel: "Db", quality: "5", frets: ["x", 4, 6, 6, "x", "x"], fingers: [0, 1, 3, 4, 0, 0] },

  // ================= D (2) =================
  { root: 2, rootLabel: "D", quality: "Major", frets: ["x", "x", 0, 2, 3, 2], fingers: [0, 0, 0, 1, 3, 2], isQuickPick: true },
  { root: 2, rootLabel: "D", quality: "Minor", frets: ["x", "x", 0, 2, 3, 1], fingers: [0, 0, 0, 2, 3, 1], isQuickPick: true },
  { root: 2, rootLabel: "D", quality: "7th", frets: ["x", "x", 0, 2, 1, 2], fingers: [0, 0, 0, 2, 1, 3], isQuickPick: true },
  { root: 2, rootLabel: "D", quality: "Min7", frets: ["x", "x", 0, 2, 1, 1], fingers: [0, 0, 0, 2, 1, 1], barre: { fret: 1, fromString: 4, toString: 5 }, isQuickPick: true },
  { root: 2, rootLabel: "D", quality: "Maj7", frets: ["x", "x", 0, 2, 2, 2], fingers: [0, 0, 0, 1, 2, 3] },
  { root: 2, rootLabel: "D", quality: "Sus2", frets: ["x", "x", 0, 2, 3, 0], fingers: [0, 0, 0, 1, 2, 0], isQuickPick: true },
  { root: 2, rootLabel: "D", quality: "Sus4", frets: ["x", "x", 0, 2, 3, 3], fingers: [0, 0, 0, 1, 2, 3], isQuickPick: true },
  { root: 2, rootLabel: "D", quality: "Add9", frets: ["x", 5, 4, 2, 3, 0], fingers: [0, 4, 3, 1, 2, 0] },
  { root: 2, rootLabel: "D", quality: "5", frets: ["x", "x", 0, 2, 3, "x"], fingers: [0, 0, 0, 1, 3, 0] },

  // ================= Eb / D# (3) =================
  { root: 3, rootLabel: "Eb", enharmonicLabel: "D#", quality: "Major", frets: ["x", 6, 8, 8, 8, 6], fingers: [0, 1, 2, 3, 4, 1], barre: { fret: 6, fromString: 1, toString: 5 } },
  { root: 3, rootLabel: "Eb", enharmonicLabel: "D#", quality: "Minor", frets: ["x", 6, 8, 8, 7, 6], fingers: [0, 1, 3, 4, 2, 1], barre: { fret: 6, fromString: 1, toString: 5 } },
  { root: 3, rootLabel: "Eb", enharmonicLabel: "D#", quality: "7th", frets: ["x", 6, 8, 6, 8, 6], fingers: [0, 1, 3, 1, 4, 1], barre: { fret: 6, fromString: 1, toString: 5 } },
  { root: 3, rootLabel: "Eb", enharmonicLabel: "D#", quality: "Min7", frets: ["x", 6, 8, 6, 7, 6], fingers: [0, 1, 3, 1, 2, 1], barre: { fret: 6, fromString: 1, toString: 5 } },
  { root: 3, rootLabel: "Eb", enharmonicLabel: "D#", quality: "Maj7", frets: ["x", 6, 8, 7, 8, 6], fingers: [0, 1, 3, 2, 4, 1], barre: { fret: 6, fromString: 1, toString: 5 } },
  { root: 3, rootLabel: "Eb", enharmonicLabel: "D#", quality: "Sus2", frets: ["x", 6, 8, 8, 6, 6], fingers: [0, 1, 3, 4, 1, 1], barre: { fret: 6, fromString: 1, toString: 5 } },
  { root: 3, rootLabel: "Eb", enharmonicLabel: "D#", quality: "Sus4", frets: ["x", 6, 8, 8, 9, 6], fingers: [0, 1, 2, 3, 4, 1], barre: { fret: 6, fromString: 1, toString: 5 } },
  { root: 3, rootLabel: "Eb", enharmonicLabel: "D#", quality: "Add9", frets: ["x", 6, 5, 3, 6, "x"], fingers: [0, 3, 2, 1, 4, 0] },
  { root: 3, rootLabel: "Eb", enharmonicLabel: "D#", quality: "5", frets: ["x", 6, 8, 8, "x", "x"], fingers: [0, 1, 3, 4, 0, 0] },

  // ================= E (4) =================
  { root: 4, rootLabel: "E", quality: "Major", frets: [0, 2, 2, 1, 0, 0], fingers: [0, 2, 3, 1, 0, 0], isQuickPick: true },
  { root: 4, rootLabel: "E", quality: "Minor", frets: [0, 2, 2, 0, 0, 0], fingers: [0, 2, 3, 0, 0, 0], isQuickPick: true },
  { root: 4, rootLabel: "E", quality: "7th", frets: [0, 2, 0, 1, 0, 0], fingers: [0, 2, 0, 1, 0, 0], isQuickPick: true },
  { root: 4, rootLabel: "E", quality: "Min7", frets: [0, 2, 2, 0, 3, 0], fingers: [0, 1, 2, 0, 3, 0], isQuickPick: true },
  { root: 4, rootLabel: "E", quality: "Maj7", frets: [0, 2, 1, 1, 0, 0], fingers: [0, 3, 1, 2, 0, 0] },
  { root: 4, rootLabel: "E", quality: "Sus2", frets: [0, 2, 4, 4, 0, 0], fingers: [0, 1, 3, 4, 0, 0] },
  { root: 4, rootLabel: "E", quality: "Sus4", frets: [0, 2, 2, 2, 0, 0], fingers: [0, 1, 2, 3, 0, 0] },
  { root: 4, rootLabel: "E", quality: "Add9", frets: [0, 2, 4, 1, 0, 0], fingers: [0, 2, 4, 1, 0, 0] },
  { root: 4, rootLabel: "E", quality: "5", frets: [0, 2, 2, "x", "x", "x"], fingers: [0, 1, 2, 0, 0, 0] },

  // ================= F (5) =================
  { root: 5, rootLabel: "F", quality: "Major", frets: [1, 3, 3, 2, 1, 1], fingers: [1, 3, 4, 2, 1, 1], barre: { fret: 1, fromString: 0, toString: 5 }, isQuickPick: true },
  { root: 5, rootLabel: "F", quality: "Minor", frets: [1, 3, 3, 1, 1, 1], fingers: [1, 3, 4, 1, 1, 1], barre: { fret: 1, fromString: 0, toString: 5 } },
  { root: 5, rootLabel: "F", quality: "7th", frets: [1, 3, 1, 2, 1, 1], fingers: [1, 3, 1, 2, 1, 1], barre: { fret: 1, fromString: 0, toString: 5 } },
  { root: 5, rootLabel: "F", quality: "Min7", frets: [1, 3, 1, 1, 1, 1], fingers: [1, 3, 1, 1, 1, 1], barre: { fret: 1, fromString: 0, toString: 5 } },
  { root: 5, rootLabel: "F", quality: "Maj7", frets: ["x", "x", 3, 2, 1, 0], fingers: [0, 0, 3, 2, 1, 0], isQuickPick: true },
  { root: 5, rootLabel: "F", quality: "Sus2", frets: ["x", "x", 3, 0, 1, 1], fingers: [0, 0, 3, 0, 1, 1], barre: { fret: 1, fromString: 4, toString: 5 } },
  { root: 5, rootLabel: "F", quality: "Sus4", frets: [1, 3, 3, 3, 1, 1], fingers: [1, 2, 3, 4, 1, 1], barre: { fret: 1, fromString: 0, toString: 5 } },
  { root: 5, rootLabel: "F", quality: "Add9", frets: ["x", "x", 3, 2, 1, 3], fingers: [0, 0, 3, 2, 1, 4] },
  { root: 5, rootLabel: "F", quality: "5", frets: [1, 3, 3, "x", "x", "x"], fingers: [1, 3, 4, 0, 0, 0] },

  // ================= F# / Gb (6) =================
  { root: 6, rootLabel: "F#", enharmonicLabel: "Gb", quality: "Major", frets: [2, 4, 4, 3, 2, 2], fingers: [1, 3, 4, 2, 1, 1], barre: { fret: 2, fromString: 0, toString: 5 } },
  { root: 6, rootLabel: "F#", enharmonicLabel: "Gb", quality: "Minor", frets: [2, 4, 4, 2, 2, 2], fingers: [1, 3, 4, 1, 1, 1], barre: { fret: 2, fromString: 0, toString: 5 } },
  { root: 6, rootLabel: "F#", enharmonicLabel: "Gb", quality: "7th", frets: [2, 4, 2, 3, 2, 2], fingers: [1, 3, 1, 2, 1, 1], barre: { fret: 2, fromString: 0, toString: 5 } },
  { root: 6, rootLabel: "F#", enharmonicLabel: "Gb", quality: "Min7", frets: [2, 4, 2, 2, 2, 2], fingers: [1, 3, 1, 1, 1, 1], barre: { fret: 2, fromString: 0, toString: 5 } },
  { root: 6, rootLabel: "F#", enharmonicLabel: "Gb", quality: "Maj7", frets: [2, "x", 3, 3, 2, "x"], fingers: [1, 0, 3, 4, 2, 0] },
  { root: 6, rootLabel: "F#", enharmonicLabel: "Gb", quality: "Sus2", frets: ["x", 9, 11, 11, 9, 9], fingers: [0, 1, 3, 4, 1, 1], barre: { fret: 9, fromString: 1, toString: 5 } },
  { root: 6, rootLabel: "F#", enharmonicLabel: "Gb", quality: "Sus4", frets: [2, 4, 4, 4, 2, 2], fingers: [1, 2, 3, 4, 1, 1], barre: { fret: 2, fromString: 0, toString: 5 } },
  { root: 6, rootLabel: "F#", enharmonicLabel: "Gb", quality: "Add9", frets: ["x", "x", 4, 3, 2, 4], fingers: [0, 0, 3, 2, 1, 4] },
  { root: 6, rootLabel: "F#", enharmonicLabel: "Gb", quality: "5", frets: [2, 4, 4, "x", "x", "x"], fingers: [1, 3, 4, 0, 0, 0] },

  // ================= G (7) =================
  { root: 7, rootLabel: "G", quality: "Major", frets: [3, 2, 0, 0, 0, 3], fingers: [2, 1, 0, 0, 0, 3], isQuickPick: true },
  { root: 7, rootLabel: "G", quality: "Minor", frets: [3, 5, 5, 3, 3, 3], fingers: [1, 3, 4, 1, 1, 1], barre: { fret: 3, fromString: 0, toString: 5 } },
  { root: 7, rootLabel: "G", quality: "7th", frets: [3, 2, 0, 0, 0, 1], fingers: [3, 2, 0, 0, 0, 1], isQuickPick: true },
  { root: 7, rootLabel: "G", quality: "Min7", frets: [3, 5, 3, 3, 3, 3], fingers: [1, 3, 1, 1, 1, 1], barre: { fret: 3, fromString: 0, toString: 5 } },
  { root: 7, rootLabel: "G", quality: "Maj7", frets: [3, 2, 0, 0, 0, 2], fingers: [3, 1, 0, 0, 0, 2] },
  { root: 7, rootLabel: "G", quality: "Sus2", frets: [3, 0, 0, 0, 3, 3], fingers: [2, 0, 0, 0, 3, 4] },
  { root: 7, rootLabel: "G", quality: "Sus4", frets: [3, 3, 0, 0, 1, 3], fingers: [2, 3, 0, 0, 1, 4] },
  { root: 7, rootLabel: "G", quality: "Add9", frets: [3, 2, 0, 2, 0, 3], fingers: [2, 1, 0, 3, 0, 4] },
  { root: 7, rootLabel: "G", quality: "5", frets: [3, 5, 5, "x", "x", "x"], fingers: [1, 3, 4, 0, 0, 0] },

  // ================= Ab / G# (8) =================
  { root: 8, rootLabel: "Ab", enharmonicLabel: "G#", quality: "Major", frets: [4, 6, 6, 5, 4, 4], fingers: [1, 3, 4, 2, 1, 1], barre: { fret: 4, fromString: 0, toString: 5 } },
  { root: 8, rootLabel: "Ab", enharmonicLabel: "G#", quality: "Minor", frets: [4, 6, 6, 4, 4, 4], fingers: [1, 3, 4, 1, 1, 1], barre: { fret: 4, fromString: 0, toString: 5 } },
  { root: 8, rootLabel: "Ab", enharmonicLabel: "G#", quality: "7th", frets: [4, 6, 4, 5, 4, 4], fingers: [1, 3, 1, 2, 1, 1], barre: { fret: 4, fromString: 0, toString: 5 } },
  { root: 8, rootLabel: "Ab", enharmonicLabel: "G#", quality: "Min7", frets: [4, 6, 4, 4, 4, 4], fingers: [1, 3, 1, 1, 1, 1], barre: { fret: 4, fromString: 0, toString: 5 } },
  { root: 8, rootLabel: "Ab", enharmonicLabel: "G#", quality: "Maj7", frets: [4, "x", 5, 5, 4, "x"], fingers: [1, 0, 3, 4, 2, 0] },
  { root: 8, rootLabel: "Ab", enharmonicLabel: "G#", quality: "Sus2", frets: ["x", "x", 6, 8, 9, 6], fingers: [0, 0, 1, 3, 4, 1], barre: { fret: 6, fromString: 2, toString: 5 } },
  { root: 8, rootLabel: "Ab", enharmonicLabel: "G#", quality: "Sus4", frets: [4, 6, 6, 6, 4, 4], fingers: [1, 2, 3, 4, 1, 1], barre: { fret: 4, fromString: 0, toString: 5 } },
  { root: 8, rootLabel: "Ab", enharmonicLabel: "G#", quality: "Add9", frets: ["x", "x", 6, 5, 4, 6], fingers: [0, 0, 3, 2, 1, 4] },
  { root: 8, rootLabel: "Ab", enharmonicLabel: "G#", quality: "5", frets: [4, 6, 6, "x", "x", "x"], fingers: [1, 3, 4, 0, 0, 0] },

  // ================= A (9) =================
  { root: 9, rootLabel: "A", quality: "Major", frets: ["x", 0, 2, 2, 2, 0], fingers: [0, 0, 1, 2, 3, 0], isQuickPick: true },
  { root: 9, rootLabel: "A", quality: "Minor", frets: ["x", 0, 2, 2, 1, 0], fingers: [0, 0, 2, 3, 1, 0], isQuickPick: true },
  { root: 9, rootLabel: "A", quality: "7th", frets: ["x", 0, 2, 0, 2, 0], fingers: [0, 0, 1, 0, 2, 0], isQuickPick: true },
  { root: 9, rootLabel: "A", quality: "Min7", frets: ["x", 0, 2, 0, 1, 0], fingers: [0, 0, 2, 0, 1, 0], isQuickPick: true },
  { root: 9, rootLabel: "A", quality: "Maj7", frets: ["x", 0, 2, 1, 2, 0], fingers: [0, 0, 2, 1, 3, 0] },
  { root: 9, rootLabel: "A", quality: "Sus2", frets: ["x", 0, 2, 2, 0, 0], fingers: [0, 0, 1, 2, 0, 0], isQuickPick: true },
  { root: 9, rootLabel: "A", quality: "Sus4", frets: ["x", 0, 2, 2, 3, 0], fingers: [0, 0, 1, 2, 3, 0] },
  { root: 9, rootLabel: "A", quality: "Add9", frets: ["x", 0, 2, 4, 2, 0], fingers: [0, 0, 1, 4, 2, 0] },
  { root: 9, rootLabel: "A", quality: "5", frets: ["x", 0, 2, 2, "x", "x"], fingers: [0, 0, 1, 2, 0, 0] },

  // ================= Bb / A# (10) =================
  { root: 10, rootLabel: "Bb", enharmonicLabel: "A#", quality: "Major", frets: ["x", 1, 3, 3, 3, 1], fingers: [0, 1, 2, 3, 4, 1], barre: { fret: 1, fromString: 1, toString: 5 } },
  { root: 10, rootLabel: "Bb", enharmonicLabel: "A#", quality: "Minor", frets: ["x", 1, 3, 3, 2, 1], fingers: [0, 1, 3, 4, 2, 1], barre: { fret: 1, fromString: 1, toString: 5 } },
  { root: 10, rootLabel: "Bb", enharmonicLabel: "A#", quality: "7th", frets: ["x", 1, 3, 1, 3, 1], fingers: [0, 1, 3, 1, 4, 1], barre: { fret: 1, fromString: 1, toString: 5 } },
  { root: 10, rootLabel: "Bb", enharmonicLabel: "A#", quality: "Min7", frets: ["x", 1, 3, 1, 2, 1], fingers: [0, 1, 3, 1, 2, 1], barre: { fret: 1, fromString: 1, toString: 5 } },
  { root: 10, rootLabel: "Bb", enharmonicLabel: "A#", quality: "Maj7", frets: ["x", 1, 3, 2, 3, 1], fingers: [0, 1, 3, 2, 4, 1], barre: { fret: 1, fromString: 1, toString: 5 } },
  { root: 10, rootLabel: "Bb", enharmonicLabel: "A#", quality: "Sus2", frets: ["x", 1, 3, 3, 1, 1], fingers: [0, 1, 3, 4, 1, 1], barre: { fret: 1, fromString: 1, toString: 5 } },
  { root: 10, rootLabel: "Bb", enharmonicLabel: "A#", quality: "Sus4", frets: ["x", 1, 3, 3, 4, 1], fingers: [0, 1, 2, 3, 4, 1], barre: { fret: 1, fromString: 1, toString: 5 } },
  { root: 10, rootLabel: "Bb", enharmonicLabel: "A#", quality: "Add9", frets: ["x", 1, 0, 3, 1, 1], fingers: [0, 1, 0, 4, 2, 3] },
  { root: 10, rootLabel: "Bb", enharmonicLabel: "A#", quality: "5", frets: ["x", 1, 3, 3, "x", "x"], fingers: [0, 1, 3, 4, 0, 0] },

  // ================= B (11) =================
  { root: 11, rootLabel: "B", quality: "Major", frets: ["x", 2, 4, 4, 4, 2], fingers: [0, 1, 2, 3, 4, 1], barre: { fret: 2, fromString: 1, toString: 5 } },
  { root: 11, rootLabel: "B", quality: "Minor", frets: ["x", 2, 4, 4, 3, 2], fingers: [0, 1, 3, 4, 2, 1], barre: { fret: 2, fromString: 1, toString: 5 }, isQuickPick: true },
  { root: 11, rootLabel: "B", quality: "7th", frets: ["x", 2, 1, 2, 0, 2], fingers: [0, 2, 1, 3, 0, 4] },
  { root: 11, rootLabel: "B", quality: "Min7", frets: ["x", 2, 4, 2, 3, 2], fingers: [0, 1, 3, 1, 2, 1], barre: { fret: 2, fromString: 1, toString: 5 } },
  { root: 11, rootLabel: "B", quality: "Maj7", frets: ["x", 2, 4, 3, 4, 2], fingers: [0, 1, 3, 2, 4, 1], barre: { fret: 2, fromString: 1, toString: 5 } },
  { root: 11, rootLabel: "B", quality: "Sus2", frets: ["x", 2, 4, 4, 2, 2], fingers: [0, 1, 3, 4, 1, 1], barre: { fret: 2, fromString: 1, toString: 5 } },
  { root: 11, rootLabel: "B", quality: "Sus4", frets: ["x", 2, 4, 4, 5, 2], fingers: [0, 1, 2, 3, 4, 1], barre: { fret: 2, fromString: 1, toString: 5 } },
  { root: 11, rootLabel: "B", quality: "Add9", frets: ["x", 2, 1, 4, 2, 2], fingers: [0, 2, 1, 4, 3, 3] },
  { root: 11, rootLabel: "B", quality: "5", frets: ["x", 2, 4, 4, "x", "x"], fingers: [0, 1, 3, 4, 0, 0] },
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
 * Mentranspose chord sejumlah semitone (mis. -capoFret untuk mendapatkan
 * bentuk kunci relatif terhadap Capo dari nada konser yang terdengar).
 */
export function transposeChord(
  chord: ChordDefinition,
  semitones: number
): ChordDefinition {
  const normalizedShift = ((semitones % 12) + 12) % 12;
  if (normalizedShift === 0) return chord;

  const targetRoot = (chord.root + normalizedShift) % 12;
  const suffix = chord.name.slice(chord.rootName.length);
  const targetId = `${DISPLAY_ROOT_NAMES[targetRoot]}${suffix}`;
  return CHORD_BY_ID[targetId] ?? chord;
}

/**
 * Menghasilkan vektor chroma realistis (0..1) untuk simulasi chord tanpa mikrofon.
 */
export function buildSimulatedChroma(chord: ChordDefinition): number[] {
  const chroma = new Array<number>(12).fill(0.02);

  chord.chromaNotes.forEach((pc, idx) => {
    if (idx === 0) {
      chroma[pc] = 1.0; // Root paling kuat
    } else if (idx === 1) {
      chroma[pc] = 0.85; // 3rd / 2nd / 4th / 5th (power chord)
    } else if (idx === 2) {
      chroma[pc] = 0.78; // 5th
    } else {
      chroma[pc] = 0.76; // 7th / maj7 / add9
    }

    const harmonicFifth = (pc + 7) % 12;
    if (!chord.chromaNotes.includes(harmonicFifth)) {
      chroma[harmonicFifth] = Math.max(chroma[harmonicFifth], 0.12);
    }
  });

  return chroma;
}
