"use client";

import { Player } from "@remotion/player";
import { RadarLogoComposition } from "./RadarLogoComposition";

export default function RadarLogoPlayer() {
  return (
    <div className="relative flex items-center justify-center overflow-hidden rounded-2xl border border-zinc-800 bg-[#0c1017] p-3">
      <Player
        component={RadarLogoComposition}
        durationInFrames={90}
        compositionWidth={260}
        compositionHeight={260}
        fps={30}
        loop
        autoPlay
        controls={false}
        showVolumeControls={false}
        clickToPlay={false}
        style={{ width: 200, height: 200 }}
      />
    </div>
  );
}
