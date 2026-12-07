import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowDown, ArrowLeft, Loader2, RefreshCw, TriangleAlert } from "lucide-react";
import { MovieDetails } from "@/components/movies/MovieDetails";
import { MovieGrid } from "@/components/movies/MovieGrid";
import { RecommendationSection } from "@/components/movies/RecommendationSection";
import { Button } from "@/components/ui/button";
import { cn, movieToCard, tfidfToCard } from "@/lib/utils";
import {
  API_BASE_URL,
  getErrorMessage,
  getGenreRecommendations,
  getHomeMovies,
  getMovieDetails,
  getTfidfWithPosters,
  isAbortError,
  searchMovieBundle,
  searchResultToMovie,
  searchTmdb,
} from "@/services/api";
import type {
  AppView,
  AsyncState,
  HomeCategory,
  ModelStatus,
  MovieCardData,
  SearchBundleResponse,
  TFIDFRecItem,
  TMDBMovie,
  TMDBMovieDetails,
} from "@/types/movie";

const CATEGORIES: { id: HomeCategory; label: string; description: string }[] = [
  { id: "trending", label: "Trending", description: "What people are watching today." },
  { id: "popular", label: "Popular", description: "Crowd favourites right now." },
  { id: "top_rated", label: "Top rated", description: "The highest-rated movies on TMDB." },
  { id: "upcoming", label: "Upcoming", description: "Arriving in cinemas soon." },
  { id: "now_playing", label: "Now playing", description: "In cinemas this week." },
];

// ---------------------------------------------------------------------------
// Small async-state helpers
// ---------------------------------------------------------------------------

function idle<T>(): AsyncState<T> {
  return { status: "idle", data: null, error: null };
}

/** Starts `task`, mirrors its progress into `set`, and ignores results once `signal` aborts. */
function run<T>(
  set: Dispatch<SetStateAction<AsyncState<T>>>,
  task: Promise<T>,
  signal: AbortSignal,
): void {
  set({ status: "loading", data: null, error: null });
  task.then(
    (data) => {
      if (!signal.aborted) set({ status: "success", data, error: null });
    },
    (error: unknown) => {
      if (signal.aborted || isAbortError(error)) return;
      set({ status: "error", data: null, error: getErrorMessage(error) });
    },
  );
}

function mapState<T, U>(state: AsyncState<T | null>, map: (data: T) => U): AsyncState<U> {
  return {
    status: state.status,
    error: state.error,
    data: state.data === null ? null : map(state.data),
  };
}

const isPending = (state: AsyncState<unknown>) => state.status === "idle" || state.status === "loading";

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

interface HomePageProps {
  view: AppView;
  status: ModelStatus;
  onRetryStatus: () => void;
  onNavigate: (view: AppView) => void;
  onBack: () => void;
}

