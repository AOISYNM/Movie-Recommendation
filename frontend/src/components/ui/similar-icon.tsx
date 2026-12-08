import type { SVGProps } from "react";

/**
 * "Similar titles" icon: a source square, the matching results and a return
 * arrow into the second square. Stroke-based so it inherits `currentColor`
 * and sizes like any lucide icon (`className="size-4"`).
 */
export function SimilarIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <rect x="2.5" y="3" width="8" height="8" rx="1.5" />
      <path d="M15 4.5c1 2 1 4 0 6" />
      <path d="M19 4.5c1 2 1 4 0 6" />
      <path d="M3 15v1.5a2 2 0 0 0 2 2h4.5" />
      <path d="m7.5 15.5 2.5 3-2.5 3" />
      <rect x="14" y="14" width="8" height="8" rx="1.5" />
    </svg>
  );
}