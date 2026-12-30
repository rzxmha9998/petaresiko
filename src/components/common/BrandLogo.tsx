import Image from "next/image";

interface BrandLogoProps {
  size?: "sm" | "md" | "lg";
  showSubtitle?: boolean;
  tone?: "light" | "dark";
}

export default function BrandLogo({
  size = "md",
  showSubtitle = false,
  tone = "dark",
}: BrandLogoProps) {
  const iconSize = size === "sm" ? 30 : size === "lg" ? 46 : 36;
  const titleSize =
    size === "sm" ? "text-sm" : size === "lg" ? "text-lg" : "text-base";
  const subtitleSize = size === "lg" ? "text-xs" : "text-[11px]";

  const titleColor = tone === "light" ? "text-slate-900" : "text-white";
  const subtitleColor = tone === "light" ? "text-slate-500" : "text-slate-400";
  const ringBg =
    tone === "light"
      ? "bg-white ring-1 ring-slate-200/90 shadow-sm"
      : "bg-slate-900/80 ring-1 ring-white/10";

  return (
    <div className="flex min-w-0 items-center gap-2.5">
      <div
        className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-xl ${ringBg}`}
        style={{ width: iconSize, height: iconSize }}
      >
        <Image
          src="/images/pk3d-logo.png"
          alt="Logo SiagaGIS PK3D DKI Jakarta"
          width={iconSize}
          height={iconSize}
          className="h-full w-full object-contain p-0.5"
          priority
        />
      </div>
      <div className="min-w-0 leading-tight">
        <div
          className={`truncate font-extrabold tracking-tight ${titleColor} ${titleSize}`}
        >
          SiagaGIS
        </div>
        {showSubtitle && (
          <div className={`truncate font-medium ${subtitleColor} ${subtitleSize}`}>
            Sistem Informasi Geografis Siaga Risiko
          </div>
        )}
      </div>
    </div>
  );
}
