// ---------------------------------------------------------------------------
// Backend response shapes (mirrors the Pydantic models in the FastAPI app).
// ---------------------------------------------------------------------------

export interface Genre {
  id: number;
  name: string;
}

/** TMDBMovie: used by /home, /recommend/genre and nested in TF-IDF items. */
export interface TMDBMovie {
  tmdb_id: number;
  title: string;
  poster_url: string | null;
  release_date: string | null;
  vote_average: number | null;
}

/** TMDBMovieDetails: returned by /movie/id/{tmdb_id}. */
export interface TMDBMovieDetails {
  tmdb_id: number;
  title: string;
  overview: string | null;
  poster_url: string | null;
  release_date: string | null;
  backdrop_url: string | null;
  genres: Genre[];
}

/** TFIDFRecItem: item of SearchBundleResponse.tfidf_recommendations. */
export interface TFIDFRecItem {
  title: string;
  score: number;
  tmdb: TMDBMovie | null;
}

/** Raw item returned by GET /recommend/tfidf (no TMDB card attached). */
export interface TFIDFScore {
  title: string;
  score: number;
}

/** GET /movie/search */
export interface SearchBundleResponse {
  query: string;
  movie_details: TMDBMovieDetails;
  tfidf_recommendations: TFIDFRecItem[];
  genre_recommendations: TMDBMovie[];
}

/** GET /health */
export interface HealthResponse {
  status: string;
}

/**
 * GET /tmdb/search proxies TMDB's raw payload. Only the fields the UI reads
 * are typed, and all of them may be missing.
 */
export interface TMDBSearchResult {
  id: number;
  title?: string | null;
  name?: string | null;
  poster_path?: string | null;
  release_date?: string | null;
  vote_average?: number | null;
}

export interface TMDBSearchResponse {
  page: number;
  results: TMDBSearchResult[];
  total_pages: number;
  total_results: number;
}

export type HomeCategory =
  | "trending"
  | "popular"
  | "top_rated"
  | "upcoming"
  | "now_playing";

// ---------------------------------------------------------------------------
// Frontend-only types
// ---------------------------------------------------------------------------

export type ModelStatus = "active" | "inactive" | "starting";

export type AppView =
  | { type: "browse" }
  | { type: "movie"; tmdbId: number }
  | { type: "search"; query: string };

export type AsyncStatus = "idle" | "loading" | "success" | "error";

export interface AsyncState<T> {
  status: AsyncStatus;
  data: T | null;
  error: string | null;
}

/** Display model shared by every poster card. `id` is null without a TMDB match. */
export interface MovieCardData {
  id: number | null;
  title: string;
  posterUrl: string | null;
  releaseDate: string | null;
  voteAverage: number | null;
  /** TF-IDF cosine similarity, 0-1. Only set for TF-IDF recommendations. */
  matchScore?: number;
}
