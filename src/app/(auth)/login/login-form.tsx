"use client";

import Link from "next/link";
import { useActionState, useState, type KeyboardEvent } from "react";

import {
  Field,
  FormMessage,
  fieldDescribedBy,
  inputClass,
  primaryButtonClass,
} from "@/components/ui/form";
import { initialFormState } from "@/lib/form-state";

import { loginAction } from "../actions";

interface LoginFormProps {
  nextPath: string;
  notice: string | null;
}

const linkClass =
  "font-medium text-[color:var(--primary)] transition hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--primary)]";

export function LoginForm({ nextPath, notice }: LoginFormProps) {
  const [state, formAction, isPending] = useActionState(loginAction, initialFormState);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);

  const errorFor = (name: string) => state.fieldErrors[name]?.[0];

  const passwordDescribedBy =
    [fieldDescribedBy("password", errorFor("password")), capsLock ? "caps-lock-hint" : undefined]
      .filter(Boolean)
      .join(" ") || undefined;

  const trackCapsLock = (event: KeyboardEvent<HTMLInputElement>) => {
    setCapsLock(
      typeof event.getModifierState === "function" && event.getModifierState("CapsLock"),
    );
  };

  return (
    <form action={formAction} className="mt-8 space-y-5" noValidate>
      <input type="hidden" name="next" value={nextPath} />

      {notice ? (
        <p
          role="status"
          className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
        >
          {notice}
        </p>
      ) : null}

      <FormMessage status={state.status} message={state.message} />

      <Field id="email" label="Email" error={errorFor("email")}>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          defaultValue={state.values?.email ?? ""}
          aria-invalid={Boolean(errorFor("email"))}
          aria-describedby={fieldDescribedBy("email", errorFor("email"))}
          className={inputClass}
          placeholder="you@example.com"
        />
      </Field>

      <Field id="password" label="Password" error={errorFor("password")}>
        <div className="relative">
          <input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            aria-invalid={Boolean(errorFor("password"))}
            aria-describedby={passwordDescribedBy}
            className={`${inputClass} pr-11!`}
            onKeyDown={trackCapsLock}
            onKeyUp={trackCapsLock}
            onBlur={() => setCapsLock(false)}
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            aria-label={showPassword ? "Hide password" : "Show password"}
            aria-pressed={showPassword}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-[color:var(--muted)] transition hover:text-[color:var(--foreground)]"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.8}
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
              className="size-5"
            >
              {showPassword ? (
                <>
                  <path d="M3 3l18 18" />
                  <path d="M10.6 6.2A9.8 9.8 0 0 1 12 6c5 0 8.5 4.2 9.5 6a11.6 11.6 0 0 1-2.6 3.2M6.7 7.7A11.7 11.7 0 0 0 2.5 12c1 1.8 4.5 6 9.5 6 1.5 0 2.8-.4 4-.9" />
                  <path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" />
                </>
              ) : (
                <>
                  <path d="M2.5 12C3.5 10.2 7 6 12 6s8.5 4.2 9.5 6c-1 1.8-4.5 6-9.5 6s-8.5-4.2-9.5-6z" />
                  <circle cx="12" cy="12" r="3" />
                </>
              )}
            </svg>
          </button>
        </div>
        {capsLock ? (
          <p id="caps-lock-hint" role="status" className="mt-1.5 text-sm text-amber-700">
            Caps Lock is on.
          </p>
        ) : null}
      </Field>

      <div className="flex justify-end">
        <Link href="/forgot-password" className={`${linkClass} text-sm`}>
          Forgot password?
        </Link>
      </div>

      <button
        type="submit"
        className={`${primaryButtonClass} w-full gap-2`}
        disabled={isPending}
        aria-busy={isPending}
      >
        {isPending ? (
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.5}
            strokeLinecap="round"
            aria-hidden="true"
            className="size-4 animate-spin motion-reduce:animate-none"
          >
            <path d="M12 3a9 9 0 1 0 9 9" />
          </svg>
        ) : null}
        {isPending ? "Signing in…" : "Sign in"}
      </button>

      <p className="text-center text-sm text-[color:var(--muted)]">
        Haven’t confirmed your email?{" "}
        <Link href="/verify-email" className={linkClass}>
          Resend the link
        </Link>
      </p>
    </form>
  );
}
