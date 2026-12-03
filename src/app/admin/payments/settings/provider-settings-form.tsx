"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";

import { FormMessage, primaryButtonClass } from "@/components/ui/form";

import { saveProviderSettingsAction } from "./actions";

interface ProviderSettingsFormProps {
  provider: "easypaisa" | "jazzcash";
  label: string;
  enabled: boolean;
  sandbox: boolean;
  /** Every required environment variable exists on the server. */
  configured: boolean;
  missing: readonly string[];
  environment: "sandbox" | "production";
}

function SubmitButton() {
  const { pending } = useFormStatus();

  return (
    <button type="submit" className={primaryButtonClass} disabled={pending}>
      {pending ? "Saving…" : "Save changes"}
    </button>
  );
}

/**
 * Real enable/environment switch for one gateway. Posts to a Server Action
 * that re-checks `settings.manage`, validates the values and writes through
 * `set_payment_provider_settings`. After an error the last submitted state is
 * restored so the form never silently reverts.
 */
export function ProviderSettingsForm({
  provider,
  label,
  enabled,
  sandbox,
  configured,
  missing,
  environment,
}: ProviderSettingsFormProps) {
  const [state, formAction] = useActionState(saveProviderSettingsAction, {
    status: "idle",
    message: null,
    fieldErrors: {},
    values: {},
  });

  const enabledChecked =
    state.values?.enabled !== undefined ? state.values.enabled === "true" : enabled;
  const environmentValue = state.values?.environment ?? (sandbox ? "sandbox" : "production");

  return (
    <form action={formAction} className="mt-5 space-y-4 border-t border-[color:var(--border)] pt-5">
      <input type="hidden" name="provider" value={provider} />

      <FormMessage status={state.status} message={state.message} />

      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          name="enabled"
          defaultChecked={enabledChecked}
          className="mt-0.5 size-4 rounded border-neutral-300 text-[color:var(--primary)] accent-[color:var(--primary)] focus:ring-[color:var(--primary)]"
        />
        <span>
          <span className="block text-sm font-medium text-[color:var(--foreground)]">
            Offer {label} at checkout
          </span>
          <span className="mt-0.5 block text-xs text-[color:var(--muted)]">
            Guests can only pick it when the credentials below are also configured.
          </span>
        </span>
      </label>

      <fieldset>
        <legend className="text-sm font-medium text-[color:var(--foreground)]">
          Gateway environment
        </legend>
        <div className="mt-2 space-y-2">
          {(["sandbox", "production"] as const).map((option) => (
            <label key={option} className="flex cursor-pointer items-start gap-3">
              <input
                type="radio"
                name="environment"
                value={option}
                defaultChecked={environmentValue === option}
                className="mt-0.5 size-4 border-neutral-300 text-[color:var(--primary)] accent-[color:var(--primary)] focus:ring-[color:var(--primary)]"
              />
              <span>
                <span className="block text-sm font-medium text-[color:var(--foreground)]">
                  {option === "sandbox" ? "Sandbox" : "Production"}
                </span>
                <span className="mt-0.5 block text-xs text-[color:var(--muted)]">
                  {option === "sandbox"
                    ? "Test credentials; no real money moves."
                    : "Live credentials and real payments."}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {environment !== environmentValue && environmentValue === "production" ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-800">
          The server currently runs {environment} mode. Production only takes effect once the
          matching environment variable is updated and the server restarts.
        </p>
      ) : null}

      {!configured ? (
        <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
          Missing on the server: {missing.join(", ")}. This gateway stays hidden at checkout until
          every value is set.
        </p>
      ) : null}

      <SubmitButton />
    </form>
  );
}
