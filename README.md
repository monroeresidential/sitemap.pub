# Sitemap.pub

One Cloudflare Worker serves hosted floor-plan pages, an embeddable web component, and a portfolio admin. Each property has its own catalog and artwork. Birken Lofts stays static. Teton Flats supplements its published plans with live leasing listings; rents are not stored in the catalog.

## Run locally

Use Node 22.19+ and npm. To run both properties from a fresh checkout:

```sh
npm ci
npm run seed:local
npm run dev
```

Birken Lofts is bundled with the Worker. `npm run seed:local` restores the checked-in Teton Flats snapshot to Wrangler's **local** R2 bucket. It skips an existing catalog, including a private draft. Run it before starting the dev server. It does not change production.

| View | Local path on `http://127.0.0.1:8787` |
| --- | --- |
| Birken Lofts | `/birken-lofts/` |
| Teton Flats | `/teton-flats/` |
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

1. At `/admin/`, portfolio administrators can use **New property** to reserve a permanent lowercase slug and create a private draft. Until **Publish property**, the visitor URL, public catalog and public media routes return 404. Open `/admin/<slug>/` to resume setup.
2. **Floor maps** accepts PDF, PNG, JPEG and WebP. Crop each page, assign a floor and trace unit outlines, or place pins when editing units. Copy a repeated floor to reuse its artwork and outlines, not its units. Birken uses fixed map geometry. Floors without maps use a list. For a prepared package, use **Import folder** on an empty draft instead.
3. **Unit plans** stores each layout once. Crop away labels and key maps. PDF pages render in the browser; only processed artwork is uploaded. Plan images fit without stretching into 1800×1800 WebPs with 320×320 previews. Uploads require a browser with WebP export.
4. **Units** lets you add or edit units individually or append a UTF-8 CSV. Required columns are `number,floor,plan,beds,baths,area`; optional columns are `duplex,visible,slot,building`. Match `plan` to the library name and supply `building` for multi-building sites. A duplex can occupy the same slot on two consecutive maps while keeping one inventory row.
5. **Review** previews the current draft. Set the address, HTTPS website and contact URL, verify unit positions and visibility, then publish. **Link & embed** gives the public URL and embed snippet. Local previews use the dev server but copied snippets target production. Every property uses the same script; only `property` changes.

**Save to draft** in a dialog updates the current tab. Use **Save draft** in the bottom bar to persist a new property's setup privately in R2. On already published properties, edits stay in the tab until **Publish changes**. **Discard** restores the last saved snapshot. Saves check the catalog version to prevent concurrent overwrites. **Export draft** references media rather than backing it up. **Import JSON** replaces only unit rows and requires the corresponding plans on that property.

## Public property snapshots

- [Birken Lofts](properties/birken-lofts/) has its starting catalog and geometry in Git, with [artwork](public/floor-plans/properties/birken-lofts/) bundled as static assets.
- [Teton Flats](properties/teton-flats/) contains the importable `setup.json`, site plan, logo, floor maps, unit drawings and thumbnails. `snapshot.json` records the public property settings and maps those files to their published media IDs for local restoration.

Publishing in the admin updates R2, not Git. When adding or updating a property, commit its reviewed public inventory and referenced artwork together. Keep hidden units, private drafts, source PDFs, CAD files and `.wrangler/` state out of this public repository. The snapshots do not include changing rents or availability.

## Teton Flats

To restore into an empty environment through the admin, use **Import folder** with `properties/teton-flats/` after creating the draft below. No drawing tools are needed. The admin assigns new media IDs; it does not use `snapshot.json` or replace an existing property.

To regenerate drawings instead, with `cadcraft-cli` on your path run `uv run --with resvg-py --with pillow python tools/teton.py` from the repo root. It creates `var/teton-flats-marketing.zip` and the unpacked `var/teton-flats/` directory. `cad/` contains layered DXFs and SVGs. Generated files are local, not deployed with the Worker.

1. Create `teton-flats` with name **Teton Flats**, address **100 Homestead Road, Victor, ID 83455**, website `https://tetonflats.com/` and contact `https://tetonflats.com/contact`. Leave contact unit sharing off. **Import folder** expects the folder directly containing `setup.json`. It keeps the property's identity and links, sets two entry floors and applies Teton's sage accent (`#5a705a`) and supporting colors. Save the private draft and review it at `/admin/teton-flats/#review`.
2. The site runs west to east. In each building, number clockwise from the southwest duplex on the ground floor, then clockwise around the eight upstairs flats. The two south duplexes appear on both maps but each has one inventory row. Homestead Road is on the right of the floor maps.

| Homestead Rd building | Ground floor | Upstairs flats | Duplexes on both maps |
| --- | --- | --- | --- |
| 100 | 1–10 | 11–18 | 1, 10 |
| 70 | 19–28 | 29–36 | 19, 28 |
| 40 | 37–46 | 47–54 | 37, 46 |
| 10 | 55–64 | 65–72 | 55, 64 |

Use the unpadded leasing number `1`–`72` as `number`, not a building prefix or the internal drawing `slot`. The building address is stored separately in `building`. Publication checks numbers against the building ranges. The drawings are illustrative; verify the proposed upstairs duplex laundry position before launch.

Prepared packages can supply an optional `accent` and `palette` in `setup.json`. Palette keys are `paper`, `ink`, `line`, `accent-hover` and `beds-0` through `beds-4` (map and legend). Use `#rrggbb` values. Omitted colors keep their defaults. To include a logo, place a square `logo.webp` beside `setup.json` before packaging. Import keeps an existing property logo.

### Live availability

Only the `teton-flats` slug with the Teton website loads `GET https://tetonflats.com/api/listings` on component load. The [API schema](https://tetonflats.com/api/openapi.json) describes the public AppFolio-backed response. The browser requests it without credentials. Allow `https://tetonflats.com` in the embedding page's `connect-src` policy. If the request fails or times out the plans still work and visitors can go directly to the availability page.

Building buttons and site markers count matched listings across both floors after bedroom, bathroom and area filters. Each duplex counts once. Select a building to see its floor maps; the floor switch changes only the map, not the building's results. With a valid feed, **Available only** starts checked. Uncheck it to browse the full inventory. An absent listing is not proof that a home is leased.

Cards show monthly `market_rent`, move-in timing and lease takeovers identified in the title. Open a unit for its canonical `detail_url`. Listings must match the unit number from the URL, beds, baths and square footage. The feed does not supply floor positions or all 72 units. Do not assign listings by order, price or layout alone.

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
