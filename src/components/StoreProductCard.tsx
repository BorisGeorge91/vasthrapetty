"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import CartActionControl from "@/components/CartActionControl";

type Props = {
  name: string;
  href: string;
  imageUrl: string | null;
  price: number;
  salePrice?: number | null;
  eyebrow?: string | null;
  badge?: ReactNode;
  quantity: number;
  addLabel: string;
  statusLabel: string;
  onAdd: () => void;
  onRemoveOne: () => void;
  disabled?: boolean;
  maxQuantity?: number;
  className?: string;
};

function effectivePrice(price: number, salePrice?: number | null) {
  return salePrice != null && salePrice > 0 && salePrice < price ? salePrice : price;
}

function Price({ price, salePrice }: { price: number; salePrice?: number | null }) {
  const discounted = salePrice != null && salePrice > 0 && salePrice < price;
  const percentOff = discounted ? Math.round((1 - salePrice / price) * 100) : 0;
  return <div className="hero-product-price">
    <span className="current-price">₹{effectivePrice(price, salePrice).toLocaleString("en-IN")}</span>
    {discounted && <span className="price-mrp">M.R.P.: <s>₹{price.toLocaleString("en-IN")}</s> <b>({percentOff}% off)</b></span>}
  </div>;
}

/** Single visual and interaction contract for hero, catalogue, add-on and curated hamper cards. */
export default function StoreProductCard({
  name, href, imageUrl, price, salePrice, eyebrow, badge, quantity,
  addLabel, statusLabel, onAdd, onRemoveOne, disabled = false, maxQuantity = 20, className = "",
}: Props) {
  return <article className={`hero-product-card store-product-card ${className}`.trim()}>
    <Link href={href} className="hero-product-image" aria-label={`View ${name}`}>
      {imageUrl ? <Image src={imageUrl} alt={name} width={700} height={700} unoptimized/> : <span>{name}</span>}
      {badge}
    </Link>
    <div className="hero-product-info">
      {eyebrow ? <div className="eyebrow">{eyebrow}</div> : null}
      <h2>{name}</h2>
      <Price price={price} salePrice={salePrice}/>
      <CartActionControl name={name} price={effectivePrice(price, salePrice)} quantity={quantity}
        addLabel={addLabel} statusLabel={statusLabel} onAdd={onAdd} onRemoveOne={onRemoveOne} disabled={disabled} maxQuantity={maxQuantity}/>
    </div>
  </article>;
}
