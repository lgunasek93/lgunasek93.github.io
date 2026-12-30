const page = document.getElementById("page");
const tip = document.getElementById("tip");
const num = new Intl.NumberFormat("en-US");
const plural = (n, word) => `${num.format(n)} ${word}${n === 1 ? "" : "s"}`;
const share = (n, total) => { const p = (n / total) * 100; return p < 1 ? "<1%" : `${Math.round(p)}%`; };
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
const safe = (u) => (/^https?:\/\//i.test(u || "") ? u : null);

// Text always goes in as text, never as HTML.
function el(tag, attrs = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null) k === "color" ? node.style.setProperty("--c", v) : node.setAttribute(k, v);
  node.append(...kids.filter((k) => k != null));
  return node;
}
const monthName = (key, style = "short") =>
  new Date(`${key}-15T12:00:00Z`).toLocaleDateString("en-US", { month: style, year: "numeric", timeZone: "UTC" });

document.addEventListener("pointermove", (e) => {
  const text = e.target.closest?.("[data-tip]")?.dataset.tip;
  tip.hidden = !text;
  if (!text) return;
  tip.textContent = text;
  tip.style.left = `${Math.max(8, Math.min(e.clientX + 14, innerWidth - tip.offsetWidth - 8))}px`;
  tip.style.top = `${Math.max(8, e.clientY - tip.offsetHeight - 12)}px`;
});

try {
  const res = await fetch("data.json", { cache: "no-cache" });
  if (!res.ok) throw new Error();
  render(await res.json());
} catch (err) {
  if (err.message) console.error(err);
  page.replaceChildren(el("p", { class: "notice" }, "No project data yet. In your GitHub repo, open Actions, choose “Update portfolio”, and select “Run workflow”."));
}

