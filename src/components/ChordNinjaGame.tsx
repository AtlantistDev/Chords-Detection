"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Flame,
  Gamepad2,
  Heart,
  Mic,
  Play,
  RotateCcw,
  Settings2,
  Sparkles,
  Swords,
  Timer,
  Trophy,
  Volume2,
  VolumeX,
} from "lucide-react";
import { CHORD_BY_ID, CHORD_DICTIONARY, ChordDefinition } from "@/lib/chords";
import { FretboardDiagram } from "@/components/FretboardDiagram";

interface ChordNinjaGameProps {
  detectedChord: ChordDefinition | null; // Sudah menyesuaikan Capo bila aktif
  concertChord: ChordDefinition | null;
  capoFret: number;
  isListening: boolean;
  onStartMicrophone: () => void;
  onSimulateChord: (chord: ChordDefinition) => void;
}

type PresetKey = "basic-pop" | "basic-all" | "plus-7th" | "all-108" | "custom";
type SpawnOrderMode = "random" | "sequence";
type DifficultySpeed = "santai" | "normal" | "cepat";
type GameRuleMode = "classic" | "zen";
type GamePhase = "setup" | "playing" | "gameover";

interface FruitKind {
  name: string;
  outer: string;
  inner: string;
  rind: string;
  juice: string;
  radius: number;
}

interface ActiveFruit {
  id: number;
  chord: ChordDefinition;
  kind: FruitKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  vr: number;
  slashed: boolean;
}

interface SlicedHalf {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rotation: number;
  vr: number;
  side: -1 | 1;
  kind: FruitKind;
  alpha: number;
}

interface JuiceParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
}

interface SlashTrail {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alpha: number;
}

interface FloatingPopup {
  x: number;
  y: number;
  text: string;
  subtext?: string;
  color: string;
  alpha: number;
}

interface SplatterStain {
  x: number;
  y: number;
  radius: number;
  color: string;
  alpha: number;
}

const FRUIT_KINDS: FruitKind[] = [
  {
    name: "Semangka",
    outer: "#15803d",
    inner: "#ef4444",
    rind: "#bbf7d0",
    juice: "#f87171",
    radius: 40,
  },
  {
    name: "Jeruk",
    outer: "#ea580c",
    inner: "#fb923c",
    rind: "#fed7aa",
    juice: "#fdba74",
    radius: 35,
  },
  {
    name: "Apel",
    outer: "#b91c1c",
    inner: "#fef3c7",
    rind: "#fca5a5",
    juice: "#ef4444",
    radius: 34,
  },
  {
    name: "Kiwi",
    outer: "#65a30d",
    inner: "#84cc16",
    rind: "#d9f99d",
    juice: "#a3e635",
    radius: 33,
  },
  {
    name: "Buah Naga",
    outer: "#be185d",
    inner: "#f43f5e",
    rind: "#fbcfe8",
    juice: "#fb7185",
    radius: 37,
  },
  {
    name: "Lemon",
    outer: "#ca8a04",
    inner: "#facc15",
    rind: "#fef08a",
    juice: "#fde047",
    radius: 33,
  },
];

const PRESET_CHORD_IDS: Record<Exclude<PresetKey, "all-108" | "custom">, string[]> =
  {
    "basic-pop": ["C", "G", "Am", "F", "D", "Em"],
    "basic-all": ["C", "D", "E", "F", "G", "A", "Am", "Dm", "Em"],
    "plus-7th": [
      "C",
      "G",
      "D",
      "Em",
      "Am",
      "F",
      "G7",
      "C7",
      "D7",
      "E7",
      "A7",
      "Am7",
    ],
  };

const SPEED_CONFIG: Record<
  DifficultySpeed,
  {
    label: string;
    gravity: number;
    spawnMs: number;
    maxSimultaneous: number;
    vyRange: [number, number];
  }
> = {
  santai: {
    label: "Santai (Pemula)",
    gravity: 230,
    spawnMs: 2800,
    maxSimultaneous: 2,
    vyRange: [-510, -445],
  },
  normal: {
    label: "Normal",
    gravity: 330,
    spawnMs: 2100,
    maxSimultaneous: 3,
    vyRange: [-600, -520],
  },
  cepat: {
    label: "Cepat (Pro)",
    gravity: 440,
    spawnMs: 1450,
    maxSimultaneous: 4,
    vyRange: [-690, -595],
  },
};

const CANVAS_W = 920;
const CANVAS_H = 490;
const HIGH_SCORE_STORAGE_KEY = "fretsense_chord_ninja_highscore";

function playKatanaSliceSfx(combo: number): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    // Suara tebasan katana (filtered noise sweep) + chime skor
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    const baseFreq = Math.min(1100, 440 + combo * 45);
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.65, now + 0.09);

    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.15);

    setTimeout(() => {
      if (ctx.state !== "closed") {
        void ctx.close().catch(() => undefined);
      }
    }, 240);
  } catch {
    // Abaikan jika browser memblokir efek suara
  }
}

