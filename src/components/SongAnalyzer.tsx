"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Disc3,
  FileAudio,
  FileText,
  Gauge,
  KeyRound,
  Pause,
  Play,
  RotateCcw,
  Search,
  Sparkles,
  Timer,
  Upload,
  Volume2,
} from "lucide-react";
import {
  alignChordsWithLyrics,
  buildStructuredChordSections,
  formatChordSheetExport,
  formatTimeMMSS,
  LyricLine,
  parseLrc,
  parsePlainLyrics,
  SongChordSegment,
} from "@/lib/lyrics";
import {
  analyzeAudioBuffer,
  buildDemoSongAssets,
  Mp3Metadata,
  parseMp3Id3Metadata,
  SongAnalysisResult,
} from "@/lib/songAnalyzer";
import {
  buildSimulatedChordStrings,
  createAudioContext,
  playSimulatedChordStrum,
} from "@/lib/audioEngine";
import {
  buildSimulatedChroma,
  ChordDefinition,
  getChordNoteNames,
  transposeChord,
} from "@/lib/chords";
import { FretboardDiagram } from "@/components/FretboardDiagram";
import { ChromaBars } from "@/components/ChromaBars";
import type { LrcSearchTrack } from "@/app/api/lyrics/route";

function MiniChordBox({
  chord,
  label,
  isSelected,
  onClick,
}: {
  chord: ChordDefinition;
  label: string;
  isSelected: boolean;
  onClick: () => void;
}) {
  const numericFrets = chord.frets.filter((f): f is number => typeof f === "number" && f > 0);
  const minFret = numericFrets.length > 0 ? Math.min(...numericFrets) : 1;
  const maxFret = numericFrets.length > 0 ? Math.max(...numericFrets) : 1;
  const baseFret = maxFret <= 4 ? 1 : minFret;

  const w = 78;
  const h = 88;
  const left = 16;
  const right = 58;
  const top = 16;
  const bottom = 74;
  const strGap = (right - left) / 5;
  const fretGap = (bottom - top) / 4;

  // Cek barre chord sederhana (>= 3 senar di fret paling rendah ketika tidak ada senar open/lebih rendah)
  const lowestFretCount = chord.frets.filter((f) => f === baseFret).length;
  const hasLowerFret = chord.frets.some((f) => typeof f === "number" && f < baseFret);
  const showBarre = baseFret >= 2 && lowestFretCount >= 3 && !hasLowerFret;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex flex-col items-center rounded-xl border p-2 transition-all cursor-pointer ${
        isSelected
          ? "border-[#5C3A21] bg-[#F7F3EC] ring-2 ring-[#784B2A]/25 shadow-sm"
          : "border-stone-200 bg-white hover:border-[#92582F] hover:bg-[#FAF8F5]"
      }`}
    >
      <span
        translate="no"
        className={`notranslate font-heading text-xs font-bold mb-0.5 ${
          isSelected ? "text-[#5C3A21]" : "text-stone-900"
        }`}
      >
        {label}
      </span>

      <svg viewBox={`0 0 ${w} ${h}`} className="w-[74px] h-[82px]" aria-hidden="true">
        {/* Penanda Fret Awal bila > 1 */}
        {baseFret > 1 ? (
          <text
            x={right + 4}
            y={top + fretGap * 0.65}
            fontSize="9"
            fontWeight="700"
            fill="#78716C"
            fontFamily="var(--font-mono), monospace"
          >
            {baseFret}fr
          </text>
        ) : (
          <line
            x1={left - 1}
            y1={top}
            x2={right + 1}
            y2={top}
            stroke="#1C1917"
            strokeWidth="3"
            strokeLinecap="round"
          />
        )}

        {/* Garis Fret */}
        {[0, 1, 2, 3, 4].map((fIdx) => {
          const y = top + fIdx * fretGap;
          return (
            <line
              key={`mf-${fIdx}`}
              x1={left}
              y1={y}
              x2={right}
              y2={y}
              stroke="#D6D3D1"
              strokeWidth="1"
            />
          );
        })}

        {/* Garis Senar */}
        {[0, 1, 2, 3, 4, 5].map((sIdx) => {
          const x = left + sIdx * strGap;
          return (
            <line
              key={`ms-${sIdx}`}
              x1={x}
              y1={top}
              x2={x}
              y2={bottom}
              stroke="#78716C"
              strokeWidth="1"
            />
          );
        })}

        {/* Balok Barre jika perlu */}
        {showBarre && (
          <line
            x1={left}
            y1={top + fretGap * 0.5}
            x2={right}
            y2={top + fretGap * 0.5}
            stroke="#5C3A21"
            strokeWidth="5"
            strokeLinecap="round"
          />
        )}

        {/* Penanda X, O, dan Dot Jari */}
        {chord.frets.map((fret, sIdx) => {
          const x = left + sIdx * strGap;
          if (fret === "x") {
            return (
              <text
                key={`mx-${sIdx}`}
                x={x}
                y={top - 4}
                textAnchor="middle"
                fontSize="9"
                fontWeight="700"
                fill="#B91C1C"
              >
                ×
              </text>
            );
          }
          if (fret === 0) {
            return (
              <circle
                key={`mo-${sIdx}`}
                cx={x}
                cy={top - 6}
                r="2.6"
                fill="none"
                stroke="#57534E"
                strokeWidth="1.2"
              />
            );
          }
          const relFret = fret - baseFret + 1;
          if (relFret < 1 || relFret > 4) return null;
          const cy = top + (relFret - 0.5) * fretGap;
          return (
            <circle
              key={`md-${sIdx}`}
              cx={x}
              cy={cy}
              r="3.8"
              fill={isSelected ? "#5C3A21" : "#1C1917"}
            />
          );
        })}

        {/* Nomor fret bawah bila tidak ada finger map khusus */}
        {chord.frets.map((fret, sIdx) => {
          const x = left + sIdx * strGap;
          return (
            <text
              key={`mfnum-${sIdx}`}
              x={x}
              y={bottom + 10}
              textAnchor="middle"
              fontSize="8"
              fill="#78716C"
              fontFamily="var(--font-mono), monospace"
            >
              {fret === "x" ? "x" : fret}
            </text>
          );
        })}
      </svg>
    </button>
  );
}

export function SongAnalyzer() {
  const [audioFileUrl, setAudioFileUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>("");
  const [metadata, setMetadata] = useState<Mp3Metadata | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisProgress, setAnalysisProgress] = useState<number>(0);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analysis, setAnalysis] = useState<SongAnalysisResult | null>(null);

  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [sheetCapo, setSheetCapo] = useState<number>(0);

  const [lyricQuery, setLyricQuery] = useState<string>("");
  const [isSearchingLyrics, setIsSearchingLyrics] = useState<boolean>(false);
  const [lyricSearchError, setLyricSearchError] = useState<string | null>(null);
  const [lyricResults, setLyricResults] = useState<LrcSearchTrack[]>([]);
  const [lyricLines, setLyricLines] = useState<LyricLine[]>([]);
  const [rawLyricEditor, setRawLyricEditor] = useState<string>("");
  const [showLyricEditor, setShowLyricEditor] = useState<boolean>(false);
  const [copiedSheet, setCopiedSheet] = useState<boolean>(false);

  // Chord yang diklik langsung oleh user (mis. klik Am -> langsung tampilkan diagram & bunyi Am)
  const [inspectedChord, setInspectedChord] = useState<{
    chord: ChordDefinition;
    label: string;
    timeSec?: number;
  } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const previewAudioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lyricFileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const isMountedRef = useRef<boolean>(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
        objectUrlRef.current = null;
      }
      if (previewAudioCtxRef.current) {
        const ctx = previewAudioCtxRef.current;
        previewAudioCtxRef.current = null;
        if (ctx.state !== "closed") {
          void ctx.close().catch(() => undefined);
        }
      }
    };
  }, []);

  useEffect(() => {
    if (!isPlaying) {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      return;
    }

    const tick = () => {
      if (audioRef.current) {
        setCurrentTime(audioRef.current.currentTime);
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isPlaying]);

  const applyLyricsText = useCallback(
    (text: string, durationSec: number) => {
      const trimmed = text.trim();
      setRawLyricEditor(trimmed);
      if (!trimmed) {
        setLyricLines([]);
        return;
      }
      const hasLrcTags = /\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\]/.test(trimmed);
      if (hasLrcTags) {
        setLyricLines(parseLrc(trimmed, durationSec));
      } else {
        setLyricLines(parsePlainLyrics(trimmed, durationSec));
      }
    },
    []
  );

  const searchLyricsOnline = useCallback(
    async (customQuery?: string) => {
      const q = (customQuery ?? lyricQuery).trim();
      if (!q) return;

      setIsSearchingLyrics(true);
      setLyricSearchError(null);
      setLyricResults([]);

      try {
        const res = await fetch(`/api/lyrics?q=${encodeURIComponent(q)}`);
        const data = (await res.json()) as {
          results?: LrcSearchTrack[];
          error?: string;
        };

        if (!isMountedRef.current) return;

        const tracks = data.results ?? [];
        setLyricResults(tracks);
        if (data.error) {
          setLyricSearchError(data.error);
        } else if (tracks.length === 0) {
          setLyricSearchError(
            "Lirik tidak ditemukan secara otomatis. Coba ubah kata kunci atau tempel lirik / chord sheet lewat tombol 'Tempel / Edit Lirik'."
          );
        }
      } catch {
        if (isMountedRef.current) {
          setLyricSearchError(
            "Gagal terhubung ke pencarian lirik. Anda tetap dapat mengunggah .lrc/.txt atau menempel lirik manual."
          );
        }
      } finally {
        if (isMountedRef.current) {
          setIsSearchingLyrics(false);
        }
      }
    },
    [lyricQuery]
  );

  const analyzeArrayBuffer = useCallback(
    async (params: {
      arrayBuffer: ArrayBuffer;
      blobUrl: string;
      displayFileName: string;
      meta: Mp3Metadata;
      presetLyrics?: string | null;
      skipOnlineLookup?: boolean;
    }) => {
      setAnalysisError(null);
      setAnalysis(null);
      setIsPlaying(false);
      setCurrentTime(0);
      setInspectedChord(null);
      setSheetCapo(0);
      setLyricResults([]);
      setLyricSearchError(null);

      if (objectUrlRef.current && objectUrlRef.current !== params.blobUrl) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      objectUrlRef.current = params.blobUrl;
      setAudioFileUrl(params.blobUrl);
      setFileName(params.displayFileName);
      setMetadata(params.meta);

      const suggestedQuery = [params.meta.artist, params.meta.title]
        .filter(Boolean)
        .join(" ");
      setLyricQuery(suggestedQuery);

      setIsAnalyzing(true);
      setAnalysisProgress(4);

      let decodeCtx: AudioContext | null = null;
      try {
        decodeCtx = createAudioContext();
        const decoded = await decodeCtx.decodeAudioData(params.arrayBuffer.slice(0));
        if (!isMountedRef.current) return;

        const result = await analyzeAudioBuffer(decoded, (pct) => {
          if (isMountedRef.current) setAnalysisProgress(pct);
        });
        if (!isMountedRef.current) return;

        setAnalysis(result);

        const seedLyrics = params.presetLyrics ?? params.meta.embeddedLyrics;
        if (seedLyrics) {
          applyLyricsText(seedLyrics, result.durationSec);
        } else {
          setLyricLines([]);
          setRawLyricEditor("");
          if (!params.skipOnlineLookup && suggestedQuery) {
            void searchLyricsOnline(suggestedQuery);
          }
        }
      } catch {
        if (isMountedRef.current) {
          setAnalysisError(
            "File audio gagal didekode oleh browser. Pastikan formatnya valid (MP3, WAV, OGG, M4A, atau FLAC)."
          );
        }
      } finally {
        if (decodeCtx && decodeCtx.state !== "closed") {
          void decodeCtx.close().catch(() => undefined);
        }
        if (isMountedRef.current) {
          setIsAnalyzing(false);
        }
      }
    },
    [applyLyricsText, searchLyricsOnline]
  );

  const handleAudioFile = useCallback(
    async (file: File) => {
      const nextUrl = URL.createObjectURL(file);
      const arrayBuffer = await file.arrayBuffer();
      const meta = parseMp3Id3Metadata(arrayBuffer, file.name);
      await analyzeArrayBuffer({
        arrayBuffer,
        blobUrl: nextUrl,
        displayFileName: file.name,
        meta,
      });
    },
    [analyzeArrayBuffer]
  );

  const handleLoadDemoSong = async () => {
    const demo = buildDemoSongAssets();
    const arrayBuffer = await demo.wavBlob.arrayBuffer();
    const nextUrl = URL.createObjectURL(demo.wavBlob);
    await analyzeArrayBuffer({
      arrayBuffer,
      blobUrl: nextUrl,
      displayFileName: demo.fileName,
      meta: {
        title: demo.title,
        artist: demo.artist,
        album: "QChords Demo",
        embeddedLyrics: demo.lrcLyrics,
      },
      presetLyrics: demo.lrcLyrics,
      skipOnlineLookup: true,
    });
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleAudioFile(file);
    }
    e.target.value = "";
  };

  const handleLyricFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    applyLyricsText(text, analysis?.durationSec ?? 240);
    setShowLyricEditor(false);
    e.target.value = "";
  };

  const handleSelectTrackLyrics = (track: LrcSearchTrack) => {
    const text = track.syncedLyrics || track.plainLyrics || "";
    applyLyricsText(text, analysis?.durationSec ?? track.duration ?? 240);
    setLyricResults([]);
    setLyricSearchError(null);
  };

  const handleTogglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
    } else {
      el.pause();
    }
  };

  const seekTo = (sec: number) => {
    const el = audioRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(el.duration || 0, sec));
    el.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const handleChangeSpeed = (rate: number) => {
    setPlaybackRate(rate);
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
    }
  };

  const handleStampLyricLine = (lineIndex: number) => {
    setLyricLines((prev) => {
      const updated = prev.map((line, idx) => {
        if (idx === lineIndex) {
          return {
            ...line,
            startTime: currentTime,
            isSynced: true,
          };
        }
        return line;
      });
      updated.sort((a, b) => a.startTime - b.startTime);
      return updated.map((line, idx) => ({
        ...line,
        index: idx,
        endTime: updated[idx + 1]
          ? Math.max(line.startTime + 0.4, updated[idx + 1].startTime)
          : Math.max(line.startTime + 4, analysis?.durationSec ?? 240),
      }));
    });
  };

  const handleInspectChord = (
    chord: ChordDefinition,
    label?: string,
    timeSec?: number
  ) => {
    setInspectedChord({
      chord,
      label: label ?? chord.name,
      timeSec,
    });
    playSimulatedChordStrum(chord.frets, previewAudioCtxRef, sheetCapo);
  };

  const activeSegmentIndex = useMemo(() => {
    if (!analysis || analysis.segments.length === 0) return -1;
    return analysis.segments.findIndex(
      (s) => currentTime >= s.startTime && currentTime < s.endTime
    );
  }, [analysis, currentTime]);

  const activeSegment: SongChordSegment | null =
    activeSegmentIndex >= 0 && analysis
      ? analysis.segments[activeSegmentIndex]
      : null;

  const currentBeatInfo = useMemo(() => {
    if (!analysis || analysis.beatIntervalSec <= 0) {
      return { bar: 1, beatInBar: 1 };
    }
    const elapsed = Math.max(0, currentTime - analysis.firstBeatOffsetSec);
    const totalBeat = Math.floor(elapsed / analysis.beatIntervalSec);
    return {
      bar: Math.floor(totalBeat / 4) + 1,
      beatInBar: (totalBeat % 4) + 1,
    };
  }, [analysis, currentTime]);

  const alignedLyrics = useMemo(() => {
    if (!analysis) return [];
    return alignChordsWithLyrics(lyricLines, analysis.segments, sheetCapo);
  }, [analysis, lyricLines, sheetCapo]);

  const sheetSections = useMemo(() => {
    if (!analysis) return [];
    return buildStructuredChordSections(alignedLyrics, analysis.segments, sheetCapo);
  }, [alignedLyrics, analysis, sheetCapo]);

  // Daftar chord unik untuk galeri "CHORDS" (persis gambar referensi)
  const uniqueSheetChords = useMemo(() => {
    const map = new Map<string, { label: string; chord: ChordDefinition }>();
    for (const sec of sheetSections) {
      if (sec.kind === "instrumental") {
        for (const c of sec.instrumentalChords) {
          if (!map.has(c.chord.id)) {
            map.set(c.chord.id, { label: c.label, chord: c.chord });
          }
        }
      } else {
        for (const line of sec.lines) {
          for (const m of line.chords) {
            if (!map.has(m.chord.id)) {
              map.set(m.chord.id, { label: m.label, chord: m.chord });
            }
          }
        }
      }
    }
    if (map.size === 0 && analysis) {
      for (const seg of analysis.segments) {
        const transposed =
          sheetCapo > 0 ? transposeChord(seg.chord, -sheetCapo) : seg.chord;
        if (!map.has(transposed.id)) {
          map.set(transposed.id, { label: transposed.name, chord: transposed });
        }
      }
    }
    return [...map.values()].slice(0, 12);
  }, [analysis, sheetCapo, sheetSections]);

  const activeSongDisplayChord = useMemo(() => {
    if (!activeSegment) return null;
    return sheetCapo > 0
      ? transposeChord(activeSegment.chord, -sheetCapo)
      : activeSegment.chord;
  }, [activeSegment, sheetCapo]);

  const activeLyricIndex = useMemo(() => {
    return alignedLyrics.findIndex(
      (line) => currentTime >= line.startTime && currentTime < line.endTime
    );
  }, [alignedLyrics, currentTime]);

  // Prioritaskan chord yang baru saja diklik user; bila tidak ada, ikuti lagu aktif
  const shownChord =
    inspectedChord?.chord ??
    activeSongDisplayChord ??
    uniqueSheetChords[0]?.chord ??
    null;

  const shownChordLabel =
    inspectedChord?.label ?? shownChord?.name ?? "";

  const activeChroma = useMemo(() => {
    if (shownChord) return buildSimulatedChroma(shownChord);
    return analysis?.chromaProfile ?? new Array<number>(12).fill(0);
  }, [analysis, shownChord]);

  const activeStrings = useMemo(() => {
    if (!shownChord) return [];
    return buildSimulatedChordStrings(shownChord, sheetCapo);
  }, [sheetCapo, shownChord]);

  const shownNotes = useMemo(
    () => (shownChord ? getChordNoteNames(shownChord) : []),
    [shownChord]
  );

  const handleCopyChordSheet = async () => {
    if (!analysis) return;
    const text = formatChordSheetExport({
      title: metadata?.title || fileName || "Lagu MP3",
      artist: metadata?.artist,
      bpm: analysis.bpm,
      tuning: analysis.tuningLabel,
      keyLabel: analysis.shortKey,
      capo: sheetCapo,
      alignedLyrics,
      segments: analysis.segments,
    });
    try {
      await navigator.clipboard.writeText(text);
      setCopiedSheet(true);
      setTimeout(() => setCopiedSheet(false), 1800);
    } catch {
      // Abaikan jika clipboard ditolak
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Dropzone Upload MP3 / Audio + 1-Klik Demo */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) void handleAudioFile(dropped);
        }}
        className={`rounded-2xl border-2 border-dashed p-5 sm:p-6 transition-colors ${
          isDragging
            ? "border-[#5C3A21] bg-[#F7F3EC]"
            : "border-stone-300 bg-white hover:border-[#92582F]"
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.ogg,.m4a,.flac"
          onChange={handleFileInputChange}
          className="hidden"
        />

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#EFE6D8] border border-[#DFD1BC] text-[#5C3A21]">
              <FileAudio className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-heading text-base sm:text-lg font-semibold text-stone-900">
                Generator Chord Sheet, Tuning &amp; Lirik dari MP3
              </h2>
              <p className="text-xs sm:text-sm text-stone-600 mt-0.5">
                {fileName
                  ? `${fileName}${metadata?.artist ? ` · ${metadata.artist}` : ""}`
                  : "Seret file MP3 / WAV / M4A ke sini untuk mendeteksi Tuning, Key, Capo, Tempo, Lirik & bentuk diagram tiap kunci."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleLoadDemoSong()}
              disabled={isAnalyzing}
              className="h-11 px-4 rounded-xl border border-stone-300 bg-[#FAF8F5] hover:bg-stone-100 text-stone-800 font-semibold text-xs sm:text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
              <span>Coba Lagu Demo</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isAnalyzing}
              className="h-11 px-5 rounded-xl bg-[#5C3A21] hover:bg-[#4A2E1B] text-white font-semibold text-sm inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Upload className="h-4 w-4" aria-hidden="true" />
              <span>{isAnalyzing ? "Menganalisis..." : "Pilih File MP3"}</span>
            </button>
          </div>
        </div>

        {isAnalyzing && (
          <div className="mt-4 flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs text-stone-600 font-mono">
              <span>Mengekstrak tempo BPM, Key &amp; progresi chord lagu...</span>
              <span>{analysisProgress}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-stone-200 overflow-hidden">
              <div
                style={{ width: `${analysisProgress}%` }}
                className="h-full bg-[#5C3A21] transition-all duration-150"
              />
            </div>
          </div>
        )}

        {analysisError && (
          <p className="mt-3 text-xs sm:text-sm text-[#B91C1C]">
            {analysisError}
          </p>
        )}
      </div>

      {audioFileUrl && (
        <audio
          ref={audioRef}
          src={audioFileUrl}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onEnded={() => setIsPlaying(false)}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          className="hidden"
        />
      )}

      {analysis && (
        <>
          {/* Ringkasan Teknis Lagu */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl border border-stone-200 bg-white p-4 flex items-center gap-3 shadow-xs">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FDF6EC] text-[#B45309] border border-[#F0D9B5]">
                <Timer className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="text-[11px] text-stone-500 uppercase tracking-wider">
                  Tempo / BPM
                </div>
                <div className="font-heading text-xl font-bold text-stone-900 tabular-nums">
                  {analysis.bpm} BPM
                </div>
                <div className="font-mono text-[10px] text-stone-500">
                  Bar {currentBeatInfo.bar} · Ketuk {currentBeatInfo.beatInBar}/4
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-4 flex items-center gap-3 shadow-xs">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#2F6F4E] border border-[#CFE3D6]">
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="text-[11px] text-stone-500 uppercase tracking-wider">
                  Key &amp; Tuning
                </div>
                <div
                  translate="no"
                  className="notranslate font-heading text-xl font-bold text-stone-900"
                >
                  {analysis.keyLabel}
                </div>
                <div className="font-mono text-[10px] text-stone-500">
                  Tuning: {analysis.tuningLabel}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-4 flex items-center gap-3 shadow-xs">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F7F3EC] text-[#5C3A21] border border-[#E5DAC8]">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="text-[11px] text-stone-500 uppercase tracking-wider">
                  Capo Sheet
                </div>
                <div className="font-heading text-xl font-bold text-stone-900">
                  {sheetCapo === 0 ? "No capo" : `Fret ${sheetCapo}`}
                </div>
                <div className="font-mono text-[10px] text-stone-500 truncate max-w-[140px]">
                  Saran: {analysis.capoRecommendation.scoreLabel}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-4 flex items-center gap-3 shadow-xs">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-stone-700 border border-stone-200">
                <Disc3 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="text-[11px] text-stone-500 uppercase tracking-wider">
                  Durasi &amp; Kunci
                </div>
                <div className="font-heading text-xl font-bold text-stone-900 tabular-nums">
                  {uniqueSheetChords.length} chord unik
                </div>
                <div className="font-mono text-[10px] text-stone-500">
                  {formatTimeMMSS(analysis.durationSec)} · {analysis.segments.length} segmen
                </div>
              </div>
            </div>
          </div>

          {/* Player Audio + Waveform Scrubber */}
          <div className="rounded-2xl border border-stone-200 bg-white p-5 flex flex-col gap-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleTogglePlay}
                  className="h-11 px-5 rounded-xl bg-[#2F6F4E] hover:bg-[#23563B] text-white font-semibold text-sm inline-flex items-center gap-2 transition-colors cursor-pointer"
                >
                  {isPlaying ? (
                    <>
                      <Pause className="h-4 w-4" aria-hidden="true" />
                      <span>Jeda</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" aria-hidden="true" />
                      <span>Putar Lagu</span>
                    </>
                  )}
                </button>

                <div className="font-mono text-xs sm:text-sm text-stone-800 tabular-nums">
                  {formatTimeMMSS(currentTime)}{" "}
                  <span className="text-stone-400">
                    / {formatTimeMMSS(analysis.durationSec)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div
                  aria-label="Indikator ketukan 1 sampai 4"
                  className="flex items-center gap-1.5 rounded-lg bg-[#FAF8F5] border border-stone-200 px-2.5 py-1.5"
                >
                  {[1, 2, 3, 4].map((b) => (
                    <span
                      key={b}
                      className={`h-2.5 w-2.5 rounded-full transition-colors ${
                        isPlaying && currentBeatInfo.beatInBar === b
                          ? b === 1
                            ? "bg-[#B45309]"
                            : "bg-[#2F6F4E]"
                          : "bg-stone-300"
                      }`}
                    />
                  ))}
                </div>

                <div className="flex items-center gap-1 rounded-lg bg-[#FAF8F5] border border-stone-200 p-1 text-xs font-mono">
                  <Gauge className="h-3.5 w-3.5 text-stone-500 mx-1" aria-hidden="true" />
                  {[0.75, 1, 1.25].map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => handleChangeSpeed(rate)}
                      className={`rounded px-2 py-0.5 cursor-pointer transition-colors ${
                        playbackRate === rate
                          ? "bg-[#5C3A21] text-white"
                          : "text-stone-600 hover:text-stone-900"
                      }`}
                    >
                      {rate}x
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div
              role="slider"
              tabIndex={0}
              aria-label="Posisi pemutaran lagu"
              aria-valuemin={0}
              aria-valuemax={Math.round(analysis.durationSec)}
              aria-valuenow={Math.round(currentTime)}
              onClick={(e) => {
                const rect = e.currentTarget.getBoundingClientRect();
                const ratio = Math.max(
                  0,
                  Math.min(1, (e.clientX - rect.left) / rect.width)
                );
                seekTo(ratio * analysis.durationSec);
              }}
              className="relative h-14 rounded-xl bg-[#F4F1EA] border border-stone-200 px-2 flex items-center gap-[2px] cursor-pointer overflow-hidden"
            >
              {analysis.waveformPeaks.map((amp, i) => {
                const barTime =
                  (i / analysis.waveformPeaks.length) * analysis.durationSec;
                const played = barTime <= currentTime;
                return (
                  <div
                    key={i}
                    style={{ height: `${Math.round(amp * 84)}%` }}
                    className={`flex-1 rounded-full transition-colors ${
                      played ? "bg-[#5C3A21]" : "bg-stone-300"
                    }`}
                  />
                );
              })}
            </div>
          </div>

          {/* Galeri "CHORDS" Strip — Semua Kunci Unik + Mini Diagram Fretboard */}
          {uniqueSheetChords.length > 0 && (
            <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-heading text-xs font-bold uppercase tracking-widest text-stone-500">
                    CHORDS
                  </h3>
                  <span className="text-xs text-stone-500">
                    Klik salah satu chord (mis. <strong className="text-stone-800">{uniqueSheetChords[0]?.label}</strong>) untuk melihat bentuk jari &amp; mendengarkan bunyinya
                  </span>
                </div>

                {analysis.capoRecommendation.capoFret > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      setSheetCapo((prev) =>
                        prev === analysis.capoRecommendation.capoFret
                          ? 0
                          : analysis.capoRecommendation.capoFret
                      )
                    }
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                      sheetCapo === analysis.capoRecommendation.capoFret
                        ? "bg-[#5C3A21] border-[#5C3A21] text-white"
                        : "bg-amber-50 border-amber-200 text-[#B45309] hover:bg-amber-100"
                    }`}
                  >
                    {sheetCapo === analysis.capoRecommendation.capoFret
                      ? `Capo Fret ${sheetCapo} Aktif`
                      : `Pakai Saran Capo (Fret ${analysis.capoRecommendation.capoFret})`}
                  </button>
                )}
              </div>

              <div className="flex flex-wrap gap-2.5">
                {uniqueSheetChords.map((item) => (
                  <MiniChordBox
                    key={`gallery-${item.chord.id}`}
                    chord={item.chord}
                    label={item.label}
                    isSelected={shownChord?.id === item.chord.id}
                    onClick={() => handleInspectChord(item.chord, item.label)}
                  />
                ))}
              </div>
            </section>
          )}

          {/* Ultimate-Guitar Style Sheet (Kiri) + Inspector Bentuk Kunci (Kanan) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Sheet Chord & Lirik */}
            <div className="lg:col-span-7 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 flex flex-col gap-4 shadow-xs">
              {/* Bar Metadata Sheet: Tuning · Key · Capo */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-stone-200">
                <div className="font-mono text-xs sm:text-sm text-stone-700 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span>
                    Tuning:{" "}
                    <strong className="text-stone-900">
                      {analysis.tuningLabel}
                    </strong>
                  </span>
                  <span className="text-stone-400">·</span>
                  <span>
                    Key:{" "}
                    <strong className="notranslate text-stone-900">
                      {analysis.shortKey}
                    </strong>
                  </span>
                  <span className="text-stone-400">·</span>
                  <label className="inline-flex items-center gap-1">
                    <span>Capo:</span>
                    <select
                      value={sheetCapo}
                      onChange={(e) => setSheetCapo(Number(e.target.value))}
                      aria-label="Pilih Capo pada Chord Sheet"
                      className="rounded border border-stone-200 bg-[#FAF8F5] px-1.5 py-0.5 font-mono text-xs font-bold text-stone-900 cursor-pointer outline-none"
                    >
                      <option value={0}>No capo</option>
                      {[1, 2, 3, 4, 5, 6, 7].map((f) => (
                        <option key={f} value={f}>
                          Fret {f}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowLyricEditor((v) => !v)}
                    className="rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:border-[#92582F] cursor-pointer"
                  >
                    {showLyricEditor ? "Tutup Editor" : "Tempel / Edit Lirik"}
                  </button>
                  <button
                    type="button"
                    onClick={() => lyricFileInputRef.current?.click()}
                    className="rounded-lg border border-stone-200 bg-[#FAF8F5] px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:border-[#92582F] cursor-pointer"
                  >
                    Upload .LRC/.TXT
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyChordSheet}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#CFE3D6] bg-[#EAF3ED] px-2.5 py-1.5 text-xs font-semibold text-[#1F5137] hover:bg-[#DCEEE3] cursor-pointer"
                  >
                    {copiedSheet ? (
                      <>
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Salin Sheet</span>
                      </>
                    )}
                  </button>
                  <input
                    ref={lyricFileInputRef}
                    type="file"
                    accept=".lrc,.txt,text/plain"
                    onChange={handleLyricFileUpload}
                    className="hidden"
                  />
                </div>
              </div>

              {/* Cari Lirik Online */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void searchLyricsOnline();
                }}
                className="flex flex-col sm:flex-row gap-2"
              >
                <input
                  type="text"
                  value={lyricQuery}
                  onChange={(e) => setLyricQuery(e.target.value)}
                  placeholder="Cari lirik lagu & artis (mis. Sheila On 7 Dan)"
                  aria-label="Kata kunci pencarian lirik lagu"
                  className="flex-1 h-10 rounded-xl border border-stone-300 bg-[#FAF8F5] px-3 text-xs sm:text-sm text-stone-900 placeholder:text-stone-400 outline-none focus-visible:ring-2 focus-visible:ring-[#784B2A]"
                />
                <button
                  type="submit"
                  disabled={isSearchingLyrics || !lyricQuery.trim()}
                  className="h-10 px-4 rounded-xl bg-[#5C3A21] hover:bg-[#4A2E1B] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Search className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isSearchingLyrics ? "Mencari..." : "Cari Lirik"}</span>
                </button>
              </form>

              {lyricSearchError && (
                <p className="text-xs text-[#B45309]">{lyricSearchError}</p>
              )}

              {lyricResults.length > 0 && (
                <div className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-2.5 flex flex-col gap-1.5 max-h-52 overflow-y-auto">
                  <span className="text-[11px] text-stone-500 px-1">
                    Pilih hasil lirik di bawah untuk disatukan dengan chord:
                  </span>
                  {lyricResults.map((track) => (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => handleSelectTrackLyrics(track)}
                      className="w-full rounded-lg px-3 py-2 text-left hover:bg-white border border-transparent hover:border-stone-200 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-stone-900 truncate">
                          {track.trackName} — {track.artistName}
                        </div>
                        {track.albumName && (
                          <div className="text-[10px] text-stone-500 truncate">
                            {track.albumName}
                          </div>
                        )}
                      </div>
                      <span
                        className={`shrink-0 rounded px-2 py-0.5 font-mono text-[10px] font-semibold ${
                          track.syncedLyrics
                            ? "bg-[#EAF3ED] text-[#1F5137] border border-[#CFE3D6]"
                            : "bg-stone-200 text-stone-700"
                        }`}
                      >
                        {track.syncedLyrics ? "Synced .LRC" : "Teks Biasa"}
                      </span>
                    </button>
                  ))}
                </div>
              )}

              {showLyricEditor && (
                <div className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-3 flex flex-col gap-2">
                  <p className="text-[11px] text-stone-600">
                    Mendukung teks lirik biasa, format <code>.lrc</code> (<code>[00:14.50]</code>), atau format chord-di-atas-lirik (<code>[Verse]</code> / <code>A  E  F#m</code>).
                  </p>
                  <textarea
                    rows={6}
                    value={rawLyricEditor}
                    onChange={(e) => setRawLyricEditor(e.target.value)}
                    placeholder={`[Verse]\nA         E         F#m\nDi ujung jalan ini aku menunggu\n...`}
                    className="w-full rounded-lg border border-stone-300 bg-white p-2.5 text-xs text-stone-800 font-mono outline-none focus-visible:ring-2 focus-visible:ring-[#784B2A]"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        applyLyricsText(rawLyricEditor, analysis.durationSec);
                        setShowLyricEditor(false);
                      }}
                      className="rounded-lg bg-[#2F6F4E] hover:bg-[#23563B] px-3 py-1.5 text-xs font-semibold text-white cursor-pointer"
                    >
                      Terapkan ke Chord Sheet
                    </button>
                  </div>
                </div>
              )}

              {/* Sheet Output: [Intro], [Verse], [Chorus] + Chord Clickable */}
              <div className="rounded-xl border border-stone-200 bg-[#FAF8F5] p-4 sm:p-5 flex flex-col gap-5 max-h-[560px] overflow-y-auto font-mono">
                {sheetSections.length === 0 ? (
                  <div className="text-center text-xs text-stone-500 py-8 font-sans">
                    Tidak ada segmen audio bermuatan harmoni pada file ini.
                  </div>
                ) : (
                  sheetSections.map((section, sIdx) => (
                    <div key={`${section.title}-${sIdx}`} className="flex flex-col gap-2.5">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-stone-500 tracking-wide">
                          [{section.title}]
                        </span>
                        <button
                          type="button"
                          onClick={() => seekTo(section.startTime)}
                          className="text-[10px] text-stone-400 hover:text-[#5C3A21] cursor-pointer"
                        >
                          {formatTimeMMSS(section.startTime)}
                        </button>
                      </div>

                      {section.kind === "instrumental" ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {section.instrumentalChords.map((c) => {
                            const isSelected = inspectedChord?.chord.id === c.chord.id;
                            const isPlayingSeg =
                              currentTime >= c.startTime && currentTime < c.endTime;
                            return (
                              <button
                                key={c.segmentId}
                                type="button"
                                onClick={() =>
                                  handleInspectChord(c.chord, c.label, c.startTime)
                                }
                                className={`notranslate rounded px-2 py-1 text-xs font-bold border transition-colors cursor-pointer ${
                                  isSelected
                                    ? "bg-[#5C3A21] text-white border-[#5C3A21] ring-2 ring-amber-400/50"
                                    : isPlayingSeg
                                      ? "bg-[#2F6F4E] text-white border-[#2F6F4E]"
                                      : "bg-white text-stone-900 border-stone-300 hover:border-[#5C3A21] hover:bg-amber-50"
                                }`}
                              >
                                {c.label}
                              </button>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="flex flex-col gap-3">
                          {section.lines.map((line) => {
                            const isLineActive =
                              alignedLyrics[activeLyricIndex]?.id === line.id;

                            return (
                              <div
                                key={line.id}
                                className={`rounded-lg px-2.5 py-1.5 transition-colors ${
                                  isLineActive ? "bg-[#EFE7DA]" : "hover:bg-white/70"
                                }`}
                              >
                                {/* Baris Chord di Atas Lirik */}
                                {line.chords.length > 0 && (
                                  <div className="relative h-6 w-full mb-0.5 select-none">
                                    {line.chords.map((marker, mIdx) => {
                                      const isClicked =
                                        inspectedChord?.chord.id === marker.chord.id;
                                      const isLiveSeg =
                                        currentTime >= marker.timeSec &&
                                        currentTime < marker.endTime;
                                      // Pastikan jarak antar lencana minimal tidak saling menumpuk
                                      const clampedLeft = Math.min(
                                        90,
                                        Math.max(mIdx * 10, Math.round(marker.ratio * 84))
                                      );
                                      return (
                                        <button
                                          key={`${line.id}-${marker.segmentId}`}
                                          type="button"
                                          style={{ left: `${clampedLeft}%` }}
                                          onClick={() =>
                                            handleInspectChord(
                                              marker.chord,
                                              marker.label,
                                              marker.timeSec
                                            )
                                          }
                                          title={`Klik untuk lihat bentuk kunci ${marker.label}`}
                                          className={`notranslate absolute top-0 rounded px-1.5 py-0.5 text-[11px] font-bold border transition-colors cursor-pointer ${
                                            isClicked
                                              ? "bg-[#5C3A21] text-white border-[#5C3A21] z-10 shadow-xs"
                                              : isLiveSeg
                                                ? "bg-[#2F6F4E] text-white border-[#2F6F4E] z-10"
                                                : "bg-stone-200/80 text-stone-900 border-stone-300 hover:bg-[#5C3A21] hover:text-white"
                                          }`}
                                        >
                                          {marker.label}
                                        </button>
                                      );
                                    })}
                                  </div>
                                )}

                                {/* Baris Teks Lirik (Klik untuk lompat waktu) */}
                                <div className="flex items-center justify-between gap-2">
                                  <button
                                    type="button"
                                    onClick={() => seekTo(line.startTime)}
                                    className={`text-left text-xs sm:text-sm leading-snug cursor-pointer ${
                                      isLineActive
                                        ? "text-stone-900 font-bold"
                                        : "text-stone-800"
                                    }`}
                                  >
                                    {line.text || "—"}
                                  </button>

                                  {isPlaying && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleStampLyricLine(line.index)
                                      }
                                      title="Sync waktu baris ini ke detik lagu sekarang"
                                      className="shrink-0 rounded bg-stone-200 hover:bg-[#5C3A21] px-1.5 py-0.5 text-[9px] text-stone-700 hover:text-white cursor-pointer"
                                    >
                                      Sync
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Panel Kanan Sticky: Inspektur Bentuk Kunci (muncul saat klik Am/dll atau ikuti lagu) */}
            <div className="lg:col-span-5 lg:sticky lg:top-24 flex flex-col gap-6">
              <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-xs flex flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <FileText
                        className="h-4 w-4 text-[#784B2A]"
                        aria-hidden="true"
                      />
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-[#784B2A]">
                        {inspectedChord
                          ? "Bentuk Kunci Pilihan Anda"
                          : "Kunci Gitar Aktif"}
                      </span>
                    </div>
                    <h3
                      translate="no"
                      className="notranslate font-heading text-3xl font-bold text-stone-900 mt-1"
                    >
                      {shownChord ? shownChordLabel : "—"}
                    </h3>
                    <p className="text-xs text-stone-500 mt-0.5">
                      {shownChord
                        ? `${shownChord.fullName} · ${
                            shownChord.isOpenPosition ? "Open Position" : "Barre Position"
                          }`
                        : "Klik kunci mana saja pada lirik atau galeri CHORDS"}
                    </p>
                  </div>

                  {inspectedChord && (
                    <button
                      type="button"
                      onClick={() => setInspectedChord(null)}
                      className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-[#FAF8F5] hover:bg-stone-100 px-2.5 py-1.5 text-[11px] font-semibold text-stone-700 cursor-pointer"
                    >
                      <RotateCcw className="h-3 w-3" aria-hidden="true" />
                      <span>Ikuti Lagu</span>
                    </button>
                  )}
                </div>

                {shownChord && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#FAF8F5] border border-stone-200 px-3 py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] font-semibold uppercase text-stone-500 mr-1">
                          Nada:
                        </span>
                        {shownNotes.map((note, idx) => (
                          <span
                            key={`${note}-${idx}`}
                            className={`notranslate rounded px-2 py-0.5 font-mono text-xs font-semibold border ${
                              idx === 0
                                ? "bg-amber-50 border-amber-300 text-[#B45309]"
                                : "bg-emerald-50 border-emerald-200 text-[#2F6F4E]"
                            }`}
                          >
                            {note}
                          </span>
                        ))}
                      </div>

                      <span className="font-mono text-xs font-semibold text-stone-700">
                        {shownChord.frets.join(" ")}
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          playSimulatedChordStrum(
                            shownChord.frets,
                            previewAudioCtxRef,
                            sheetCapo
                          )
                        }
                        className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#5C3A21] hover:bg-[#4A2E1B] px-3 py-2 text-xs font-semibold text-white cursor-pointer"
                      >
                        <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Bunyikan Kunci {shownChordLabel}</span>
                      </button>

                      {inspectedChord?.timeSec !== undefined && (
                        <button
                          type="button"
                          onClick={() => seekTo(inspectedChord.timeSec!)}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-[#FAF8F5] hover:bg-stone-100 px-3 py-2 text-xs font-semibold text-stone-800 cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Putar Bagian Ini</span>
                        </button>
                      )}
                    </div>
                  </>
                )}

                <FretboardDiagram
                  chord={shownChord}
                  activeStrings={activeStrings}
                  capoFret={sheetCapo}
                />
              </div>

              <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-xs">
                <ChromaBars
                  chroma={activeChroma}
                  activeChord={shownChord}
                  isListening={false}
                  isSimulating={Boolean(shownChord)}
                />
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
