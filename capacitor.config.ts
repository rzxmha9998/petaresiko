import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "id.go.jakarta.pk3d.petaresiko",
  appName: "Peta Risiko PK3D",
  webDir: "capacitor-www",
  server: {
    url: "https://jakarta-officer-tracker.vercel.app",
    cleartext: false,
  },
  android: {
    allowMixedContent: false,
    backgroundColor: "#090b0f",
  },
};

export default config;
