# Sitemap.pub

One Cloudflare Worker serves hosted floor-plan pages, an embeddable web component, and a portfolio admin. Catalogs are manually published snapshots. There is no rental feed, price field, or booking integration.

## Run locally

Use Node 22.19+ and npm. Run `npm ci`, then `npm run dev`.

| View | Local path on `http://127.0.0.1:8787` |
| --- | --- |
| Hosted page with property header | `/birken-lofts/` |
| Plugin only | `/birken-lofts/?embed` |
| Unit manager | `/admin/birken-lofts/` |
| Property switcher | `/admin/` |

Local development uses a simulated R2 bucket in `.wrangler/state` and loopback-only administrator mode. It never publishes to production. Do not expose the dev server through a tunnel or deploy `LOCAL_ADMIN`. `npm run build` checks the Worker and assets without deploying.

## Embed on birkenlofts.com

After the service is deployed, paste this into the existing floor plans page. Load the script once per page. On a framework site, load it as a browser module and render the custom element in the page template.

```html
<script type="module" src="https://sitemap.pub/floor-plans/index.js"></script>
<property-floor-plans property="birken-lofts"></property-floor-plans>
```

The hosted URL is `https://sitemap.pub/birken-lofts/`. The plugin omits the hosted page's header and banner so the property's navigation stays in place. It renders in a shadow root, not an iframe. The page owns scrolling; the map uses buttons for zoom and pan. Desktop shows an adjacent list, while phones stack both sections. Give the container automatic height and avoid `overflow: hidden`, root scroll locks, or fixed-height wrappers. For a sticky site header, set `--plans-offset: 88px` on the element to match the header height. If the site uses CSP, allow `https://sitemap.pub` for scripts, styles, fonts, images and connections.

[Desktop embed](docs/desktop.png) · [Mobile embed](docs/mobile.png) · [Hosted page](docs/hosted.png)

### Saved units and contact forms

Hearts toggle the property’s saved unit numbers in this browser (`floor-plans:<slug>:saved`, a JSON array of strings). Saving does not send an inquiry. Birken opts in with `preset.contactUnits`: **Contact us** and the saved list’s inquiry link carry a comma-separated `units` query parameter before `#contact`. A unit detail link also includes the current unit without saving it. The receiving site should preserve this parameter during navigation, check the numbers against the public catalog, and offer an editable draft only. A regular contact link on the embedded site can use that site’s local favorites instead. Browser storage is not shared between the property website and sitemap.pub.

## Manage properties

1. At `/admin/`, portfolio administrators can use **New property**. Choose a permanent lowercase slug, address, website, contact URL, floor count, and an accent with good white-text contrast. Creation immediately reserves `/<slug>/` and creates an empty catalog. The service root currently redirects to Birken Lofts.
2. **Upload floor map** takes a whole-floor image for a selected floor. Use a north-up, clean PNG, JPEG or WebP without unit labels. Floors without a map display a list. New properties use clickable pins; Birken Lofts uses its own traced footprints and fixed floor geometry instead.
3. **Add unit** or **Edit** lets you select an existing drawing or upload a cropped drawing, then set unit number, beds, baths, square footage, entry floor, duplex status and visibility. Choose a traced map position at Birken, or click to place a pin on an uploaded map. A unit with no position still appears in the list. Uploaded plan images are fit, not stretched, to 1800×1800 with 320×320 previews. Uploads require a browser with WebP export.
4. **Save to draft** updates this tab only. **Publish changes** saves settings, maps, plans and units together. **Discard** reloads the last snapshot in the tab. Export before leaving the page. **Import JSON** replaces only unit rows and requires the corresponding plans to exist on that property. An exported draft references media; it is not a backup of the image files. Concurrent edits are checked by catalog version before publishing.
5. **Link & embed** provides the per-property URL, copyable code, and plugin preview. In local development, preview links use the local server, but the copyable snippet targets production. Every property uses the same script; only `property` changes.

## Configure Cloudflare

The intended Git remote is `monroeresidential/sitemap.pub`. The repository contains public marketing materials, not the source PDFs, private editor assignments, or credentials. Check publication rights before pushing. The configured Worker name, R2 bucket and custom domain are `sitemap-pub`, `sitemap-pub` and `sitemap.pub` respectively.

1. Use the Cloudflare account managing `sitemap.pub`. Check that the custom domain is available, enable R2, then create the private bucket once with `npx wrangler r2 bucket create sitemap-pub`. Do not enable a public bucket endpoint.
2. Configure one Cloudflare Access self-hosted app for `sitemap.pub/admin` and every descendant, including `/admin/properties/*`. Require authentication and allow only staff. Do not protect `/floor-plans/*`, `/api/properties/*` or visitor URLs. Use the same Access audience for the entire admin path.
3. Configure the following Worker variables in Cloudflare, not in this public repo. The Worker denies admin requests without a valid Access JWT and scopes management by the verified email. A verified user without an assignment cannot manage any property. `keep_vars` preserves dashboard variables during Wrangler deploys.

| Variable | Type | Example (replace before use) |
| --- | --- | --- |
| `ACCESS_TEAM_DOMAIN` | Text | `your-team.cloudflareaccess.com` (no scheme) |
| `ACCESS_AUD` | Text | Application audience tag from Access |
| `PLATFORM_ADMINS` | JSON | `["portfolio@example.org"]` |
| `PROPERTY_EDITORS` | JSON | `{"birken-lofts":["leasing@example.org"],"other-property":["team@example.org"]}` |

4. When ready to publish, deploy with `npx wrangler deploy` or connect the GitHub repo to Workers Builds, using `npm ci` and `npx wrangler deploy`. If creating the Worker first, admin stays closed until the variables are configured. Verify the hosted page, the public embed on the property site, and each editor's allowed property list before sharing links.

R2 stores `catalogs/<slug>.json` and `media/<slug>/…`. The service never uses an embed ID as admin authorization. Public catalogs omit hidden unit rows and unused uploaded plans. Uploaded media is kept when a draft is abandoned; review unused objects before deleting them. Anything already made public, including cached images and the bundled Birken files, must be treated as public marketing material. Favorites live in browser storage per property and host site, not in staff accounts.

## Birken Lofts drawings

Five IFC levels (basement and floors 1–4) correspond to 57 editable units and 27 clean marketing drawings. The basement links the four duplexes to their first-floor entries rather than duplicating units. Review the PDF-derived unit facts before launch. The survey informs the approximate 20-foot west alley, adjacent buildings, front sidewalk and rear parking. Trees on the Ontario Street side are illustrative, not surveyed. This is not a construction drawing.

`properties/birken-lofts/index.js` contains the map shapes and starting property settings. The seed in `properties/birken-lofts/units.json` is used only until the first R2 publication. To regenerate the Birken artwork with Python and `uv`, provide the original two PDFs outside the repo. The first command overwrites the bundled images and unit seed, not the R2 catalog. The extraction script is specific to these drawings and CAD layer names.

```sh
uv run --with pymupdf --with pillow python tools/extract.py \
  /path/to/marketing.pdf /path/to/ifc.pdf \
  public/floor-plans/properties/birken-lofts properties/birken-lofts/units.json
uv run --with pillow --with numpy python tools/surrounds.py
```

The hosted banner is cropped from Birken Lofts' exterior marketing photograph. DM Sans and Source Serif 4 are served locally with their licenses in `public/floor-plans/fonts/`.