export function ChordNinjaGame({
  detectedChord,
  concertChord,
  capoFret,
  isListening,
  onStartMicrophone,
  onSimulateChord,
}: ChordNinjaGameProps) {
  const [phase, setPhase] = useState<GamePhase>("setup");
  const [preset, setPreset] = useState<PresetKey>("basic-pop");
  const [customChordIds, setCustomChordIds] = useState<string[]>([
    "C",
    "G",
    "Am",
    "F",
  ]);
  const [orderMode, setOrderMode] = useState<SpawnOrderMode>("random");
  const [speed, setSpeed] = useState<DifficultySpeed>("santai");
  const [ruleMode, setRuleMode] = useState<GameRuleMode>("classic");
  const [showFingeringHint, setShowFingeringHint] = useState<boolean>(true);
  const [sfxEnabled, setSfxEnabled] = useState<boolean>(false);

  const [score, setScore] = useState<number>(0);
  const [highScore, setHighScore] = useState<number>(0);
  const [lives, setLives] = useState<number>(3);
  const [combo, setCombo] = useState<number>(0);
  const [bestCombo, setBestCombo] = useState<number>(0);
  const [slashedCount, setSlashedCount] = useState<number>(0);
  const [timeLeftSec, setTimeLeftSec] = useState<number>(90);
  const [lastSlashedChord, setLastSlashedChord] =
    useState<ChordDefinition | null>(null);
  const [nextTargetChord, setNextTargetChord] =
    useState<ChordDefinition | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fruitsRef = useRef<ActiveFruit[]>([]);
  const halvesRef = useRef<SlicedHalf[]>([]);
  const particlesRef = useRef<JuiceParticle[]>([]);
  const trailsRef = useRef<SlashTrail[]>([]);
  const popupsRef = useRef<FloatingPopup[]>([]);
  const stainsRef = useRef<SplatterStain[]>([]);

  const nextIdRef = useRef<number>(1);
  const lastSpawnMsRef = useRef<number>(0);
  const seqIndexRef = useRef<number>(0);
  const scoreRef = useRef<number>(0);
  const livesRef = useRef<number>(3);
  const comboRef = useRef<number>(0);
  const bestComboRef = useRef<number>(0);
  const slashedCountRef = useRef<number>(0);
  const endTimeMsRef = useRef<number>(0);
  const lastHandledChordIdRef = useRef<string | null>(null);
  const lastSlashAtMsRef = useRef<number>(0);
  const sfxEnabledRef = useRef<boolean>(false);

  useEffect(() => {
    sfxEnabledRef.current = sfxEnabled;
  }, [sfxEnabled]);

  // Baca High Score dari localStorage secara aman terhadap SSR
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(HIGH_SCORE_STORAGE_KEY);
      if (saved) {
        const parsed = Number(saved);
        if (Number.isFinite(parsed) && parsed > 0) {
          requestAnimationFrame(() => setHighScore(parsed));
        }
      }
    } catch {
      // Abaikan bila localStorage tidak tersedia
    }
  }, []);

  const activeChordPool = useMemo<ChordDefinition[]>(() => {
    if (preset === "all-108") {
      return CHORD_DICTIONARY;
    }
    if (preset === "custom") {
      const picked = customChordIds
        .map((id) => CHORD_BY_ID[id])
        .filter((c): c is ChordDefinition => Boolean(c));
      return picked.length > 0 ? picked : [CHORD_BY_ID["C"], CHORD_BY_ID["G"]];
    }
    return PRESET_CHORD_IDS[preset]
      .map((id) => CHORD_BY_ID[id])
      .filter((c): c is ChordDefinition => Boolean(c));
  }, [customChordIds, preset]);

  const activePoolRef = useRef<ChordDefinition[]>(activeChordPool);
  useEffect(() => {
    activePoolRef.current = activeChordPool;
  }, [activeChordPool]);

  const quickPadChords = useMemo(
    () => activeChordPool.slice(0, 12),
    [activeChordPool]
  );

  const toggleCustomChord = (id: string) => {
    setCustomChordIds((prev) => {
      if (prev.includes(id)) {
        if (prev.length <= 2) return prev; // Minimal 2 chord
        return prev.filter((item) => item !== id);
      }
      return [...prev, id];
    });
  };

  const resetWorld = useCallback(() => {
    fruitsRef.current = [];
    halvesRef.current = [];
    particlesRef.current = [];
    trailsRef.current = [];
    popupsRef.current = [];
    stainsRef.current = [];
    nextIdRef.current = 1;
    seqIndexRef.current = 0;
    scoreRef.current = 0;
    livesRef.current = 3;
    comboRef.current = 0;
    bestComboRef.current = 0;
    slashedCountRef.current = 0;
    lastHandledChordIdRef.current = null;
    lastSlashAtMsRef.current = 0;

    setScore(0);
    setLives(3);
    setCombo(0);
    setBestCombo(0);
    setSlashedCount(0);
    setTimeLeftSec(90);
    setLastSlashedChord(null);
    setNextTargetChord(activePoolRef.current[0] ?? null);
  }, []);

  const finishGame = useCallback(() => {
    setPhase("gameover");
    setHighScore((prev) => {
      const nextBest = Math.max(prev, scoreRef.current);
      try {
        window.localStorage.setItem(HIGH_SCORE_STORAGE_KEY, String(nextBest));
      } catch {
        // Abaikan error penyimpanan
      }
      return nextBest;
    });
  }, []);

  const startGame = () => {
    resetWorld();
    const now = performance.now();
    lastSpawnMsRef.current = now - 1600; // Langsung lempar buah pertama cepat
    endTimeMsRef.current = now + 90_000;
    setPhase("playing");
  };

  const spawnFruit = useCallback(() => {
    const pool = activePoolRef.current;
    if (pool.length === 0) return;

    let chosenChord: ChordDefinition;
    if (orderMode === "sequence") {
      chosenChord = pool[seqIndexRef.current % pool.length];
      seqIndexRef.current += 1;
    } else {
      chosenChord = pool[Math.floor(Math.random() * pool.length)];
    }

    const kind = FRUIT_KINDS[Math.floor(Math.random() * FRUIT_KINDS.length)];
    const cfg = SPEED_CONFIG[speed];

    const x = 110 + Math.random() * (CANVAS_W - 220);
    const centerBias = (CANVAS_W / 2 - x) * (0.28 + Math.random() * 0.28);
    const vx = centerBias + (Math.random() - 0.5) * 90;
    const vy =
      cfg.vyRange[0] + Math.random() * (cfg.vyRange[1] - cfg.vyRange[0]);

    fruitsRef.current.push({
      id: nextIdRef.current++,
      chord: chosenChord,
      kind,
      x,
      y: CANVAS_H + kind.radius,
      vx,
      vy,
      rotation: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 3.2,
      slashed: false,
    });
  }, [orderMode, speed]);

  // Fungsi tebas buah berdasarkan chord yang dimainkan gitar (atau tombol simulasi)
  const triggerChordSlash = useCallback(
    (playedChord: ChordDefinition) => {
      if (phase !== "playing") return;

      const matching = fruitsRef.current.filter(
        (f) => !f.slashed && f.chord.id === playedChord.id
      );
      if (matching.length === 0) return;

      const now = performance.now();
      const withinCombo = now - lastSlashAtMsRef.current <= 3400;
      const nextCombo = withinCombo
        ? comboRef.current + matching.length
        : matching.length;
      comboRef.current = nextCombo;
      lastSlashAtMsRef.current = now;

      if (nextCombo > bestComboRef.current) {
        bestComboRef.current = nextCombo;
        setBestCombo(nextCombo);
      }
      setCombo(nextCombo);

      const multiBonus = matching.length > 1 ? matching.length * 40 : 0;
      const comboBonus = Math.min(150, (nextCombo - 1) * 15);
      const earned = matching.length * 100 + multiBonus + comboBonus;

      scoreRef.current += earned;
      slashedCountRef.current += matching.length;
      setScore(scoreRef.current);
      setSlashedCount(slashedCountRef.current);
      setLastSlashedChord(playedChord);

      if (sfxEnabledRef.current) {
        playKatanaSliceSfx(nextCombo);
      }

      matching.forEach((fruit) => {
        fruit.slashed = true;

        // Jejak tebasan katana menyilang tepat di buah
        const angle = -0.45 + (Math.random() - 0.5) * 0.7;
        const len = 115;
        trailsRef.current.push({
          x1: fruit.x - Math.cos(angle) * len,
          y1: fruit.y - Math.sin(angle) * len,
          x2: fruit.x + Math.cos(angle) * len,
          y2: fruit.y + Math.sin(angle) * len,
          alpha: 1,
        });

        // Belah buah menjadi 2 bagian kiri & kanan
        for (const side of [-1, 1] as const) {
          halvesRef.current.push({
            x: fruit.x + side * 8,
            y: fruit.y,
            vx: fruit.vx + side * (95 + Math.random() * 55),
            vy: fruit.vy - 40,
            rotation: fruit.rotation,
            vr: side * (2.5 + Math.random() * 2),
            side,
            kind: fruit.kind,
            alpha: 1,
          });
        }

        // Percikan jus buah
        for (let p = 0; p < 14; p += 1) {
          const pAngle = Math.random() * Math.PI * 2;
          const pSpeed = 90 + Math.random() * 240;
          particlesRef.current.push({
            x: fruit.x,
            y: fruit.y,
            vx: Math.cos(pAngle) * pSpeed,
            vy: Math.sin(pAngle) * pSpeed - 40,
            radius: 3 + Math.random() * 5,
            color: fruit.kind.juice,
            alpha: 1,
          });
        }

        // Noda jus di papan kayu latar
        stainsRef.current.push({
          x: fruit.x,
          y: fruit.y,
          radius: fruit.kind.radius * 1.15,
          color: fruit.kind.juice,
          alpha: 0.24,
        });
        if (stainsRef.current.length > 14) {
          stainsRef.current.shift();
        }

        popupsRef.current.push({
          x: fruit.x,
          y: fruit.y - 24,
          text: `+${Math.round(earned / matching.length)}`,
          subtext:
            nextCombo >= 2
              ? `${playedChord.name} · ${nextCombo}x COMBO!`
              : `${playedChord.name} SLASH!`,
          color: nextCombo >= 3 ? "#fbbf24" : "#4ade80",
          alpha: 1,
        });
      });

      // Hapus buah yang sudah ditebas
      fruitsRef.current = fruitsRef.current.filter((f) => !f.slashed);
    },
    [phase]
  );

  // Dengarkan chord real-time dari mikrofon
  useEffect(() => {
    if (phase !== "playing") return;
    if (!detectedChord) {
      lastHandledChordIdRef.current = null;
      return;
    }

    // Tebas buah yang cocok (bahkan jika 2 buah berurutan punya chord sama, tiap kemunculan baru di frame bisa ditebas!)
    const hasMatchOnScreen = fruitsRef.current.some(
      (f) => !f.slashed && f.chord.id === detectedChord.id
    );
    if (hasMatchOnScreen) {
      triggerChordSlash(detectedChord);
      lastHandledChordIdRef.current = detectedChord.id;
    }
  }, [detectedChord, phase, triggerChordSlash]);

  // Game Loop 60fps HTML5 Canvas
  useEffect(() => {
    if (phase !== "playing") return;

    let rafId = 0;
    let prevTime = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;

      const cfg = SPEED_CONFIG[speed];

      // Cek timer Zen Mode
      if (ruleMode === "zen") {
        const remaining = Math.max(
          0,
          Math.ceil((endTimeMsRef.current - now) / 1000)
        );
        setTimeLeftSec(remaining);
        if (remaining <= 0) {
          finishGame();
          return;
        }
      }

      // Spawn buah sesuai interval & batas simultan
      const activeCount = fruitsRef.current.length;
      if (
        activeCount === 0 ||
        (now - lastSpawnMsRef.current >= cfg.spawnMs &&
          activeCount < cfg.maxSimultaneous)
      ) {
        spawnFruit();
        lastSpawnMsRef.current = now;
      }

      // Update fisika buah aktif
      const keptFruits: ActiveFruit[] = [];
      let missedThisFrame = 0;

      for (const f of fruitsRef.current) {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.vy += cfg.gravity * dt;
        f.rotation += f.vr * dt;

        // Pantulkan halus dari dinding kiri/kanan agar tetap terlihat di arena
        if (f.x < f.kind.radius + 16) {
          f.x = f.kind.radius + 16;
          f.vx = Math.abs(f.vx);
        } else if (f.x > CANVAS_W - f.kind.radius - 16) {
          f.x = CANVAS_W - f.kind.radius - 16;
          f.vx = -Math.abs(f.vx);
        }

        if (f.y > CANVAS_H + f.kind.radius + 36 && f.vy > 0) {
          missedThisFrame += 1;
        } else {
          keptFruits.push(f);
        }
      }
      fruitsRef.current = keptFruits;

      // Update target buah terdekat untuk hint jari gitar
      if (fruitsRef.current.length > 0) {
        const priorityFruit = [...fruitsRef.current].sort((a, b) => b.y - a.y)[0];
        setNextTargetChord((prev) =>
          prev?.id === priorityFruit.chord.id ? prev : priorityFruit.chord
        );
      }

      if (missedThisFrame > 0) {
        comboRef.current = 0;
        setCombo(0);
        if (ruleMode === "classic") {
          livesRef.current = Math.max(0, livesRef.current - missedThisFrame);
          setLives(livesRef.current);
          if (livesRef.current <= 0) {
            finishGame();
            return;
          }
        }
      }

      // Update belahan buah, partikel jus, jejak katana, popup, dan noda papan
      halvesRef.current = halvesRef.current
        .map((h) => ({
          ...h,
          x: h.x + h.vx * dt,
          y: h.y + h.vy * dt,
          vy: h.vy + (cfg.gravity + 160) * dt,
          rotation: h.rotation + h.vr * dt,
          alpha: h.alpha - dt * 0.55,
        }))
        .filter((h) => h.alpha > 0 && h.y < CANVAS_H + 80);

      particlesRef.current = particlesRef.current
        .map((p) => ({
          ...p,
          x: p.x + p.vx * dt,
          y: p.y + p.vy * dt,
          vy: p.vy + 420 * dt,
          alpha: p.alpha - dt * 1.45,
        }))
        .filter((p) => p.alpha > 0);

      trailsRef.current = trailsRef.current
        .map((t) => ({ ...t, alpha: t.alpha - dt * 3.8 }))
        .filter((t) => t.alpha > 0);

      popupsRef.current = popupsRef.current
        .map((pop) => ({
          ...pop,
          y: pop.y - 46 * dt,
          alpha: pop.alpha - dt * 1.1,
        }))
        .filter((pop) => pop.alpha > 0);

      stainsRef.current = stainsRef.current
        .map((s) => ({ ...s, alpha: s.alpha - dt * 0.03 }))
        .filter((s) => s.alpha > 0.01);

      // Render Arena Dojo ke Canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (ctx) {
        // Latar papan kayu dojo gelap yang kontras
        const bgGrad = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
        bgGrad.addColorStop(0, "#191218");
        bgGrad.addColorStop(0.5, "#15111e");
        bgGrad.addColorStop(1, "#0d0b16");
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

        // Garis papan kayu horizontal halus
        ctx.strokeStyle = "rgba(255, 255, 255, 0.035)";
        ctx.lineWidth = 1.5;
        for (let py = 68; py < CANVAS_H; py += 78) {
          ctx.beginPath();
          ctx.moveTo(0, py);
          ctx.lineTo(CANVAS_W, py);
          ctx.stroke();
        }

        // Noda percikan jus
        for (const s of stainsRef.current) {
          ctx.save();
          ctx.globalAlpha = s.alpha;
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Belahan buah tertebas
        for (const h of halvesRef.current) {
          ctx.save();
          ctx.globalAlpha = h.alpha;
          ctx.translate(h.x, h.y);
          ctx.rotate(h.rotation);

          ctx.beginPath();
          if (h.side === -1) {
            ctx.arc(0, 0, h.kind.radius, Math.PI * 0.5, Math.PI * 1.5);
          } else {
            ctx.arc(0, 0, h.kind.radius, -Math.PI * 0.5, Math.PI * 0.5);
          }
          ctx.closePath();
          ctx.fillStyle = h.kind.inner;
          ctx.fill();
          ctx.lineWidth = 5;
          ctx.strokeStyle = h.kind.outer;
          ctx.stroke();
          ctx.restore();
        }

        // Buah utuh dengan badge chord besar & jelas
        for (const f of fruitsRef.current) {
          ctx.save();
          ctx.translate(f.x, f.y);

          // Bayangan lembut
          ctx.beginPath();
          ctx.arc(0, 5, f.kind.radius + 2, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
          ctx.fill();

          // Badan buah berotasi
          ctx.save();
          ctx.rotate(f.rotation);
          const fruitGrad = ctx.createRadialGradient(
            -f.kind.radius * 0.3,
            -f.kind.radius * 0.3,
            4,
            0,
            0,
            f.kind.radius
          );
          fruitGrad.addColorStop(0, f.kind.rind);
          fruitGrad.addColorStop(0.32, f.kind.inner);
          fruitGrad.addColorStop(1, f.kind.outer);
          ctx.beginPath();
          ctx.arc(0, 0, f.kind.radius, 0, Math.PI * 2);
          ctx.fillStyle = fruitGrad;
          ctx.fill();
          ctx.lineWidth = 3;
          ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
          ctx.stroke();

          // Tangkai daun kecil
          ctx.fillStyle = "#4ade80";
          ctx.beginPath();
          ctx.ellipse(0, -f.kind.radius - 2, 8, 4, -0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();

          // Badge Chord di tengah buah (tidak ikut terbalik agar selalu terbaca!)
          ctx.fillStyle = "rgba(9, 9, 20, 0.84)";
          ctx.beginPath();
          ctx.roundRect(-29, -18, 58, 36, 10);
          ctx.fill();
          ctx.lineWidth = 1.8;
          ctx.strokeStyle = "rgba(248, 250, 252, 0.55)";
          ctx.stroke();

          ctx.fillStyle = "#f8fafc";
          ctx.font =
            f.chord.name.length >= 4
              ? "700 15px 'Space Grotesk', system-ui, sans-serif"
              : "700 22px 'Space Grotesk', system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(f.chord.name, 0, 1);

          ctx.restore();
        }

        // Partikel jus
        for (const p of particlesRef.current) {
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Jejak tebasan katana bercahaya
        for (const t of trailsRef.current) {
          ctx.save();
          ctx.globalAlpha = t.alpha;
          ctx.strokeStyle = "#38bdf8";
          ctx.lineWidth = 8;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(t.x1, t.y1);
          ctx.lineTo(t.x2, t.y2);
          ctx.stroke();

          ctx.strokeStyle = "#ffffff";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(t.x1, t.y1);
          ctx.lineTo(t.x2, t.y2);
          ctx.stroke();
          ctx.restore();
        }

        // Teks popup skor & combo
        for (const pop of popupsRef.current) {
          ctx.save();
          ctx.globalAlpha = pop.alpha;
          ctx.textAlign = "center";
          ctx.fillStyle = pop.color;
          ctx.font = "700 22px 'Space Grotesk', system-ui, sans-serif";
          ctx.fillText(pop.text, pop.x, pop.y);
          if (pop.subtext) {
            ctx.fillStyle = "#f8fafc";
            ctx.font = "600 12px 'JetBrains Mono', monospace";
            ctx.fillText(pop.subtext, pop.x, pop.y + 18);
          }
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [finishGame, phase, ruleMode, spawnFruit, speed]);

  // Shortcut keyboard 1-9 untuk menebas cepat saat uji tanpa gitar
  useEffect(() => {
    if (phase !== "playing") return;
    const onKeyDown = (e: KeyboardEvent) => {
      const num = Number(e.key);
      if (num >= 1 && num <= 9 && quickPadChords[num - 1]) {
        const chord = quickPadChords[num - 1];
        onSimulateChord(chord);
        triggerChordSlash(chord);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onSimulateChord, phase, quickPadChords, triggerChordSlash]);

  const handleManualPadSlash = (chord: ChordDefinition) => {
    onSimulateChord(chord);
    triggerChordSlash(chord);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Game HUD Header */}
      <div className="rounded-2xl border border-indigo-400/15 bg-[#111224] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-500/15 border border-amber-400/35 text-amber-300">
            <Swords className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-heading text-base sm:text-lg font-bold text-slate-50">
              Chord Ninja Dojo
            </h2>
            <p className="text-xs text-slate-400">
              Mainkan kunci gitar yang tertulis di buah untuk menebasnya di udara
            </p>
          </div>
        </div>

        {/* Live Stats Strip */}
        <div className="flex flex-wrap items-center gap-2.5 sm:gap-3">
          <div className="rounded-xl bg-[#0a0b18] border border-slate-800 px-3 py-1.5 font-mono text-xs tabular-nums">
            <span className="text-slate-400">Skor: </span>
            <strong className="text-emerald-300 text-sm">{score}</strong>
          </div>

          <div className="rounded-xl bg-[#0a0b18] border border-slate-800 px-3 py-1.5 font-mono text-xs tabular-nums inline-flex items-center gap-1.5">
            <Flame
              className={`h-3.5 w-3.5 ${
                combo >= 2 ? "text-amber-400" : "text-slate-600"
              }`}
              aria-hidden="true"
            />
            <span className="text-slate-200">{combo}x</span>
          </div>

          <div className="rounded-xl bg-[#0a0b18] border border-slate-800 px-3 py-1.5 font-mono text-xs tabular-nums inline-flex items-center gap-1.5">
            <Trophy className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
            <span className="text-amber-200">{highScore}</span>
          </div>

          {ruleMode === "classic" ? (
            <div
              className="rounded-xl bg-[#0a0b18] border border-slate-800 px-3 py-1.5 inline-flex items-center gap-1"
              aria-label={`Sisa nyawa ${lives} dari 3`}
            >
              {[1, 2, 3].map((h) => (
                <Heart
                  key={h}
                  className={`h-4 w-4 ${
                    h <= lives
                      ? "fill-rose-500 text-rose-500"
                      : "text-slate-700"
                  }`}
                  aria-hidden="true"
                />
              ))}
            </div>
          ) : (
            <div className="rounded-xl bg-[#0a0b18] border border-slate-800 px-3 py-1.5 font-mono text-xs tabular-nums inline-flex items-center gap-1.5">
              <Timer className="h-3.5 w-3.5 text-sky-400" aria-hidden="true" />
              <span className="text-sky-200">{timeLeftSec}s</span>
            </div>
          )}

          <button
            type="button"
            onClick={() => setSfxEnabled((v) => !v)}
            className={`rounded-xl border px-2.5 py-1.5 text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
              sfxEnabled
                ? "bg-indigo-500/20 border-indigo-400/40 text-indigo-200"
                : "bg-[#0a0b18] border-slate-800 text-slate-400"
            }`}
          >
            {sfxEnabled ? (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">SFX</span>
          </button>
        </div>
      </div>

      {/* Arena Utama + Panel Bantuan Fretboard */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Arena Canvas Dojo */}
        <div className="lg:col-span-8 flex flex-col gap-4">
          <div className="relative rounded-2xl border border-indigo-400/20 bg-[#0d0b16] overflow-hidden shadow-[0_22px_55px_rgba(3,4,15,0.7)]">
            <canvas
              ref={canvasRef}
              width={CANVAS_W}
              height={CANVAS_H}
              className="w-full h-auto block aspect-[920/490]"
            />

            {/* Status Chord Live di Sudut Atas Arena saat Playing */}
            {phase === "playing" && (
              <div className="pointer-events-none absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                <div className="rounded-xl bg-[#090914]/85 backdrop-blur border border-indigo-400/25 px-3 py-1.5 text-xs flex items-center gap-2">
                  <span className="text-slate-400">Gitar Anda:</span>
                  <span
                    translate="no"
                    className={`notranslate font-heading text-sm font-bold ${
                      detectedChord ? "text-emerald-300" : "text-slate-500"
                    }`}
                  >
                    {detectedChord ? detectedChord.name : "—"}
                  </span>
                  {capoFret > 0 && concertChord && (
                    <span className="font-mono text-[10px] text-amber-300">
                      (Capo {capoFret})
                    </span>
                  )}
                </div>

                {lastSlashedChord && (
                  <div className="rounded-xl bg-emerald-500/20 border border-emerald-400/45 px-3 py-1 font-mono text-xs text-emerald-200">
                    Tebasan terakhir: {lastSlashedChord.name}
                  </div>
                )}
              </div>
            )}

            {/* Overlay Setup Menu */}
            {phase === "setup" && (
              <div className="absolute inset-0 bg-[#090914]/88 backdrop-blur-sm p-5 sm:p-8 flex flex-col items-center justify-center text-center gap-5">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-500/25 to-emerald-500/25 border border-amber-400/40 text-amber-300">
                  <Gamepad2 className="h-7 w-7" aria-hidden="true" />
                </div>

                <div className="max-w-md">
                  <h3 className="font-heading text-2xl sm:text-3xl font-bold text-slate-50">
                    Siap Tebas Buah Pakai Gitar?
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-300 mt-1.5">
                    Pilih set chord di bawah ({activeChordPool.length} kunci aktif:{" "}
                    <span translate="no" className="notranslate text-emerald-300 font-mono">
                      {activeChordPool
                        .slice(0, 6)
                        .map((c) => c.name)
                        .join(", ")}
                      {activeChordPool.length > 6 ? "..." : ""}
                    </span>
                    ). Mainkan kuncinya di gitar atau pakai pad simulasi cepat.
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3">
                  {!isListening && (
                    <button
                      type="button"
                      onClick={onStartMicrophone}
                      className="h-11 px-4 rounded-xl border border-indigo-400/35 bg-indigo-500/15 hover:bg-indigo-500/25 text-indigo-100 text-xs sm:text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Mic className="h-4 w-4" aria-hidden="true" />
                      <span>Aktifkan Mikrofon Dulu</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={startGame}
                    className="h-11 px-6 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-sm inline-flex items-center gap-2 shadow-[0_0_25px_rgba(34,197,94,0.4)] cursor-pointer"
                  >
                    <Play className="h-4 w-4" aria-hidden="true" />
                    <span>Mulai Main Sekarang</span>
                  </button>
                </div>
              </div>
            )}

            {/* Overlay Game Over */}
            {phase === "gameover" && (
              <div className="absolute inset-0 bg-[#090914]/90 backdrop-blur-sm p-6 flex flex-col items-center justify-center text-center gap-4">
                <span className="rounded-full bg-amber-400/15 border border-amber-400/40 px-3 py-1 font-mono text-xs font-semibold text-amber-300">
                  Permainan Selesai
                </span>
                <h3 className="font-heading text-3xl sm:text-4xl font-bold text-slate-50">
                  Skor Akhir: {score}
                </h3>
                <div className="flex flex-wrap items-center justify-center gap-4 font-mono text-xs text-slate-300">
                  <span>Buah Tertebas: {slashedCount}</span>
                  <span>·</span>
                  <span>Combo Terbaik: {bestCombo}x</span>
                  <span>·</span>
                  <span className="text-amber-300">Rekor: {highScore}</span>
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
                  <button
                    type="button"
                    onClick={() => setPhase("setup")}
                    className="h-10 px-4 rounded-xl border border-indigo-400/30 bg-[#111224] hover:border-indigo-400/60 text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    Ubah Pengaturan Chord
                  </button>
                  <button
                    type="button"
                    onClick={startGame}
                    className="h-10 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-sm font-bold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    <span>Main Lagi</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Kontrol Bar di Bawah Canvas: Pad Tebas Cepat (Tanpa Mic / Keyboard 1-9) */}
          <div className="rounded-2xl border border-indigo-400/15 bg-[#111224] p-4 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-medium text-slate-300 inline-flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                Pad Tebas Cepat (Klik atau tekan tombol angka 1–9 di keyboard)
              </span>
              {phase === "playing" && (
                <button
                  type="button"
                  onClick={() => setPhase("setup")}
                  className="text-xs text-rose-300 hover:text-rose-200 underline underline-offset-2 cursor-pointer"
                >
                  Hentikan &amp; Atur Ulang
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
              {quickPadChords.map((chord, idx) => (
                <button
                  key={`pad-${chord.id}`}
                  type="button"
                  onClick={() => handleManualPadSlash(chord)}
                  className="rounded-xl border border-slate-800 bg-[#0a0b18] hover:border-emerald-400/60 hover:bg-emerald-500/10 px-3 py-2 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span
                      translate="no"
                      className="notranslate font-heading text-sm font-bold text-slate-100"
                    >
                      {chord.name}
                    </span>
                    {idx < 9 && (
                      <span className="font-mono text-[10px] text-slate-500">
                        [{idx + 1}]
                      </span>
                    )}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Kolom Kanan: Pengaturan Chord Game + Hint Posisi Jari Target */}
        <div className="lg:col-span-4 flex flex-col gap-6">
          {/* Bantuan Posisi Jari Target Buah */}
          <div className="rounded-2xl border border-indigo-400/15 bg-[#111224] p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-100 font-heading">
                  Panduan Kunci Target
                </h3>
                <p className="text-xs text-slate-400">
                  {nextTargetChord
                    ? `Target terdekat: ${nextTargetChord.fullName}`
                    : "Posisi jari buah target muncul di sini"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFingeringHint((v) => !v)}
                className="rounded-lg border border-slate-800 bg-[#0a0b18] px-2.5 py-1 text-[11px] text-slate-300 cursor-pointer"
              >
                {showFingeringHint ? "Sembunyikan" : "Tampilkan"}
              </button>
            </div>

            {showFingeringHint && (
              <FretboardDiagram
                chord={nextTargetChord}
                capoFret={capoFret}
              />
            )}
          </div>

          {/* Panel Pengaturan Game & Pilihan Chord */}
          <div className="rounded-2xl border border-indigo-400/15 bg-[#111224] p-5 flex flex-col gap-4">
            <div className="flex items-center gap-2">
              <Settings2 className="h-4 w-4 text-indigo-400" aria-hidden="true" />
              <h3 className="text-sm font-semibold text-slate-100 font-heading">
                Pengaturan Chord &amp; Aturan Game
              </h3>
            </div>

            {/* Pilih Preset Pool Chord */}
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="game-preset-select"
                className="text-xs font-medium text-slate-300"
              >
                Koleksi Chord yang Muncul
              </label>
              <select
                id="game-preset-select"
                value={preset}
                onChange={(e) => setPreset(e.target.value as PresetKey)}
                disabled={phase === "playing"}
                className="h-10 rounded-xl border border-indigo-400/20 bg-[#0a0b18] px-3 text-xs text-slate-100 outline-none cursor-pointer disabled:opacity-50"
              >
                <option value="basic-pop">
                  Chord Dasar Populer (C, G, Am, F, D, Em)
                </option>
                <option value="basic-all">
                  Chord Dasar Lengkap (9 Open Major/Minor)
                </option>
                <option value="plus-7th">
                  Chord Dasar + 7th (12 Kunci)
                </option>
                <option value="all-108">
                  Semua 108 Kunci Gitar (Tantangan Pro)
                </option>
                <option value="custom">
                  Pilih Sendiri (Custom {customChordIds.length} Kunci)
                </option>
              </select>
            </div>

            {/* Picker Custom Chord jika memilih "custom" */}
            {preset === "custom" && (
              <div className="rounded-xl border border-slate-800 bg-[#0a0b18] p-3 flex flex-col gap-2">
                <span className="text-[11px] text-slate-400">
                  Klik untuk memilih/menghapus chord (min. 2):
                </span>
                <div className="grid grid-cols-4 gap-1.5 max-h-44 overflow-y-auto pr-1">
                  {CHORD_DICTIONARY.map((chord) => {
                    const selected = customChordIds.includes(chord.id);
                    return (
                      <button
                        key={`pick-${chord.id}`}
                        type="button"
                        disabled={phase === "playing"}
                        onClick={() => toggleCustomChord(chord.id)}
                        className={`notranslate rounded-lg px-2 py-1 font-mono text-[11px] font-semibold border cursor-pointer disabled:opacity-50 ${
                          selected
                            ? "bg-emerald-500/25 border-emerald-400 text-emerald-200"
                            : "bg-slate-900/70 border-slate-800 text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {chord.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Urutan Spawn: Random vs Berurutan */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={phase === "playing"}
                onClick={() => setOrderMode("random")}
                className={`rounded-xl px-3 py-2 text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                  orderMode === "random"
                    ? "bg-indigo-600 border-indigo-400 text-white"
                    : "bg-[#0a0b18] border-slate-800 text-slate-400"
                }`}
              >
                Acak (Random)
              </button>
              <button
                type="button"
                disabled={phase === "playing"}
                onClick={() => setOrderMode("sequence")}
                className={`rounded-xl px-3 py-2 text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                  orderMode === "sequence"
                    ? "bg-indigo-600 border-indigo-400 text-white"
                    : "bg-[#0a0b18] border-slate-800 text-slate-400"
                }`}
              >
                Berurutan
              </button>
            </div>

            {/* Kecepatan & Mode Nyawa/Timer */}
            <div className="grid grid-cols-3 gap-1.5">
              {(["santai", "normal", "cepat"] as DifficultySpeed[]).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  disabled={phase === "playing"}
                  onClick={() => setSpeed(sp)}
                  className={`rounded-lg px-2 py-1.5 text-[11px] font-medium border cursor-pointer disabled:opacity-50 ${
                    speed === sp
                      ? "bg-amber-500/20 border-amber-400/60 text-amber-200"
                      : "bg-[#0a0b18] border-slate-800 text-slate-400"
                  }`}
                >
                  {sp === "santai" ? "Santai" : sp === "normal" ? "Normal" : "Cepat"}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={phase === "playing"}
                onClick={() => setRuleMode("classic")}
                className={`rounded-xl px-3 py-2 text-xs font-medium border cursor-pointer disabled:opacity-50 ${
                  ruleMode === "classic"
                    ? "bg-rose-500/20 border-rose-400/60 text-rose-200"
                    : "bg-[#0a0b18] border-slate-800 text-slate-400"
                }`}
              >
                Klasik (3 Nyawa)
              </button>
              <button
                type="button"
                disabled={phase === "playing"}
                onClick={() => setRuleMode("zen")}
                className={`rounded-xl px-3 py-2 text-xs font-medium border cursor-pointer disabled:opacity-50 ${
                  ruleMode === "zen"
                    ? "bg-sky-500/20 border-sky-400/60 text-sky-200"
                    : "bg-[#0a0b18] border-slate-800 text-slate-400"
                }`}
              >
                Zen (90 Detik)
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

