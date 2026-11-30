import type { Config, Context } from "@netlify/edge-functions";
import mime from "mime";

// raw.githubusercontent.com serves every file as text/plain with `nosniff`, so a plain
// redirect proxy makes browsers show game files as source code. Fetch the asset here and
// send it back with the Content-Type that matches its extension.
const NO_MIME_EXTS = new Set([".unityweb"]);
// Keep in sync with ghGamesBases in src/games.js (used by the Node server).
const BASES: [string, string][] = [
  ["/gh-games/1/", "https://raw.githubusercontent.com/qrs/x/fixy/"],
  ["/gh-games/2/", "https://raw.githubusercontent.com/3v1/V5-Assets/main/"],
  ["/gh-games/3/", "https://raw.githubusercontent.com/3v1/V5-Retro/master/"],
  ["/gh-games/4/", "https://raw.githubusercontent.com/xbubbo/V6-Assets/main/"],
];

export default async (request: Request, _context: Context) => {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 });

  const { pathname } = new URL(request.url);
  const match = BASES.find(([prefix]) => pathname.startsWith(prefix));
  if (!match) return;

  const [prefix, base] = match;
  const target = base + pathname.slice(prefix.length);

  const upstreamHeaders: Record<string, string> = {};
  const ifNoneMatch = request.headers.get("if-none-match");
  if (ifNoneMatch) upstreamHeaders["If-None-Match"] = ifNoneMatch;

  const upstream = await fetch(target, { headers: upstreamHeaders });
  if (upstream.status === 304) return new Response(null, { status: 304 });
  if (!upstream.ok) {
    await upstream.body?.cancel();
    return;
  }

  const ext = new URL(target).pathname.match(/\.[^./]*$/)?.[0]?.toLowerCase() ?? "";
  const headers = new Headers({
    "Content-Type": NO_MIME_EXTS.has(ext) ? "application/octet-stream" : (mime.getType(ext) ?? "application/octet-stream"),
    "Cache-Control": "public, max-age=31536000, immutable",
  });
  const etag = upstream.headers.get("etag");
  const lastModified = upstream.headers.get("last-modified");
  if (etag) headers.set("ETag", etag);
  if (lastModified) headers.set("Last-Modified", lastModified);

  return new Response(request.method === "HEAD" ? null : upstream.body, { status: 200, headers });
};

export const config: Config = {
  path: "/gh-games/*",
};
