"use client";

export default function AuroraSkyCanvas() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden bg-[#060911]"
    >
      {/* Base ambient gradient so mobile screens never look flat black */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(120% 80% at 50% 0%, rgba(14, 116, 144, 0.24) 0%, rgba(6, 9, 17, 0.92) 60%, #05070d 100%)",
        }}
      />

      {/* Primary Aurora Ribbons (GPU-composited transform & opacity only) */}
      <div
        className="aurora-ribbon-a absolute -left-1/4 -top-1/4 h-[78vh] w-[110vw] rounded-full opacity-50 blur-[84px]"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(16, 185, 129, 0.52) 0%, rgba(14, 165, 233, 0.32) 45%, transparent 72%)",
        }}
      />
      <div
        className="aurora-ribbon-b absolute -bottom-1/4 -right-1/4 h-[72vh] w-[95vw] rounded-full opacity-45 blur-[92px]"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(56, 189, 248, 0.45) 0%, rgba(20, 184, 166, 0.28) 50%, transparent 75%)",
        }}
      />
      <div
        className="absolute left-1/4 top-1/3 h-[48vh] w-[60vw] rounded-full opacity-30 blur-[80px]"
        style={{
          background:
            "radial-gradient(circle, rgba(59, 130, 246, 0.38) 0%, transparent 70%)",
        }}
      />

      {/* Subtle Tactical Grid + Grain */}
      <div
        className="absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(148,163,184,0.09) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.09) 1px, transparent 1px)",
          backgroundSize: "44px 44px",
        }}
      />
      <div className="aurora-grain absolute inset-0" />
    </div>
  );
}
