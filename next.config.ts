import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async redirects() {
    return [
      {
        source: "/downloads/siagagis.apk",
        destination: "/downloads/peta-risiko-pk3d.apk",
        permanent: false,
      },
    ];
  },
};

export default nextConfig;
