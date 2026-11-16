// Marker shapes an entry type can have. Drawn in a 16×16 box, centred.
const SHAPES = {
  circle: <circle cx="8" cy="8" r="5.2" />,
  ring: <circle cx="8" cy="8" r="4.3" fill="var(--surface)" strokeWidth="3" />,
  diamond: <path d="M8 1.6 14.4 8 8 14.4 1.6 8z" />,
  square: <rect x="3" y="3" width="10" height="10" rx="2.2" />,
  star: <path d="M8 1.1l2 4.5 4.9.5-3.700 3.300 1.100 4.800L8 11.700 3.700 14.200l1.100-4.800L1.100 6.100 6 5.600z" />,
  triangle: <path d="M8 2.2 14.3 13H1.700z" />,
};

export default function Shape({ shape = "circle", color, size = 14, className = "", outline = true }) {
  const isRing = shape === "ring";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      className={`shrink-0 overflow-visible ${className}`}
      fill={color}
      stroke={isRing ? color : outline ? "var(--surface)" : "none"}
      strokeWidth={isRing ? 3 : 1.4}
      strokeLinejoin="round"
      paintOrder="stroke"
      aria-hidden="true"
    >
      {SHAPES[shape] ?? SHAPES.circle}
    </svg>
  );
}
