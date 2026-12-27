// Copyright (c) 2026 Leo Yong. All rights reserved. See LICENSE.
import type { NextConfig } from "next";

const production = process.env.NODE_ENV === "production";

const securityHeaders = [
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      // Next.js places small inline scripts on each page. Everything else has to come from this site.
      `script-src 'self' 'unsafe-inline'${production ? "" : " 'unsafe-eval'"}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "same-origin" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  serverExternalPackages: ["@electric-sql/pglite", "@electric-sql/pglite-pgvector", "tesseract.js"],
  outputFileTracingIncludes: {
    "/scans": [
      // The server sends these pictures to the AI readers, so they have to be there next to it too.
      "public/scans/*.jpg",
      // Tesseract and sharp load these files by themselves while they run, so the build can't find all of them.
      "node_modules/@img/**/*",
      "node_modules/tesseract.js/src/**/*.js",
      "node_modules/{bmp-js,is-url,regenerator-runtime,wasm-feature-detect,zlibjs}/**/*",
      "node_modules/tesseract.js-core/tesseract-core{,-simd,-relaxedsimd}.{js,wasm}",
      "node_modules/@tesseract.js-data/eng/4.0.0_best_int/*",
    ],
  },
  headers: async () => [{ source: "/(.*)", headers: securityHeaders }],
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
