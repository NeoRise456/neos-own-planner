import { SITE } from "../site";

const pages = ["/", "/privacy/"];

export const GET = () =>
  new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${pages.map((p) => `<url><loc>${SITE}${p}</loc></url>`).join("")}</urlset>\n`,
    { headers: { "Content-Type": "application/xml" } },
  );
