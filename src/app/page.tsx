import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function HomePage() {
  let catalogueMessage = "Our first collection is being prepared. Please enquire about a bespoke hamper.";
  if (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    try {
      const supabase = await createSupabaseServerClient();
      const { count, error } = await supabase
        .from("products")
        .select("id", { count: "exact", head: true })
        .eq("status", "published");
      if (!error && (count ?? 0) > 0) {
        catalogueMessage = "Our collection is being refreshed. Please enquire to discover the latest hampers.";
      }
    } catch {
      // Keep the storefront available if the catalogue service is temporarily unavailable.
    }
  }

  return (
    <main>
      <div className="announcement">THOUGHTFULLY CURATED HAMPERS · MADE FOR MEANINGFUL MOMENTS</div>
      <header className="site-header">
        <a className="brand" href="#" aria-label="Vasthrapetty home">
          <span className="brand-mark">V</span>
          <span>
            <b>VASTRAPETTY</b>
            <small>THE ART OF THOUGHTFUL GIFTING</small>
          </span>
        </a>
        <nav aria-label="Main navigation">
          <a href="#catalogue">CATALOGUE</a>
          <a href="#enquire">ENQUIRE</a>
        </nav>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow">MODERN HERITAGE · QUIET LUXURY · TIMELESS FORM</p>
          <h1>Elegance in<br /><em>every detail.</em></h1>
          <p>Thoughtfully curated hampers for moments worth remembering.</p>
          <a className="button button-outline" href="#enquire">CREATE A MEANINGFUL GIFT <span>↗</span></a>
        </div>
        <div className="hero-art" aria-label="Vasthrapetty signature brand artwork">
          <div className="hero-art-inner">
            <span className="hero-art-kicker">A GIFT, CONSIDERED</span>
            <span className="hero-art-initial">V</span>
            <span className="hero-art-bottom">VASTRAPETTY · EST. WITH INTENTION</span>
          </div>
        </div>
      </section>

      <section id="catalogue" className="section">
        <div className="section-heading">
          <p className="eyebrow">THE COLLECTION</p>
          <h2>Considered gifting,<br /><em>beautifully presented.</em></h2>
          <p>{catalogueMessage}</p>
        </div>
        <div className="empty-catalogue">
          Each hamper is an opportunity to make an ordinary moment feel extraordinary.
        </div>
      </section>

      <section className="note-band">
        <h2>Made meaningful, by design.</h2>
        <p>THOUGHTFUL DETAILS · PERSONAL TOUCHES · TIMELESS PRESENTATION</p>
      </section>

      <section id="enquire" className="section enquiry-section">
        <div className="enquiry-wrap">
          <div className="section-heading">
            <p className="eyebrow">A PERSONAL TOUCH</p>
            <h2>Let us curate<br /><em>something memorable.</em></h2>
            <p>Tell us about the occasion and the feeling you would like your gift to convey. We are preparing a more personal enquiry experience for you.</p>
          </div>
        </div>
      </section>

      <footer className="site-footer">
        <div className="footer-brand">VASTRAPETTY</div>
        <p>MODERN HERITAGE · QUIET LUXURY · TIMELESS FORM</p>
        <span>Elegance in every detail.</span>
      </footer>
    </main>
  );
}
