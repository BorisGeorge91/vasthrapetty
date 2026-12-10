import type { CSSProperties, HTMLAttributes } from "react";

type ResponsiveGridProps = HTMLAttributes<HTMLDivElement> & {
  columns?: number;
  gap?: string;
};

export function ResponsiveGrid({
  columns = 1,
  gap,
  className = "",
  style,
  ...props
}: ResponsiveGridProps) {
  const safeColumns = Math.min(12, Math.max(1, Math.floor(columns)));
  const gridStyle = {
    ...style,
    "--grid-columns": safeColumns,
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
