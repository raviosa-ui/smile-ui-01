#!/usr/bin/env node
/*
 * seo-build.js — post-build SEO pass for smileymeaning.com
 *
 * Run from the repo root after any page generation:
 *     node scripts/seo-build.js
 *
 * Safe to run repeatedly (idempotent). It:
 *   1. Adds/removes <meta name="robots" content="noindex,follow"> on emoji and
 *      category pages according to data/seo-noindex.json
 *   2. Removes empty "Common mistakes and misuse: None!" sections
 *   3. Replaces the boilerplate meta description
 *      ("Meaning of the X emoji, with usage examples and detailed explanation.")
 *      with one built from that emoji's own JSON (meta_description, else meaning)
 *   4. Writes a static, crawlable A–Z link list into /all-emojis/
 *   5. Writes a "Popular emoji meanings" link block into the homepage
 *      (list in data/seo-featured.json)
 *   6. Rebuilds sitemaps/emojis.xml and sitemaps/categories.xml with indexable
 *      pages only (keeps existing <lastmod> for URLs already listed)
 */
const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SITE_URL = "https://smileymeaning.com";
const p = (...a) => path.join(ROOT, ...a);
const read = f => fs.readFileSync(f, "utf8");
const today = new Date().toISOString().slice(0, 10);

const noindex = JSON.parse(read(p("data/seo-noindex.json")));
const NOINDEX_EMOJI = new Set(noindex.emoji || []);
const NOINDEX_CAT = new Set(noindex.category || []);
const featured = JSON.parse(read(p("data/seo-featured.json"))).emoji || [];

const ROBOTS_TAG = '<meta name="robots" content="noindex,follow" />';
const stats = { noindexAdded: 0, noindexRemoved: 0, noneRemoved: 0, metaFixed: 0 };

/* ---------- emoji JSON index (slug -> {data, folder}) ---------- */
const jsonIndex = {};
for (const folder of fs.readdirSync(p("emojis"))) {
  const dir = p("emojis", folder);
  if (!fs.statSync(dir).isDirectory()) continue;
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith(".json"))) {
    try {
      const d = JSON.parse(read(path.join(dir, f)));
      if (d.slug) jsonIndex[d.slug] = { data: d, folder };
    } catch (e) {
      console.warn("⚠️  Skipping unreadable JSON:", path.join(folder, f));
    }
  }
}

