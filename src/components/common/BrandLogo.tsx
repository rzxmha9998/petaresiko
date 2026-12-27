"use client";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
}

export default function BrandLogo({ size = "md" }: BrandLogoProps) {
  const imgClass =
    size === "lg"
      ? "h-12 w-auto"
      : size === "sm"
        ? "h-8 w-auto"
        : "h-9 w-auto";

  const titleClass =
    size === "lg"
      ? "text-base"
      : size === "sm"
        ? "text-xs"
        : "text-sm";

  return (
    <div className="flex shrink-0 items-center gap-3">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/pk3d-logo.png"
        alt="Logo PK3D Provinsi DKI Jakarta"
        className={`${imgClass} object-contain drop-shadow-[0_2px_8px_rgba(56,189,248,0.22)]`}
      />
      <div className="hidden h-7 w-px bg-zinc-800 sm:block" />
      <div className="leading-tight">
        <div className={`${titleClass} font-bold tracking-tight text-white`}>
          Peta <span className="text-sky-400">Resiko</span>
        </div>
        <div className="text-[10px] font-medium uppercase tracking-wider text-zinc-400">
          PK3D • DKI Jakarta
        </div>
      </div>
    </div>
  );
}
