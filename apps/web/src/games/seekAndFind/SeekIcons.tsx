import type { CSSProperties } from "react";

interface Props {
  name: string;
  color: string;
  /** On Medium difficulty, icons render as neutral monochrome silhouettes. */
  monochrome?: boolean;
  size?: number;
}

/** Crisp symbolic icons for Seek & Find checklist items (color on Easy, monochrome on Medium). */
export function SeekItemIcon({ name, color, monochrome = false, size = 20 }: Props) {
  const fill = monochrome ? "currentColor" : color;
  const style: CSSProperties = {
    color: monochrome ? "rgba(255,255,255,0.8)" : color,
    flexShrink: 0,
  };

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={style}
    >
      {name === "key" ? (
        <>
          <circle cx="8" cy="12" r="4" stroke={fill} strokeWidth="2.2" />
          <path
            d="M12 12h9M18 12v3M21 12v2.5"
            stroke={fill}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </>
      ) : name === "orb" ? (
        <>
          <circle
            cx="12"
            cy="10.5"
            r="6.5"
            fill={fill}
            fillOpacity="0.28"
            stroke={fill}
            strokeWidth="2"
          />
          <path d="M7.5 20h9l-1.5-2.8h-6L7.5 20Z" fill={fill} />
        </>
      ) : name === "hat" ? (
        <>
          <path
            d="M12 3 6.5 16h11L12 3Z"
            fill={fill}
            fillOpacity="0.3"
            stroke={fill}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <ellipse cx="12" cy="17.5" rx="9" ry="2.6" stroke={fill} strokeWidth="2" />
        </>
      ) : name === "potion" ? (
        <>
          <path
            d="M9.5 3h5M10.5 3v4.5L5.8 15a4 4 0 0 0 3.5 6h5.4a4 4 0 0 0 3.5-6l-4.7-7.5V3"
            fill={fill}
            fillOpacity="0.28"
            stroke={fill}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : name === "scroll" ? (
        <>
          <rect
            x="4"
            y="6"
            width="16"
            height="12"
            rx="3"
            fill={fill}
            fillOpacity="0.25"
            stroke={fill}
            strokeWidth="2"
          />
          <path d="M12 6v12M8 10h8M8 14h8" stroke={fill} strokeWidth="1.8" strokeLinecap="round" />
        </>
      ) : name === "hourglass" ? (
        <>
          <path
            d="M7 3h10M7 21h10M8 3v3.5l4 5.5 4-5.5V3M8 21v-3.5l4-5.5 4 5.5V21"
            stroke={fill}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : name === "compass" || name === "watch" ? (
        <>
          <circle
            cx="12"
            cy="13"
            r="7.5"
            fill={fill}
            fillOpacity="0.22"
            stroke={fill}
            strokeWidth="2"
          />
          <path
            d="M10 3h4M12 13l3.2-3.2M12 13l-2 2.4"
            stroke={fill}
            strokeWidth="2"
            strokeLinecap="round"
          />
        </>
      ) : name === "wand" || name === "quill" ? (
        <>
          <path d="M4 20 16.5 7.5" stroke={fill} strokeWidth="2.4" strokeLinecap="round" />
          <path
            d="M17.5 3v4M15.5 5h4M19.5 10v3M18 11.5h3"
            stroke={fill}
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      ) : name === "candle" ? (
        <>
          <path
            d="M12 3c1.6 2 2.2 3.3 2.2 4.5a2.2 2.2 0 0 1-4.4 0C9.8 6.3 10.4 5 12 3Z"
            fill={fill}
          />
          <rect
            x="8.5"
            y="10.5"
            width="7"
            height="10"
            rx="1.5"
            fill={fill}
            fillOpacity="0.3"
            stroke={fill}
            strokeWidth="2"
          />
        </>
      ) : name === "goblet" ? (
        <>
          <path
            d="M6.5 4h11v4.5a5.5 5.5 0 0 1-11 0V4Z"
            fill={fill}
            fillOpacity="0.28"
            stroke={fill}
            strokeWidth="2"
          />
          <path d="M12 14v6M8.5 20h7" stroke={fill} strokeWidth="2.2" strokeLinecap="round" />
        </>
      ) : name === "book" ? (
        <>
          <path
            d="M5 5.5A2.5 2.5 0 0 1 7.5 3H19v17H7.5A2.5 2.5 0 0 1 5 17.5v-12Z"
            fill={fill}
            fillOpacity="0.25"
            stroke={fill}
            strokeWidth="2"
          />
          <path d="M5 17.5A2.5 2.5 0 0 1 7.5 15H19" stroke={fill} strokeWidth="2" />
        </>
      ) : name === "crown" ? (
        <>
          <path
            d="M3.5 18 5 7.5l4.5 4L12 5.5l2.5 6 4.5-4L20.5 18h-17Z"
            fill={fill}
            fillOpacity="0.3"
            stroke={fill}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </>
      ) : name === "gem" ? (
        <>
          <path
            d="M12 3 19 9.5 12 21 5 9.5 12 3Z"
            fill={fill}
            fillOpacity="0.3"
            stroke={fill}
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </>
      ) : name === "ring" ? (
        <>
          <circle cx="12" cy="14" r="6" stroke={fill} strokeWidth="2.2" />
          <path d="M12 3 15 6.5 12 9 9 6.5 12 3Z" fill={fill} />
        </>
      ) : name === "lantern" ? (
        <>
          <path
            d="M9 5h6l2 3v9l-2 3H9l-2-3V8l2-3Z"
            fill={fill}
            fillOpacity="0.26"
            stroke={fill}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M10 3h4M12 10v4" stroke={fill} strokeWidth="2" strokeLinecap="round" />
        </>
      ) : name === "bell" ? (
        <>
          <path
            d="M12 4a5 5 0 0 0-5 5v4.5L5 16.5h14l-2-3V9a5 5 0 0 0-5-5Z"
            fill={fill}
            fillOpacity="0.28"
            stroke={fill}
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M10 19a2 2 0 0 0 4 0" stroke={fill} strokeWidth="2" strokeLinecap="round" />
        </>
      ) : name === "owl" ? (
        <>
          <rect
            x="6"
            y="4"
            width="12"
            height="16"
            rx="6"
            fill={fill}
            fillOpacity="0.25"
            stroke={fill}
            strokeWidth="2"
          />
          <circle cx="9.8" cy="10.5" r="1.5" fill={fill} />
          <circle cx="14.2" cy="10.5" r="1.5" fill={fill} />
          <path d="M12 12.5 10.8 14h2.4L12 12.5Z" fill={fill} />
        </>
      ) : name === "astrolabe" ? (
        <>
          <circle cx="12" cy="12" r="7.5" stroke={fill} strokeWidth="2" />
          <ellipse cx="12" cy="12" rx="3.5" ry="7.5" stroke={fill} strokeWidth="1.8" />
          <circle cx="12" cy="12" r="2" fill={fill} />
        </>
      ) : (
        <>
          <rect
            x="5"
            y="5"
            width="14"
            height="14"
            rx="3"
            fill={fill}
            fillOpacity="0.28"
            stroke={fill}
            strokeWidth="2"
          />
          <path d="M9 9h6v6H9z" fill={fill} />
        </>
      )}
    </svg>
  );
}
