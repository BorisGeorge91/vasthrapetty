import type { CSSProperties, HTMLAttributes } from "react";

type ResponsiveGridProps = HTMLAttributes<HTMLDivElement> & {
  /** Optional fixed column count. Omit to use the adaptive auto-fit layout. */
  columns?: number;
  /** Minimum preferred width for an automatically fitted column. */
  minColumnWidth?: string;
  gap?: string;
};

export function ResponsiveGrid({
  columns,
  minColumnWidth = "240px",
  gap,
  className = "",
  style,
  ...props
}: ResponsiveGridProps) {
  const safeColumns = columns === undefined
    ? undefined
    : Math.min(12, Math.max(1, Math.floor(columns)));
  const gridStyle = {
    ...style,
    ...(safeColumns ? { "--grid-template-columns": `repeat(${safeColumns}, minmax(0, 1fr))` } : {}),
    "--grid-min-column": minColumnWidth,
    ...(gap ? { "--grid-gap": gap } : {}),
  } as CSSProperties;

  return (
    <div
      className={`responsive-grid${className ? ` ${className}` : ""}`}
      style={gridStyle}
      {...props}
    />
  );
}
