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
  Search,
  Sparkles,
  Timer,
  Upload,
} from "lucide-react";
import {
  alignChordsWithLyrics,
  formatChordSheetExport,
  formatTimeMMSS,
  LyricLine,
  parseLrc,
  parsePlainLyrics,
  SongChordSegment,
} from "@/lib/lyrics";
import {
  analyzeAudioBuffer,
  Mp3Metadata,
  parseMp3Id3Metadata,
  SongAnalysisResult,
} from "@/lib/songAnalyzer";
import {
  buildSimulatedChordStrings,
  createAudioContext,
} from "@/lib/audioEngine";
import { buildSimulatedChroma } from "@/lib/chords";
import { FretboardDiagram } from "@/components/FretboardDiagram";
import { ChromaBars } from "@/components/ChromaBars";
import type { LrcSearchTrack } from "@/app/api/lyrics/route";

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

  const [lyricQuery, setLyricQuery] = useState<string>("");
  const [isSearchingLyrics, setIsSearchingLyrics] = useState<boolean>(false);
  const [lyricSearchError, setLyricSearchError] = useState<string | null>(null);
  const [lyricResults, setLyricResults] = useState<LrcSearchTrack[]>([]);
  const [lyricLines, setLyricLines] = useState<LyricLine[]>([]);
  const [rawLyricEditor, setRawLyricEditor] = useState<string>("");
  const [showLyricEditor, setShowLyricEditor] = useState<boolean>(false);
  const [copiedSheet, setCopiedSheet] = useState<boolean>(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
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
            "Lirik tidak ditemukan untuk kata kunci tersebut. Coba ubah judul/artis atau tempel lirik secara manual."
          );
        }
      } catch {
        if (isMountedRef.current) {
          setLyricSearchError(
            "Gagal terhubung ke pencarian lirik. Anda tetap dapat mengunggah file .lrc/.txt atau menempel lirik manual."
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

  const handleAudioFile = useCallback(
    async (file: File) => {
      setAnalysisError(null);
      setAnalysis(null);
      setIsPlaying(false);
      setCurrentTime(0);
      setLyricResults([]);
      setLyricSearchError(null);

      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      const nextUrl = URL.createObjectURL(file);
      objectUrlRef.current = nextUrl;
      setAudioFileUrl(nextUrl);
      setFileName(file.name);

      setIsAnalyzing(true);
      setAnalysisProgress(2);

      let decodeCtx: AudioContext | null = null;
      try {
        const arrayBuffer = await file.arrayBuffer();
        const meta = parseMp3Id3Metadata(arrayBuffer, file.name);
        if (!isMountedRef.current) return;

        setMetadata(meta);
        const suggestedQuery = [meta.artist, meta.title]
          .filter(Boolean)
          .join(" ");
        setLyricQuery(suggestedQuery);

        decodeCtx = createAudioContext();
        const decoded = await decodeCtx.decodeAudioData(arrayBuffer.slice(0));
        if (!isMountedRef.current) return;

        const result = await analyzeAudioBuffer(decoded, (pct) => {
          if (isMountedRef.current) setAnalysisProgress(pct);
        });
        if (!isMountedRef.current) return;

        setAnalysis(result);

        if (meta.embeddedLyrics) {
          applyLyricsText(meta.embeddedLyrics, result.durationSec);
        } else {
          setLyricLines([]);
          setRawLyricEditor("");
          if (suggestedQuery) {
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

  const nextSegment: SongChordSegment | null =
    analysis &&
    activeSegmentIndex >= 0 &&
    activeSegmentIndex + 1 < analysis.segments.length
      ? analysis.segments[activeSegmentIndex + 1]
      : analysis?.segments[0] ?? null;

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
    return alignChordsWithLyrics(lyricLines, analysis.segments);
  }, [analysis, lyricLines]);

  const activeLyricIndex = useMemo(() => {
    return alignedLyrics.findIndex(
      (line) => currentTime >= line.startTime && currentTime < line.endTime
    );
  }, [alignedLyrics, currentTime]);

  const activeChord = activeSegment?.chord ?? null;
  const activeChroma = useMemo(() => {
    if (activeChord) return buildSimulatedChroma(activeChord);
    return analysis?.chromaProfile ?? new Array<number>(12).fill(0);
  }, [activeChord, analysis]);

  const activeStrings = useMemo(() => {
    if (!activeChord) return [];
    return buildSimulatedChordStrings(activeChord);
  }, [activeChord]);

  const handleCopyChordSheet = async () => {
    if (!analysis) return;
    const text = formatChordSheetExport({
      title: metadata?.title || fileName || "Lagu MP3",
      artist: metadata?.artist,
      bpm: analysis.bpm,
      keyLabel: analysis.keyLabel,
      capo: analysis.capoRecommendation.capoFret,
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
      {/* Dropzone Upload MP3 / Audio */}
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
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#F7F3EC] border border-[#E5DAC8] text-[#5C3A21]">
              <FileAudio className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-stone-900 font-heading">
                {fileName ? metadata?.title || fileName : "Analisis Lagu MP3 / Audio"}
              </h2>
              <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
                {fileName
                  ? metadata?.artist
                    ? `${metadata.artist} · ${fileName}`
                    : fileName
                  : "Unggah MP3, WAV, OGG, atau M4A untuk membaca progresi chord, BPM, nada dasar, saran Capo, dan lirik sinkron."}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isAnalyzing}
            className="h-11 px-4 rounded-xl bg-[#5C3A21] hover:bg-[#4A2E1B] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>{fileName ? "Ganti File Audio" : "Pilih File MP3 / Audio"}</span>
          </button>
        </div>

        {isAnalyzing && (
          <div className="mt-4 flex flex-col gap-1.5">
            <div className="flex justify-between text-xs font-mono text-[#5C3A21]">
              <span>Menganalisis spektrum FFT, tempo BPM, &amp; harmoni chord...</span>
              <span>{analysisProgress}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-stone-200 overflow-hidden">
              <div
                style={{ width: `${analysisProgress}%` }}
                className="h-full bg-gradient-to-r from-[#784B2A] to-[#2F6F4E] transition-all duration-150"
              />
            </div>
          </div>
        )}

        {analysisError && (
          <p className="mt-3 text-xs text-[#B91C1C] font-medium">{analysisError}</p>
        )}
      </div>

      {analysis && audioFileUrl && (
        <>
          <audio
            ref={audioRef}
            src={audioFileUrl}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onEnded={() => setIsPlaying(false)}
          />

          {/* Metrik Lagu */}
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
                  Nada Dasar
                </div>
                <div
                  translate="no"
                  className="notranslate font-heading text-xl font-bold text-stone-900"
                >
                  {analysis.keyLabel}
                </div>
                <div className="font-mono text-[10px] text-stone-500">
                  Durasi {formatTimeMMSS(analysis.durationSec)}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-4 flex items-center gap-3 shadow-xs">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F7F3EC] text-[#5C3A21] border border-[#E5DAC8]">
                <Sparkles className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="text-[11px] text-stone-500 uppercase tracking-wider">
                  Saran Capo
                </div>
                <div className="font-heading text-xl font-bold text-stone-900">
                  {analysis.capoRecommendation.scoreLabel}
                </div>
                <div className="font-mono text-[10px] text-stone-500 truncate max-w-[140px]">
                  {analysis.capoRecommendation.openChordNames.slice(0, 4).join(", ")}
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-stone-200 bg-white p-4 flex items-center gap-3 shadow-xs">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-stone-700 border border-stone-200">
                <Disc3 className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <div className="text-[11px] text-stone-500 uppercase tracking-wider">
                  Segmen Chord
                </div>
                <div className="font-heading text-xl font-bold text-stone-900 tabular-nums">
                  {analysis.segments.length} bagian
                </div>
                <div className="font-mono text-[10px] text-stone-500">
                  Beat-synced 4/4
                </div>
              </div>
            </div>
          </div>

          {/* Player + Waveform + Timeline */}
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

            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs text-stone-500">
                <span>Timeline Progresi Chord (klik untuk lompat)</span>
                {activeChord && (
                  <span className="font-mono font-semibold text-[#2F6F4E]">
                    Aktif: {activeChord.name}
                    {nextSegment && nextSegment.id !== activeSegment?.id
                      ? ` → Berikutnya: ${nextSegment.chord.name}`
                      : ""}
                  </span>
                )}
              </div>

              <div className="flex gap-1.5 overflow-x-auto pb-2">
                {analysis.segments.map((seg, idx) => {
                  const isCurrent = idx === activeSegmentIndex;
                  return (
                    <button
                      key={seg.id}
                      type="button"
                      onClick={() => seekTo(seg.startTime)}
                      className={`shrink-0 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer ${
                        isCurrent
                          ? "bg-[#5C3A21] border-[#5C3A21] text-white"
                          : "bg-[#FAF8F5] border-stone-200 text-stone-800 hover:border-[#92582F]"
                      }`}
                    >
                      <div
                        translate="no"
                        className="notranslate font-heading text-sm font-bold"
                      >
                        {seg.chord.name}
                      </div>
                      <div
                        className={`font-mono text-[10px] ${
                          isCurrent ? "text-stone-200" : "text-stone-500"
                        }`}
                      >
                        {formatTimeMMSS(seg.startTime)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Lirik + Fretboard */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 flex flex-col gap-4 shadow-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-[#784B2A]" aria-hidden="true" />
                  <div>
                    <h3 className="text-base font-semibold text-stone-900 font-heading">
                      Lirik &amp; Chord Tersinkronisasi
                    </h3>
                    <p className="text-xs text-stone-500">
                      Cari lirik .LRC, unggah file .lrc/.txt, atau tempel manual
                    </p>
                  </div>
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
                  placeholder="Cari judul lagu & artis (mis. Sheila On 7 Dan)"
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
                    Pilih lirik yang paling cocok:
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
                  <textarea
                    rows={5}
                    value={rawLyricEditor}
                    onChange={(e) => setRawLyricEditor(e.target.value)}
                    placeholder="Tempel lirik biasa atau format .lrc ([00:14.50] Baris lirik...) di sini"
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
                      Terapkan ke Timeline
                    </button>
                  </div>
                </div>
              )}

              {alignedLyrics.length === 0 ? (
                <div className="rounded-xl border border-dashed border-stone-300 bg-[#FAF8F5] p-6 text-center text-xs text-stone-500">
                  Belum ada lirik dimuat. Gunakan <strong>Cari Lirik</strong>,
                  unggah <code>.lrc/.txt</code>, atau tempel lirik manual.
                </div>
              ) : (
                <div className="flex flex-col gap-2.5 max-h-[460px] overflow-y-auto pr-1">
                  {alignedLyrics.map((line, idx) => {
                    const isActive = idx === activeLyricIndex;
                    return (
                      <div
                        key={line.id}
                        className={`rounded-xl border px-3.5 py-2.5 transition-colors ${
                          isActive
                            ? "bg-[#F7F3EC] border-[#92582F]"
                            : "bg-[#FAF8F5] border-stone-200 hover:border-stone-300"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => seekTo(line.startTime)}
                            className="flex-1 text-left cursor-pointer"
                          >
                            {line.chords.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 mb-1">
                                {line.chords.map((marker) => {
                                  const isPlayingThisChord =
                                    currentTime >= marker.timeSec &&
                                    currentTime < marker.endTime;
                                  return (
                                    <span
                                      key={`${line.id}-${marker.segmentId}`}
                                      translate="no"
                                      className={`notranslate rounded px-1.5 py-0.5 font-mono text-[11px] font-bold border ${
                                        isPlayingThisChord
                                          ? "bg-[#5C3A21] text-white border-[#5C3A21]"
                                          : "bg-white text-[#5C3A21] border-[#D8CBB8]"
                                      }`}
                                    >
                                      {marker.chord.name}
                                    </span>
                                  );
                                })}
                              </div>
                            )}

                            <p
                              className={`text-sm leading-relaxed ${
                                isActive
                                  ? "text-stone-900 font-semibold"
                                  : "text-stone-700"
                              }`}
                            >
                              {line.text}
                            </p>
                          </button>

                          <div className="shrink-0 flex flex-col items-end gap-1">
                            <span className="font-mono text-[10px] text-stone-400">
                              {formatTimeMMSS(line.startTime)}
                            </span>
                            {isPlaying && (
                              <button
                                type="button"
                                onClick={() => handleStampLyricLine(idx)}
                                title="Sesuaikan waktu baris ini ke posisi lagu sekarang"
                                className="rounded bg-stone-200 hover:bg-[#5C3A21] px-1.5 py-0.5 font-mono text-[9px] text-stone-700 hover:text-white cursor-pointer"
                              >
                                Sync
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="lg:col-span-5 flex flex-col gap-6">
              <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-xs">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h3 className="text-base font-semibold text-stone-900 font-heading">
                      Chord Aktif Lagu
                    </h3>
                    <p className="text-xs text-stone-500">
                      {activeChord
                        ? `${activeChord.fullName} (${activeSegment?.confidence ?? 0}% cocok)`
                        : "Putar lagu atau klik chord pada timeline"}
                    </p>
                  </div>
                  {activeChord && (
                    <span
                      translate="no"
                      className="notranslate font-heading text-3xl font-bold text-[#5C3A21]"
                    >
                      {activeChord.name}
                    </span>
                  )}
                </div>

                <FretboardDiagram
                  chord={activeChord}
                  activeStrings={activeStrings}
                />
              </div>

              <div className="rounded-2xl border border-stone-200 bg-white p-5 sm:p-6 shadow-xs">
                <ChromaBars
                  chroma={activeChroma}
                  activeChord={activeChord}
                  isListening={false}
                  isSimulating={Boolean(activeChord)}
                />
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
