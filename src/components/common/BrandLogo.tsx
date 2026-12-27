"use client";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
}

export default function BrandLogo({ size = "md" }: BrandLogoProps) {
  const boxClass =
    size === "lg"
      ? "h-12 w-12"
      : size === "sm"
        ? "h-8 w-8"
        : "h-9 w-9";

  const textClass =
    size === "lg"
      ? "text-base"
      : size === "sm"
        ? "text-xs"
        : "text-sm";

  return (
    <div className="flex shrink-0 items-center gap-2.5">
      <div
        className={`${boxClass} flex items-center justify-center rounded-xl border border-emerald-500/40 bg-gradient-to-br from-emerald-500/20 via-sky-500/15 to-zinc-900 shadow-inner`}
      >
        <svg
          viewBox="0 0 36 36"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="h-3/4 w-3/4"
          aria-hidden="true"
        >
          <path
            d="M18 3L5 8.5V17.5C5 25.4 10.55 32.3 18 34C25.45 32.3 31 25.4 31 17.5V8.5L18 3Z"
            fill="#0b1220"
            stroke="#34d399"
            strokeWidth="2"
          />
          <path
            d="M9.5 18.5H13.5L15.8 13L18.6 23L21 16.5L22.8 18.5H26.5"
            stroke="#38bdf8"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="18" cy="9.5" r="1.8" fill="#ef4444" />
        </svg>
      </div>
      <div className="leading-tight">
        <div className={`${textClass} font-bold tracking-tight text-white`}>
          PK3D <span className="text-emerald-400">DKI JAKARTA</span>
        </div>
        <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
          Pusdalops • TRC &amp; Ambulans
        </div>
      </div>
    </div>
  );
}
