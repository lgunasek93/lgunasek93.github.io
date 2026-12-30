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
  document.title = data.name;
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

  // Header: one mark per fixed number of lines, so the picture is the data.
  const perMark = [1, 2, 5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000].find((s) => total / s <= 650) || 10000;
  let i = 0;
  const marks = all.flatMap(([g, n]) => Array.from({ length: Math.max(1, Math.round(n / perMark)) }, () => {
    const m = el("i", { color: color(g), "data-group": g, "data-tip": `${g}: ${share(n, total)}, ${plural(n, "line")}` });
    m.style.setProperty("--i", i);
    m.style.setProperty("--gap", `${(4 + ((Math.sin(i * 12.9898 + 1) * 43758.5453) % 1 + 1) % 1 * 7).toFixed(1)}px`); // uneven spacing is only for looks
    i++;
    return m;
  }));
  const legend = el("ul", { class: "legend", "aria-label": "Show projects by language" }, ...all.map(([g, n]) =>
    el("li", {}, el("button", { type: "button", "aria-pressed": "false", "data-pick": g },
      el("span", { class: "key", color: color(g) }), el("b", {}, share(n, total)), g))));
  const header = el("header", {}, el("div", { class: "wrap" },
    data.posts ? el("nav", { class: "tabs", "aria-label": "Main" },
      el("a", { href: "/", class: "here", "aria-current": "page" }, "Projects"), el("a", { href: "/blog/" }, "Blog")) : null,
    el("h1", {}, data.name),
    data.tagline ? el("p", { class: "tagline" }, data.tagline) : null,
    el("a", { class: "profile", href: safe(data.url) || `https://github.com/${data.username}` }, "GitHub profile"),
    total ? el("div", { class: "raster", role: "img", "aria-label": all.map(([g, n]) => `${g} ${share(n, total)}`).join(", ") }, ...marks) : null,
    total ? legend : null,
    total ? el("p", { class: "note" }, `${plural(total, "line")} of code across my projects, including team${data.projects.some((p) => p.private && sum(p.languages)) ? " and private" : ""} ones. Each mark is ${perMark === 1 ? "one line" : `about ${num.format(perMark)} lines`}. Choose a language to see where I used it.`) : null));

  const order = [...new Set([...data.categoryOrder, ...data.projects.map((p) => p.category).sort()])];
  const last = "Other projects";
  if (order.includes(last)) order.push(...order.splice(order.indexOf(last), 1));

  const sections = order.map((category) => {
    const list = data.projects.filter((p) => p.category === category)
      .sort((a, b) => (b.images?.length > 0) - (a.images?.length > 0) || String(b.last || "").localeCompare(String(a.last || "")));
    if (!list.length) return null;
    return el("section", { class: "wrap" }, el("h2", {}, category), ...list.map(projectRow));
  }).filter(Boolean);

  function projectRow(p) {
    const lines = sum(p.languages), mix = grouped(p.languages);
    const facts = [lines ? plural(lines, "line") : null, p.private ? null : plural(p.commits, "commit"), p.last ? `latest in ${monthName(p.last.slice(0, 7), "long")}` : null, p.stars ? plural(p.stars, "star") : null];
    const text = [
      el("h3", {}, p.title),
      p.description ? el("p", {}, p.description) : null,
      p.credit ? el("p", { class: "credit" }, p.credit) : null,
      el("div", { class: "links" },
        safe(p.demo) ? el("a", { href: p.demo }, "Open live version") : null,
        safe(p.url) ? el("a", { href: p.url }, "View the code") : null,
        p.private ? el("span", { class: "private" }, "Code is private") : null)];
    const code = p.private && !lines ? null : el("div", { class: "mix" },
      lines ? el("div", { class: "strip", "aria-hidden": "true" }, ...segments(mix, lines)) : null,
      el("p", {}, lines ? mix.map(([g, n]) => `${g} ${share(n, lines)}`).join(", ") : "No code lines counted"),
      el("p", { class: "meta" }, facts.filter(Boolean).join(", ")));
    const row = p.images?.length
      ? el("article", { class: "project featured" }, p.layout === "phone" ? phones(p.images) : gallery(p.images), el("div", {}, ...text, code))
      : el("article", { class: "project" }, el("div", {}, ...text), code);
    row.dataset.groups = JSON.stringify(mix.map(([g]) => g));
    return row;
  }

  // Phone screenshots stay whole and sit side by side; extra ones scroll.
  function phones(images) {
    return el("div", { class: "phones", tabindex: "0", role: "group", "aria-label": "App screenshots" },
      ...images.map((im) => el("img", { src: im.src, alt: im.alt || "", loading: "lazy" })));
  }

  function gallery(images) {
    const main = el("img", { class: "shot", src: images[0].src, alt: images[0].alt || "", width: 1600, height: 1000 });
    const thumbs = images.length > 1 ? el("div", { class: "thumbs" }, ...images.map((im, n) => {
      const b = el("button", { type: "button", "aria-pressed": String(n === 0), "aria-label": `Show picture: ${im.alt || n + 1}` },
        el("img", { src: im.small || im.src, alt: "", loading: "lazy", width: 400, height: 250 }));
      b.addEventListener("click", () => {
        main.src = im.src; main.alt = im.alt || "";
        for (const o of thumbs.children) o.setAttribute("aria-pressed", String(o === b));
      });
      return b;
    })) : null;
    return el("figure", {}, main, thumbs);
  }

  // Commits for the last 24 months
  const now = new Date(data.updated), keys = [];
  for (let i = 23; i >= 0; i--) keys.push(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1)).toISOString().slice(0, 7));
  const counts = keys.map((k) => data.months[k] || 0), peak = Math.max(...counts);
  // With only a month or two of history the chart says nothing, so it waits for three.
  const activity = counts.filter(Boolean).length >= 3 ? el("section", { class: "wrap" }, el("h2", {}, "Commits by month"),
    el("div", { class: "months", role: "img", "aria-label": `Commits by month, highest ${peak}. The table at the end of the page has every value.` }, ...keys.map((k, i) => {
      const bar = el("i"); bar.style.height = `${(counts[i] / peak) * 100}%`;
      return el("span", { "data-tip": `${monthName(k)}: ${plural(counts[i], "commit")}` }, bar);
    })),
    el("div", { class: "ends" }, el("span", {}, monthName(keys[0])), el("span", {}, `Busiest month: ${plural(peak, "commit")}`), el("span", {}, monthName(keys.at(-1))))) : null;

  const commits = data.projects.reduce((a, p) => a + p.commits, 0);
  const footer = el("footer", { class: "wrap" },
    el("details", {}, el("summary", {}, "How the code is counted"),
      el("p", {}, `Lines I added in ${plural(commits, "commit")} on the main branch of each public project. On team projects this can include teammates' work that I committed. Installed packages, generated files, data and documentation are left out.${data.projects.some((p) => p.private && sum(p.languages)) ? " Totals for private projects are entered by hand and don't update daily." : ""}`),
      el("div", { class: "scroll" },
        table(["Language", "Lines", "Share"], ranked.map(([l, n]) => [l, num.format(n), share(n, total)])),
        activity ? table(["Month", "Commits"], keys.map((k, i) => [monthName(k), num.format(counts[i])])) : null)),
    el("p", {}, `Updated ${new Date(data.updated).toLocaleDateString("en-US", { dateStyle: "long" })}`));

  page.replaceChildren(header, el("main", {}, ...sections, activity ?? ""), footer);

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
