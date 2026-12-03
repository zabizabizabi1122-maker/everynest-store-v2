"use client";

import { useEffect, useRef } from "react";

import { primaryButtonClass } from "@/components/ui/form";

/**
 * Posts the token to our own start route, which submits the signed gateway
 * form server-side. Merchant credentials never enter the browser.
 */
export function AutoSubmitForm({
  provider,
  token,
  label,
}: {
  provider: string;
  token: string;
  label: string;
}) {
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    formRef.current?.requestSubmit();
  }, []);

  return (
    <form ref={formRef} method="post" action={`/checkout/pay/${provider}/start`} className="mt-6">
      <input type="hidden" name="token" value={token} />
      <button type="submit" className={primaryButtonClass}>
        Continue to {label}
      </button>
    </form>
  );
}
