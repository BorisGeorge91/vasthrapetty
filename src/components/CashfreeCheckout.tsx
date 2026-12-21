"use client";

import { useState } from "react";
import Script from "next/script";

declare global {
  interface Window {
    Cashfree?: (options: { mode: "sandbox" }) => {
      checkout: (options: { paymentSessionId: string; redirectTarget: "_self" }) => Promise<{
        error?: { message?: string };
      } | void>;
    };
  }
}

export default function CashfreeCheckout({ enquiryId }: { enquiryId: string }) {
  const [sdkReady, setSdkReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [amount, setAmount] = useState<number | null>(null);

  async function startCheckout() {
    if (busy) return;
    setBusy(true);
    setError("");

    try {
      if (!window.Cashfree) throw new Error("Secure checkout is still loading. Please try again.");

      const response = await fetch("/api/payments/cashfree/create-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enquiryId }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok || !result.paymentSessionId) {
        throw new Error(result.error || "Cashfree couldn't start checkout.");
      }

      setAmount(Number(result.amount));
      const cashfree = window.Cashfree({ mode: "sandbox" });
      const checkoutResult = await cashfree.checkout({
        paymentSessionId: result.paymentSessionId,
        redirectTarget: "_self",
      });

      if (checkoutResult && checkoutResult.error) {
        throw new Error(checkoutResult.error.message || "Cashfree checkout could not be opened.");
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Cashfree checkout could not be opened.");
      setBusy(false);
    }
  }

  return (
    <div className="cashfree-checkout">
      <Script
        src="https://sdk.cashfree.com/js/v3/cashfree.js"
        strategy="afterInteractive"
        onReady={() => setSdkReady(true)}
        onError={() => setError("Cashfree's secure checkout could not be loaded. Please refresh and try again.")}
      />
      <div className="demo-payment-notice">
        CASHFREE SANDBOX · TEST MODE ONLY · NO LIVE FUNDS WILL BE COLLECTED
        {amount !== null ? " · Verified payable total: ₹" + amount.toLocaleString("en-IN") : ""}
      </div>
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions demo-payment-actions">
        <button type="button" className="button" disabled={!sdkReady || busy} onClick={startCheckout}>
          {busy ? "Opening Cashfree…" : sdkReady ? "Continue to secure payment ↗" : "Loading secure checkout…"}
        </button>
      </div>
    </div>
  );
}
