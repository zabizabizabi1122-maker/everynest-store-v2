"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef } from "react";

import { inputClass, primaryButtonClass, secondaryButtonClass } from "@/components/ui/form";
import type { PaymentTransaction } from "@/lib/payment-admin";

interface TransactionsFilterBarProps {
  search: string;
  provider: string;
  outcome: string;
  hasFilters: boolean;
  outcomes: readonly { value: string; label: string }[];
  quickOutcomeLinks: readonly { value: string | null; label: string; href: string; active: boolean }[];
  transactions: readonly PaymentTransaction[];
}

function escapeCsvCell(value: string | null | undefined): string {
  const raw = value ?? "";
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

/**
 * Interactive filter & export bar for `/admin/payments`.
 * Automatically applies Provider/Outcome changes while keeping full GET form fallback.
 */
export function TransactionsFilterBar({
  search,
  provider,
  outcome,
  hasFilters,
  outcomes,
  quickOutcomeLinks,
  transactions,
}: TransactionsFilterBarProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);

  function submitFilters(overrides?: { provider?: string; outcome?: string }) {
    const form = formRef.current;
    if (!form) return;

    const formData = new FormData(form);
    const nextSearch = String(formData.get("q") ?? "").trim();
    const nextProvider = overrides?.provider ?? String(formData.get("provider") ?? "").trim();
    const nextOutcome = overrides?.outcome ?? String(formData.get("outcome") ?? "").trim();

    const params = new URLSearchParams();
    if (nextSearch) params.set("q", nextSearch);
    if (nextProvider) params.set("provider", nextProvider);
    if (nextOutcome) params.set("outcome", nextOutcome);

    const qs = params.toString();
    router.push(qs ? `/admin/payments?${qs}` : "/admin/payments");
  }

  function exportCsv() {
    if (transactions.length === 0) return;

    const header = [
      "Order Number",
      "Customer",
      "City",
      "Phone",
      "Provider",
      "Event Type",
      "Outcome",
      "Amount (Paisa)",
      "Currency",
      "Gateway Reference",
      "Received At",
    ].join(",");

    const lines = transactions.map((tx) =>
      [
        escapeCsvCell(tx.orderNumber),
        escapeCsvCell(tx.customerName),
        escapeCsvCell(tx.city),
        escapeCsvCell(tx.phone),
        escapeCsvCell(tx.provider),
        escapeCsvCell(tx.eventType),
        escapeCsvCell(tx.outcome),
        escapeCsvCell(tx.amountPaisa),
        escapeCsvCell(tx.currency ?? "PKR"),
        escapeCsvCell(tx.providerReference),
        escapeCsvCell(tx.receivedAt),
      ].join(","),
    );

    const blob = new Blob([[header, ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `everynest-transactions-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mt-6 space-y-3">
      <form
        ref={formRef}
        action="/admin/payments"
        method="get"
        onSubmit={(event) => {
          event.preventDefault();
          submitFilters();
        }}
        className="flex flex-wrap items-end gap-3"
        aria-label="Filter transactions"
      >
        <div className="min-w-56 flex-1">
          <label htmlFor="tx-search" className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Search
          </label>
          <input
            id="tx-search"
            name="q"
            type="search"
            defaultValue={search}
            maxLength={100}
            placeholder="Order number, customer, phone or reference"
            className={inputClass}
          />
        </div>
        <div>
          <label htmlFor="tx-provider" className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Provider
          </label>
          <select
            id="tx-provider"
            name="provider"
            defaultValue={provider}
            onChange={(event) => submitFilters({ provider: event.target.value })}
            className={`${inputClass} min-w-40`}
          >
            <option value="">All providers</option>
            <option value="easypaisa">Easypaisa</option>
            <option value="jazzcash">JazzCash</option>
          </select>
        </div>
        <div>
          <label htmlFor="tx-outcome" className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
            Outcome
          </label>
          <select
            id="tx-outcome"
            name="outcome"
            defaultValue={outcome}
            onChange={(event) => submitFilters({ outcome: event.target.value })}
            className={`${inputClass} min-w-44`}
          >
            <option value="">All outcomes</option>
            {outcomes.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className={primaryButtonClass}>
          Search
        </button>
        {transactions.length > 0 ? (
          <button type="button" onClick={exportCsv} className={secondaryButtonClass}>
            Export CSV
          </button>
        ) : null}
        {hasFilters ? (
          <Link
            href="/admin/payments"
            className="pb-2.5 text-sm font-medium text-neutral-600 hover:underline"
          >
            Clear filters
          </Link>
        ) : null}
      </form>

      <nav aria-label="Quick outcome filters" className="flex flex-wrap gap-2">
        {quickOutcomeLinks.map((chip) => (
          <Link
            key={chip.label}
            href={chip.href}
            aria-current={chip.active ? "page" : undefined}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              chip.active
                ? "bg-[color:var(--brand)] text-white"
                : "border border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50"
            }`}
          >
            {chip.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
