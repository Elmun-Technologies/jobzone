import { Skeleton } from "@/components/ui/states";

// Mirrors integrations/page.tsx: heading, the intro, one card per key.
export default function Loading() {
  return (
    <div className="max-w-3xl">
      <Skeleton className="mb-5 h-8 w-56" />
      <Skeleton className="mb-6 h-16 w-full rounded-xl" />
      <Skeleton className="mb-4 h-64 w-full rounded-xl" />
      <Skeleton className="h-64 w-full rounded-xl" />
    </div>
  );
}
