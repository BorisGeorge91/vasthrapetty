export default function OfflinePage() {
  return (
    <main style={{ minHeight: "100svh", display: "grid", placeItems: "center", padding: "32px 20px", background: "#F7F4EF", color: "#554D41", textAlign: "center" }}>
      <section style={{ maxWidth: 440 }}>
        <p style={{ fontFamily: "Georgia, serif", fontSize: 64, margin: "0 0 12px" }}>V</p>
        <p style={{ fontSize: 10, letterSpacing: ".2em", textTransform: "uppercase" }}>Vasthrapetty</p>
        <h1 style={{ fontFamily: "Georgia, serif", fontWeight: 400, fontSize: 36 }}>You’re currently offline</h1>
        <p style={{ fontSize: 13, lineHeight: 1.8 }}>Reconnect to the internet to browse our hampers and send an enquiry. Your shopping and enquiry details are not stored offline.</p>
        <a href="/" style={{ display: "inline-block", marginTop: 16, padding: "14px 22px", background: "#554D41", color: "#F7F4EF", letterSpacing: ".12em", textTransform: "uppercase", fontSize: 10 }}>Try again</a>
      </section>
    </main>
  );
}
