// Vercel Routing Middleware: serve the docs page at the root of docs.seatrelist.xyz.
// A vercel.json rewrite cannot do this, because "/" already matches index.html and the filesystem wins over rewrites.
export const config = { matcher: ["/"] };

export default function middleware(request) {
  const url = new URL(request.url);
  if (url.hostname === "docs.seatrelist.xyz") {
    return new Response(null, { headers: { "x-middleware-rewrite": new URL("/docs", url).toString() } });
  }
  return new Response(null, { headers: { "x-middleware-next": "1" } });
}
