import { Skeleton } from "@/components/ui/states";

// Mirrors integrations/page.tsx: heading, the intro, a grid of compact cards.
export default function Loading() {
  return (
    <div className="max-w-6xl">
      <Skeleton className="mb-3 h-10 w-56" />
      <Skeleton className="mb-6 h-10 w-full max-w-3xl" />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, i) => (
          <Skeleton key={i} className="h-36 w-full rounded-xl" />
        ))}
      </div>
    </div>
  );
}
