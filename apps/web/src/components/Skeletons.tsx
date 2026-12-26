export function ScoreboardSkeleton() {
  return (
    <div className="rounded-2xl border border-slate-800/80 bg-[#111827]/90 p-5 shadow-2xl">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="skeleton-shimmer h-4 w-32 rounded-md" />
          <div className="skeleton-shimmer h-6 w-56 rounded-md" />
        </div>
        <div className="skeleton-shimmer h-8 w-28 rounded-full" />
      </div>
      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="skeleton-shimmer h-24 rounded-xl" />
        <div className="skeleton-shimmer h-24 rounded-xl" />
        <div className="skeleton-shimmer h-24 rounded-xl" />
      </div>
    </div>
  );
}

export function FeedSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 5 }).map((_, i) => (
        <div
          key={i}
          className="flex items-start gap-3 rounded-xl border border-slate-800/70 bg-slate-900/50 p-3.5"
        >
          <div className="skeleton-shimmer h-10 w-10 shrink-0 rounded-lg" />
          <div className="flex-1 space-y-2">
            <div className="skeleton-shimmer h-3.5 w-36 rounded" />
            <div className="skeleton-shimmer h-4 w-full rounded" />
          </div>
        </div>
      ))}
    </div>
  );
}

export function CardsGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-xl border border-slate-800/70 bg-slate-900/60 p-4 space-y-3">
          <div className="flex justify-between">
            <div className="skeleton-shimmer h-3.5 w-24 rounded" />
            <div className="skeleton-shimmer h-4 w-14 rounded-full" />
          </div>
          <div className="skeleton-shimmer h-5 w-44 rounded" />
          <div className="skeleton-shimmer h-5 w-40 rounded" />
          <div className="skeleton-shimmer h-3 w-32 rounded" />
        </div>
      ))}
    </div>
  );
}
