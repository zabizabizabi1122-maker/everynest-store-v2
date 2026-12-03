/**
 * Admin sidebar configuration.
 *
 * `permission` is cosmetic only: the shell hides items the signed-in admin
 * cannot use, but every page and Server Action re-checks the same permission on
 * the server. Navigation is never the security layer.
 *
 * The grouped structure drives the sidebar; `ADMIN_NAV` stays exported as a
 * flat list because the dashboard imports it for its "Your screens" summary.
 */

import type { AdminNavIconName } from "./nav-icon";

export interface AdminNavItem {
  label: string;
  href: string;
  icon: AdminNavIconName;
  /** Permission required to see this item. */
  permission: string;
  available: boolean;
  badge?: string;
}

export interface AdminNavGroup {
  /** Stable slug used for the collapse button's `aria-controls` target. */
  id: string;
  label: string;
  items: readonly AdminNavItem[];
}

export const ADMIN_NAV_GROUPS: readonly AdminNavGroup[] = [
  {
    id: "overview",
    label: "Overview",
    items: [
      { label: "Dashboard", href: "/admin", icon: "dashboard", permission: "dashboard.view", available: true },
    ],
  },
  {
    id: "sales",
    label: "Sales",
    items: [
      { label: "Orders", href: "/admin/orders", icon: "orders", permission: "orders.view", available: true },
      {
        label: "Transactions",
        href: "/admin/payments",
        icon: "payments",
        permission: "orders.view",
        available: true,
      },
    ],
  },
  {
    id: "catalogue",
    label: "Catalogue",
    items: [
      { label: "Products", href: "/admin/products", icon: "products", permission: "products.view", available: true },
      {
        label: "Categories",
        href: "/admin/categories",
        icon: "categories",
        permission: "categories.view",
        available: true,
      },
      {
        label: "Inventory",
        href: "/admin/inventory",
        icon: "inventory",
        permission: "inventory.view",
        available: true,
      },
      {
        label: "Suppliers",
        href: "/admin/suppliers",
        icon: "suppliers",
        permission: "suppliers.view",
        available: true,
      },
    ],
  },
  {
    id: "customers",
    label: "Customers",
    items: [
      {
        label: "Customers",
        href: "/admin/customers",
        icon: "customers",
        permission: "customers.view",
        available: true,
      },
      { label: "Reviews", href: "/admin/reviews", icon: "reviews", permission: "reviews.view", available: true },
    ],
  },
  {
    id: "growth",
    label: "Growth",
    items: [
      { label: "Coupons", href: "/admin/coupons", icon: "coupons", permission: "coupons.view", available: true },
      { label: "Filters", href: "/admin/filters", icon: "filters", permission: "filters.view", available: true },
      {
        label: "Reports & Analytics",
        href: "/admin/reports",
        icon: "reports",
        permission: "reports.view",
        available: true,
      },
    ],
  },
  {
    id: "website",
    label: "Website",
    items: [
      {
        label: "Website Settings",
        href: "/admin/settings",
        icon: "settings",
        permission: "settings.view",
        available: true,
      },
    ],
  },
  {
    id: "administration",
    label: "Administration",
    items: [
      {
        label: "Admin Management",
        href: "/admin/admins",
        icon: "admins",
        permission: "admins.view",
        available: true,
      },
      {
        label: "Profile Settings",
        href: "/admin/profile",
        icon: "profile",
        permission: "dashboard.view",
        available: true,
      },
      {
        label: "Payment settings",
        href: "/admin/payments/settings",
        icon: "payments",
        permission: "settings.view",
        available: true,
      },
    ],
  },
];

/** Flat view of the grouped configuration (dashboard compatibility). */
export const ADMIN_NAV: readonly AdminNavItem[] = ADMIN_NAV_GROUPS.flatMap(
  (group) => group.items,
);
