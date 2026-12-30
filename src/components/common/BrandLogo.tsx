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
      ? "text-lg"
      : size === "sm"
        ? "text-sm"
        : "text-base";

  const subClass =
    size === "lg"
      ? "text-[11px]"
      : size === "sm"
        ? "max-w-[125px] text-[9px] leading-[1.15] sm:max-w-[165px]"
        : "text-[10.5px] leading-snug";

  return (
    <div className="flex shrink-0 items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/pk3d-logo.png"
        alt="Logo SiagaGIS PK3D DKI Jakarta"
        className={`${imgClass} object-contain drop-shadow-[0_2px_8px_rgba(56,189,248,0.22)]`}
      />
      <div className="hidden h-7 w-px bg-zinc-800 sm:block" />
      <div className="min-w-0 leading-tight">
        <div className={`${titleClass} font-extrabold tracking-tight text-white`}>
          Siaga<span className="text-sky-400">GIS</span>
        </div>
        <div className={`${subClass} font-medium text-zinc-400`}>
          Sistem Informasi Geografis Siaga Risiko
        </div>
      </div>
    </div>
  );
}
