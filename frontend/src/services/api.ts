import type {
  Genre,
  HealthResponse,
  HomeCategory,
  SearchBundleResponse,
  TFIDFRecItem,
  TFIDFScore,
  TMDBMovie,
  TMDBMovieDetails,
  TMDBSearchResponse,
  TMDBSearchResult,
} from "@/types/movie";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/**
 * Backend origin, injected at build time. Only the backend URL lives here:
 * the TMDB key never leaves the backend.
 */
export const API_BASE_URL: string = (
  (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? ""
)
  .trim()
  .replace(/\/+$/, "");

/** Public TMDB image CDN, used only to build poster URLs for raw search results. */
const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w500";

const DEFAULT_TIMEOUT_MS = 20_000;

// ---------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------

export class ApiError extends Error {
  readonly status: number | null;

  constructor(message: string, status: number | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/** Converts any thrown value into a message that is safe to show in the UI. */
export function getErrorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return "Something went wrong. Please try again.";
}

// ---------------------------------------------------------------------------
// Transport
// ---------------------------------------------------------------------------

type QueryValue = string | number | boolean | null | undefined;

interface RequestOptions {
  signal?: AbortSignal;
  timeoutMs?: number;
}

async function readErrorDetail(response: Response): Promise<string> {
  try {
    const body = await response.json();
    const detail = body?.detail;
    if (typeof detail === "string" && detail) return detail;
    if (Array.isArray(detail) && detail[0]?.msg) return String(detail[0].msg);
  } catch {
    // Body was not JSON; fall through to the generic message.
  }
  return `The server responded with an error (${response.status}).`;
}

async function request<T>(
  path: string,
  query: Record<string, QueryValue> = {},
  { signal, timeoutMs = DEFAULT_TIMEOUT_MS }: RequestOptions = {},
): Promise<T> {
  if (!API_BASE_URL) {
    throw new ApiError(
      "VITE_API_BASE_URL is not set. Copy .env.example to .env and point it at your backend.",
    );
  }

  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") {
      search.set(key, String(value));
    }
  }
  const queryString = search.toString();
  const url = `${API_BASE_URL}${path}${queryString ? `?${queryString}` : ""}`;

  // Merge the caller's signal with a timeout so cold-starting servers can't hang the UI.
  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const forwardAbort = () => controller.abort();
  if (signal?.aborted) controller.abort();
  else signal?.addEventListener("abort", forwardAbort, { once: true });

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      throw new ApiError(await readErrorDetail(response), response.status);
    }

    try {
      return (await response.json()) as T;
    } catch {
      throw new ApiError("The server returned an unexpected response.", response.status);
    }
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (timedOut) throw new ApiError("The server took too long to respond.");
    if (isAbortError(error)) throw error;
    // fetch() rejects with a TypeError for network failures and blocked CORS requests.
    throw new ApiError(
      "Could not reach the server. Check that the backend is running and that CORS_ORIGINS allows this site.",
    );
  } finally {
    window.clearTimeout(timer);
    signal?.removeEventListener("abort", forwardAbort);
  }
}

// ---------------------------------------------------------------------------
// Normalisers: never trust nullable or missing fields
// ---------------------------------------------------------------------------

function normalizeGenres(value: unknown): Genre[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (g): g is Genre =>
      typeof g === "object" && g !== null && typeof g.id === "number" && typeof g.name === "string",
  );
}

function normalizeMovie(raw: Partial<TMDBMovie>): TMDBMovie {
  return {
    tmdb_id: Number(raw.tmdb_id),
    title: raw.title ?? "",
    poster_url: raw.poster_url ?? null,
    release_date: raw.release_date || null,
    vote_average: typeof raw.vote_average === "number" ? raw.vote_average : null,
  };
}

function normalizeMovieList(raw: unknown): TMDBMovie[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => normalizeMovie(item as Partial<TMDBMovie>))
    .filter((movie) => Number.isFinite(movie.tmdb_id));
}

function normalizeDetails(raw: Partial<TMDBMovieDetails>): TMDBMovieDetails {
  return {
    tmdb_id: Number(raw.tmdb_id),
    title: raw.title ?? "",
    overview: raw.overview?.trim() ? raw.overview : null,
    poster_url: raw.poster_url ?? null,
    release_date: raw.release_date || null,
    backdrop_url: raw.backdrop_url ?? null,
    genres: normalizeGenres(raw.genres),
  };
}

function normalizeTfidfItems(raw: unknown): TFIDFRecItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item) => item && typeof item.title === "string")
    .map((item) => ({
      title: item.title as string,
      score: typeof item.score === "number" ? item.score : 0,
      tmdb: item.tmdb ? normalizeMovie(item.tmdb) : null,
    }));
}

// ---------------------------------------------------------------------------
// TMDB search helpers
// ---------------------------------------------------------------------------

