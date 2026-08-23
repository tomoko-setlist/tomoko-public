import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const ORIGIN = "https://hp-setlist.com";
const OGP_IMAGE_PATH = "/Tomoko_logo.png";

// Keep this compact public list in sync with src/content/articles.tsx.
const ARTICLES = [
  {
    slug: "2026-08-09-hello-project-is-a-relational-database",
    title: "「ハロヲタを極めるための地図」を作ってみた。",
    summary: "なぜハロプロセトリ検索システムに「関係マップ」を作ったのか",
    publishedAt: "2026-08-11T00:00:00+09:00",
    tags: ["関係マップ", "データベース", "ToMoKo"],
    shareImagePath: "/Tomoko_logo.png",
  },
  {
    slug: "2026-07-02-4th-anniversary",
    title: "サービス公開4周年のご挨拶",
    summary: "ToMoKo公開4周年の感謝とお願い",
    publishedAt: "2026-07-02T00:00:00+09:00",
    tags: ["運営", "周年", "ToMoKo"],
  },
];

const escapeHtml = (value) => String(value ?? "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&#39;");

const replaceOrInsertTitle = (html, title) => html.replace(
  /<title>[\s\S]*?<\/title>/i,
  `<title>${escapeHtml(title)}</title>`,
);

const setMeta = (html, attribute, name, content) => {
  const tag = `<meta ${attribute}="${escapeHtml(name)}" content="${escapeHtml(content)}" />`;
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`<meta\\b(?=[^>]*\\b${attribute}=["']${escapedName}["'])[^>]*>`, "i");
  return re.test(html) ? html.replace(re, tag) : html.replace("</head>", `    ${tag}\n  </head>`);
};

const setCanonical = (html, canonicalUrl) => {
  const tag = `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`;
  return /<link\b[^>]*rel=["']canonical["'][^>]*>/i.test(html)
    ? html.replace(/<link\b[^>]*rel=["']canonical["'][^>]*>/i, tag)
    : html.replace("</head>", `    ${tag}\n  </head>`);
};

const renderArticleBody = (article) => `
    <main class="static-detail-shell">
      <p>ToMoKo / ${escapeHtml(article.publishedAt.slice(0, 10))}</p>
      <h1>${escapeHtml(article.title)}</h1>
      <p>${escapeHtml(article.summary)}</p>
      <p>${escapeHtml(article.tags.join(" / "))}</p>
    </main>`;

const renderArticleHtml = (template, article) => {
  const canonicalUrl = `${ORIGIN}/articles/${article.slug}`;
  const title = `${article.title} | ToMoKo`;
  const imageUrl = `${ORIGIN}${article.shareImagePath ?? OGP_IMAGE_PATH}`;
  let html = replaceOrInsertTitle(template, title);
  html = setMeta(html, "name", "description", article.summary);
  html = setMeta(html, "property", "og:type", "article");
  html = setMeta(html, "property", "og:title", title);
  html = setMeta(html, "property", "og:description", article.summary);
  html = setMeta(html, "property", "og:url", canonicalUrl);
  html = setMeta(html, "property", "og:image", imageUrl);
  html = setMeta(html, "property", "og:image:width", "2097");
  html = setMeta(html, "property", "og:image:height", "1025");
  html = setMeta(html, "property", "article:published_time", article.publishedAt);
  html = setMeta(html, "name", "twitter:card", "summary_large_image");
  html = setMeta(html, "name", "twitter:title", title);
  html = setMeta(html, "name", "twitter:description", article.summary);
  html = setMeta(html, "name", "twitter:image", imageUrl);
  html = setCanonical(html, canonicalUrl);
  return html.replace(/<div\b([^>]*\bid=["']root["'][^>]*)>\s*<\/div>/i, `<div$1>${renderArticleBody(article)}</div>`);
};

const distDir = path.resolve("dist");
const template = await readFile(path.join(distDir, "index.html"), "utf8");
for (const article of ARTICLES) {
  const outputPath = path.join(distDir, "articles", article.slug, "index.html");
  await mkdir(path.dirname(outputPath), { recursive: true });
  await writeFile(outputPath, renderArticleHtml(template, article), "utf8");
}
