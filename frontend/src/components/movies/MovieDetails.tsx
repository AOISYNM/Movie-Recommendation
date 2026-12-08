import { useState } from "react";
import { motion } from "framer-motion";
import { ArrowLeft, CalendarDays, Film, Maximize2, RefreshCw, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SimilarIcon } from "@/components/ui/similar-icon";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { cn, formatReleaseDate, resizeTmdbImage } from "@/lib/utils";
import type { TMDBMovieDetails } from "@/types/movie";

interface MovieDetailsProps {
  details: TMDBMovieDetails | null;
  isLoading?: boolean;
  error?: string | null;
  /** Small caption shown above the title (used by the home spotlight). */
  caption?: string;
  onBack?: () => void;
  /** When set, shows a "Find similar films" button and trims the overview. */
  onExplore?: () => void;
  onRetry?: () => void;
}

export function MovieDetails({ details, isLoading = false, error = null, caption, onBack, onExplore, onRetry }: MovieDetailsProps) {
  if (isLoading) return <DetailsSkeleton hasBack={Boolean(onBack)} />;

  if (error) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        {onBack && (
          <Button variant="ghost" size="sm" onClick={onBack} className="-ml-3 mb-6 text-muted-foreground">
            <ArrowLeft />
            Back
          </Button>
        )}
        <div role="alert" className="flex flex-col items-start gap-4 rounded-sm border border-border bg-card p-6 sm:flex-row sm:items-center">
          <TriangleAlert className="size-6 shrink-0 text-destructive" aria-hidden />
          <div className="flex-1">
            <p className="font-heading font-medium">This movie could not be loaded</p>
            <p className="mt-1 text-sm text-muted-foreground">{error}</p>
          </div>
          {onRetry && (
            <Button variant="outline" size="sm" onClick={onRetry}>
              <RefreshCw />
              Try again
            </Button>
          )}
        </div>
      </div>
    );
  }

  if (!details) return null;

  // Keyed so image-failure state resets when the movie changes.
  return <DetailsHero key={details.tmdb_id} details={details} caption={caption} onBack={onBack} onExplore={onExplore} />;
}

function DetailsHero({
  details,
  caption,
  onBack,
  onExplore,
}: {
  details: TMDBMovieDetails;
  caption?: string;
  onBack?: () => void;
  onExplore?: () => void;
}) {
  const [backdropFailed, setBackdropFailed] = useState(false);
  const [posterFailed, setPosterFailed] = useState(false);

  const backdrop = resizeTmdbImage(details.backdrop_url, "w1280");
  const poster = details.poster_url;
  const releaseDate = formatReleaseDate(details.release_date);
  const isSpotlight = Boolean(onExplore);

  return (
    <section className="relative isolate overflow-hidden border-b border-border">
      {backdrop && !backdropFailed && (
        <motion.img
          src={backdrop}
          alt=""
          aria-hidden
          onError={() => setBackdropFailed(true)}
          initial={{ opacity: 0, scale: 1.06 }}
          animate={{ opacity: 0.5, scale: 1 }}
          transition={{ duration: 1.4, ease: "easeOut" }}
          className="absolute inset-0 -z-20 h-full w-full object-cover"
        />
      )}
      <div className="absolute inset-0 -z-10 bg-gradient-to-t from-background via-background/75 to-background/25" />

      <div className="mx-auto max-w-7xl px-4 pb-12 pt-6 sm:px-6 md:pb-16">
        {onBack && (
          <Button variant="ghost" size="sm" onClick={onBack} className="-ml-3 mb-6 text-muted-foreground hover:text-foreground">
            <ArrowLeft />
            Back
          </Button>
        )}

        <div className={cn("flex flex-col gap-8 md:min-h-[26rem] md:flex-row md:items-end md:gap-12", !onBack && "pt-8")}>
          <div className="w-40 shrink-0 sm:w-48 md:w-60">
            {poster && !posterFailed ? (
              <Dialog>
                <DialogTrigger asChild>
                  <button
                    type="button"
                    aria-label={`Enlarge poster for ${details.title}`}
                    className="group relative block w-full overflow-hidden rounded-sm border border-border bg-card shadow-2xl shadow-black/50 outline-none transition-colors hover:border-primary/70 focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <img
                      src={poster}
                      alt={`Poster for ${details.title}`}
                      onError={() => setPosterFailed(true)}
                      className="aspect-[2/3] w-full object-cover transition-transform duration-500 ease-out group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                    />
                    <span className="absolute bottom-2 right-2 rounded-sm bg-background/80 p-1.5 opacity-0 backdrop-blur transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                      <Maximize2 className="size-3.5" aria-hidden />
                    </span>
                  </button>
                </DialogTrigger>
                <DialogContent className="max-w-sm p-0" aria-describedby={undefined}>
                  <DialogTitle className="sr-only">{details.title} poster</DialogTitle>
                  <img
                    src={resizeTmdbImage(poster, "w780") ?? poster}
                    alt={`Poster for ${details.title}`}
                    className="w-full"
                  />
                </DialogContent>
              </Dialog>
            ) : (
              <div className="flex aspect-[2/3] w-full flex-col items-center justify-center gap-2 rounded-sm border border-border bg-card text-muted-foreground">
                <Film className="size-8" aria-hidden />
                <span className="text-xs">No poster available</span>
              </div>
            )}
          </div>

          <motion.div
            className="min-w-0 flex-1"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1, ease: "easeOut" }}
          >
            {caption && <p className="mb-3 text-sm font-medium text-primary">{caption}</p>}
            <h1 className="font-heading text-4xl font-bold leading-[1.05] tracking-tight text-balance sm:text-5xl lg:text-6xl">
              {details.title || "Untitled"}
            </h1>

            <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
              <span className="flex items-center gap-2 text-sm text-muted-foreground">
                <CalendarDays className="size-4" aria-hidden />
                {releaseDate ? `Released ${releaseDate}` : "Release date unknown"}
              </span>
              {details.genres.length > 0 && (
                <ul className="flex flex-wrap gap-2" aria-label="Genres">
                  {details.genres.map((genre) => (
                    <li key={genre.id}>
                      <Badge variant="outline" className="bg-background/40 backdrop-blur">
                        {genre.name}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <p className={cn("mt-6 max-w-2xl text-base leading-relaxed text-foreground/80", isSpotlight && "line-clamp-4")}>
              {details.overview ?? "No overview is available for this movie yet."}
            </p>

            {onExplore && (
              <Button size="lg" onClick={onExplore} className="mt-8">
                <SimilarIcon />
                Find similar films
              </Button>
            )}
          </motion.div>
        </div>
      </div>
    </section>
  );
}

function DetailsSkeleton({ hasBack }: { hasBack: boolean }) {
  return (
    <section className="border-b border-border" aria-busy="true" aria-label="Loading movie">
      <div className="mx-auto max-w-7xl px-4 pb-12 pt-6 sm:px-6 md:pb-16">
        {hasBack && <Skeleton className="mb-6 h-8 w-20" />}
        <div className={cn("flex flex-col gap-8 md:min-h-[26rem] md:flex-row md:items-end md:gap-12", !hasBack && "pt-8")}>
          <Skeleton className="aspect-[2/3] w-40 shrink-0 sm:w-48 md:w-60" />
          <div className="flex-1 space-y-5">
            <Skeleton className="h-12 w-3/4 max-w-xl" />
            <div className="flex gap-2">
              <Skeleton className="h-6 w-20" />
              <Skeleton className="h-6 w-24" />
              <Skeleton className="h-6 w-16" />
            </div>
            <div className="max-w-2xl space-y-2.5">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-2/3" />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}