export function searchResultToMovie(result: TMDBSearchResult): TMDBMovie {
  return {
    tmdb_id: result.id,
    title: result.title || result.name || "",
    poster_url: result.poster_path ? `${TMDB_IMAGE_BASE}${result.poster_path}` : null,
    release_date: result.release_date || null,
    vote_average: typeof result.vote_average === "number" ? result.vote_average : null,
  };
}

// ---------------------------------------------------------------------------
// Endpoints
// ---------------------------------------------------------------------------

/** GET /health */
export function getHealth(signal?: AbortSignal): Promise<HealthResponse> {
  return request<HealthResponse>("/health", {}, { signal, timeoutMs: 10_000 });
}

/** GET /home */
export async function getHomeMovies(
  category: HomeCategory,
  limit = 24,
  signal?: AbortSignal,
): Promise<TMDBMovie[]> {
  const data = await request<unknown>("/home", { category, limit }, { signal });
  return normalizeMovieList(data);
}

/** GET /tmdb/search (raw TMDB payload). */
export async function searchTmdb(
  query: string,
  page = 1,
  signal?: AbortSignal,
): Promise<TMDBSearchResponse> {
  const data = await request<Partial<TMDBSearchResponse> | null>(
    "/tmdb/search",
    { query, page },
    { signal },
  );
  const results = Array.isArray(data?.results)
    ? data.results.filter((r) => r && typeof r.id === "number")
    : [];
  return {
    page: data?.page ?? page,
    results,
    total_pages: data?.total_pages ?? 1,
    total_results: data?.total_results ?? results.length,
  };
}

/** GET /movie/id/{tmdb_id} */
export async function getMovieDetails(
  tmdbId: number,
  signal?: AbortSignal,
): Promise<TMDBMovieDetails> {
  const data = await request<Partial<TMDBMovieDetails>>(`/movie/id/${tmdbId}`, {}, { signal });
  return normalizeDetails(data);
}

/**
 * GET /movie/search
 * Resolves to null when TMDB has no match (the backend answers 404).
 */
export async function searchMovieBundle(
  query: string,
  { tfidfTopN = 12, genreLimit = 12 }: { tfidfTopN?: number; genreLimit?: number } = {},
  signal?: AbortSignal,
): Promise<SearchBundleResponse | null> {
  try {
    const data = await request<Partial<SearchBundleResponse>>(
      "/movie/search",
      { query, tfidf_top_n: tfidfTopN, genre_limit: genreLimit },
      { signal, timeoutMs: 45_000 },
    );
    if (!data.movie_details) return null;
    return {
      query: data.query ?? query,
      movie_details: normalizeDetails(data.movie_details),
      tfidf_recommendations: normalizeTfidfItems(data.tfidf_recommendations),
      genre_recommendations: normalizeMovieList(data.genre_recommendations),
    };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

/** GET /recommend/genre */
export async function getGenreRecommendations(
  tmdbId: number,
  limit = 12,
  signal?: AbortSignal,
): Promise<TMDBMovie[]> {
  const data = await request<unknown>("/recommend/genre", { tmdb_id: tmdbId, limit }, { signal });
  return normalizeMovieList(data);
}

/**
 * GET /recommend/tfidf
 * Resolves to [] when the title is not in the local dataset (the backend answers 404).
 */
export async function getTfidfRecommendations(
  title: string,
  topN = 12,
  signal?: AbortSignal,
): Promise<TFIDFScore[]> {
  try {
    const data = await request<unknown>("/recommend/tfidf", { title, top_n: topN }, { signal });
    if (!Array.isArray(data)) return [];
    return data
      .filter((item) => item && typeof item.title === "string")
      .map((item) => ({
        title: item.title as string,
        score: typeof item.score === "number" ? item.score : 0,
      }));
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return [];
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Composite helper: TF-IDF titles + posters
// ---------------------------------------------------------------------------

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  task: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  async function worker() {
    while (cursor < items.length) {
      const index = cursor++;
      results[index] = await task(items[index]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function resolveCardByTitle(title: string, signal?: AbortSignal): Promise<TMDBMovie | null> {
  try {
    const data = await searchTmdb(title, 1, signal);
    const first = data.results[0];
    return first ? searchResultToMovie(first) : null;
  } catch (error) {
    if (isAbortError(error)) throw error;
    return null; // A missing poster must never break the whole section.
  }
}

/**
 * /recommend/tfidf only returns titles and scores. This attaches a poster card
 * to each title through /tmdb/search, the same thing /movie/search does
 * server-side, so both entry points render identical data.
 */
export async function getTfidfWithPosters(
  title: string,
  topN = 12,
  signal?: AbortSignal,
): Promise<TFIDFRecItem[]> {
  const scores = await getTfidfRecommendations(title, topN, signal);
  const cards = await mapWithConcurrency(scores, 4, (item) => resolveCardByTitle(item.title, signal));
  return scores.map((item, index) => ({
    title: item.title,
    score: item.score,
    tmdb: cards[index],
  }));
}
