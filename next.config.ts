import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The app reads data in the browser through Supabase with row level security,
  // so pages stay plain client pages without component caching.
  cacheComponents: false,
  partialPrefetching: false,
  poweredByHeader: false,
  // The service worker must always be fetched fresh so app updates reach installed phones.
  async headers() {
    return [
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
