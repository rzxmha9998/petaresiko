import React from "react";
import { Composition } from "remotion";
import { Pk3dSplash } from "./Pk3dSplash";

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="Pk3dSplash"
      component={Pk3dSplash}
      durationInFrames={150}
      fps={60}
      width={1080}
      height={1920}
    />
  );
};
