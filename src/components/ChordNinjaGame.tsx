"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Flame,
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
import {
  createFruitSpriteLibrary,
  FruitSpriteSet,
} from "@/components/FruitSprites";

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

interface ActiveFruit {
  id: number;
  chord: ChordDefinition;
  spriteIndex: number;
  radius: number;
  juiceColor: string;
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
  spriteIndex: number;
  radius: number;
  juiceColor: string;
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
  isSpark?: boolean;
}

interface SlashTrail {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alpha: number;
}

interface SlashWave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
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
  seedAngle: number;
}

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
    vyRange: [-515, -450],
  },
  normal: {
    label: "Normal",
    gravity: 325,
    spawnMs: 2100,
    maxSimultaneous: 3,
    vyRange: [-600, -520],
  },
  cepat: {
    label: "Cepat (Pro)",
    gravity: 430,
    spawnMs: 1450,
    maxSimultaneous: 4,
    vyRange: [-685, -595],
  },
};

const CANVAS_W = 920;
const CANVAS_H = 500;
const HIGH_SCORE_STORAGE_KEY = "qchords_ninja_highscore";
const LEGACY_HIGH_SCORE_STORAGE_KEY = "fretsense_chord_ninja_highscore";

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

    // Katana whoosh + chime naik seiring combo
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    const baseFreq = Math.min(1140, 460 + combo * 42);
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.7, now + 0.085);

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

