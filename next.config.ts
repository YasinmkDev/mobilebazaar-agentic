import type { NextConfig } from "next";

// Headers for the agentic-web bundle in public/ (Open Agentic Web spec):
// - CORS "*" ONLY on the public agent files other sites must read.
// - The runtime's sandbox worker gets a locked-down CSP.
// - Nothing blocks framing of bridge/ — other sites load it in a hidden
//   frame to call the shared reads. (Next.js sends no X-Frame-Options
//   by default; keep it that way.)
const CORS = [{ key: "Access-Control-Allow-Origin", value: "*" }];

const nextConfig: NextConfig = {
  async headers() {
    return [
      { source: "/agent-manifest.json", headers: CORS },
      { source: "/mobilebazaar_assistant.network.json", headers: CORS },
      { source: "/links.json", headers: CORS },
      { source: "/agent-mcp.json", headers: CORS },
      { source: "/.well-known/nsdeploy.json", headers: CORS },
      { source: "/.well-known/nsdeploy-agent.json", headers: CORS },
      {
        source: "/runtime/sandbox-worker.js",
        headers: [
          {
            key: "Content-Security-Policy",
            value:
              "default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'",
          },
        ],
      },
    ];
  },
};
export default nextConfig;
