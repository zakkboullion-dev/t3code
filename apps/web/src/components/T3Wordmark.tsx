import type { SVGProps } from "react";

// Gulfline mark. The export keeps its upstream name so merges from upstream stay small.
export function T3Wordmark(props: SVGProps<SVGSVGElement>) {
  return (
    <svg {...props} viewBox="6 6 14 12" xmlns="http://www.w3.org/2000/svg">
      <path d="M20 6H8a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12v-8h-7v3h4v2H9V9h11z" fill="currentColor" />
    </svg>
  );
}
