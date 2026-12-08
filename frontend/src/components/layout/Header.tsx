import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Film, Loader2, Play, Search, X } from "lucide-react";
import { ModelStatus } from "@/components/layout/ModelStatus";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useDebounce } from "@/hooks/useDebounce";
import { cn, getYear, resizeTmdbImage } from "@/lib/utils";
import { isAbortError, searchResultToMovie, searchTmdb } from "@/services/api";
import type { ModelStatus as ModelStatusValue, TMDBMovie } from "@/types/movie";

const MIN_QUERY_LENGTH = 2;
const MAX_SUGGESTIONS = 6;

interface HeaderProps {
  status: ModelStatusValue;
  onRetryStatus: () => void;
  onHome: () => void;
  onSubmitSearch: (query: string) => void;
  onSelectMovie: (tmdbId: number) => void;
}

export function Header({ status, onRetryStatus, onHome, onSubmitSearch, onSelectMovie }: HeaderProps) {
  const listId = useId();
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [suggestions, setSuggestions] = useState<TMDBMovie[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasError, setHasError] = useState(false);

  const trimmed = query.trim();
  const debounced = useDebounce(trimmed, 300);
  const canSuggest = trimmed.length >= MIN_QUERY_LENGTH;
  const isPending = canSuggest && (trimmed !== debounced || isLoading);
  const showDropdown = isOpen && canSuggest;
  // The last option is always "see all results".
  const optionCount = suggestions.length + 1;

  useEffect(() => {
    if (debounced.length < MIN_QUERY_LENGTH) {
      setSuggestions([]);
      setIsLoading(false);
      setHasError(false);
      return;
    }

    const controller = new AbortController();
    setIsLoading(true);
    setHasError(false);

    searchTmdb(debounced, 1, controller.signal)
      .then((data) => {
        setSuggestions(data.results.slice(0, MAX_SUGGESTIONS).map(searchResultToMovie));
        setActiveIndex(-1);
      })
      .catch((error: unknown) => {
        if (isAbortError(error)) return;
        setSuggestions([]);
        setHasError(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoading(false);
      });

    return () => controller.abort();
  }, [debounced]);

  // Close the dropdown when clicking elsewhere.
  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (!containerRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  const closeDropdown = () => {
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const submitSearch = () => {
    if (!trimmed) return;
    closeDropdown();
    inputRef.current?.blur();
    onSubmitSearch(trimmed);
  };

  const selectSuggestion = (movie: TMDBMovie) => {
    closeDropdown();
    inputRef.current?.blur();
    setQuery("");
    onSelectMovie(movie.tmdb_id);
  };

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    const active = activeIndex >= 0 ? suggestions[activeIndex] : undefined;
    if (showDropdown && active) selectSuggestion(active);
    else submitSearch();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setIsOpen(true);
      setActiveIndex((index) => (index + 1) % optionCount);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((index) => (index <= 0 ? optionCount - 1 : index - 1));
    } else if (event.key === "Escape") {
      closeDropdown();
    }
  };

  const handleHome = () => {
    setQuery("");
    closeDropdown();
    onHome();
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <button
          type="button"
          onClick={handleHome}
          className="group/brand order-1 flex items-center gap-2.5 rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="MovieRecommendation, go to home"
        >
          <span className="flex size-9 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-[0_6px_18px_-6px_rgba(88,198,125,0.7)] transition-transform duration-300 group-hover/brand:scale-110">
            <Play className="size-4 fill-current" aria-hidden />
          </span>
          <span className="font-heading text-lg tracking-tight sm:text-xl">
            <span className="font-medium text-foreground/70">Movie</span>
            <span className="font-extrabold">Recommendation</span>
          </span>
        </button>

        <div className="order-3 w-full md:order-2 md:w-auto md:flex-1 md:max-w-xl" ref={containerRef}>
          <form role="search" onSubmit={handleSubmit} className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              ref={inputRef}
              type="text"
              role="combobox"
              aria-label="Search movies"
              aria-expanded={showDropdown}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined}
              autoComplete="off"
              maxLength={200}
              placeholder="Search for a movie"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setIsOpen(true);
                setActiveIndex(-1);
              }}
              onFocus={() => setIsOpen(true)}
              onKeyDown={handleKeyDown}
              className="h-11 pl-10 pr-10"
            />
            <div className="absolute right-2 top-1/2 -translate-y-1/2">
              {isPending ? (
                <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden />
              ) : query ? (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    inputRef.current?.focus();
                  }}
                  className="rounded-sm p-1 text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                  aria-label="Clear search"
                >
                  <X className="size-4" />
                </button>
              ) : null}
            </div>

            <AnimatePresence>
              {showDropdown && (
                <motion.div
                  id={listId}
                  role="listbox"
                  aria-label="Search suggestions"
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  transition={{ duration: 0.15 }}
                  className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-sm border border-border bg-popover shadow-2xl shadow-black/60"
                >
                  {isPending && suggestions.length === 0 ? (
                    <div className="space-y-1 p-2" aria-hidden>
                      {Array.from({ length: 3 }).map((_, index) => (
                        <div key={index} className="flex items-center gap-3 p-1.5">
                          <Skeleton className="h-12 w-8" />
                          <div className="flex-1 space-y-2">
                            <Skeleton className="h-3.5 w-2/3" />
                            <Skeleton className="h-3 w-1/4" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : hasError ? (
                    <p className="px-4 py-3 text-sm text-muted-foreground">
                      Suggestions are unavailable right now. Press Enter to search anyway.
                    </p>
                  ) : suggestions.length === 0 ? (
                    <p className="px-4 py-3 text-sm text-muted-foreground">
                      No movies match “{debounced}”. Try a different title.
                    </p>
                  ) : (
                    suggestions.map((movie, index) => {
                      const thumb = resizeTmdbImage(movie.poster_url, "w92");
                      const year = getYear(movie.release_date);
                      return (
                        <button
                          key={movie.tmdb_id}
                          id={`${listId}-option-${index}`}
                          type="button"
                          role="option"
                          aria-selected={activeIndex === index}
                          onClick={() => selectSuggestion(movie)}
                          onMouseEnter={() => setActiveIndex(index)}
                          className={cn(
                            "group/option flex w-full items-center gap-3 px-3 py-2 text-left outline-none transition-colors",
                            activeIndex === index ? "bg-accent" : "hover:bg-accent",
                          )}
                        >
                          {thumb ? (
                            <img
                              src={thumb}
                              alt=""
                              loading="lazy"
                              className="h-12 w-8 shrink-0 rounded-sm bg-muted object-cover transition-transform duration-300 group-hover/option:scale-110"
                            />
                          ) : (
                            <span className="flex h-12 w-8 shrink-0 items-center justify-center rounded-sm bg-muted text-muted-foreground">
                              <Film className="size-4" aria-hidden />
                            </span>
                          )}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{movie.title || "Untitled"}</span>
                            <span className="block text-xs text-muted-foreground">{year ?? "Release date unknown"}</span>
                          </span>
                        </button>
                      );
                    })
                  )}

                  <button
                    id={`${listId}-option-${suggestions.length}`}
                    type="button"
                    role="option"
                    aria-selected={activeIndex === suggestions.length}
                    onClick={submitSearch}
                    onMouseEnter={() => setActiveIndex(suggestions.length)}
                    className={cn(
                      "flex w-full items-center gap-2 border-t border-border px-4 py-2.5 text-left text-sm text-primary outline-none transition-colors",
                      activeIndex === suggestions.length ? "bg-accent" : "hover:bg-accent",
                    )}
                  >
                    <Search className="size-3.5" aria-hidden />
                    <span className="truncate">See all results for “{trimmed}”</span>
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </form>
        </div>

        <ModelStatus status={status} onRetry={onRetryStatus} className="order-2 ml-auto md:order-3 md:ml-0" />
      </div>
    </header>
  );
}