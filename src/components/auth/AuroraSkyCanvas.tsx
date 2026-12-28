"use client";

export default function AuroraSkyCanvas() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden bg-[#070a10]"
    >
      {/* Primary Aurora Ribbons (GPU-composited) */}
      <div
        className="aurora-ribbon-a absolute -left-1/4 -top-1/3 h-[75vh] w-[95vw] rounded-full opacity-35 blur-[96px]"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(16, 185, 129, 0.42) 0%, rgba(14, 165, 233, 0.24) 45%, transparent 72%)",
        }}
      />
      <div
        className="aurora-ribbon-b absolute -bottom-1/3 -right-1/4 h-[70vh] w-[85vw] rounded-full opacity-30 blur-[104px]"
        style={{
          background:
            "radial-gradient(ellipse at center, rgba(56, 189, 248, 0.38) 0%, rgba(20, 184, 166, 0.22) 50%, transparent 75%)",
        }}
      />
      <div
        className="absolute left-1/3 top-1/4 h-[45vh] w-[50vw] rounded-full opacity-20 blur-[90px]"
        style={{
          background:
            "radial-gradient(circle, rgba(59, 130, 246, 0.32) 0%, transparent 70%)",
        }}
      />

      {/* Subtle Tactical Grid + Grain */}
      <div
        className="absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(148,163,184,0.08) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.08) 1px, transparent 1px)",
          backgroundSize: "48px 48px",
        }}
      />
      <div className="aurora-grain absolute inset-0" />
    </div>
  );
}
