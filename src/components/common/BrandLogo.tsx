"use client";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  iconOnly?: boolean;
}

export default function BrandLogo({
  size = "md",
  iconOnly = false,
}: BrandLogoProps) {
  const imgClass =
    size === "lg"
      ? "h-12 w-12"
      : size === "sm"
        ? "h-8 w-8"
        : "h-9 w-9";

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
        ? "text-[10px] leading-tight"
        : "text-[10.5px] leading-snug";

  return (
    <div className="flex min-w-0 items-center gap-2.5">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/pk3d-logo.png"
        alt="Logo SiagaGIS PK3D DKI Jakarta"
        className={`${imgClass} shrink-0 object-contain drop-shadow-[0_2px_8px_rgba(56,189,248,0.22)]`}
      />
      {!iconOnly && (
        <>
          <div className="hidden h-7 w-px shrink-0 bg-slate-800 sm:block" />
          <div className="min-w-0 leading-tight">
            <div
              className={`${titleClass} whitespace-nowrap font-extrabold tracking-tight text-white`}
            >
              Siaga<span className="text-sky-400">GIS</span>
            </div>
            <div className={`${subClass} truncate font-medium text-slate-400`}>
              Sistem Informasi Geografis Siaga Risiko
            </div>
          </div>
        </>
      )}
    </div>
  );
}
