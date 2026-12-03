import {
  paymentStatusLabel,
  paymentStatusTone,
  type PaymentStatus,
} from "@/lib/payments/state";

/** Shared presentational badge; no data access or client hooks. */
export function PaymentStatusBadge({ status }: { status: PaymentStatus }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${paymentStatusTone(status)}`}
    >
      {paymentStatusLabel(status)}
    </span>
  );
}
