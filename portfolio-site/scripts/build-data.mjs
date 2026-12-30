// Collects your public GitHub projects and counts the lines you added, by language.
// Runs inside GitHub Actions. No packages to install.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildBlog } from "./build-blog.mjs";

const root = new URL("../", import.meta.url);
const config = JSON.parse(readFileSync(new URL("config.json", root), "utf8"));
const API = process.env.GITHUB_API_URL || "https://api.github.com";
const user = config.username;
const lower = (s) => String(s || "").toLowerCase();

const EXTENSIONS = {
  swift: "Swift", m: "Objective-C", mm: "Objective-C", kt: "Kotlin", kts: "Kotlin", java: "Java", dart: "Dart",
  js: "JavaScript", jsx: "JavaScript", mjs: "JavaScript", cjs: "JavaScript", ts: "TypeScript", tsx: "TypeScript",
  mts: "TypeScript", cts: "TypeScript", html: "HTML", htm: "HTML", css: "CSS", scss: "CSS", sass: "CSS", less: "CSS",
  vue: "Vue", svelte: "Svelte", astro: "Astro", py: "Python", ipynb: "Jupyter Notebook", r: "R", jl: "Julia",
  sql: "SQL", sh: "Shell", bash: "Shell", zsh: "Shell", ps1: "PowerShell", rb: "Ruby", php: "PHP", go: "Go",
  rs: "Rust", c: "C", h: "C", cpp: "C++", cc: "C++", cxx: "C++", hpp: "C++", cs: "C#", scala: "Scala",
  lua: "Lua", ex: "Elixir", exs: "Elixir", hs: "Haskell", gd: "GDScript", sol: "Solidity",
};
const SKIP = [
  /(^|\/)(node_modules|vendor|third_party|bower_components|Pods|Carthage|DerivedData|dist|build|out|coverage|__pycache__|venv|\.venv|site-packages|\.next|\.build)\//,
  /\.min\.(js|css)$/, /\.(bundle|generated|g)\.\w+$/, /_pb2\.py$/, /\.d\.ts$/,
  ...(config.ignorePaths || []).map((p) => new RegExp(p)),
];

function languageOf(path) {
  if (SKIP.some((re) => re.test(path))) return null;
  const file = path.split("/").pop();
  return file.includes(".") ? EXTENSIONS[file.split(".").pop().toLowerCase()] || null : null;
}

