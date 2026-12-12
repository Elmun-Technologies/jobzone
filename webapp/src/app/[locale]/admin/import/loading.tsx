import { Skeleton } from "@/components/ui/states";
import { AdminListSkeleton } from "@/components/admin/table-skeleton";

// Mirrors import/page.tsx: stats row, the "new source" card, then the table.
export default function Loading() {
  return (
    <div>
      <Skeleton className="mb-5 h-8 w-56" />
      <Skeleton className="mb-6 h-20 w-full rounded-xl" />
      <Skeleton className="mb-6 h-48 w-full rounded-xl" />
      <AdminListSkeleton withSearch={false} columns={4} />
    </div>
  );
}
