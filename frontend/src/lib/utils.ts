import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { MovieCardData, TFIDFRecItem, TMDBMovie } from "@/types/movie";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/** "2010-07-16" -> "2010". Returns null for empty or malformed dates. */
export function getYear(date?: string | null): string | null {
  const year = date?.slice(0, 4);
  return year && /^\d{4}$/.test(year) ? year : null;
}

/** "2010-07-16" -> "July 16, 2010". Returns null for empty or malformed dates. */
export function formatReleaseDate(date?: string | null): string | null {
  if (!date) return null;
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

/** 8.3512 -> "8.4". Unrated movies (0 or null) return null. */
export function formatRating(value?: number | null): string | null {
  return typeof value === "number" && value > 0 ? value.toFixed(1) : null;
}

/** Cosine similarity (0-1) -> "42%". */
export function formatMatch(score: number): string {
  return `${Math.round(Math.max(0, Math.min(1, score)) * 100)}%`;
}

const TMDB_SIZE_SEGMENT = /\/t\/p\/(?:w\d+|original)\//;

/**
 * The backend returns w500 images. This swaps the size segment of a TMDB image
 * URL (for example to w1280 for backdrops or w92 for thumbnails).
 */
export function resizeTmdbImage(
  url: string | null | undefined,
  size: string,
): string | null {
  if (!url) return null;
  return TMDB_SIZE_SEGMENT.test(url)
    ? url.replace(TMDB_SIZE_SEGMENT, `/t/p/${size}/`)
    : url;
}

export function movieToCard(movie: TMDBMovie): MovieCardData {
  return {
    id: movie.tmdb_id,
    title: movie.title || "Untitled",
    posterUrl: movie.poster_url,
    releaseDate: movie.release_date,
    voteAverage: movie.vote_average,
  };
}

export function tfidfToCard(item: TFIDFRecItem): MovieCardData {
  return {
    id: item.tmdb?.tmdb_id ?? null,
    title: item.title || "Untitled",
    posterUrl: item.tmdb?.poster_url ?? null,
    releaseDate: item.tmdb?.release_date ?? null,
    voteAverage: item.tmdb?.vote_average ?? null,
    matchScore: item.score,
  };
}
