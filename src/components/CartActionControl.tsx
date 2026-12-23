"use client";

type Props = {
  name: string;
  price: number;
  quantity: number;
  addLabel: string;
  statusLabel: string;
  onAdd: () => void;
  onRemoveOne: () => void;
  maxQuantity?: number;
  loading?: boolean;
  disabled?: boolean;
  disabledLabel?: string;
};

/** Shared add/quantity/confirmation control used by the PDP and every catalogue surface. */
export default function CartActionControl({
  name, price, quantity, addLabel, statusLabel, onAdd, onRemoveOne,
  maxQuantity = 20, loading = false, disabled = false, disabledLabel = "Out of stock",
}: Props) {
  const safeQuantity = Math.max(0, Math.min(maxQuantity, quantity));
  const formattedPrice = Number(price || 0).toLocaleString("en-IN");

  return (
    <div className="pdp-shopping-actions cart-action-control">
      {loading ? (
        <button type="button" className="button pdp-add-button" disabled>Loading bag…</button>
      ) : disabled && safeQuantity === 0 ? (
        <button type="button" className="button pdp-add-button" disabled>{disabledLabel}</button>
      ) : safeQuantity === 0 ? (
        <button type="button" className="button pdp-add-button" onClick={onAdd}>
          {addLabel} <span>＋</span>
        </button>
      ) : (
        <>
          <div className="pdp-quantity-control" aria-label={name + " quantity"}>
            <button type="button" onClick={onRemoveOne} aria-label={"Decrease " + name + " quantity"}>−</button>
            <span>{safeQuantity}</span>
            <button type="button" onClick={onAdd} aria-label={"Increase " + name + " quantity"} disabled={disabled || safeQuantity >= maxQuantity}>＋</button>
          </div>
          <div className="pdp-quantity-summary" role="status" aria-live="polite">
            <span>{statusLabel}</span>
            <strong>{safeQuantity} × ₹{formattedPrice}</strong>
            <b>₹{(safeQuantity * Number(price || 0)).toLocaleString("en-IN")}</b>
          </div>
        </>
      )}
    </div>
  );
}
