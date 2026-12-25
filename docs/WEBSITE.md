# The website

`site/` is the whole website: plain HTML, CSS and JavaScript, no build step. Look at it with `node scripts/site.js` (http://localhost:4330).

`site/kit/` holds copies of the app's game kit, sounds and icons from `web/` (only `kit/ui.js` is written for the site), so changes in `web/` don't reach the site until copied. The screenshots in `site/img/shots/` are from `npm run demo`, with sample data.

The download buttons have no address at all. When there is something to download, give them one in `site/index.html` and `site/site.js` (`data-download`).

## Put it online (GitHub Pages)

1. On GitHub: the repository → **Settings → Pages → Build and deployment → Source → GitHub Actions**.
2. Push `main`. `.github/workflows/pages.yml` publishes `site/`. Watch it under the **Actions** tab. If it ran before step 1, press **Re-run jobs**.
3. It is at https://dedrox2k.github.io/Open-Benchroom/

## Your own domain, later

1. Buy the domain.
2. **Settings → Pages → Custom domain**: type it and save. No `CNAME` file is needed with this workflow.
3. At the domain seller, add DNS records:
   - for `example.com`: four `A` records, `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
   - for `www`: one `CNAME` record to `dedrox2k.github.io`
4. When GitHub shows the check as passed (it can take a day), tick **Enforce HTTPS**.

The site uses relative addresses, so nothing in it changes for the new domain. For link previews, then set `og:image` in `index.html` to the full address of `img/banner.png`.
