type Direction = "forward" | "back" | "external";

const paths: Record<Direction, string> = {
  forward: "M3 10h14m-6-6 6 6-6 6",
  back: "M17 10H3m6-6-6 6 6 6",
  external: "M4 16 16 4M6 4h10v10",
};

export function ReadingArrow({
  direction = "forward",
  size = 18,
}: { direction?: Direction; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[direction]} />
    </svg>
  );
}
