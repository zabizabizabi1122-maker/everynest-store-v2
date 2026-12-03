"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useFormStatus } from "react-dom";

import { signOutAction } from "@/app/(auth)/actions";
import { roleLabel } from "@/lib/roles";

import { AdminNavIcon } from "./nav-icon";
import { ADMIN_NAV_GROUPS } from "./nav-items";
import { BrandMark } from "@/components/store/brand-mark";

import { SessionMonitor } from "./session-monitor";

interface AdminShellProps {
  children: ReactNode;
  userEmail: string;
  role: string;
  permissions: readonly string[];
}

function LogoutSubmit({ className }: { className?: string }) {
  const { pending } = useFormStatus();

  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={className}
    >
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
        className="size-4 shrink-0"
      >
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <polyline points="16 17 21 12 16 7" />
        <line x1="21" y1="12" x2="9" y2="12" />
      </svg>
      <span>{pending ? "Logging out…" : "Log out"}</span>
    </button>
  );
}

/** Shared server-action logout button with real pending feedback. */
function LogoutButton({ className }: { className?: string }) {
  return (
    <form action={signOutAction}>
      <LogoutSubmit
        className={`inline-flex items-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-60 active:scale-[0.98] ${className ?? ""}`}
      />
    </form>
  );
}

function NavChevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`size-3.5 shrink-0 transition-transform duration-200 ${
        open ? "" : "-rotate-90"
      }`}
    >
      <path d="m6 9 6 6 6-6" />
    </svg>
  );
}

const navRowClass =
  "group/item relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition focus-visible:bg-[color:var(--surface-warm)]";

const NO_COLLAPSED_GROUPS: ReadonlySet<string> = new Set<string>();

/**
 * Responsive admin chrome: a static sidebar from `lg` up, and an off-canvas
 * drawer on smaller screens.
 *
 * Client-side state is cosmetic only. Whether this shell renders at all is
 * decided on the server by `requireStaff()` in `app/admin/layout.tsx`.
 */
