import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";

import { requirePermission } from "@/lib/auth";
import { formatOrderDate } from "@/lib/orders";
import { PAYMENT_PROVIDERS } from "@/lib/payments/config";
import { loadAdminProviderSettings, type AdminProviderSettings } from "@/lib/payments/provider-data";
import { secondaryButtonClass } from "@/components/ui/form";

import { ProviderSettingsForm } from "./provider-settings-form";

export const metadata: Metadata = {
  title: "Payment settings · EveryNest Admin",
};

export const instant = false;

function statusBadge(setting: AdminProviderSettings): { label: string; tone: string } {
  if (setting.available) {
    return { label: "Offered at checkout", tone: "bg-emerald-50 text-emerald-700 ring-emerald-200" };
  }
  if (setting.enabled && !setting.configured) {
    return { label: "On · credentials missing", tone: "bg-amber-50 text-amber-700 ring-amber-200" };
  }
  return { label: "Off", tone: "bg-neutral-100 text-neutral-600 ring-neutral-200" };
}

export default async function AdminPaymentSettingsPage() {
  // Supabase's token-expiry check reads Date.now(); mark this page
  // request-bound before that read so Next.js does not prerender it.
  await connection();

  const { access } = await requirePermission("settings.view", "/admin/payments/settings");
  const canManage = access.isSuperAdmin || access.permissions.includes("settings.manage");

  let settings: AdminProviderSettings[] | null = null;
  let loadError: string | null = null;

  try {
    settings = await loadAdminProviderSettings();
  } catch (error) {
    loadError =
      error instanceof Error ? error.message : "Payment settings could not be loaded right now.";
  }

  return (
    <div className="mx-auto w-full max-w-5xl">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[color:var(--brand)]">
            Payment operations
          </p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Payment settings</h1>
          <p className="mt-1 max-w-2xl text-sm text-neutral-600">
            Switch Easypaisa and JazzCash on or off for checkout. Merchant credentials stay in
            server environment variables — they are never shown here or sent to the browser.
          </p>
        </div>
        <Link href="/admin/payments" className={secondaryButtonClass}>
          View transactions
        </Link>
      </header>

      {!canManage ? (
        <p
          role="status"
          className="mt-6 rounded-xl border border-[color:var(--border)] bg-[color:var(--surface-warm)] px-4 py-3 text-sm text-neutral-600"
        >
          You can view payment settings, but changing them requires the Settings manage permission.
        </p>
      ) : null}

      {loadError ? (
        <section role="alert" className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-8 text-center">
          <h2 className="text-base font-semibold text-red-800">Settings unavailable</h2>
          <p className="mt-1 text-sm text-red-700">{loadError}</p>
          <Link
            href="/admin/payments/settings"
            className={`${secondaryButtonClass} mt-4 inline-flex border-red-300 bg-white`}
          >
            Try again
          </Link>
        </section>
      ) : settings ? (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          {settings.map((setting) => {
            const definition = PAYMENT_PROVIDERS[setting.method];
            const badge = statusBadge(setting);

            return (
              <section
                key={setting.method}
                aria-labelledby={`provider-${setting.method}`}
                className="rounded-2xl border border-[color:var(--border)] bg-white p-6 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2
                      id={`provider-${setting.method}`}
                      className="text-lg font-semibold tracking-tight text-neutral-900"
                    >
                      {definition.label}
                    </h2>
                    <p className="mt-1 text-sm text-neutral-600">{definition.description}</p>
                  </div>
                  <span
                    className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ring-1 ring-inset ${badge.tone}`}
                  >
                    {badge.label}
                  </span>
                </div>

                <dl className="mt-4 space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-neutral-500">Saved switch</dt>
                    <dd className="font-medium text-neutral-800">
                      {setting.enabled ? "Enabled" : "Disabled"} ·{" "}
                      {setting.sandboxMode ? "Sandbox" : "Production"}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-neutral-500">Server environment</dt>
                    <dd className="font-medium text-neutral-800">
                      {setting.environment === "sandbox" ? "Sandbox" : "Production"}
                    </dd>
                  </div>
                  {setting.updatedAt ? (
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-neutral-500">Last changed</dt>
                      <dd className="font-medium text-neutral-800">
                        {formatOrderDate(setting.updatedAt)}
                      </dd>
                    </div>
                  ) : null}
                </dl>

                <div className="mt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                    Merchant credentials
                  </p>
                  <ul className="mt-2 space-y-1.5">
                    {definition.envRequirements.map((requirement) => {
                      const present = !setting.readiness.missing.includes(requirement.key);
                      return (
                        <li key={requirement.key} className="flex items-center gap-2 text-sm">
                          <span
                            aria-hidden="true"
                            className={`inline-flex size-5 items-center justify-center rounded-full text-[11px] font-bold ${
                              present ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700"
                            }`}
                          >
                            {present ? "✓" : "!"}
                          </span>
                          <span className="text-neutral-700">
                            {requirement.label}{" "}
                            <code className="text-xs text-neutral-500">{requirement.key}</code>
                          </span>
                          <span className="ml-auto text-xs text-neutral-500">
                            {present ? "Configured" : "Missing"}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                  <p className="mt-2 text-xs text-neutral-500">
                    Values stay on the server and are never displayed.
                  </p>
                </div>

                <a
                  href={definition.docsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-4 inline-block text-sm font-medium text-[color:var(--brand)] hover:underline"
                >
                  {definition.label} integration documentation (opens in a new tab)
                </a>

                {canManage ? (
                  <ProviderSettingsForm
                    provider={setting.method}
                    label={definition.label}
                    enabled={setting.enabled}
                    sandbox={setting.sandboxMode}
                    configured={setting.configured}
                    missing={setting.readiness.missing}
                    environment={setting.environment}
                  />
                ) : (
                  <p className="mt-5 border-t border-[color:var(--border)] pt-5 text-sm text-neutral-500">
                    Read-only for your account.
                  </p>
                )}
              </section>
            );
          })}
        </div>
      ) : null}

      <section className="mt-6 rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-warm)] p-6 text-sm text-neutral-600">
        <h2 className="font-semibold text-neutral-800">How a payment becomes “paid”</h2>
        <p className="mt-2">
          An order is only marked paid when the gateway posts a callback whose HMAC/secure hash and
          amount our servers verify against the order total. Nothing on this screen — or anywhere in
          the admin — can mark a payment as successful by hand.
        </p>
      </section>
    </div>
  );
}
