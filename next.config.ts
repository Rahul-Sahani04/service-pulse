import type { NextConfig } from "next";

const config: NextConfig = {
  webpack(config) {
    config.module.rules.push({
      test: /[/\\]app[/\\]globals\.css$/,
      enforce: "pre",
      use: ["@tailwindcss/turbopack"],
    });
    return config;
  },
};

export default config;
