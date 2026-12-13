# Design assets

Everything in `web/` is served as-is (locally and on Cloudflare Pages), so drop files here and refer to them by a path relative to `web/`.

- `fonts/`  font files (`.woff2` preferred). Register each one in `web/assets/fonts.css` with `@font-face`, then use the family name in `--sans`, `--mono` or `--display` (see `:root` in `web/style.css`).
- `images/` logos, illustrations, backgrounds (SVG preferred). Use as `src="assets/images/name.svg"` or `url(assets/images/name.svg)`.

Only add fonts and images you have the licence to ship: the repo is open source.
