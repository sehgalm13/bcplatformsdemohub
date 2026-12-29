/** Simple line icons, drawn in the current text colour. Decorative: always aria-hidden. */
export type IconName =
  | "simulator"
  | "patterns"
  | "data"
  | "slides"
  | "harmonize"
  | "explore"
  | "storylines"
  | "accounts"
  | "checklist"
  | "ehds"
  | "users"
  | "network"
  | "tre"
  | "hospital"
  | "research"
  | "sites";

export function Icon({ name, size = 28 }: { name: IconName; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 28 28",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
    focusable: false,
  };
  switch (name) {
    case "sites":
      return (
        <svg {...common}>
          <path d="M14 25s-7.5-7.2-7.5-13a7.5 7.5 0 0 1 15 0c0 5.8-7.5 13-7.5 13Z" />
          <circle cx="14" cy="12" r="2.8" />
        </svg>
      );
    case "simulator":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="22" height="4" rx="1.5" />
          <rect x="6.5" y="12" width="15" height="4" rx="1.5" />
          <rect x="10" y="19" width="8" height="4" rx="1.5" />
        </svg>
      );
    case "patterns":
      return (
        <svg {...common}>
          <rect x="9" y="3" width="10" height="6" rx="1.5" />
          <circle cx="5" cy="22" r="3" />
          <circle cx="14" cy="22" r="3" />
          <circle cx="23" cy="22" r="3" />
          <path d="M12 9.5 6.5 19M14 9.5V19M16 9.5 21.5 19" />
        </svg>
      );
    case "data":
      return (
        <svg {...common}>
          <rect x="3.5" y="4.5" width="21" height="19" rx="2" />
          <path d="M3.5 10h21M3.5 15.5h21M11 10v13.5" />
        </svg>
      );
    case "explore":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="7.5" />
          <path d="M17.5 17.5 24 24M8.5 14V11M12 14V8.5M15.5 14v-2" />
        </svg>
      );
    case "harmonize":
      return (
        <svg {...common}>
          <path d="M4 6h5M4 14h7M4 22h5" />
          <path d="M9 6c5 0 5 8 10 8M11 14h8M9 22c5 0 5-8 10-8" />
          <rect x="19" y="10" width="6" height="8" rx="1.5" />
        </svg>
      );
    case "slides":
      return (
        <svg {...common}>
          <rect x="3" y="4" width="22" height="15" rx="2" />
          <path d="M14 19v4M9 24h10M8 14l4-4 3 3 5-5" />
        </svg>
      );
    case "storylines":
      return (
        <svg {...common}>
          <path d="M6 4h12l4 4v16H6z" />
          <path d="M18 4v4h4M10 13h8M10 17h8M10 21h5" />
        </svg>
      );
    case "accounts":
      return (
        <svg {...common}>
          <rect x="4" y="6" width="20" height="17" rx="2" />
          <path d="M4 11h20M9 3.5v4M19 3.5v4M9 16h5" />
        </svg>
      );
    case "checklist":
      return (
        <svg {...common}>
          <rect x="5" y="4" width="18" height="20" rx="2" />
          <path d="M9 10l2 2 4-4M9 17h10M9 21h6" />
        </svg>
      );
    case "ehds":
      return (
        <svg {...common}>
          <path d="M14 3.5 23 7v6.5c0 5.2-3.8 9.3-9 11-5.2-1.7-9-5.8-9-11V7z" />
          <path d="M10 14l3 3 5-6" />
        </svg>
      );
    case "network":
      return (
        <svg {...common}>
          <circle cx="14" cy="14" r="3.2" />
          <circle cx="5.5" cy="6" r="2.5" />
          <circle cx="22.5" cy="6" r="2.5" />
          <circle cx="5.5" cy="22" r="2.5" />
          <circle cx="22.5" cy="22" r="2.5" />
          <path d="M7.5 7.8 11.6 11.8M20.5 7.8 16.4 11.8M7.5 20.2 11.6 16.2M20.5 20.2 16.4 16.2" />
        </svg>
      );
    case "tre":
      return (
        <svg {...common}>
          <rect x="4" y="11" width="20" height="13" rx="2" />
          <path d="M9 11V8a5 5 0 0 1 10 0v3M14 16v3" />
        </svg>
      );
    case "hospital":
      return (
        <svg {...common}>
          <path d="M5 24V8l9-4 9 4v16M3 24h22" />
          <path d="M14 9v6M11 12h6M11 24v-4h6v4" />
        </svg>
      );
    case "research":
      return (
        <svg {...common}>
          <path d="M11 3.5h6M12 3.5v7L6 22a1.6 1.6 0 0 0 1.4 2.5h13.2A1.6 1.6 0 0 0 22 22l-6-11.5v-7" />
          <path d="M8.5 17h11" />
        </svg>
      );
    case "users":
      return (
        <svg {...common}>
          <circle cx="11" cy="10" r="4" />
          <path d="M3.5 23c.8-4 3.8-6.5 7.5-6.5s6.7 2.5 7.5 6.5M18 6.5a4 4 0 0 1 0 7.5M21 17c2 .8 3.2 2.9 3.5 6" />
        </svg>
      );
  }
}
