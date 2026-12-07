import { motion } from "framer-motion";
import { Clapperboard, RefreshCw, TriangleAlert } from "lucide-react";
import { MovieCard } from "@/components/movies/MovieCard";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import type { MovieCardData } from "@/types/movie";

const GRID_CLASSES =
  "grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6";

interface MovieGridProps {
  movies: MovieCardData[];
  onSelect: (movie: MovieCardData) => void;
  isLoading?: boolean;
  error?: string | null;
  onRetry?: () => void;
  skeletonCount?: number;
  emptyTitle?: string;
  emptyDescription?: string;
}

export function MovieGrid({
  movies,
  onSelect,
  isLoading = false,
  error = null,
  onRetry,
  skeletonCount = 12,
  emptyTitle = "Nothing to show yet",
  emptyDescription = "There are no movies in this list.",
}: MovieGridProps) {
  if (isLoading) {
    return (
      <div className={GRID_CLASSES} aria-busy="true" aria-label="Loading movies">
        {Array.from({ length: skeletonCount }).map((_, index) => (
          <div key={index}>
            <Skeleton className="aspect-[2/3] w-full" />
            <Skeleton className="mt-3 h-4 w-4/5" />
            <Skeleton className="mt-2 h-3 w-1/4" />
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="flex flex-col items-start gap-4 rounded-sm border border-border bg-card p-6 sm:flex-row sm:items-center">
        <TriangleAlert className="size-6 shrink-0 text-destructive" aria-hidden />
        <div className="flex-1">
          <p className="font-heading font-medium">This list could not be loaded</p>
          <p className="mt-1 text-sm text-muted-foreground">{error}</p>
        </div>
        {onRetry && (
          <Button variant="outline" size="sm" onClick={onRetry}>
            <RefreshCw />
            Try again
          </Button>
        )}
      </div>
    );
  }

  if (movies.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3 rounded-sm border border-dashed border-border p-8">
        <Clapperboard className="size-6 text-muted-foreground" aria-hidden />
        <div>
          <p className="font-heading font-medium">{emptyTitle}</p>
          <p className="mt-1 max-w-md text-sm text-muted-foreground">{emptyDescription}</p>
        </div>
      </div>
    );
  }

  return (
    <motion.div
      className={GRID_CLASSES}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.35 }}
    >
      {movies.map((movie, index) => (
        <MovieCard key={`${movie.id ?? movie.title}-${index}`} movie={movie} onSelect={onSelect} />
      ))}
    </motion.div>
  );
}