function drawDojoWoodBackdrop(ctx: CanvasRenderingContext2D): void {
  const bg = ctx.createLinearGradient(0, 0, 0, CANVAS_H);
  bg.addColorStop(0, "#352013");
  bg.addColorStop(0.55, "#462A19");
  bg.addColorStop(1, "#2A180D");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

  // Papan kayu dojo vertikal hangat
  const plankWidth = 115;
  for (let x = 0; x < CANVAS_W; x += plankWidth) {
    ctx.fillStyle =
      Math.floor(x / plankWidth) % 2 === 0
        ? "rgba(255, 244, 224, 0.025)"
        : "rgba(0, 0, 0, 0.08)";
    ctx.fillRect(x, 0, plankWidth, CANVAS_H);

    // Garis nat kayu
    ctx.strokeStyle = "rgba(18, 9, 4, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, CANVAS_H);
    ctx.stroke();

    // Serat kayu halus
    ctx.strokeStyle = "rgba(214, 179, 138, 0.045)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + plankWidth * 0.34, 0);
    ctx.bezierCurveTo(
      x + plankWidth * 0.42,
      CANVAS_H * 0.35,
      x + plankWidth * 0.28,
      CANVAS_H * 0.65,
      x + plankWidth * 0.36,
      CANVAS_H
    );
    ctx.stroke();
  }

  // Vignette lembut agar fokus tetap pada buah & lintasan katana
  const vignette = ctx.createRadialGradient(
    CANVAS_W / 2,
    CANVAS_H * 0.46,
    140,
    CANVAS_W / 2,
    CANVAS_H / 2,
    CANVAS_W * 0.68
  );
  vignette.addColorStop(0, "rgba(255, 232, 200, 0.05)");
  vignette.addColorStop(1, "rgba(18, 9, 4, 0.45)");
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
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
  const spritesRef = useRef<FruitSpriteSet[]>([]);

  const fruitsRef = useRef<ActiveFruit[]>([]);
  const halvesRef = useRef<SlicedHalf[]>([]);
  const particlesRef = useRef<JuiceParticle[]>([]);
  const trailsRef = useRef<SlashTrail[]>([]);
  const wavesRef = useRef<SlashWave[]>([]);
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
  const lastSlashAtMsRef = useRef<number>(0);
  const sfxEnabledRef = useRef<boolean>(false);

  useEffect(() => {
    sfxEnabledRef.current = sfxEnabled;
  }, [sfxEnabled]);

  // Preload custom SVG fruit sprites di client
  useEffect(() => {
    if (typeof window === "undefined") return;
    spritesRef.current = createFruitSpriteLibrary();
  }, []);

  // Baca High Score dari localStorage secara SSR-safe
  useEffect(() => {
    try {
      const saved =
        window.localStorage.getItem(HIGH_SCORE_STORAGE_KEY) ??
        window.localStorage.getItem(LEGACY_HIGH_SCORE_STORAGE_KEY);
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
        if (prev.length <= 2) return prev;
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
    wavesRef.current = [];
    popupsRef.current = [];
    stainsRef.current = [];
    nextIdRef.current = 1;
    seqIndexRef.current = 0;
    scoreRef.current = 0;
    livesRef.current = 3;
    comboRef.current = 0;
    bestComboRef.current = 0;
    slashedCountRef.current = 0;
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
    lastSpawnMsRef.current = now - 1650;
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

    const sprites = spritesRef.current;
    const spriteIndex =
      sprites.length > 0 ? Math.floor(Math.random() * sprites.length) : 0;
    const sprite = sprites[spriteIndex];
    const radius = sprite?.radius ?? 40;
    const juiceColor = sprite?.juiceColor ?? "#EF4444";

    const cfg = SPEED_CONFIG[speed];
    const x = 115 + Math.random() * (CANVAS_W - 230);
    const centerBias = (CANVAS_W / 2 - x) * (0.28 + Math.random() * 0.25);
    const vx = centerBias + (Math.random() - 0.5) * 85;
    const vy =
      cfg.vyRange[0] + Math.random() * (cfg.vyRange[1] - cfg.vyRange[0]);

    fruitsRef.current.push({
      id: nextIdRef.current++,
      chord: chosenChord,
      spriteIndex,
      radius,
      juiceColor,
      x,
      y: CANVAS_H + radius,
      vx,
      vy,
      rotation: (Math.random() - 0.5) * 0.45,
      vr: (Math.random() - 0.5) * 2.4,
      slashed: false,
    });
  }, [orderMode, speed]);

  // Tebas buah saat kunci yang cocok terdengar atau diklik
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

        // Sudut tebasan diagonal katana alami
        const slashAngle = -0.58 + (Math.random() - 0.5) * 0.55;
        const len = 148;
        trailsRef.current.push({
          x1: fruit.x - Math.cos(slashAngle) * len,
          y1: fruit.y - Math.sin(slashAngle) * len,
          x2: fruit.x + Math.cos(slashAngle) * len,
          y2: fruit.y + Math.sin(slashAngle) * len,
          alpha: 1,
        });

        wavesRef.current.push({
          x: fruit.x,
          y: fruit.y,
          radius: fruit.radius * 0.55,
          maxRadius: fruit.radius * 2.4,
          color: fruit.juiceColor,
          alpha: 0.9,
        });

        // Pisahkan 2 belahan tegak lurus garis potong
        const perpX = Math.cos(slashAngle + Math.PI / 2);
        const perpY = Math.sin(slashAngle + Math.PI / 2);
        const perpBaseAngle = slashAngle + Math.PI / 2;

        for (const side of [-1, 1] as const) {
          halvesRef.current.push({
            x: fruit.x + perpX * side * 9,
            y: fruit.y + perpY * side * 9,
            vx: fruit.vx + perpX * side * (115 + Math.random() * 65),
            vy: fruit.vy - 45 + perpY * side * 70,
            rotation: perpBaseAngle - Math.PI / 2,
            vr: side * (2.6 + Math.random() * 2.2),
            side,
            spriteIndex: fruit.spriteIndex,
            radius: fruit.radius,
            juiceColor: fruit.juiceColor,
            alpha: 1,
          });
        }

        // Percikan jus & kilau katana
        for (let p = 0; p < 18; p += 1) {
          const pAngle = Math.random() * Math.PI * 2;
          const pSpeed = 95 + Math.random() * 260;
          const isSpark = p < 5;
          particlesRef.current.push({
            x: fruit.x,
            y: fruit.y,
            vx: Math.cos(pAngle) * pSpeed,
            vy: Math.sin(pAngle) * pSpeed - 45,
            radius: isSpark ? 2 + Math.random() * 2 : 3 + Math.random() * 5.5,
            color: isSpark ? "#FEF3C7" : fruit.juiceColor,
            alpha: 1,
            isSpark,
          });
        }

        // Noda jus di papan kayu dojo
        stainsRef.current.push({
          x: fruit.x,
          y: fruit.y,
          radius: fruit.radius * 1.25,
          color: fruit.juiceColor,
          alpha: 0.25,
          seedAngle: Math.random() * Math.PI * 2,
        });
        if (stainsRef.current.length > 14) {
          stainsRef.current.shift();
        }

        popupsRef.current.push({
          x: fruit.x,
          y: fruit.y - 26,
          text: `+${Math.round(earned / matching.length)}`,
          subtext:
            nextCombo >= 2
              ? `${playedChord.name} · ${nextCombo}x COMBO`
              : `${playedChord.name} SLASH`,
          color: nextCombo >= 3 ? "#FCD34D" : "#A7F3D0",
          alpha: 1,
        });
      });

      fruitsRef.current = fruitsRef.current.filter((f) => !f.slashed);
    },
    [phase]
  );

  // Dengarkan chord real-time dari mikrofon
  useEffect(() => {
    if (phase !== "playing" || !detectedChord) return;
    const hasMatchOnScreen = fruitsRef.current.some(
      (f) => !f.slashed && f.chord.id === detectedChord.id
    );
    if (hasMatchOnScreen) {
      triggerChordSlash(detectedChord);
    }
  }, [detectedChord, phase, triggerChordSlash]);

  // Loop fisika & render 60fps Canvas HiDPI
  useEffect(() => {
    if (phase !== "playing") return;

    let rafId = 0;
    let prevTime = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - prevTime) / 1000));
      prevTime = now;

      const cfg = SPEED_CONFIG[speed];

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

      const activeCount = fruitsRef.current.length;
      if (
        activeCount === 0 ||
        (now - lastSpawnMsRef.current >= cfg.spawnMs &&
          activeCount < cfg.maxSimultaneous)
      ) {
        spawnFruit();
        lastSpawnMsRef.current = now;
      }

      const keptFruits: ActiveFruit[] = [];
      let missedThisFrame = 0;

      for (const f of fruitsRef.current) {
        f.x += f.vx * dt;
        f.y += f.vy * dt;
        f.vy += cfg.gravity * dt;
        f.rotation += f.vr * dt;

        if (f.x < f.radius + 18) {
          f.x = f.radius + 18;
          f.vx = Math.abs(f.vx);
        } else if (f.x > CANVAS_W - f.radius - 18) {
          f.x = CANVAS_W - f.radius - 18;
          f.vx = -Math.abs(f.vx);
        }

        if (f.y > CANVAS_H + f.radius + 36 && f.vy > 0) {
          missedThisFrame += 1;
        } else {
          keptFruits.push(f);
        }
      }
      fruitsRef.current = keptFruits;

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

      halvesRef.current = halvesRef.current
        .map((h) => ({
          ...h,
          x: h.x + h.vx * dt,
          y: h.y + h.vy * dt,
          vy: h.vy + (cfg.gravity + 170) * dt,
          rotation: h.rotation + h.vr * dt,
          alpha: h.alpha - dt * 0.65,
        }))
        .filter((h) => h.alpha > 0 && h.y < CANVAS_H + 90);

      particlesRef.current = particlesRef.current
        .map((p) => ({
          ...p,
          x: p.x + p.vx * dt,
          y: p.y + p.vy * dt,
          vy: p.vy + 420 * dt,
          alpha: p.alpha - dt * (p.isSpark ? 2.4 : 1.35),
        }))
        .filter((p) => p.alpha > 0);

      trailsRef.current = trailsRef.current
        .map((t) => ({ ...t, alpha: t.alpha - dt * 4.2 }))
        .filter((t) => t.alpha > 0);

      wavesRef.current = wavesRef.current
        .map((w) => ({
          ...w,
          radius: w.radius + (w.maxRadius - w.radius) * Math.min(1, dt * 11),
          alpha: w.alpha - dt * 3.4,
        }))
        .filter((w) => w.alpha > 0);

      popupsRef.current = popupsRef.current
        .map((pop) => ({
          ...pop,
          y: pop.y - 48 * dt,
          alpha: pop.alpha - dt * 1.15,
        }))
        .filter((pop) => pop.alpha > 0);

      stainsRef.current = stainsRef.current
        .map((s) => ({ ...s, alpha: s.alpha - dt * 0.025 }))
        .filter((s) => s.alpha > 0.01);

      // Render Canvas
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (canvas && ctx) {
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        const targetW = CANVAS_W * dpr;
        const targetH = CANVAS_H * dpr;
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        ctx.save();
        ctx.scale(dpr, dpr);

        drawDojoWoodBackdrop(ctx);

        // Noda jus di papan kayu
        for (const s of stainsRef.current) {
          ctx.save();
          ctx.globalAlpha = s.alpha;
          ctx.fillStyle = s.color;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
          ctx.fill();
          for (let lobe = 0; lobe < 4; lobe += 1) {
            const a = s.seedAngle + lobe * 1.55;
            ctx.beginPath();
            ctx.arc(
              s.x + Math.cos(a) * s.radius * 0.85,
              s.y + Math.sin(a) * s.radius * 0.85,
              s.radius * 0.34,
              0,
              Math.PI * 2
            );
            ctx.fill();
          }
          ctx.restore();
        }

        const sprites = spritesRef.current;

        // Belahan buah SVG terpotong dua
        for (const h of halvesRef.current) {
          const sprite = sprites[h.spriteIndex];
          const halfImg = h.side < 0 ? sprite?.leftHalf : sprite?.rightHalf;
          ctx.save();
          ctx.globalAlpha = h.alpha;
          ctx.translate(h.x, h.y);
          ctx.rotate(h.rotation);

          if (halfImg && halfImg.complete && halfImg.naturalWidth > 0) {
            const drawSize = h.radius * 2.55;
            ctx.drawImage(
              halfImg,
              -drawSize / 2,
              -drawSize / 2,
              drawSize,
              drawSize
            );
          } else {
            ctx.beginPath();
            ctx.arc(
              0,
              0,
              h.radius,
              h.side < 0 ? Math.PI * 0.5 : -Math.PI * 0.5,
              h.side < 0 ? Math.PI * 1.5 : Math.PI * 0.5
            );
            ctx.closePath();
            ctx.fillStyle = h.juiceColor;
            ctx.fill();
          }
          ctx.restore();
        }

        // Gelombang kejut tebasan
        for (const w of wavesRef.current) {
          ctx.save();
          ctx.globalAlpha = w.alpha;
          ctx.strokeStyle = "#FEF3C7";
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
          ctx.stroke();

          ctx.strokeStyle = w.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(w.x, w.y, w.radius * 0.82, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }

        // Buah utuh SVG + label chord tajam selalu tegak
        for (const f of fruitsRef.current) {
          const sprite = sprites[f.spriteIndex];
          const wholeImg = sprite?.whole;

          ctx.save();
          ctx.translate(f.x, f.y);

          // Bayangan lembut di belakang buah
          ctx.fillStyle = "rgba(18, 9, 4, 0.34)";
          ctx.beginPath();
          ctx.ellipse(4, 9, f.radius * 0.92, f.radius * 0.88, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.rotate(f.rotation);
          if (wholeImg && wholeImg.complete && wholeImg.naturalWidth > 0) {
            const drawSize = f.radius * 2.55;
            ctx.drawImage(
              wholeImg,
              -drawSize / 2,
              -drawSize / 2,
              drawSize,
              drawSize
            );
          } else {
            ctx.beginPath();
            ctx.arc(0, 0, f.radius, 0, Math.PI * 2);
            ctx.fillStyle = f.juiceColor;
            ctx.fill();
          }
          ctx.restore();

          // Lencana kunci gitar selalu tegak agar mudah dibaca sekejap
          ctx.save();
          ctx.translate(f.x, f.y + 4);
          const pillW = Math.max(58, f.chord.name.length * 14 + 26);
          const pillH = 34;

          ctx.fillStyle = "rgba(28, 25, 23, 0.88)";
          ctx.beginPath();
          ctx.roundRect(-pillW / 2, -pillH / 2, pillW, pillH, 11);
          ctx.fill();

          ctx.strokeStyle = "rgba(251, 191, 36, 0.72)";
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.fillStyle = "#FAF8F5";
          ctx.font = "800 20px 'Plus Jakarta Sans', system-ui, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(f.chord.name, 0, 1);
          ctx.restore();
        }

        // Partikel jus & percikan bilah
        for (const p of particlesRef.current) {
          ctx.save();
          ctx.globalAlpha = p.alpha;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Jejak tebasan katana bercahaya keemasan-putih
        for (const t of trailsRef.current) {
          ctx.save();
          ctx.globalAlpha = t.alpha * 0.75;
          ctx.strokeStyle = "#F59E0B";
          ctx.lineWidth = 11;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(t.x1, t.y1);
          ctx.lineTo(t.x2, t.y2);
          ctx.stroke();

          ctx.globalAlpha = t.alpha;
          ctx.strokeStyle = "#FFFFFF";
          ctx.lineWidth = 4;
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
          ctx.font = "800 24px 'Plus Jakarta Sans', system-ui, sans-serif";
          ctx.fillText(pop.text, pop.x, pop.y);
          if (pop.subtext) {
            ctx.fillStyle = "#FAF8F5";
            ctx.font = "600 12px 'JetBrains Mono', monospace";
            ctx.fillText(pop.subtext, pop.x, pop.y + 18);
          }
          ctx.restore();
        }

        ctx.restore();
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [finishGame, phase, ruleMode, spawnFruit, speed]);

  // Shortcut keyboard 1-9 saat latihan cepat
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
      {/* Header & HUD */}
      <div className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-50 border border-amber-200 text-amber-800">
            <Swords className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-heading text-base sm:text-lg font-bold text-stone-900">
              Chord Ninja Dojo
            </h2>
            <p className="text-xs text-stone-500">
              Genjreng kunci gitar yang tertulis pada buah untuk membelahnya di udara
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          <div className="rounded-xl bg-[#FAF8F5] border border-stone-200 px-3 py-1.5 font-mono text-xs tabular-nums">
            <span className="text-stone-500">Skor: </span>
            <strong className="text-[#2F6F4E] text-sm">{score}</strong>
          </div>

          <div className="rounded-xl bg-[#FAF8F5] border border-stone-200 px-3 py-1.5 font-mono text-xs tabular-nums inline-flex items-center gap-1.5">
            <Flame
              className={`h-3.5 w-3.5 ${
                combo >= 2 ? "text-[#B45309]" : "text-stone-400"
              }`}
              aria-hidden="true"
            />
            <span className="text-stone-500">Combo: </span>
            <strong className="text-[#B45309]">{combo}x</strong>
          </div>

          {ruleMode === "classic" ? (
            <div className="rounded-xl bg-[#FAF8F5] border border-stone-200 px-3 py-1.5 inline-flex items-center gap-1">
              {[0, 1, 2].map((i) => (
                <Heart
                  key={`life-${i}`}
                  className={`h-4 w-4 ${
                    i < lives
                      ? "fill-[#B91C1C] text-[#B91C1C]"
                      : "text-stone-300"
                  }`}
                  aria-hidden="true"
                />
              ))}
            </div>
          ) : (
            <div className="rounded-xl bg-[#FAF8F5] border border-stone-200 px-3 py-1.5 font-mono text-xs tabular-nums inline-flex items-center gap-1.5">
              <Timer className="h-3.5 w-3.5 text-[#5C3A21]" aria-hidden="true" />
              <strong className="text-stone-800">{timeLeftSec}s</strong>
            </div>
          )}

          <div className="rounded-xl bg-[#FAF8F5] border border-stone-200 px-3 py-1.5 font-mono text-xs tabular-nums inline-flex items-center gap-1.5">
            <Trophy className="h-3.5 w-3.5 text-[#B45309]" aria-hidden="true" />
            <span className="text-stone-500">Rekor: </span>
            <strong className="text-stone-900">{highScore}</strong>
          </div>

          <button
            type="button"
            onClick={() => setSfxEnabled((v) => !v)}
            className="rounded-xl border border-stone-200 bg-[#FAF8F5] hover:bg-stone-100 p-2 text-stone-600 hover:text-stone-900 cursor-pointer"
            title={sfxEnabled ? "Matikan SFX Tebasan" : "Nyalakan SFX Tebasan"}
          >
            {sfxEnabled ? (
              <Volume2 className="h-4 w-4 text-[#2F6F4E]" aria-hidden="true" />
            ) : (
              <VolumeX className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {/* Arena Canvas + Panel Kontrol Kanan */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 flex flex-col gap-4">
          <div className="relative overflow-hidden rounded-2xl border-2 border-[#4A2E1B] bg-[#2A180D] shadow-md">
            <canvas
              ref={canvasRef}
              width={CANVAS_W}
              height={CANVAS_H}
              className="block w-full aspect-[920/500] select-none"
            />

            {/* Status Deteksi Mikrofon Overlay */}
            <div className="pointer-events-none absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 rounded-full bg-stone-950/75 border border-amber-200/20 px-3 py-1.5 text-xs backdrop-blur-md">
                <span
                  className={`h-2 w-2 rounded-full ${
                    isListening ? "bg-emerald-400 animate-pulse" : "bg-stone-400"
                  }`}
                />
                <span className="text-stone-200">Terdengar:</span>
                <span className="notranslate font-mono font-bold text-amber-300">
                  {detectedChord ? detectedChord.name : "—"}
                </span>
                {capoFret > 0 && detectedChord && concertChord && (
                  <span className="font-mono text-[10px] text-stone-300">
                    (Bunyi {concertChord.name} · Capo {capoFret})
                  </span>
                )}
              </div>

              {capoFret > 0 && (
                <div className="rounded-full bg-amber-900/80 border border-amber-400/40 px-2.5 py-1 font-mono text-[11px] font-semibold text-amber-100">
                  Capo Fret {capoFret}
                </div>
              )}
            </div>

            {/* Overlay Setup Sebelum Mulai */}
            {phase === "setup" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-stone-950/80 backdrop-blur-sm p-6 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 border border-amber-300/40 text-amber-300 mb-3">
                  <Swords className="h-7 w-7" aria-hidden="true" />
                </div>
                <h3 className="font-heading text-2xl sm:text-3xl font-bold text-[#FAF8F5]">
                  Siap Tebas Buah dengan Gitar?
                </h3>
                <p className="mt-2 max-w-md text-xs sm:text-sm text-stone-300 leading-relaxed">
                  Pilih koleksi chord di panel kanan, lalu mainkan kunci gitar yang
                  muncul pada buah SVG sebelum buah jatuh.
                </p>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  {!isListening && (
                    <button
                      type="button"
                      onClick={onStartMicrophone}
                      className="inline-flex items-center gap-2 rounded-xl border border-[#2F6F4E]/60 bg-[#2F6F4E] hover:bg-[#25593E] px-4 py-2.5 text-sm font-semibold text-white cursor-pointer transition-colors"
                    >
                      <Mic className="h-4 w-4" aria-hidden="true" />
                      Aktifkan Mikrofon
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={startGame}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#784B2A] hover:bg-[#5C3A21] border border-amber-300/30 px-6 py-2.5 text-sm font-semibold text-white shadow-md cursor-pointer transition-colors"
                  >
                    <Play className="h-4 w-4 fill-current" aria-hidden="true" />
                    Mulai Game
                  </button>
                </div>
              </div>
            )}

            {/* Overlay Game Over */}
            {phase === "gameover" && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-stone-950/85 backdrop-blur-sm p-6 text-center">
                <span className="rounded-full bg-amber-500/20 border border-amber-300/40 px-3 py-1 font-mono text-xs text-amber-200 mb-2">
                  Sesi Selesai
                </span>
                <h3 className="font-heading text-2xl sm:text-3xl font-bold text-[#FAF8F5]">
                  Skor Akhir: <span className="text-emerald-300">{score}</span>
                </h3>
                <div className="mt-3 flex flex-wrap items-center justify-center gap-4 font-mono text-xs text-stone-300">
                  <span>Buah Terpotong: {slashedCount}</span>
                  <span>Combo Terbaik: {bestCombo}x</span>
                  <span>Rekor: {highScore}</span>
                </div>
                {lastSlashedChord && (
                  <p className="mt-2 text-xs text-stone-400">
                    Tebasan terakhir: {lastSlashedChord.name}
                  </p>
                )}

                <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={startGame}
                    className="inline-flex items-center gap-2 rounded-xl bg-[#784B2A] hover:bg-[#5C3A21] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" aria-hidden="true" />
                    Main Lagi
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetWorld();
                      setPhase("setup");
                    }}
                    className="inline-flex items-center gap-2 rounded-xl border border-stone-500 bg-stone-800/80 hover:bg-stone-800 px-4 py-2.5 text-sm font-medium text-stone-100 cursor-pointer"
                  >
                    <Settings2 className="h-4 w-4" aria-hidden="true" />
                    Ubah Pengaturan
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Quick Pad Simulasi & Shortcut Keyboard 1-9 */}
          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wider text-stone-700">
                  Pad Tebas Cepat (Klik / Tombol 1–9)
                </h3>
                <p className="text-[11px] text-stone-500">
                  Gunakan pad ini untuk latihan ritme cepat atau uji tebasan buah tanpa gitar.
                </p>
              </div>
              {phase === "playing" && (
                <button
                  type="button"
                  onClick={finishGame}
                  className="rounded-lg border border-red-200 bg-red-50 hover:bg-red-100 px-3 py-1 text-xs font-semibold text-[#B91C1C] cursor-pointer"
                >
                  Akhiri Sesi
                </button>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {quickPadChords.map((chord, idx) => (
                <button
                  key={`pad-${chord.id}`}
                  type="button"
                  disabled={phase !== "playing"}
                  onClick={() => handleManualPadSlash(chord)}
                  className="notranslate inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-[#FAF8F5] hover:bg-[#5C3A21] hover:border-[#5C3A21] hover:text-white disabled:opacity-45 disabled:cursor-not-allowed px-3 py-1.5 font-mono text-xs font-semibold text-stone-800 cursor-pointer transition-colors"
                >
                  {idx < 9 && (
                    <span className="rounded bg-stone-200/80 px-1 text-[10px] text-stone-600">
                      {idx + 1}
                    </span>
                  )}
                  <span>{chord.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Sidebar Kanan: Pengaturan & Diagram Penjarian */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          {showFingeringHint && nextTargetChord && (
            <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm flex flex-col items-center">
              <div className="w-full flex items-center justify-between mb-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#B45309]">
                  Target Berikutnya
                </span>
                <span className="notranslate font-mono text-sm font-bold text-stone-900">
                  {nextTargetChord.name}
                </span>
              </div>
              <FretboardDiagram chord={nextTargetChord} capoFret={capoFret} />
            </div>
          )}

          <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#784B2A]" aria-hidden="true" />
                <h3 className="font-heading text-sm font-semibold text-stone-900">
                  Pengaturan Chord ({activeChordPool.length})
                </h3>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-600 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showFingeringHint}
                  onChange={(e) => setShowFingeringHint(e.target.checked)}
                  className="accent-[#5C3A21]"
                />
                Hint Jari
              </label>
            </div>

            {/* Preset Pilihan Chord */}
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ["basic-pop", "Dasar Pop (6)"],
                  ["basic-all", "9 Chord Dasar"],
                  ["plus-7th", "Dasar + 7th (12)"],
                  ["all-108", "Semua 108 Chord"],
                  ["custom", "Pilih Sendiri"],
                ] as [PresetKey, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  disabled={phase === "playing"}
                  onClick={() => setPreset(key)}
                  className={`rounded-xl px-3 py-2 text-left text-xs font-semibold border cursor-pointer transition-colors disabled:opacity-50 ${
                    preset === key
                      ? "bg-[#5C3A21] border-[#5C3A21] text-white"
                      : "bg-[#FAF8F5] border-stone-200 text-stone-700 hover:bg-stone-100"
                  } ${key === "custom" ? "col-span-2" : ""}`}
                >
                  {label}
                </button>
              ))}
            </div>

            {preset === "custom" && (
              <div className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] text-stone-600">
                    Pilih minimal 2 chord ({customChordIds.length} dipilih):
                  </span>
                </div>
                <div className="max-h-40 overflow-y-auto flex flex-wrap gap-1.5 pr-1">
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
                            ? "bg-[#2F6F4E] border-[#2F6F4E] text-white"
                            : "bg-white border-stone-200 text-stone-600 hover:text-stone-900"
                        }`}
                      >
                        {chord.name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Urutan Kemunculan */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={phase === "playing"}
                onClick={() => setOrderMode("random")}
                className={`rounded-xl px-3 py-2 text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                  orderMode === "random"
                    ? "bg-[#784B2A] border-[#784B2A] text-white"
                    : "bg-[#FAF8F5] border-stone-200 text-stone-700"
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
                    ? "bg-[#784B2A] border-[#784B2A] text-white"
                    : "bg-[#FAF8F5] border-stone-200 text-stone-700"
                }`}
              >
                Berurutan
              </button>
            </div>

            {/* Kecepatan Lemparan */}
            <div className="grid grid-cols-3 gap-1.5">
              {(["santai", "normal", "cepat"] as DifficultySpeed[]).map((sp) => (
                <button
                  key={sp}
                  type="button"
                  disabled={phase === "playing"}
                  onClick={() => setSpeed(sp)}
                  className={`rounded-lg px-2 py-1.5 text-[11px] font-semibold border cursor-pointer disabled:opacity-50 ${
                    speed === sp
                      ? "bg-amber-50 border-amber-300 text-[#B45309]"
                      : "bg-[#FAF8F5] border-stone-200 text-stone-600"
                  }`}
                >
                  {sp === "santai" ? "Santai" : sp === "normal" ? "Normal" : "Cepat"}
                </button>
              ))}
            </div>

            {/* Klasik vs Zen */}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={phase === "playing"}
                onClick={() => setRuleMode("classic")}
                className={`rounded-xl px-3 py-2 text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                  ruleMode === "classic"
                    ? "bg-red-50 border-red-300 text-[#B91C1C]"
                    : "bg-[#FAF8F5] border-stone-200 text-stone-700"
                }`}
              >
                Klasik (3 Nyawa)
              </button>
              <button
                type="button"
                disabled={phase === "playing"}
                onClick={() => setRuleMode("zen")}
                className={`rounded-xl px-3 py-2 text-xs font-semibold border cursor-pointer disabled:opacity-50 ${
                  ruleMode === "zen"
                    ? "bg-emerald-50 border-emerald-300 text-[#2F6F4E]"
                    : "bg-[#FAF8F5] border-stone-200 text-stone-700"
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
