"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { SORT_LABELS, SORT_OPTIONS, type SortOption } from "@/lib/storefront";

interface ToolbarCategory {
  id: string;
  name: string;
  href: string;
  active: boolean;
}

interface ProductsToolbarProps {
  categories: readonly ToolbarCategory[];
  allCategoriesHref: string;
  hasCategoryFilter: boolean;
  inStockOnly: boolean;
  inStockToggleHref: string;
  currentSort: SortOption;
  sortOptions: readonly { key: SortOption; label: string }[];
  rawQueryParams: Record<string, string | string[] | undefined>;
  activeChips: readonly { label: string; href: string }[];
}

/**
 * Interactive customer toolbar for `/products`:
 * category pills, one-click In-Stock toggle, instant Sort selector, and active filter chips.
 */
export function ProductsToolbar({
  categories,
  allCategoriesHref,
  hasCategoryFilter,
  inStockOnly,
  inStockToggleHref,
  currentSort,
  sortOptions,
  rawQueryParams,
  activeChips,
}: ProductsToolbarProps) {
  const router = useRouter();

  const availableSorts =
    sortOptions.length > 0
      ? sortOptions
      : SORT_OPTIONS.map((key) => ({ key, label: SORT_LABELS[key] }));

  function handleSortChange(nextSort: string) {
    const search = new URLSearchParams();
    for (const [key, raw] of Object.entries(rawQueryParams)) {
      if (key === "sort" || key === "page") continue;
      const values = Array.isArray(raw) ? raw : raw === undefined ? [] : [raw];
      for (const value of values) {
        if (typeof value === "string" && value !== "") search.append(key, value);
      }
    }
    if (nextSort && nextSort !== "newest") search.set("sort", nextSort);
    const qs = search.toString();
    router.push(qs ? `/products?${qs}` : "/products");
  }

  return (
    <div className="mt-6 space-y-3 rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filter by category" className="flex flex-wrap items-center gap-2">
          <Link
            href={allCategoriesHref}
            aria-current={!hasCategoryFilter ? "page" : undefined}
            className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              !hasCategoryFilter
                ? "bg-[color:var(--primary)] text-white"
                : "border border-[color:var(--border)] bg-[color:var(--background)] text-[color:var(--foreground)] hover:border-[color:var(--primary)]"
            }`}
          >
            All
          </Link>
          {categories.map((cat) => (
            <Link
              key={cat.id}
              href={cat.href}
              aria-current={cat.active ? "page" : undefined}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                cat.active
                  ? "bg-[color:var(--primary)] text-white"
                  : "border border-[color:var(--border)] bg-[color:var(--background)] text-[color:var(--foreground)] hover:border-[color:var(--primary)]"
              }`}
            >
              {cat.name}
            </Link>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href={inStockToggleHref}
            aria-pressed={inStockOnly}
            className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              inStockOnly
                ? "bg-emerald-700 text-white"
                : "border border-[color:var(--border)] bg-[color:var(--background)] text-[color:var(--foreground)] hover:border-emerald-700"
            }`}
          >
            <span
              aria-hidden="true"
              className={`size-1.5 rounded-full ${inStockOnly ? "bg-white" : "bg-emerald-600"}`}
            />
            In stock only
          </Link>

          <label className="flex items-center gap-2 text-xs font-medium text-[color:var(--muted)]">
            <span>Sort</span>
            <select
              aria-label="Sort products"
              value={currentSort}
              onChange={(event) => handleSortChange(event.target.value)}
              className="rounded-lg border border-[color:var(--border)] bg-[color:var(--background)] px-2.5 py-1.5 text-xs font-medium text-[color:var(--foreground)] outline-none focus:border-[color:var(--primary)]"
            >
              {availableSorts.map((option) => (
                <option key={option.key} value={option.key}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {activeChips.length > 0 ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-[color:var(--border)] pt-3">
          <span className="text-xs font-medium text-[color:var(--muted)]">Active:</span>
          {activeChips.map((chip) => (
            <Link
              key={`${chip.label}-${chip.href}`}
              href={chip.href}
              className="inline-flex items-center gap-1 rounded-full border border-[color:var(--border)] bg-[color:var(--background)] px-2.5 py-1 text-xs font-medium text-[color:var(--foreground)] hover:border-[color:var(--primary)]"
            >
              <span>{chip.label}</span>
              <span aria-hidden="true" className="text-[color:var(--muted)]">×</span>
            </Link>
          ))}
          <Link
            href="/products"
            className="ml-1 text-xs font-semibold text-[color:var(--primary)] hover:underline"
          >
            Clear all
          </Link>
        </div>
      ) : null}
    </div>
  );
}
