// Turns the Markdown files in posts/ into blog pages. Files starting with _ and README are skipped.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { marked } from "./vendor/marked.mjs";

const root = new URL("../", import.meta.url);
const out = new URL("site/blog/", root);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const longDate = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });

function readPost(file) {
  const text = readFileSync(new URL(`posts/${file}`, root), "utf8").replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const top = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text);
  const info = {};
  for (const line of top ? top[1].split("\n") : []) {
    const m = /^(\w+)\s*:\s*(.*)$/.exec(line.trim());
    if (m) info[m[1].toLowerCase()] = m[2].trim().replace(/^(["'])(.*)\1$/, "$2");
  }
  let body = top ? text.slice(top[0].length) : text;
  const heading = /^\s*# +(.+)\n?/.exec(body);
  if (heading && (!info.title || info.title === heading[1].trim())) { info.title = heading[1].trim(); body = body.slice(heading[0].length); }
  const name = file.replace(/\.md$/i, "");
  const date = info.date || /^\d{4}-\d{2}-\d{2}/.exec(name)?.[0];
  if (!info.title) throw new Error(`posts/${file} needs a title. Add a line like "title: What I learned" at the top.`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || "") || Number.isNaN(Date.parse(date)))
    throw new Error(`posts/${file} needs a date written like 2026-12-29.`);
  const slug = name.replace(/^\d{4}-\d{2}-\d{2}-?/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || date;
  return {
    file, slug, date, title: info.title, summary: info.summary || "", draft: info.draft === "true",
    topics: (info.topics || "").replace(/^\[|\]$/g, "").split(",").map((t) => t.trim()).filter(Boolean),
    html: marked.parse(body),
  };
}

const layout = ({ title, description, name, heading, body }) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta name="theme-color" content="#17163a">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="preload" href="/font.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/style.css">
</head>
<body>
<header class="short"><div class="wrap">
<nav class="tabs" aria-label="Main"><a href="/">Projects</a><a href="/blog/" class="here"${heading.post ? "" : ' aria-current="page"'}>Blog</a></nav>
${heading.html}
</div></header>
<main class="wrap">
${body}
</main>
<footer class="wrap"><p>Written by <a href="/">${esc(name)}</a></p></footer>
</body>
</html>
`;
const meta = (p) => `<time datetime="${p.date}">${longDate(p.date)}</time>${p.topics.length ? `, ${esc(p.topics.join(", "))}` : ""}`;

export function buildBlog(name) {
  rmSync(out, { recursive: true, force: true });
  const folder = new URL("posts/", root);
  const posts = (existsSync(folder) ? readdirSync(folder) : [])
    .filter((f) => /\.md$/i.test(f) && !/^(_|readme\.md$)/i.test(f)).map(readPost).filter((p) => !p.draft)
    .sort((a, b) => b.date.localeCompare(a.date) || b.file.localeCompare(a.file));
  if (!posts.length) return 0;

  const seen = new Map();
  for (const p of posts) {
    if (seen.has(p.slug)) throw new Error(`posts/${p.file} and posts/${seen.get(p.slug)} would get the same address. Rename one.`);
    seen.set(p.slug, p.file);
    mkdirSync(new URL(`${p.slug}/`, out), { recursive: true });
    writeFileSync(new URL(`${p.slug}/index.html`, out), layout({
      title: p.title, description: p.summary || `A post by ${name}`, name,
      heading: { post: true, html: `<h1>${esc(p.title)}</h1>\n<p class="note">${meta(p)}</p>` },
      body: `<article class="prose">\n${p.html}</article>\n<p class="back"><a href="/blog/">All posts</a></p>`,
    }));
  }
  writeFileSync(new URL("index.html", out), layout({
    title: `Blog, ${name}`, description: `Things ${name} is learning about.`, name,
    heading: { html: `<h1>Blog</h1>\n<p class="tagline">Notes on things I'm learning.</p>` },
    body: `<ul class="posts">\n${posts.map((p) => `<li><p class="meta">${meta(p)}</p><div><h2><a href="/blog/${p.slug}/">${esc(p.title)}</a></h2>${p.summary ? `<p>${esc(p.summary)}</p>` : ""}</div></li>`).join("\n")}\n</ul>`,
  }));
  return posts.length;
}
