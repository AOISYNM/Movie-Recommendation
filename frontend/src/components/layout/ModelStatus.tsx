import { motion } from "framer-motion";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ModelStatus as ModelStatusValue } from "@/types/movie";

const CONFIG: Record<ModelStatusValue, { label: string; dot: string; text: string }> = {
  active: { label: "MODEL ACTIVE", dot: "bg-emerald-400", text: "text-emerald-300" },
  starting: { label: "MODEL STARTING", dot: "bg-primary", text: "text-primary" },
  inactive: { label: "MODEL INACTIVE", dot: "bg-red-500", text: "text-red-400" },
};

interface ModelStatusProps {
  status: ModelStatusValue;
  onRetry?: () => void;
  className?: string;
}

export function ModelStatus({ status, onRetry, className }: ModelStatusProps) {
  const { label, dot, text } = CONFIG[status];
  const base = cn(
    "inline-flex h-9 items-center gap-2.5 rounded-sm border border-border bg-card px-3 font-heading text-[11px] font-medium tracking-wider",
    text,
    className,
  );

  const content = (
    <>
      <span className="relative flex size-2">
        {status !== "inactive" && (
          <motion.span
            aria-hidden
            className={cn("absolute inline-flex h-full w-full rounded-full", dot)}
            animate={{ scale: [1, 2.6], opacity: [0.55, 0] }}
            transition={{
              duration: status === "starting" ? 1.1 : 2.6,
              repeat: Infinity,
              ease: "easeOut",
            }}
          />
        )}
        <span className={cn("relative inline-flex size-2 rounded-full", dot)} />
      </span>
      <span>{label}</span>
    </>
  );

  if (status === "inactive" && onRetry) {
    return (
      <button
        type="button"
        onClick={onRetry}
        title="Check the connection again"
        className={cn(
          base,
          "outline-none transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring",
        )}
      >
        {content}
        <RefreshCw className="size-3 text-muted-foreground" aria-hidden />
        <span className="sr-only">Retry connection</span>
      </button>
    );
  }

  return (
    <div role="status" aria-live="polite" className={base}>
      {content}
    </div>
  );
}
