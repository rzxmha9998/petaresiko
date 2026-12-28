"use client";

import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";

export function RadarLogoComposition() {
  const frame = useCurrentFrame();
  const sweepDeg = (frame / 90) * 360;
  const pulseScale = interpolate(frame % 45, [0, 44], [0.55, 1.55]);
  const pulseOpacity = interpolate(frame % 45, [0, 44], [0.75, 0]);
  const ringOpacity = interpolate(
    Math.sin((frame / 90) * Math.PI * 2),
    [-1, 1],
    [0.35, 0.7]
  );

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#0c1017",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <svg
        width="260"
        height="260"
        viewBox="0 0 260 260"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Grid crosshairs */}
        <line x1="130" y1="14" x2="130" y2="246" stroke="#1e293b" strokeWidth="1" />
        <line x1="14" y1="130" x2="246" y2="130" stroke="#1e293b" strokeWidth="1" />
        <line x1="48" y1="48" x2="212" y2="212" stroke="#172030" strokeWidth="1" strokeDasharray="3 4" />
        <line x1="212" y1="48" x2="48" y2="212" stroke="#172030" strokeWidth="1" strokeDasharray="3 4" />

        {/* 3 Concentric Risk Rings (Hijau - Kuning - Merah) */}
        <circle
          cx="130"
          cy="130"
          r="104"
          stroke="#10b981"
          strokeWidth="1.5"
          strokeOpacity={ringOpacity * 0.7}
          strokeDasharray="6 4"
        />
        <circle
          cx="130"
          cy="130"
          r="74"
          stroke="#f59e0b"
          strokeWidth="1.5"
          strokeOpacity={ringOpacity * 0.85}
        />
        <circle
          cx="130"
          cy="130"
          r="44"
          stroke="#ef4444"
          strokeWidth="1.75"
          strokeOpacity={0.85}
        />

        {/* Rotating Radar Sweep */}
        <g transform={`rotate(${sweepDeg} 130 130)`}>
          <path
            d="M130 130 L130 26 A104 104 0 0 1 204 56 Z"
            fill="url(#radarSweepGrad)"
          />
          <line
            x1="130"
            y1="130"
            x2="130"
            y2="26"
            stroke="#38bdf8"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </g>

        {/* Outer Ticks */}
        <circle cx="130" cy="130" r="116" stroke="#273244" strokeWidth="1" />

        {/* Pulsing Center Beacon */}
        <circle
          cx="130"
          cy="130"
          r={16 * pulseScale}
          stroke="#38bdf8"
          strokeWidth="1.5"
          strokeOpacity={pulseOpacity}
        />
        <circle cx="130" cy="130" r="7" fill="#38bdf8" />
        <circle cx="130" cy="130" r="3" fill="#f8fafc" />

        <defs>
          <linearGradient id="radarSweepGrad" x1="130" y1="26" x2="204" y2="130" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.34" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0" />
          </linearGradient>
        </defs>
      </svg>
    </AbsoluteFill>
  );
}
