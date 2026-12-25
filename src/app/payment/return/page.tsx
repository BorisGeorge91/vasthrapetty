"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

type PaymentState = "checking" | "succeeded" | "failed" | "pending" | "error";

export default function PaymentReturnPage() {
  const [state, setState] = useState<PaymentState>("checking");
  const [message, setMessage] = useState("Verifying your payment securely with Cashfree…");
  const [orderId, setOrderId] = useState("");

  useEffect(() => {
    const currentOrderId = new URLSearchParams(window.location.search).get("order_id") || "";
    setOrderId(currentOrderId);

    if (!currentOrderId) {
      setState("error");
      setMessage("The Cashfree order reference is missing.");
      return;
    }

    let active = true;
    fetch("/api/payments/cashfree/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderId: currentOrderId }),
    })
      .then(async response => {
        const result = await response.json();
        if (!response.ok || !result.ok) throw new Error(result.error || "Payment verification failed.");
        if (!active) return;
        setState(result.status as PaymentState);
        setMessage(result.message || "Payment status received.");
      })
      .catch(error => {
        if (!active) return;
        setState("error");
        setMessage(error instanceof Error ? error.message : "We couldn't verify this payment yet.");
      });

    return () => { active = false; };
  }, []);

  const heading = state === "succeeded"
    ? "Test payment successful"
    : state === "failed"
      ? "Payment not completed"
      : state === "pending"
        ? "Payment processing"
        : state === "error"
          ? "Payment verification unavailable"
          : "Checking your payment";

  return (
    <main className="payment-return-page">
      <section className={`success-card payment-return-card payment-state-${state}`} role="status">
        <div className="eyebrow">Vasthrapetty · Cashfree sandbox</div>
        <div className="success-check">{state === "succeeded" ? "✓" : state === "failed" || state === "error" ? "!" : "₹"}</div>
        <h1>{heading}</h1>
        <p>{message}</p>
        {orderId && <p><b>Cashfree order reference:</b> {orderId}</p>}
        <p className="demo-payment-notice">This is a sandbox transaction. No live funds are collected.</p>
        <Link className="button button-outline" href="/">Return to Vasthrapetty</Link>
      </section>
    </main>
  );
}
