import React from "react";
import {
  AbsoluteFill,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

export const Pk3dSplash: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // 1. Spring scale & fade-in logo (frames 0 -> 40)
  const logoSpring = spring({
    frame,
    fps,
    config: {
      damping: 16,
      stiffness: 110,
      mass: 0.9,
    },
  });

  const logoScale = interpolate(logoSpring, [0, 1], [0.84, 1]);
  const logoInOpacity = interpolate(frame, [0, 22], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // 2. Diagonal light sweep across PK3D (frames 34 -> 88)
  const sweepProgress = interpolate(frame, [34, 88], [-120, 220], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const sweepOpacity = interpolate(
    frame,
    [34, 46, 76, 88],
    [0, 0.75, 0.75, 0],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }
  );

  // 3. Subtitle reveal + subtle tracking (frames 48 -> 96)
  const subtitleOpacity = interpolate(frame, [48, 82], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const subtitleTranslateY = interpolate(frame, [48, 84], [14, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const subtitleTracking = interpolate(frame, [48, 96], [5.5, 2.2], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // 4. Divider line expand (frames 44 -> 78)
  const lineScaleX = interpolate(frame, [44, 78], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // 5. Smooth fade-out at end (frames 130 -> 150)
  const fadeOut = interpolate(
    frame,
    [durationInFrames - 20, durationInFrames],
    [1, 0],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
    }
  );

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#0B1117",
        justifyContent: "center",
        alignItems: "center",
        fontFamily:
          "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
      }}
    >
      {/* Subtle deep teal ambient radial glow */}
      <div
        style={{
          position: "absolute",
          width: 760,
          height: 760,
          borderRadius: "50%",
          background:
            "radial-gradient(circle, rgba(20, 184, 166, 0.16) 0%, rgba(14, 116, 144, 0.08) 42%, transparent 72%)",
          opacity: logoInOpacity * fadeOut,
        }}
      />

      {/* Main Content Container */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          padding: "0 72px",
          opacity: fadeOut,
        }}
      >
        {/* Official PK3D Logo with Diagonal Light Sweep */}
        <div
          style={{
            position: "relative",
            width: 680,
            overflow: "hidden",
            transform: `scale(${logoScale})`,
            opacity: logoInOpacity,
            borderRadius: 16,
            padding: "18px 20px",
          }}
        >
          <Img
            src={staticFile("logo-pk3d.png")}
            style={{
              width: "100%",
              height: "auto",
              display: "block",
              filter: "drop-shadow(0 12px 32px rgba(14, 165, 233, 0.18))",
            }}
          />

          {/* Diagonal Light Sweep Overlay */}
          <div
            style={{
              position: "absolute",
              inset: 0,
              pointerEvents: "none",
              opacity: sweepOpacity,
              transform: `translateX(${sweepProgress}%) skewX(-22deg)`,
              background:
                "linear-gradient(90deg, transparent 0%, rgba(125, 211, 252, 0.18) 35%, rgba(255, 255, 255, 0.65) 50%, rgba(45, 212, 191, 0.18) 65%, transparent 100%)",
              mixBlendMode: "screen",
            }}
          />
        </div>

        {/* Thin Accent Divider */}
        <div
          style={{
            marginTop: 28,
            width: 240,
            height: 2,
            borderRadius: 2,
            background:
              "linear-gradient(90deg, transparent, #2dd4bf, #38bdf8, transparent)",
            transform: `scaleX(${lineScaleX})`,
            opacity: subtitleOpacity,
          }}
        />

        {/* Official Subtitle */}
        <div
          style={{
            marginTop: 24,
            textAlign: "center",
            color: "#cbd5e1",
            fontSize: 22,
            fontWeight: 600,
            lineHeight: 1.55,
            letterSpacing: `${subtitleTracking}px`,
            opacity: subtitleOpacity,
            transform: `translateY(${subtitleTranslateY}px)`,
            maxWidth: 820,
          }}
        >
          PUSAT KRISIS DAN KEGAWATDARURATAN KESEHATAN DAERAH
          <br />
          <span style={{ color: "#38bdf8", fontWeight: 700 }}>
            • PROVINSI DKI JAKARTA •
          </span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
