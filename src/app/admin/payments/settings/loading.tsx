export default function AdminPaymentSettingsLoading() {
  return (
    <div>
      <div className="h-8 w-64 animate-pulse rounded-lg bg-neutral-200" />
      <div className="mt-3 h-4 w-96 max-w-full animate-pulse rounded bg-neutral-100" />
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {Array.from({ length: 2 }, (_, index) => (
          <div
            key={index}
            className="h-96 animate-pulse rounded-2xl border border-neutral-200 bg-white"
          />
        ))}
      </div>
      <p className="sr-only" role="status">
        Loading payment settings…
      </p>
    </div>
  );
}