export default function HomePage({ view, status, onRetryStatus, onNavigate, onBack }: HomePageProps) {
  // Data loading starts once the backend has answered /health for the first time.
  const [hasConnected, setHasConnected] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Browse
  const [category, setCategory] = useState<HomeCategory>("trending");
  const [home, setHome] = useState<AsyncState<TMDBMovie[]>>(idle);
  const [spotlight, setSpotlight] = useState<AsyncState<TMDBMovieDetails>>(idle);
  const homeCache = useRef<Partial<Record<HomeCategory, TMDBMovie[]>>>({});

  // Movie view (opened by TMDB id)
  const [movieDetails, setMovieDetails] = useState<AsyncState<TMDBMovieDetails>>(idle);
  const [movieTfidf, setMovieTfidf] = useState<AsyncState<TFIDFRecItem[]>>(idle);
  const [movieGenre, setMovieGenre] = useState<AsyncState<TMDBMovie[]>>(idle);

  // Search view (opened by a text query)
  const [bundle, setBundle] = useState<AsyncState<SearchBundleResponse | null>>(idle);
  const [matches, setMatches] = useState<AsyncState<TMDBMovie[]>>(idle);
  const matchesRef = useRef<HTMLDivElement>(null);

  const isBrowse = view.type === "browse";
  const movieId = view.type === "movie" ? view.tmdbId : null;
  const searchQuery = view.type === "search" ? view.query : null;

  useEffect(() => {
    if (status === "active") setHasConnected(true);
  }, [status]);

  const reload = useCallback(() => {
    delete homeCache.current[category];
    setReloadKey((key) => key + 1);
  }, [category]);

  // --- Browse: category list -------------------------------------------------
  useEffect(() => {
    if (!hasConnected || !isBrowse) return;

    const cached = homeCache.current[category];
    if (cached) {
      setHome({ status: "success", data: cached, error: null });
      return;
    }

    const controller = new AbortController();
    const task = getHomeMovies(category, 24, controller.signal).then((movies) => {
      homeCache.current[category] = movies;
      return movies;
    });
    run(setHome, task, controller.signal);
    return () => controller.abort();
  }, [hasConnected, isBrowse, category, reloadKey]);

  // --- Browse: spotlight (first movie of the category) --------------------------
  const spotlightId = home.status === "success" ? (home.data?.[0]?.tmdb_id ?? null) : null;

  useEffect(() => {
    if (!hasConnected || !isBrowse || spotlightId === null) return;
    const controller = new AbortController();
    run(setSpotlight, getMovieDetails(spotlightId, controller.signal), controller.signal);
    return () => controller.abort();
  }, [hasConnected, isBrowse, spotlightId]);

  // --- Movie view: /movie/id + /recommend/genre + /recommend/tfidf ---------------
  useEffect(() => {
    if (!hasConnected || movieId === null) return;
    const controller = new AbortController();
    const { signal } = controller;

    const detailsTask = getMovieDetails(movieId, signal);
    run(setMovieDetails, detailsTask, signal);
    run(setMovieGenre, getGenreRecommendations(movieId, 12, signal), signal);
    // TF-IDF needs the canonical title, so it waits for the details request.
    run(setMovieTfidf, detailsTask.then((details) => getTfidfWithPosters(details.title, 12, signal)), signal);

    return () => controller.abort();
  }, [hasConnected, movieId, reloadKey]);

  // --- Search view: /movie/search + /tmdb/search ---------------------------------
  useEffect(() => {
    if (!hasConnected || searchQuery === null) return;
    const controller = new AbortController();
    const { signal } = controller;

    run(setBundle, searchMovieBundle(searchQuery, { tfidfTopN: 12, genreLimit: 12 }, signal), signal);
    run(
      setMatches,
      searchTmdb(searchQuery, 1, signal).then((data) => data.results.map(searchResultToMovie)),
      signal,
    );

    return () => controller.abort();
  }, [hasConnected, searchQuery, reloadKey]);

  const handleSelect = useCallback(
    (card: MovieCardData) => {
      if (card.id !== null) onNavigate({ type: "movie", tmdbId: card.id });
      else onNavigate({ type: "search", query: card.title });
    },
    [onNavigate],
  );

  if (!hasConnected) return <BackendGate status={status} onRetry={onRetryStatus} />;

  const viewKey = view.type === "movie" ? `movie-${view.tmdbId}` : view.type === "search" ? `search-${view.query}` : "browse";

  return (
    <>
      {status !== "active" && (
        <div role="status" className="border-b border-border bg-card">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-3 px-4 py-2.5 text-sm text-muted-foreground sm:px-6">
            {status === "starting" ? (
              <Loader2 className="size-4 animate-spin text-primary" aria-hidden />
            ) : (
              <TriangleAlert className="size-4 text-destructive" aria-hidden />
            )}
            <span className="flex-1">
              {status === "starting"
                ? "Reconnecting to the backend..."
                : "The connection to the backend was lost. New requests may fail until it is back."}
            </span>
            {status === "inactive" && (
              <Button variant="outline" size="sm" onClick={onRetryStatus}>
                <RefreshCw />
                Check again
              </Button>
            )}
          </div>
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={viewKey}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
        >
          {view.type === "browse" && (
            <BrowseView
              category={category}
              onCategoryChange={setCategory}
              home={home}
              spotlight={spotlight}
              spotlightId={spotlightId}
              onSelect={handleSelect}
              onOpenMovie={(tmdbId) => onNavigate({ type: "movie", tmdbId })}
              onReload={reload}
            />
          )}

          {view.type === "movie" && (
            <MovieView
              details={movieDetails}
              tfidf={movieTfidf}
              genre={movieGenre}
              onSelect={handleSelect}
              onBack={onBack}
              onReload={reload}
            />
          )}

          {view.type === "search" && (
            <>
              {bundle.status === "success" && bundle.data === null ? (
                <div className="mx-auto max-w-7xl px-4 pt-6 sm:px-6">
                  <Button variant="ghost" size="sm" onClick={onBack} className="-ml-3 text-muted-foreground">
                    <ArrowLeft />
                    Back
                  </Button>
                  <div className="mt-6 max-w-xl">
                    <h1 className="font-heading text-3xl font-bold tracking-tight">No movie found for “{view.query}”</h1>
                    <p className="mt-3 text-muted-foreground">
                      Check the spelling or try a shorter title. Partial matches can appear in the list below.
                    </p>
                  </div>
                </div>
              ) : (
                <MovieView
                  details={mapState(bundle, (b) => b.movie_details)}
                  tfidf={mapState(bundle, (b) => b.tfidf_recommendations)}
                  genre={mapState(bundle, (b) => b.genre_recommendations)}
                  onSelect={handleSelect}
                  onBack={onBack}
                  onReload={reload}
                  extraAction={
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => matchesRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
                    >
                      <ArrowDown />
                      Other matches
                    </Button>
                  }
                />
              )}

              <div ref={matchesRef} className="mx-auto max-w-7xl scroll-mt-24 px-4 pb-20 pt-4 sm:px-6">
                <h2 className="mb-6 font-heading text-2xl font-semibold tracking-tight">
                  All results for “{view.query}”
                </h2>
                <MovieGrid
                  movies={(matches.data ?? []).map(movieToCard)}
                  onSelect={handleSelect}
                  isLoading={isPending(matches)}
                  error={matches.error}
                  onRetry={reload}
                  emptyTitle="No results"
                  emptyDescription="TMDB has no movies with a title like this. Try another spelling."
                />
              </div>
            </>
          )}
        </motion.div>
      </AnimatePresence>
    </>
  );
}

// ---------------------------------------------------------------------------
// Browse
// ---------------------------------------------------------------------------

interface BrowseViewProps {
  category: HomeCategory;
  onCategoryChange: (category: HomeCategory) => void;
  home: AsyncState<TMDBMovie[]>;
  spotlight: AsyncState<TMDBMovieDetails>;
  spotlightId: number | null;
  onSelect: (movie: MovieCardData) => void;
  onOpenMovie: (tmdbId: number) => void;
  onReload: () => void;
}

function BrowseView({ category, onCategoryChange, home, spotlight, spotlightId, onSelect, onOpenMovie, onReload }: BrowseViewProps) {
  const active = CATEGORIES.find((c) => c.id === category) ?? CATEGORIES[0];

  const showSpotlight =
    home.status !== "error" &&
    spotlight.status !== "error" &&
    !(home.status === "success" && spotlightId === null);
  const spotlightReady = spotlight.status === "success" && spotlight.data?.tmdb_id === spotlightId;

  return (
    <>
      {showSpotlight && (
        <MovieDetails
          details={spotlightReady ? spotlight.data : null}
          isLoading={!spotlightReady}
          caption={`Spotlight in ${active.label.toLowerCase()}`}
          onExplore={spotlightId !== null ? () => onOpenMovie(spotlightId) : undefined}
        />
      )}

      <div className="mx-auto max-w-7xl px-4 pb-20 pt-8 sm:px-6">
        <div role="tablist" aria-label="Movie categories" className="flex gap-1 overflow-x-auto border-b border-border">
          {CATEGORIES.map((item) => {
            const isActive = item.id === category;
            return (
              <button
                key={item.id}
                role="tab"
                type="button"
                aria-selected={isActive}
                onClick={() => onCategoryChange(item.id)}
                className={cn(
                  "relative shrink-0 px-4 py-3 font-heading text-sm font-medium outline-none transition-colors focus-visible:text-primary",
                  isActive ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
                {isActive && (
                  <motion.span layoutId="category-underline" className="absolute inset-x-0 -bottom-px h-0.5 bg-primary" />
                )}
              </button>
            );
          })}
        </div>

        <p className="mb-8 mt-5 text-sm text-muted-foreground">{active.description}</p>

        <MovieGrid
          movies={(home.data ?? []).map(movieToCard)}
          onSelect={onSelect}
          isLoading={isPending(home)}
          error={home.error}
          onRetry={onReload}
          skeletonCount={12}
          emptyTitle={`No ${active.label.toLowerCase()} movies right now`}
          emptyDescription="TMDB returned an empty list for this category. Try another category."
        />
      </div>
    </>
  );
}

// ---------------------------------------------------------------------------
// Movie details + both recommendation sections
// ---------------------------------------------------------------------------

interface MovieViewProps {
  details: AsyncState<TMDBMovieDetails>;
  tfidf: AsyncState<TFIDFRecItem[]>;
  genre: AsyncState<TMDBMovie[]>;
  onSelect: (movie: MovieCardData) => void;
  onBack: () => void;
  onReload: () => void;
  extraAction?: ReactNode;
}

function MovieView({ details, tfidf, genre, onSelect, onBack, onReload, extraAction }: MovieViewProps) {
  return (
    <>
      <MovieDetails
        details={details.data}
        isLoading={isPending(details)}
        error={details.error}
        onBack={onBack}
        onRetry={onReload}
      />

      {details.status !== "error" && (
        <div className="mx-auto max-w-7xl space-y-16 px-4 py-14 sm:px-6">
          {extraAction && <div className="-mb-8 flex justify-end">{extraAction}</div>}

          <RecommendationSection
            variant="tfidf"
            movies={(tfidf.data ?? []).map(tfidfToCard)}
            isLoading={isPending(tfidf)}
            error={tfidf.error}
            onRetry={onReload}
            onSelect={onSelect}
          />

          <RecommendationSection
            variant="genre"
            genreName={details.data?.genres[0]?.name}
            movies={(genre.data ?? []).map(movieToCard)}
            isLoading={isPending(genre)}
            error={genre.error}
            onRetry={onReload}
            onSelect={onSelect}
          />
        </div>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Backend gate: shown until /health succeeds for the first time
// ---------------------------------------------------------------------------

function BackendGate({ status, onRetry }: { status: ModelStatus; onRetry: () => void }) {
  const isStarting = status === "starting";

  return (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
      <div className="max-w-xl">
        <h1 className="font-heading text-4xl font-bold tracking-tight text-balance">
          {isStarting ? "Starting the recommendation model" : "The backend isn't reachable"}
        </h1>

        {isStarting ? (
          <p className="mt-4 flex items-start gap-3 text-muted-foreground">
            <Loader2 className="mt-0.5 size-5 shrink-0 animate-spin text-primary" aria-hidden />
            <span>
              The server is waking up and loading its TF-IDF data. Hosted backends can take up to a minute on the
              first request. This page continues on its own.
            </span>
          </p>
        ) : (
          <div className="mt-4 space-y-4 text-muted-foreground">
            {API_BASE_URL ? (
              <p>
                No response from <code className="rounded-sm bg-card px-1.5 py-0.5 text-sm text-foreground">{API_BASE_URL}</code>.
                Make sure the API is running and that its <code className="rounded-sm bg-card px-1.5 py-0.5 text-sm text-foreground">CORS_ORIGINS</code> includes
                this site's address.
              </p>
            ) : (
              <p>
                <code className="rounded-sm bg-card px-1.5 py-0.5 text-sm text-foreground">VITE_API_BASE_URL</code> is not set. Copy{" "}
                <code className="rounded-sm bg-card px-1.5 py-0.5 text-sm text-foreground">.env.example</code> to{" "}
                <code className="rounded-sm bg-card px-1.5 py-0.5 text-sm text-foreground">.env</code>, set your backend URL, and restart the dev server.
              </p>
            )}
            <Button onClick={onRetry}>
              <RefreshCw />
              Try again
            </Button>
          </div>
        )}
      </div>

      <div className="mt-14 opacity-60">
        <MovieGrid movies={[]} onSelect={() => undefined} isLoading skeletonCount={6} />
      </div>
    </div>
  );
}