export function AdminShell({ children, userEmail, role, permissions }: AdminShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  // The drawer remembers which route opened it. Browser Back/Forward changes
  // `pathname`, so the drawer closes automatically without an extra effect.
  const [menuOpenFor, setMenuOpenFor] = useState<string | null>(null);
  const open = menuOpenFor === pathname;
  const closeMenu = () => setMenuOpenFor(null);
  const [jumpQuery, setJumpQuery] = useState("");
  const [jumpOpen, setJumpOpen] = useState(false);
  const [userMenuOpenFor, setUserMenuOpenFor] = useState<string | null>(null);
  const userMenuOpen = userMenuOpenFor === pathname;
  const jumpInputRef = useRef<HTMLInputElement>(null);
  const jumpBoxRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onShortcut = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        jumpInputRef.current?.focus();
        setJumpOpen(true);
      }
    };
    document.addEventListener("keydown", onShortcut);
    return () => document.removeEventListener("keydown", onShortcut);
  }, []);

  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (jumpBoxRef.current && !jumpBoxRef.current.contains(target)) {
        setJumpOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(target)) {
        setUserMenuOpenFor(null);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  // Groups start expanded; only the ids in this set are collapsed. Keeping the
  // pathname alongside the ids means a navigation resets to all-expanded, which
  // auto-reveals the group holding the new active route without an effect.
  const [collapsedState, setCollapsedState] = useState<{
    pathname: string;
    ids: ReadonlySet<string>;
  }>(() => ({ pathname, ids: NO_COLLAPSED_GROUPS }));
  const collapsedGroups =
    collapsedState.pathname === pathname ? collapsedState.ids : NO_COLLAPSED_GROUPS;

  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const wasOpen = useRef(false);

  const visibleGroups = ADMIN_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => permissions.includes(item.permission)),
  })).filter((group) => group.items.length > 0);

  // A child route is active when the path matches exactly or starts with
  // `${href}/`. The longest match wins so `/admin/payments/settings` does not
  // also light up `/admin/payments`.
  const isRouteActive = (href: string) =>
    href === "/admin"
      ? pathname === "/admin"
      : pathname === href || pathname.startsWith(`${href}/`);

  let activeHref: string | null = null;
  let activeGroupLabel: string | null = null;
  let activeItemLabel: string | null = null;
  for (const group of visibleGroups) {
    for (const item of group.items) {
      if (
        isRouteActive(item.href) &&
        (activeHref === null || item.href.length > activeHref.length)
      ) {
        activeHref = item.href;
        activeGroupLabel = group.label;
        activeItemLabel = item.label;
      }
    }
  }

  const permittedItems = visibleGroups.flatMap((group) =>
    group.items
      .filter((item) => item.available)
      .map((item) => ({ ...item, groupLabel: group.label })),
  );
  const normalizedJump = jumpQuery.trim().toLowerCase();
  const jumpMatches = normalizedJump
    ? permittedItems.filter(
        (item) =>
          item.label.toLowerCase().includes(normalizedJump) ||
          item.groupLabel.toLowerCase().includes(normalizedJump) ||
          item.href.toLowerCase().includes(normalizedJump),
      )
    : permittedItems.slice(0, 6);

  // Escape closes the drawer, background scrolling stops, and focus moves in.
  useEffect(() => {
    if (!open) return;

    closeButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpenFor(null);
        return;
      }

      if (event.key !== "Tab") return;

      const focusable = sidebarRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (!focusable || focusable.length === 0) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open]);

  // Return focus to the trigger when the drawer closes (keyboard users).
  useEffect(() => {
    if (wasOpen.current && !open) menuButtonRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const toggleGroup = (id: string) => {
    setCollapsedState((current) => {
      const base = current.pathname === pathname ? current.ids : NO_COLLAPSED_GROUPS;
      const next = new Set(base);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return { pathname, ids: next };
    });
  };

  const sidebarVisibility = open ? "fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw]" : "hidden";
  const userInitial = (userEmail.trim().charAt(0) || "A").toUpperCase();

  return (
    <div className="admin-theme min-h-screen">
      <SessionMonitor />
      <a
        href="#admin-main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-[color:var(--brand)] focus:shadow-lg focus:outline-2 focus:outline-offset-2 focus:outline-[color:var(--brand)]"
      >
        Skip to content
      </a>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-3 border-b border-[color:var(--border)] bg-white/95 px-4 py-3 backdrop-blur lg:hidden">
        <Link
          href="/admin"
          onClick={() => closeMenu()}
          className="text-[color:var(--brand)]"
        >
          <BrandMark variant="dark" size="sm" />
        </Link>

        <div className="flex items-center gap-2">
          <Link
            href="/"
            aria-label="View storefront"
            title="View storefront"
            className="rounded-xl border border-neutral-300 bg-white px-2.5 py-2 text-xs font-medium text-neutral-700 transition hover:bg-neutral-50"
          >
            Store ↗
          </Link>

          <button
            ref={menuButtonRef}
            type="button"
            onClick={() => setMenuOpenFor(pathname)}
            aria-expanded={open}
            aria-controls="admin-sidebar"
            className="inline-flex items-center gap-2 rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-800 transition hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand)]"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              aria-hidden="true"
              className="size-5"
            >
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
            Menu
          </button>

          <LogoutButton className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-800 transition hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand)]" />
        </div>
      </header>

      <div className="lg:grid lg:grid-cols-[17rem_minmax(0,1fr)]">
        {open ? (
          <button
            type="button"
            aria-label="Close admin menu"
            onClick={() => closeMenu()}
            className="fixed inset-0 z-40 cursor-default bg-neutral-900/40 lg:hidden"
          />
        ) : null}

        <aside
          ref={sidebarRef}
          id="admin-sidebar"
          aria-label="Admin navigation"
          className={`${sidebarVisibility} flex-col border-r border-[color:var(--border)] bg-white lg:sticky lg:top-0 lg:z-auto lg:flex lg:h-screen lg:w-auto lg:max-w-none lg:overflow-hidden`}
        >
          <div className="flex items-center justify-between gap-2 border-b border-[color:var(--border)] px-4 py-4">
            <div className="flex min-w-0 flex-col">
              <Link
                href="/admin"
                onClick={() => closeMenu()}
                className="text-[color:var(--brand)]"
              >
                <BrandMark variant="dark" size="sm" />
              </Link>
              <span className="mt-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-neutral-400">
                Admin panel
              </span>
            </div>

            <button
              ref={closeButtonRef}
              type="button"
              onClick={() => closeMenu()}
              aria-label="Close admin menu"
              className="rounded-lg p-2 text-neutral-500 transition hover:bg-[color:var(--surface-warm)] hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand)] lg:hidden"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.8}
                strokeLinecap="round"
                aria-hidden="true"
                className="size-5"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>

          {/* Compact interactive signed-in profile link */}
          <div className="border-b border-[color:var(--border)] px-3 py-3">
            <Link
              href="/admin/profile"
              onClick={() => closeMenu()}
              title="Open profile settings"
              className="group flex items-center gap-3 rounded-xl bg-[color:var(--background)] px-3 py-2.5 transition hover:bg-[color:var(--brand-soft)]/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand)]"
            >
              <span
                aria-hidden="true"
                className="grid size-9 shrink-0 place-items-center rounded-full bg-[color:var(--brand-soft)] text-sm font-semibold text-[color:var(--brand)] ring-1 ring-[color:var(--border)]"
              >
                {userInitial}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-neutral-900 group-hover:text-[color:var(--brand)]" title={userEmail}>
                  {userEmail}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
                  {roleLabel(role)} · Profile
                </p>
              </div>
            </Link>
          </div>

          <nav
            aria-label="Admin sections"
            className="min-h-0 flex-1 overflow-y-auto px-3 py-3"
          >
            {visibleGroups.map((group) => {
              const expanded = !collapsedGroups.has(group.id);
              const groupActive =
                activeHref !== null && group.items.some((item) => item.href === activeHref);
              const panelId = `admin-nav-group-${group.id}`;

              return (
                <div key={group.id} className="pb-2 last:pb-0">
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    aria-expanded={expanded}
                    aria-controls={panelId}
                    className="group flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-neutral-500 transition hover:bg-[color:var(--surface-warm)] hover:text-neutral-800 focus-visible:bg-[color:var(--surface-warm)]"
                  >
                    <span className="flex items-center gap-2">
                      <span>{group.label}</span>
                      {groupActive ? (
                        <>
                          <span
                            aria-hidden="true"
                            className="size-1.5 rounded-full bg-[color:var(--brand)]"
                          />
                          <span className="sr-only">(current section)</span>
                        </>
                      ) : null}
                    </span>
                    <NavChevron open={expanded} />
                  </button>

                  <ul id={panelId} hidden={!expanded} className="mt-0.5 space-y-0.5">
                    {group.items.map((item) => {
                      const active = item.href === activeHref;

                      if (!item.available) {
                        return (
                          <li key={item.href}>
                            <span
                              aria-disabled="true"
                              title="Available after administrator management is configured"
                              className={`${navRowClass} cursor-not-allowed text-neutral-400`}
                            >
                              <AdminNavIcon name={item.icon} className="size-5 shrink-0" />
                              <span className="flex-1">{item.label}</span>
                              <span className="rounded-full border border-[color:var(--border)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-neutral-400">
                                {item.badge ?? "Soon"}
                              </span>
                            </span>
                          </li>
                        );
                      }

                      return (
                        <li key={item.href}>
                          <Link
                            href={item.href}
                            onClick={() => closeMenu()}
                            aria-current={active ? "page" : undefined}
                            className={`${navRowClass} ${
                              active
                                ? "bg-[color:var(--brand-soft)] font-semibold text-[color:var(--brand)]"
                                : "text-neutral-700 hover:bg-[color:var(--surface-warm)] hover:text-neutral-900"
                            }`}
                          >
                            {active ? (
                              <span
                                aria-hidden="true"
                                className="absolute inset-y-2 left-0 w-1 rounded-full bg-[color:var(--brand)]"
                              />
                            ) : null}
                            <AdminNavIcon
                              name={item.icon}
                              className={`size-5 shrink-0 ${
                                active
                                  ? "text-[color:var(--brand)]"
                                  : "text-neutral-400 group-hover/item:text-[color:var(--brand)]"
                              }`}
                            />
                            <span className="flex-1">{item.label}</span>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </nav>

          <div className="border-t border-[color:var(--border)] p-3">
            <Link
              href="/"
              onClick={() => closeMenu()}
              className="group flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium text-neutral-700 transition hover:bg-[color:var(--surface-warm)] hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand)]"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={1.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
                className="size-5 shrink-0 text-neutral-400 transition group-hover:text-[color:var(--brand)]"
              >
                <path d="M14 3h7v7" />
                <path d="M21 3 10 14" />
                <path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5" />
              </svg>
              View storefront
            </Link>
          </div>
        </aside>

        <div className="flex min-h-screen flex-col">
          <header className="hidden items-center justify-between gap-4 border-b border-[color:var(--border)] bg-white/90 px-8 py-3.5 backdrop-blur lg:flex">
            <nav aria-label="Admin breadcrumb" className="flex items-center gap-2 text-sm text-neutral-500">
              <Link href="/admin" className="font-medium text-neutral-700 hover:text-[color:var(--brand)]">
                Admin
              </Link>
              {activeGroupLabel && activeItemLabel && activeHref !== "/admin" ? (
                <>
                  <span aria-hidden="true">/</span>
                  <span>{activeGroupLabel}</span>
                  <span aria-hidden="true">/</span>
                  <span className="font-semibold text-neutral-900">{activeItemLabel}</span>
                </>
              ) : (
                <>
                  <span aria-hidden="true">/</span>
                  <span className="font-semibold text-neutral-900">Dashboard</span>
                </>
              )}
            </nav>

            <div className="flex items-center gap-3">
              <div ref={jumpBoxRef} className="relative">
                <label htmlFor="admin-quick-jump" className="sr-only">
                  Quick jump to admin screen
                </label>
                <input
                  ref={jumpInputRef}
                  id="admin-quick-jump"
                  type="search"
                  value={jumpQuery}
                  onFocus={() => setJumpOpen(true)}
                  onChange={(event) => {
                    setJumpQuery(event.target.value);
                    setJumpOpen(true);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Escape") {
                      setJumpOpen(false);
                      jumpInputRef.current?.blur();
                    } else if (event.key === "Enter" && jumpMatches[0]) {
                      event.preventDefault();
                      setJumpOpen(false);
                      setJumpQuery("");
                      router.push(jumpMatches[0].href);
                    }
                  }}
                  placeholder="Jump to screen… (Ctrl+K)"
                  className="w-56 rounded-xl border border-neutral-200 bg-[color:var(--background)] px-3 py-1.5 text-sm text-neutral-800 placeholder:text-neutral-400 focus:border-[color:var(--brand)] focus:bg-white focus:outline-none"
                />
                {jumpOpen ? (
                  <div className="absolute right-0 top-full z-40 mt-2 w-72 overflow-hidden rounded-xl border border-[color:var(--border)] bg-white shadow-lg">
                    {jumpMatches.length === 0 ? (
                      <p className="px-4 py-3 text-xs text-neutral-500">No matching screen.</p>
                    ) : (
                      <ul className="max-h-72 divide-y divide-neutral-100 overflow-y-auto">
                        {jumpMatches.map((item) => (
                          <li key={item.href}>
                            <Link
                              href={item.href}
                              onClick={() => {
                                setJumpOpen(false);
                                setJumpQuery("");
                              }}
                              className="flex items-center justify-between gap-2 px-3.5 py-2.5 text-sm text-neutral-800 transition hover:bg-[color:var(--surface-warm)]"
                            >
                              <span className="flex items-center gap-2 font-medium">
                                <AdminNavIcon name={item.icon} className="size-4 text-[color:var(--brand)]" />
                                {item.label}
                              </span>
                              <span className="text-[11px] text-neutral-400">{item.groupLabel}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : null}
              </div>

              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-200 bg-[color:var(--background)] px-3 py-1.5 text-sm font-medium text-neutral-700 transition hover:border-[color:var(--brand)] hover:text-[color:var(--brand)]"
              >
                View storefront ↗
              </Link>

              <div ref={userMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setUserMenuOpenFor(userMenuOpen ? null : pathname)}
                  aria-expanded={userMenuOpen}
                  aria-haspopup="menu"
                  className="inline-flex items-center gap-2 rounded-xl border border-neutral-200 bg-[color:var(--background)] px-2.5 py-1.5 text-sm text-neutral-700 transition hover:border-neutral-300 hover:bg-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand)]"
                >
                  <span
                    aria-hidden="true"
                    className="grid size-6 shrink-0 place-items-center rounded-full bg-[color:var(--brand-soft)] text-xs font-semibold text-[color:var(--brand)]"
                  >
                    {userInitial}
                  </span>
                  <span className="max-w-[13rem] truncate font-medium text-neutral-800">
                    {userEmail}
                  </span>
                  <NavChevron open={userMenuOpen} />
                </button>

                {userMenuOpen ? (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-40 mt-2 w-64 overflow-hidden rounded-2xl border border-[color:var(--border)] bg-white p-2 shadow-lg"
                  >
                    <div className="border-b border-neutral-100 px-3 py-2.5">
                      <p className="truncate text-xs font-semibold text-neutral-900" title={userEmail}>
                        {userEmail}
                      </p>
                      <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-wide text-[color:var(--brand)]">
                        {roleLabel(role)}
                      </p>
                    </div>
                    <div className="py-1 text-sm">
                      <Link
                        role="menuitem"
                        href="/admin/profile"
                        onClick={() => setUserMenuOpenFor(null)}
                        className="block rounded-xl px-3 py-2 font-medium text-neutral-700 transition hover:bg-[color:var(--surface-warm)] hover:text-neutral-900"
                      >
                        Profile settings
                      </Link>
                      {permissions.includes("settings.view") ? (
                        <>
                          <Link
                            role="menuitem"
                            href="/admin/payments/settings"
                            onClick={() => setUserMenuOpenFor(null)}
                            className="block rounded-xl px-3 py-2 font-medium text-neutral-700 transition hover:bg-[color:var(--surface-warm)] hover:text-neutral-900"
                          >
                            Payment settings
                          </Link>
                          <Link
                            role="menuitem"
                            href="/admin/settings"
                            onClick={() => setUserMenuOpenFor(null)}
                            className="block rounded-xl px-3 py-2 font-medium text-neutral-700 transition hover:bg-[color:var(--surface-warm)] hover:text-neutral-900"
                          >
                            Website settings
                          </Link>
                        </>
                      ) : null}
                      <Link
                        role="menuitem"
                        href="/"
                        onClick={() => setUserMenuOpenFor(null)}
                        className="block rounded-xl px-3 py-2 font-medium text-neutral-700 transition hover:bg-[color:var(--surface-warm)] hover:text-neutral-900"
                      >
                        View storefront ↗
                      </Link>
                    </div>
                    <div className="border-t border-neutral-100 pt-1">
                      <LogoutButton className="w-full justify-start rounded-xl px-3 py-2 text-sm font-medium text-rose-700 transition hover:bg-rose-50" />
                    </div>
                  </div>
                ) : null}
              </div>

              <LogoutButton className="rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm font-medium text-neutral-800 transition hover:bg-neutral-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--brand)]" />
            </div>
          </header>

          <main id="admin-main" className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
            {children}
          </main>
        </div>
      </div>
    </div>
  );
}
