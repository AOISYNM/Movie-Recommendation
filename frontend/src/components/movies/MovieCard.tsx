import { useState } from "react";
import { Film, Star } from "lucide-react";
import { cn, formatMatch, formatRating, getYear } from "@/lib/utils";
import type { MovieCardData } from "@/types/movie";

interface MovieCardProps {
  movie: MovieCardData;
  onSelect: (movie: MovieCardData) => void;
}

export function MovieCard({ movie, onSelect }: MovieCardProps) {
  const [imageFailed, setImageFailed] = useState(false);
  const year = getYear(movie.releaseDate);
  const rating = formatRating(movie.voteAverage);
  const showPoster = Boolean(movie.posterUrl) && !imageFailed;

  return (
    <button
      type="button"
      onClick={() => onSelect(movie)}
      className="group block w-full text-left outline-none"
    >
      <div
        className={cn(
          "relative aspect-[2/3] overflow-hidden rounded-sm border border-border bg-card transition-colors",
          "group-hover:border-primary/70 group-hover:shadow-[0_18px_40px_-18px_rgba(88,198,125,0.45)] group-focus-visible:border-primary group-focus-visible:ring-2 group-focus-visible:ring-ring",
        )}
      >
        {showPoster ? (
          <img
            src={movie.posterUrl ?? undefined}
            alt={`Poster for ${movie.title}`}
            loading="lazy"
            onError={() => setImageFailed(true)}
            className="h-full w-full object-cover transition-transform duration-500 ease-out will-change-transform group-hover:scale-110 group-focus-visible:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100"
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-4 text-center text-muted-foreground">
            <Film className="size-7 transition-transform duration-500 group-hover:scale-125" aria-hidden />
            <span className="line-clamp-4 font-heading text-sm leading-snug">{movie.title}</span>
            <span className="text-xs">No poster available</span>
          </div>
        )}

        {rating && (
          <span className="absolute left-2 top-2 flex items-center gap-1 rounded-sm bg-background/85 px-1.5 py-0.5 text-xs font-medium backdrop-blur">
            <Star className="size-3 fill-primary text-primary" aria-hidden />
            {rating}
          </span>
        )}

        {movie.matchScore !== undefined && (
          <span className="absolute bottom-2 right-2 rounded-sm bg-primary px-1.5 py-0.5 text-xs font-bold text-primary-foreground">
            {formatMatch(movie.matchScore)} match
          </span>
        )}
      </div>

      <div className="mt-3">
        <h3 className="line-clamp-2 text-sm font-medium leading-snug transition-colors group-hover:text-primary group-focus-visible:text-primary">
          {movie.title}
        </h3>
        <p className="mt-0.5 text-xs text-muted-foreground">{year ?? "Release date unknown"}</p>
      </div>
    </button>
  );
}