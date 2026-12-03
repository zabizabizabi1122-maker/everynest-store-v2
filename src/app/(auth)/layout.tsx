import Link from "next/link";
import type { ReactNode } from "react";

import { BrandMark } from "@/components/store/brand-mark";
import { secondaryButtonClass } from "@/components/ui/form";

/**
 * Layout for the administrator sign-in screens (login, forgot/reset password,
 * email verification).
 *
 * Wide screens: a quiet brand panel beside the form. Phones: just the form
 * with a compact brand mark. The storefront header is not reused so a
 * signed-out visitor is never offered cart links.
 */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <aside className="relative hidden overflow-hidden bg-[color:var(--footer)] text-white lg:flex lg:flex-col lg:justify-between lg:p-12">
        <BrandMark variant="light" size="lg" className="relative" />

        {/* Concentric arcs echo the logo's nest; the terracotta dot is the one accent. */}
        <svg
          viewBox="0 0 400 400"
          fill="none"
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -right-24 size-[34rem] text-white"
        >
          <g stroke="currentColor" strokeWidth="1.5" opacity="0.1">
            <circle cx="200" cy="200" r="60" />
            <circle cx="200" cy="200" r="110" />
            <circle cx="200" cy="200" r="160" />
            <circle cx="200" cy="200" r="195" />
          </g>
          <circle cx="200" cy="200" r="14" fill="var(--accent)" />
        </svg>

        <div className="relative max-w-sm">
          <p className="font-heading text-3xl font-semibold leading-tight tracking-tight">
            Every order, packed with care.
          </p>
          <p className="mt-4 text-sm leading-6 text-white/70">
            Confirm orders, track stock and keep the catalogue up to date from one place.
          </p>
        </div>

        <p className="relative text-sm text-white/55">For staff and administrators only.</p>
      </aside>

      <div className="flex min-h-screen flex-col bg-[color:var(--background)]">
        <header className="flex items-center px-6 py-5 sm:px-10">
          <Link href="/" aria-label="EveryNest home" className="lg:hidden">
            <BrandMark size="sm" />
          </Link>
          <Link
            href="/"
            className={`${secondaryButtonClass} ml-auto gap-2`}
            aria-label="View the EveryNest website"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="size-4"
            >
              <path d="M14 5h5v5M19 5l-7 7M18 13v5a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
            </svg>
            View website
          </Link>
        </header>

        <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 pb-16 sm:px-0">
          {children}
        </main>
      </div>
    </div>
  );
}