async function api(path) {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "portfolio-builder" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(API + path, { headers });
  if (res.status === 409) return []; // GitHub's answer for an empty repository
  if (!res.ok) throw new Error(`GitHub answered ${res.status} for ${path}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}
async function allPages(path) {
  const items = [];
  for (let page = 1; ; page++) {
    const batch = await api(`${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`);
    items.push(...batch);
    if (batch.length < 100) return items;
  }
}

const git = (dir, args) =>
  execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", maxBuffer: 1 << 30, stdio: ["ignore", "pipe", "pipe"] });

// Reads `git log -z --numstat`: a header per commit, then one entry per changed file.
function readLog(dir) {
  const raw = git(dir, ["log", "--no-merges", "-M", "-z", "--numstat", "--format=%x01%H%x1f%ae%x1f%an%x1f%aI"]);
  const commits = [];
  const parts = raw.split("\0");
  for (let i = 0; i < parts.length; i++) {
    let part = parts[i].replace(/^\n/, "");
    if (part.startsWith("\x01")) {
      const [header, ...rest] = part.slice(1).split("\n");
      const [sha, email, name, date] = header.split("\x1f");
      commits.push({ sha, email, name, date, files: [] });
      part = rest.join("\n").replace(/^\n+/, "");
    }
    const m = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(part);
    if (!m) continue;
    let path = m[3];
    if (path === "") { path = parts[i + 2]; i += 2; } // renamed file: old name, then new name
    commits.at(-1).files.push({ added: m[1] === "-" ? 0 : Number(m[1]), path });
  }
  return commits;
}

// Notebooks store results and images as text, so count only new lines in code cells.
function notebookLines(dir, ref, path) {
  try {
    const nb = JSON.parse(git(dir, ["show", `${ref}:${path}`]));
    return (nb.cells || []).filter((c) => c.cell_type === "code")
      .flatMap((c) => [].concat(c.source).join("").split("\n")).filter((l) => l.trim());
  } catch { return []; }
}
function notebookAdded(dir, sha, path) {
  const before = new Map();
  for (const l of notebookLines(dir, `${sha}^`, path)) before.set(l, (before.get(l) || 0) + 1);
  let added = 0;
  for (const l of notebookLines(dir, sha, path)) {
    if (before.get(l) > 0) before.set(l, before.get(l) - 1); else added++;
  }
  return added;
}

function categoryOf(repo, languages) {
  const chosen = config.projects?.[repo.name]?.category;
  if (chosen) return chosen;
  const topics = (repo.topics || []).map(lower);
  for (const [label, words] of Object.entries(config.categories || {}))
    if (words.some((w) => topics.includes(lower(w)))) return label;
  const main = Object.entries(languages).sort((a, b) => b[1] - a[1])[0]?.[0];
  return config.categoryByLanguage?.[main] || "Other projects";
}

const profile = await api(`/users/${encodeURIComponent(user)}`);
const siteRepo = lower(process.env.GITHUB_REPOSITORY);
const hidden = new Set((config.hideRepos || []).map(lower));
const repos = (await allPages(`/users/${encodeURIComponent(user)}/repos?type=owner`)).filter((r) =>
  !r.private && (config.includeForks || !r.fork) && !hidden.has(lower(r.name)) &&
  lower(r.full_name) !== siteRepo && lower(r.name) !== lower(user));

const extra = new Set((config.extraCommitEmails || []).map(lower));
const months = {}, others = new Map(), projects = [];

for (const repo of repos) {
  // GitHub knows which commits belong to your account, whichever linked email you used.
  const mine = new Set((await allPages(`/repos/${repo.full_name}/commits?author=${encodeURIComponent(user)}`)).map((c) => c.sha));
  const dir = mkdtempSync(join(tmpdir(), "repo-"));
  const languages = {};
  let commits = 0, last = null;
  try {
    execFileSync("git", ["clone", "--quiet", "--bare", "--single-branch", repo.clone_url, dir], { stdio: ["ignore", "ignore", "inherit"] });
    let empty = false;
    try { git(dir, ["rev-parse", "--verify", "HEAD"]); } catch { empty = true; }
    for (const c of empty ? [] : readLog(dir)) {
      if (!mine.has(c.sha) && !extra.has(lower(c.email))) {
        const who = `${c.name} <${c.email}>`;
        others.set(who, (others.get(who) || 0) + 1);
        continue;
      }
      commits++;
      if (!last || new Date(c.date) > new Date(last)) last = c.date;
      months[c.date.slice(0, 7)] = (months[c.date.slice(0, 7)] || 0) + 1;
      for (const f of c.files) {
        const lang = languageOf(f.path);
        if (!lang) continue;
        const added = lang === "Jupyter Notebook" ? notebookAdded(dir, c.sha, f.path) : f.added;
        if (added) languages[lang] = (languages[lang] || 0) + added;
      }
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }

  const custom = config.projects?.[repo.name] || {};
  projects.push({
    title: custom.title || repo.name, url: repo.html_url, demo: custom.demo || repo.homepage || "",
    description: custom.description || repo.description || "", stars: repo.stargazers_count || 0,
    credit: custom.credit || "", images: custom.images || [], layout: custom.layout || "",
    category: categoryOf(repo, languages), commits, last, languages,
  });
  console.log(`${repo.name}: ${commits} of your commits, ${Object.values(languages).reduce((a, b) => a + b, 0)} lines`);
}

// Projects whose code stays private. Everything shown comes from config.json; GitHub is never asked about them.
for (const p of config.privateProjects || []) {
  if (!p.title) throw new Error("Every entry in privateProjects in config.json needs a title.");
  projects.push({
    title: p.title, private: true, url: "", demo: p.demo || "", description: p.description || "", stars: 0,
    credit: p.credit || "", images: p.images || [], layout: p.layout || "", category: p.category || "Other projects",
    commits: 0, last: p.last || null, languages: p.languages || {},
  });
  console.log(`${p.title}: private, shown from config.json`);
}

const data = {
  username: user, name: config.name || profile.name || user, tagline: config.tagline || profile.bio || "",
  url: profile.html_url, updated: new Date().toISOString(),
  categoryOrder: Object.keys(config.categories || {}), months, projects,
};
data.posts = buildBlog(data.name);
writeFileSync(new URL("site/data.json", root), JSON.stringify(data));
console.log(`\nSaved ${projects.length} projects and ${data.posts} blog posts.`);
if (others.size) {
  console.log("\nCommits not counted as yours. If one of these is you (or an AI tool committing for you), add its email to extraCommitEmails in config.json:");
  for (const [who, n] of [...others].sort((a, b) => b[1] - a[1]).slice(0, 20)) console.log(`  ${n} commits: ${who}`);
}
