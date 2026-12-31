import Link from "next/link";

/** Small spinning globe shown beside the logo; opens the AI Assistant. Animation lives in globals.css. */
export function AiGlobe({ size = 30 }: { size?: number }) {
  return (
    <Link
      href="/assistant"
      aria-label="Open AI Assistant"
      title="Ask AI"
      className="ai-globe inline-flex shrink-0 rounded-full"
      style={{ width: size, height: size }}
    >
      <svg viewBox="0 0 32 32" width={size} height={size} fill="none" stroke="#fff" strokeWidth="1.1" aria-hidden="true">
        <g strokeOpacity="0.55">
          <path d="M3 16h26" />
          <path d="M5.2 9.5h21.6" />
          <path d="M5.2 22.5h21.6" />
        </g>
        {[0, 1, 2].map((i) => (
          <ellipse
            key={i}
            cx="16"
            cy="16"
            rx="13"
            ry="13"
            strokeOpacity="0.85"
            vectorEffect="non-scaling-stroke"
            className="ai-globe-meridian"
            style={{ animationDelay: `${-i}s` }}
          />
        ))}
      </svg>
    </Link>
  );
}
