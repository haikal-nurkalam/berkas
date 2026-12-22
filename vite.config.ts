import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { PDF_TOOLS } from "./src/data/pdfTools.ts";

const SITE = "https://berkas.heykals.com";

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

function withMeta(
  html: string,
  page: { route: string; title: string; description: string },
): string {
  const url = `${SITE}${page.route}`;
  const title = escapeHtml(page.title);
  const description = escapeHtml(page.description);
  return html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
    .replace(
      /<meta\s+name="description"[\s\S]*?\/>/,
      `<meta name="description" content="${description}" />`,
    )
    .replace(
      /<link rel="canonical" href="[^"]*" \/>/,
      `<link rel="canonical" href="${url}" />`,
    )
    .replace(
      /<meta property="og:title" content="[^"]*" \/>/,
      `<meta property="og:title" content="${title}" />`,
    )
    .replace(
      /<meta property="og:description" content="[^"]*" \/>/,
      `<meta property="og:description" content="${description}" />`,
    )
    .replace(
      /<meta property="og:url" content="[^"]*" \/>/,
      `<meta property="og:url" content="${url}" />`,
    );
}

// Emits one static HTML file per shipped tool route so crawlers and link
// previews get a unique title, description, and canonical before JS runs.
function routeMetaPlugin(): Plugin {
  return {
    name: "berkas-route-meta",
    apply: "build",
    enforce: "post",
    generateBundle(_options, bundle) {
      const index = bundle["index.html"];
      if (!index || index.type !== "asset") return;
      const template = String(index.source);
      const pages = [
        ...PDF_TOOLS.filter((tool) => tool.status !== "coming-soon").map(
          (tool) => ({
            route: tool.route,
            title: `${tool.name} — Berkas`,
            description: tool.description,
          }),
        ),
        {
          route: "/privacy",
          title: "Privacy — Berkas",
          description:
            "How Berkas keeps your files on your device: no upload, no account, no tracking.",
        },
      ];
      for (const page of pages) {
        this.emitFile({
          type: "asset",
          fileName: `${page.route.replace(/^\//, "")}/index.html`,
          source: withMeta(template, page),
        });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), routeMetaPlugin()],
});
