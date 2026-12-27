export default function DashboardLoading() {
  return (
    <div className="felt-backdrop min-h-screen">
      <div className="tricolore-bar h-[3px] w-full" />
      <div className="border-b border-[#dfd2b8] bg-[#fffdf9]/95">
        <div className="mx-auto max-w-7xl px-4 py-4 sm:px-6">
          <div className="h-11 w-64 animate-pulse rounded-xl bg-[#efe6d2]" />
          <div className="mt-4 flex gap-3 overflow-hidden">
            {Array.from({ length: 7 }).map((_, i) => (
              <div key={i} className="h-6 w-24 animate-pulse rounded-md bg-[#f2ead8]" />
            ))}
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div
              key={i}
              className="h-28 animate-pulse rounded-2xl border border-[#dfd2b8] bg-[#fffdf9]"
            />
          ))}
        </div>
        <div className="h-96 animate-pulse rounded-2xl border border-[#dfd2b8] bg-[#fffdf9]" />
      </div>
    </div>
  );
}
