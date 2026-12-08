import { Layers } from "lucide-react";
import { MovieGrid } from "@/components/movies/MovieGrid";
import { Badge } from "@/components/ui/badge";
import { SimilarIcon } from "@/components/ui/similar-icon";
import type { MovieCardData } from "@/types/movie";

interface RecommendationSectionProps {
  variant: "tfidf" | "genre";
  movies: MovieCardData[];
  isLoading: boolean;
  error: string | null;
  genreName?: string | null;
  onRetry: () => void;
  onSelect: (movie: MovieCardData) => void;
}

export function RecommendationSection({
  variant,
  movies,
  isLoading,
  error,
  genreName,
  onRetry,
  onSelect,
}: RecommendationSectionProps) {
  const isTfidf = variant === "tfidf";
  const Icon = isTfidf ? SimilarIcon : Layers;

  const title = isTfidf ? "Similar story and themes" : genreName ? `More ${genreName} films` : "More from this genre";
  const description = isTfidf
    ? "Ranked by how closely their plot keywords match, using TF-IDF text similarity."
    : genreName
      ? `Popular movies that share the ${genreName} genre.`
      : "Popular movies from the same genre.";

  return (
    <section aria-labelledby={`${variant}-heading`}>
      <div className="mb-6 flex items-start gap-4">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-sm border border-border bg-card text-primary">
          <Icon className="size-5" aria-hidden />
        </span>
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 id={`${variant}-heading`} className="font-heading text-2xl font-semibold tracking-tight">
              {title}
            </h2>
            <Badge variant="outline">{isTfidf ? "TF-IDF" : "Genre-based"}</Badge>
          </div>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">{description}</p>
        </div>
      </div>

      <MovieGrid
        movies={movies}
        onSelect={onSelect}
        isLoading={isLoading}
        error={error}
        onRetry={onRetry}
        skeletonCount={6}
        emptyTitle={isTfidf ? "No similar titles found" : "No genre matches found"}
        emptyDescription={
          isTfidf
            ? "This movie isn't in the recommender's dataset, so there is nothing to compare it with. Try the genre picks instead."
            : "TMDB has no genre information for this movie, so there is nothing to suggest."
        }
      />
    </section>
  );
}