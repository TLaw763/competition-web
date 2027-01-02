import { fileURLToPath } from "node:url";

// The container image (apps/competition-web/Dockerfile, imac-server) sets
// COMPETITION_WEB_STANDALONE=1: only the files the server needs, run with
// `node server.js`. Its filesystem is read-only, so nothing is cached on disk.
const standalone =
  process.env.COMPETITION_WEB_STANDALONE === "1"
    ? {
        output: "standalone",
        outputFileTracingRoot: fileURLToPath(new URL("../..", import.meta.url)),
        experimental: { isrFlushToDisk: false },
      }
    : {};

// `pnpm e2e:restyled` builds the switched-on look into a folder of its own, so
// that a run stopped part way leaves .next as it was (docs/restyle.md).
const restyled =
  process.env.COMPETITION_WEB_DIST_DIR === ".next-restyled"
    ? {
        distDir: ".next-restyled",
        // Or Next adds that folder's types to tsconfig.json.
        typescript: { tsconfigPath: "tsconfig.restyled.json" },
      }
    : {};

/** @type {import('next').NextConfig} */
const nextConfig = {
  ...standalone,
  ...restyled,
  poweredByHeader: false,
  transpilePackages: ["@enigmic/competition-contracts"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          // Same baseline as card-admin; script/img rules need a browser pass first.
          {
            key: "Content-Security-Policy",
            value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'",
          },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          // Vercel adds this itself; the container doesn't. Ignored over http.
          { key: "Strict-Transport-Security", value: "max-age=63072000" },
        ],
      },
    ];
  },
};

export default nextConfig;
