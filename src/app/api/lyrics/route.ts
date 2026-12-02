import { NextRequest, NextResponse } from "next/server";

export interface LrcSearchTrack {
  id: number;
  trackName: string;
  artistName: string;
  albumName: string;
  duration: number;
  syncedLyrics: string | null;
  plainLyrics: string | null;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const query = searchParams.get("q")?.trim() ?? "";

  if (!query) {
    return NextResponse.json(
      { results: [], error: "Masukkan judul atau nama artis untuk mencari lirik." },
      { status: 400 }
    );
  }

  try {
    const apiUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(query)}`;
    const response = await fetch(apiUrl, {
      headers: {
        "User-Agent": "FretSense-Studio/1.0 (https://github.com/AtlantistDev/Chords-Detection)",
      },
      signal: AbortSignal.timeout(7000),
      cache: "no-store",
    });

    if (!response.ok) {
      return NextResponse.json(
        {
          results: [],
          error: `Server lirik mengembalikan status ${response.status}. Anda masih bisa menempel atau mengunggah file .lrc/.txt secara manual.`,
        },
        { status: 200 }
      );
    }

    const raw = (await response.json()) as Array<{
      id?: number;
      trackName?: string;
      artistName?: string;
      albumName?: string;
      duration?: number;
      syncedLyrics?: string | null;
      plainLyrics?: string | null;
    }>;

    const results: LrcSearchTrack[] = (Array.isArray(raw) ? raw : [])
      .filter((item) => item.syncedLyrics || item.plainLyrics)
      .slice(0, 8)
      .map((item, idx) => ({
        id: item.id ?? idx,
        trackName: item.trackName ?? "Tanpa Judul",
        artistName: item.artistName ?? "Artis Tidak Diketahui",
        albumName: item.albumName ?? "",
        duration: item.duration ?? 0,
        syncedLyrics: item.syncedLyrics ?? null,
        plainLyrics: item.plainLyrics ?? null,
      }));

    return NextResponse.json({ results });
  } catch {
    return NextResponse.json(
      {
        results: [],
        error:
          "Gagal menghubungi database lirik online. Periksa koneksi internet atau tempel/unggah lirik (.lrc/.txt) secara manual.",
      },
      { status: 200 }
    );
  }
}