/* ---------- helpers ---------- */
function escAttr(s) {
  return String(s).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function escHtml(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function titleCase(slug) {
  return slug.replace(/-/g, " ").replace(/\b\w/g, c => c.toUpperCase());
}
function setRobots(html, wantNoindex) {
  const re = /\s*<meta\s+name="robots"[^>]*>\s*/i;
  const has = re.test(html);
  if (wantNoindex && !has) {
    stats.noindexAdded++;
    return html.replace(/(<meta\s+charset[^>]*>)/i, `$1\n  ${ROBOTS_TAG}`);
  }
  if (!wantNoindex && has) {
    stats.noindexRemoved++;
    return html.replace(re, "\n  ");
  }
  return html;
}
function stripNoneSections(html) {
  const re = /\s*<section class="emoji-section warning">\s*<h2>Common mistakes and misuse<\/h2>\s*(?:<p>\s*None![^<]*<\/p>|<p>\s*<\/p>)?\s*<\/section>/g;
  return html.replace(re, () => { stats.noneRemoved++; return ""; });
}
function deriveMeta(e) {
  if (e.meta_description) return e.meta_description.trim();
  const meaning = String(e.meaning || "").replace(/<[^>]+>/g, "").trim();
  if (!meaning) return null;
  let first = meaning.split(/(?<=[.!?])\s+/)[0];
  let out = `${e.emoji} ${first}`;
  if (out.length > 155) out = out.slice(0, 152).replace(/\s+\S*$/, "") + "…";
  return out;
}
function fixMeta(html, slug) {
  const m = html.match(/<meta name="description" content="([^"]*)"/);
  if (!m || !/^Meaning of the /.test(m[1])) return html;
  const j = jsonIndex[slug];
  if (!j) return html;
  const fresh = deriveMeta(j.data);
  if (!fresh) return html;
  stats.metaFixed++;
  // Replace every occurrence (meta, og, twitter, JSON-LD) of the old string.
  return html.split(m[1]).join(escAttr(fresh));
}
function replaceBlock(html, name, inner) {
  const start = `<!-- SEO-${name}:START -->`, end = `<!-- SEO-${name}:END -->`;
  const block = `${start}\n${inner}\n${end}`;
  if (html.includes(start)) {
    return html.replace(new RegExp(`${start}[\\s\\S]*?${end}`), () => block);
  }
  return null; // caller decides where to insert first time
}

/* ---------- 1–3: emoji pages ---------- */
const emojiSlugs = fs.readdirSync(p("emoji"))
  .filter(s => fs.existsSync(p("emoji", s, "index.html")))
  .sort();

for (const slug of emojiSlugs) {
  const file = p("emoji", slug, "index.html");
  const before = read(file);
  let html = setRobots(before, NOINDEX_EMOJI.has(slug));
  html = stripNoneSections(html);
  html = fixMeta(html, slug);
  if (html !== before) fs.writeFileSync(file, html);
}

/* ---------- category pages ---------- */
const catSlugs = fs.readdirSync(p("category"))
  .filter(s => fs.existsSync(p("category", s, "index.html")))
  .sort();
for (const slug of catSlugs) {
  const file = p("category", slug, "index.html");
  const before = read(file);
  const html = setRobots(before, NOINDEX_CAT.has(slug));
  if (html !== before) fs.writeFileSync(file, html);
}

/* ---------- name/emoji lookup for link lists ---------- */
function info(slug) {
  const j = jsonIndex[slug];
  if (j) return { emoji: j.data.emoji, name: j.data.name, folder: j.folder };
  // Fall back to the built page's <h1> / hero
  const html = read(p("emoji", slug, "index.html"));
  const big = (html.match(/<div class="emoji-big">([^<]+)<\/div>/) || [])[1] || "";
  return { emoji: big.trim(), name: titleCase(slug), folder: "more" };
}
const indexable = emojiSlugs.filter(s => !NOINDEX_EMOJI.has(s));

/* ---------- 4: /all-emojis/ static link list ---------- */
{
  const groups = {};
  for (const s of indexable) {
    const i = info(s);
    (groups[i.folder] = groups[i.folder] || []).push({ slug: s, ...i });
  }
  const order = Object.keys(groups).sort((a, b) => (a === "more") - (b === "more") || a.localeCompare(b));
  const inner = [
    '<section class="emoji-meaning-index">',
    "  <h2>Emoji meanings A–Z</h2>",
    "  <p>Tap an emoji to read what it means and how people use it.</p>",
    ...order.map(g => [
      `  <h3>${escHtml(g === "more" ? "More emojis" : titleCase(g))}</h3>`,
      '  <ul class="emoji-link-list">',
      ...groups[g]
        .sort((a, b) => a.name.localeCompare(b.name))
        .map(x => `    <li><a href="/emoji/${x.slug}/">${escHtml(x.emoji)} ${escHtml(x.name)}</a></li>`),
      "  </ul>",
    ].join("\n")),
    "</section>",
  ].join("\n");

  const file = p("all-emojis", "index.html");
  let html = read(file);
  const replaced = replaceBlock(html, "LINKS", inner);
  html = replaced !== null
    ? replaced
    : html.replace(/(\s*<\/main>)/, (m) => `\n<!-- SEO-LINKS:START -->\n${inner}\n<!-- SEO-LINKS:END -->${m}`);
  if (!html.includes(".emoji-link-list{")) {
    html = html.replace("</head>",
      "<style>.emoji-meaning-index{margin:40px 0}.emoji-link-list{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:6px 16px}.emoji-link-list a{text-decoration:none}.emoji-link-list a:hover{text-decoration:underline}</style>\n</head>");
  }
  fs.writeFileSync(file, html);
}

/* ---------- 5: homepage popular block ---------- */
{
  const list = featured.filter(s => indexable.includes(s));
  const inner = [
    '<section class="container popular-meanings">',
    "  <h2>Popular emoji meanings</h2>",
    '  <ul class="emoji-link-list">',
    ...list.map(s => { const i = info(s); return `    <li><a href="/emoji/${s}/">${escHtml(i.emoji)} ${escHtml(i.name)}</a></li>`; }),
    "  </ul>",
    '  <p><a href="/all-emojis/">See all emoji meanings →</a></p>',
    "</section>",
  ].join("\n");
  const file = p("index.html");
  let html = read(file);
  const replaced = replaceBlock(html, "POPULAR", inner);
  html = replaced !== null
    ? replaced
    : html.replace(/(\s*<section class="container games-section">)/, (m) => `\n<!-- SEO-POPULAR:START -->\n${inner}\n<!-- SEO-POPULAR:END -->${m}`);
  if (!html.includes(".emoji-link-list{")) {
    html = html.replace("</head>",
      "<style>.popular-meanings{margin:40px auto}.emoji-link-list{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:6px 16px}.emoji-link-list a{text-decoration:none}.emoji-link-list a:hover{text-decoration:underline}</style>\n</head>");
  }
  fs.writeFileSync(file, html);
}

/* ---------- 6: sitemaps ---------- */
function oldLastmods(file) {
  const map = {};
  if (!fs.existsSync(file)) return map;
  const xml = read(file);
  const re = /<loc>([^<]+)<\/loc>\s*(?:<lastmod>([^<]+)<\/lastmod>)?/g;
  let m;
  while ((m = re.exec(xml))) map[m[1]] = m[2];
  return map;
}
function writeSitemap(file, urls) {
  const prev = oldLastmods(file);
  const body = urls.map(u =>
    `  <url>\n    <loc>${u}</loc>\n    <lastmod>${prev[u] || today}</lastmod>\n  </url>`).join("\n");
  fs.writeFileSync(file,
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`);
}
writeSitemap(p("sitemaps", "emojis.xml"), indexable.map(s => `${SITE_URL}/emoji/${s}/`));
writeSitemap(p("sitemaps", "categories.xml"),
  catSlugs.filter(s => !NOINDEX_CAT.has(s)).map(s => `${SITE_URL}/category/${s}/`));

console.log(`✅ SEO pass done
   emoji pages: ${emojiSlugs.length} (indexable ${indexable.length}, noindex ${emojiSlugs.length - indexable.length})
   categories:  ${catSlugs.length} (noindex ${catSlugs.filter(s => NOINDEX_CAT.has(s)).length})
   noindex tags added ${stats.noindexAdded}, removed ${stats.noindexRemoved}
   "None!" sections removed ${stats.noneRemoved}
   boilerplate meta descriptions replaced ${stats.metaFixed}`);
