import type { HTMLAttributes } from "react";

type ResponsiveContainerProps = HTMLAttributes<HTMLDivElement> & {
  width?: "content" | "reading" | "wide";
};

const widthClass = {
  content: "",
  reading: " responsive-container--reading",
  wide: " responsive-container--wide",
} as const;

export function ResponsiveContainer({
  width = "content",
  className = "",
  ...props
}: ResponsiveContainerProps) {
  return (
    <div
      className={`responsive-container${widthClass[width]}${className ? ` ${className}` : ""}`}
      {...props}
    />
  );
}
