# smileymeaning.com

Static site. The repo root is deployed as-is.

## Building emoji pages

```
ALLOW_WRITE=1 node build-site.js
```

Rebuild only some pages (keeps hand-edited pages untouched):

```
ALLOW_WRITE=1 ONLY=money-bag,pinching-hand node build-site.js
```

On Windows PowerShell: `$env:ALLOW_WRITE=1; $env:ONLY="money-bag"; node build-site.js`

Reads `emojis/<category>/<slug>.json`, fills `templates/emoji-page.html`, writes `emoji/<slug>/index.html`, then runs the SEO pass below automatically.

## SEO pass

```
node scripts/seo-build.js
```

Safe to run any time. It:

- adds `noindex,follow` to the emoji and category pages listed in `data/seo-noindex.json` (remove a slug there to make a page indexable again)
- removes empty "Common mistakes and misuse: None!" sections
- replaces the boilerplate meta description with one from the emoji's JSON (`meta_description` if present, else the first sentence of `meaning`)
- writes the crawlable A–Z link list on `/all-emojis/` and the "Popular emoji meanings" block on the homepage (`data/seo-featured.json`)
- rebuilds `sitemaps/emojis.xml` and `sitemaps/categories.xml` with indexable pages only

The old generators in `sitemap generator/` for emojis and categories are retired; `generate-pages-sitemap.js` is still used for `pages.xml`.
