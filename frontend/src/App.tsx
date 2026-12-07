import { useCallback, useEffect, useState } from "react";
import { MotionConfig } from "framer-motion";
import { Header } from "@/components/layout/Header";
import { useModelStatus } from "@/hooks/useModelStatus";
import HomePage from "@/pages/HomePage";
import type { AppView } from "@/types/movie";

// Hash routing keeps the app shareable and back-button friendly without
// needing any server-side rewrite rules on static hosts.
function parseHash(hash: string): AppView {
  const [kind = "", ...rest] = hash.replace(/^#\/?/, "").split("/");
  let value = rest.join("/");
  try {
    value = decodeURIComponent(value);
  } catch {
    return { type: "browse" };
  }

  if (kind === "movie") {
    const tmdbId = Number(value);
    if (Number.isInteger(tmdbId) && tmdbId > 0) return { type: "movie", tmdbId };
  }
  if (kind === "search" && value.trim()) {
    return { type: "search", query: value.trim().slice(0, 200) };
  }
  return { type: "browse" };
}

function viewToHash(view: AppView): string {
  switch (view.type) {
    case "movie":
      return `#/movie/${view.tmdbId}`;
    case "search":
      return `#/search/${encodeURIComponent(view.query)}`;
    default:
      return "#/";
  }
}

export default function App() {
  const { status, retry } = useModelStatus();
  const [view, setView] = useState<AppView>(() => parseHash(window.location.hash));

  const navigate = useCallback((next: AppView) => {
    window.history.pushState({ inApp: true }, "", viewToHash(next));
    setView(next);
    window.scrollTo({ top: 0 });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setView(parseHash(window.location.hash));
      window.scrollTo({ top: 0 });
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  const goHome = useCallback(() => {
    if (view.type === "browse") window.scrollTo({ top: 0, behavior: "smooth" });
    else navigate({ type: "browse" });
  }, [view.type, navigate]);

  const goBack = useCallback(() => {
    if (window.history.state?.inApp) {
      window.history.back();
    } else {
      // Landed on a deep link: there is no earlier in-app page, so go home.
      window.history.replaceState(null, "", "#/");
      setView({ type: "browse" });
      window.scrollTo({ top: 0 });
    }
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-dvh flex-col">
        <Header
          status={status}
          onRetryStatus={retry}
          onHome={goHome}
          onSubmitSearch={(query) => navigate({ type: "search", query })}
          onSelectMovie={(tmdbId) => navigate({ type: "movie", tmdbId })}
        />

        <main className="flex-1">
          <HomePage view={view} status={status} onRetryStatus={retry} onNavigate={navigate} onBack={goBack} />
        </main>

        <footer className="border-t border-border">
          <div className="mx-auto max-w-7xl px-4 py-8 text-xs leading-relaxed text-muted-foreground sm:px-6">
            <p>Movie data and images are provided by TMDB. This product uses the TMDB API but is not endorsed or certified by TMDB.</p>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
