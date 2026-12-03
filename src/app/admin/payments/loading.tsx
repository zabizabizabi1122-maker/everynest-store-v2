export default function AdminPaymentsLoading() {
  return (
    <div>
      <div className="h-8 w-56 animate-pulse rounded-lg bg-neutral-200" />
      <div className="mt-3 h-4 w-80 animate-pulse rounded bg-neutral-100" />
      <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div key={index} className="h-24 animate-pulse rounded-2xl border border-neutral-200 bg-white" />
        ))}
      </div>
      <div className="mt-6 h-10 w-full max-w-3xl animate-pulse rounded-xl bg-neutral-100" />
      <div className="mt-5 h-72 animate-pulse rounded-2xl border border-neutral-200 bg-white" />
      <p className="sr-only" role="status">
        Loading transactions…
      </p>
    </div>
  );
}
