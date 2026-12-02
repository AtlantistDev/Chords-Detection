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

interface RawLrcItem {
  id?: number;
  trackName?: string;
  artistName?: string;
  albumName?: string;
  duration?: number;
  syncedLyrics?: string | null;
  plainLyrics?: string | null;
}

async function queryLrclib(term: string): Promise<{ ok: boolean; status: number; items: RawLrcItem[] }> {
  const apiUrl = `https://lrclib.net/api/search?q=${encodeURIComponent(term)}`;
  const response = await fetch(apiUrl, {
    headers: {
      "User-Agent": "QChords-Studio/1.0 (https://github.com/AtlantistDev/Chords-Detection)",
    },
    signal: AbortSignal.timeout(7000),
    cache: "no-store",
  });

  if (!response.ok) {
    return { ok: false, status: response.status, items: [] };
  }
  const raw = (await response.json()) as RawLrcItem[];
  const items = Array.isArray(raw)
    ? raw.filter((item) => Boolean(item.syncedLyrics || item.plainLyrics))
    : [];
  return { ok: true, status: response.status, items };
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
    let res = await queryLrclib(query);

    if (!res.ok) {
      return NextResponse.json(
        {
          results: [],
          error: `Server lirik mengembalikan status ${res.status}. Anda masih bisa menempel atau mengunggah file .lrc/.txt secara manual.`,
        },
        { status: 200 }
      );
    }

    // Jika query lengkap (mis. "Artist - Title feat. X") tidak ketemu, coba versi lebih ringkas
    if (res.items.length === 0) {
      const simplified = query
        .replace(/\(.*?\)|\[.*?\]/g, " ")
        .replace(/\b(?:feat\.?|ft\.?|official|video|audio|lyrics|lirik)\b/gi, " ")
        .replace(/\s+/g, " ")
        .trim();

      if (simplified && simplified.toLowerCase() !== query.toLowerCase()) {
        const retry = await queryLrclib(simplified);
        if (retry.ok && retry.items.length > 0) {
          res = retry;
        }
      }
    }

    const results: LrcSearchTrack[] = res.items.slice(0, 8).map((item, idx) => ({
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
          "Gagal menghubungi database lirik online. Periksa koneksi internet atau tempel/unggah lirik (.lrc/.txt) atau coba Lagu Demo.",
      },
      { status: 200 }
    );
  }
}