function render(data) {
  document.title = `${data.name}, projects`;
  const totals = {};
  for (const p of data.projects) for (const [l, n] of Object.entries(p.languages)) totals[l] = (totals[l] || 0) + n;
  const ranked = Object.entries(totals).sort((a, b) => b[1] - a[1]);
  // Seven named colors at most; anything past that becomes "Other".
  const named = ranked.slice(0, 7).map(([l]) => l);
  const groupOf = (l) => (named.includes(l) ? l : "Other");
  const groups = ranked.length > 7 ? [...named, "Other"] : named;
  const color = (g) => `var(--s${named.indexOf(g) + 1})`;
  const grouped = (langs) => {
    const out = {};
    for (const [l, n] of Object.entries(langs)) out[groupOf(l)] = (out[groupOf(l)] || 0) + n;
    return groups.filter((g) => out[g]).map((g) => [g, out[g]]);
  };
  const all = grouped(totals), total = sum(totals);
  const segments = (entries, sub) => entries.map(([g, n]) => {
    const s = el("span", { color: color(g), "data-group": g, "data-tip": `${g}: ${share(n, sub)}, ${plural(n, "line")}` });
    s.style.flex = `${n} 1 0`;
    return s;
  });

  const commits = data.projects.reduce((a, p) => a + p.commits, 0);
  const header = el("header", { class: "wrap" },
    el("h1", {}, data.name),
    data.tagline ? el("p", {}, data.tagline) : null,
    el("p", {}, `${plural(total, "line")} of code across ${plural(data.projects.length, "public project")} on `,
      el("a", { href: safe(data.url) || `https://github.com/${data.username}` }, "GitHub"), "."));

  const legend = el("ul", { class: "legend wrap", "aria-label": "Show projects by language" }, ...all.map(([g, n]) =>
    el("li", {}, el("button", { type: "button", "aria-pressed": "false", "data-pick": g },
      el("span", { class: "key", color: color(g) }), el("b", {}, share(n, total)), g))));
  const languages = total ? el("div", {},
    el("div", { class: "band", role: "img", "aria-label": all.map(([g, n]) => `${g} ${share(n, total)}`).join(", ") }, ...segments(all, total)),
    legend,
    el("div", { class: "wrap" }, el("p", { class: "note" }, "Share of lines added in my own commits. Choose a language to see its projects."))) : null;

  const biggest = Math.max(1, ...data.projects.map((p) => sum(p.languages)));
  const order = [...new Set([...data.categoryOrder, ...data.projects.map((p) => p.category).sort()])];
  const last = "Other projects";
  if (order.includes(last)) order.push(...order.splice(order.indexOf(last), 1));

  const sections = order.map((category) => {
    const list = data.projects.filter((p) => p.category === category).sort((a, b) => String(b.last || "").localeCompare(String(a.last || "")));
    if (!list.length) return null;
    return el("section", { class: "wrap" }, el("h2", {}, category), ...list.map((p) => {
      const lines = sum(p.languages), mix = grouped(p.languages);
      const strip = lines ? el("div", { class: "strip", "aria-hidden": "true" }, ...segments(mix, lines)) : null;
      if (strip) strip.style.width = `${Math.max(3, (lines / biggest) * 100)}%`;
      const facts = [plural(p.commits, "commit"), p.last ? `latest in ${monthName(p.last.slice(0, 7), "long")}` : null, p.stars ? plural(p.stars, "star") : null];
      const row = el("article", { class: "project" },
        el("div", {}, el("h3", {}, el("a", { href: safe(p.url) }, p.title)),
          p.description ? el("p", {}, p.description) : null,
          safe(p.demo) ? el("p", {}, el("a", { href: p.demo }, "Open live version")) : null),
        el("div", {}, strip,
          el("p", {}, lines ? mix.map(([g, n]) => `${g} ${share(n, lines)}`).join(", ") : "No code lines counted"),
          el("p", { class: "meta" }, [lines ? plural(lines, "line") : null, ...facts].filter(Boolean).join(", "))));
      row.dataset.groups = JSON.stringify(mix.map(([g]) => g));
      return row;
    }));
  }).filter(Boolean);

  // Commits for the last 24 months
  const now = new Date(data.updated), keys = [];
  for (let i = 23; i >= 0; i--) keys.push(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)).toISOString().slice(0, 7));
  const counts = keys.map((k) => data.months[k] || 0), peak = Math.max(...counts);
  const activity = peak ? el("section", { class: "wrap" }, el("h2", {}, "Commits by month"),
    el("div", { class: "months", role: "img", "aria-label": `Commits by month, highest ${peak}. The table below has every value.` }, ...keys.map((k, i) => {
      const bar = el("i"); bar.style.height = `${(counts[i] / peak) * 100}%`;
      return el("span", { "data-tip": `${monthName(k)}: ${plural(counts[i], "commit")}` }, bar);
    })),
    el("div", { class: "ends" }, el("span", {}, monthName(keys[0])), el("span", {}, `Busiest month: ${plural(peak, "commit")}`), el("span", {}, monthName(keys.at(-1)))),
    el("details", {}, el("summary", {}, "Show the numbers"), el("div", { class: "scroll" },
      table(["Month", "Commits"], keys.map((k, i) => [monthName(k), num.format(counts[i])])),
      table(["Language", "Lines", "Share"], ranked.map(([l, n]) => [l, num.format(n), share(n, total)]))))) : null;

  const footer = el("footer", { class: "wrap" }, el("p", {},
    `Updated ${new Date(data.updated).toLocaleDateString("en-US", { dateStyle: "long" })}. Counts ${plural(commits, "commit")} on each project's main branch. Installed packages, generated files, data and documentation are left out.`));

  page.replaceChildren(...[header, languages, ...sections, activity, footer].filter(Boolean));

  let picked = null;
  legend.addEventListener("click", (e) => {
    const button = e.target.closest("[data-pick]");
    if (!button) return;
    picked = picked === button.dataset.pick ? null : button.dataset.pick;
    for (const b of legend.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.pick === picked));
    for (const s of page.querySelectorAll("[data-group]")) s.classList.toggle("dim", picked !== null && s.dataset.group !== picked);
    for (const r of page.querySelectorAll(".project")) r.hidden = picked !== null && !JSON.parse(r.dataset.groups).includes(picked);
    for (const s of sections) s.hidden = !s.querySelector(".project:not([hidden])");
  });
}

function table(head, rows) {
  return el("table", {}, el("thead", {}, el("tr", {}, ...head.map((h) => el("th", { scope: "col" }, h)))),
    el("tbody", {}, ...rows.map(([first, ...rest]) => el("tr", {}, el("th", { scope: "row" }, first), ...rest.map((c) => el("td", {}, c))))));
}
