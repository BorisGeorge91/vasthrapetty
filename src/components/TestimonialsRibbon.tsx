"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";

export type CustomerTestimonial = {
  id: string;
  customer_name: string;
  quote: string;
  image_path: string | null;
  display_order: number;
};

export default function TestimonialsRibbon({ testimonials = [] }: { testimonials?: CustomerTestimonial[] }) {
  const [start, setStart] = useState(0);
  const [visibleCount, setVisibleCount] = useState(3);

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 900px)");
    const update = () => setVisibleCount(desktop.matches ? 3 : 2);
    update();
    desktop.addEventListener("change", update);
    return () => desktop.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (testimonials.length <= visibleCount) return;
    const timer = window.setInterval(() => {
      setStart(current => (current + visibleCount) % testimonials.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, [testimonials.length, visibleCount]);

  const visible = useMemo(() => {
    if (!testimonials.length) return [];
    return Array.from({ length: Math.min(visibleCount, testimonials.length) }, (_, index) => testimonials[(start + index) % testimonials.length]);
  }, [testimonials, start, visibleCount]);

  if (!testimonials.length) return null;
  const move = (direction: number) => setStart(current => (current + direction * visibleCount + testimonials.length) % testimonials.length);

  return <section className="testimonials-ribbon" aria-label="Customer testimonials">
    <div className="testimonials-ribbon-inner">
      <div className="testimonials-ribbon-heading">
        <span className="eyebrow">Demo content</span>
        <strong>Sample testimonials</strong>
      </div>
      <div className="testimonials-ribbon-items" aria-live="polite" aria-atomic="true">
        {visible.map(item => <article className="testimonial-ribbon-card" key={item.id}>
          <div className="testimonial-ribbon-photo">
            {item.image_path
              ? <Image src={item.image_path} alt={item.customer_name} width={52} height={52} unoptimized/>
              : <span aria-hidden="true">{item.customer_name.split(/\\s+/).map(part => part[0]).slice(0,2).join("").toUpperCase()}</span>}
          </div>
          <div className="testimonial-ribbon-copy">
            <p>“{item.quote}”</p>
            <b>{item.customer_name}</b>
          </div>
        </article>)}
      </div>
      {testimonials.length > visibleCount && <div className="testimonials-ribbon-controls">
        <button type="button" onClick={() => move(-1)} aria-label="Previous testimonials">‹</button>
        <span>{Math.floor(start / visibleCount) + 1} / {Math.ceil(testimonials.length / visibleCount)}</span>
        <button type="button" onClick={() => move(1)} aria-label="Next testimonials">›</button>
      </div>}
    </div>
  </section>;
}
