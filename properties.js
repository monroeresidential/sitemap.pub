import { seed, preset } from './properties/birken-lofts/index.js';
import { onLevel, validColor, validId, validateBuildings, validateCatalog, validateOutlines, validatePalette } from './public/floor-plans/catalog.js';

export const primary = 'birken-lofts';
const reserved = new Set(['admin','api','floor-plans','properties','cdn-cgi']);
export const validProperty = id => validId(id) && !reserved.has(id);
export const catalogKey = id => `catalogs/${id}.json`;
export const mediaKey = (id, filename) => `media/${id}/${filename}`;
export const mediaId = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

export function permissions(env, email) {
  const includes = list => Array.isArray(list) && list.some(item => item.toLowerCase() === email.toLowerCase());
  const manager = includes(env.PLATFORM_ADMINS);
  const allowed = Object.entries(env.PROPERTY_EDITORS ?? {}).filter(([, users]) => includes(users)).map(([id]) => id);
  return { manager, allows: id => manager || allowed.includes(id) };
}

export async function directory(bucket, access) {
  const names = new Map([[primary, { id: primary, name: seed.property.name }]]);
  let cursor;
  do {
    const page = await bucket.list({ prefix: 'catalogs/', include: ['customMetadata'], cursor });
    for (const item of page.objects) {
      const id = item.key.slice('catalogs/'.length, -'.json'.length);
      names.set(id, { id, name: item.customMetadata?.name || id, unpublished: item.customMetadata?.status === 'draft' });
    }
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  return [...names.values()].filter(({ id }) => access.allows(id));
}

export async function readCatalog(bucket, id) {
  const stored = await bucket.get(catalogKey(id));
  if (!stored && id !== primary) return null;
  const { property, units, unpublished = false } = stored ? await stored.json() : seed;
  return {
    property: { ...property, id, preset: id === primary ? preset : undefined },
    units, unpublished, version: stored?.httpEtag ?? '"initial"',
  };
}

function label(value, max) {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\x00-\x1f]/.test(value)) {
    throw new Error(`Enter a name or address of 1–${max} characters.`);
  }
  return value.trim();
}

function link(value) {
  const url = new URL(label(value, 1024));
  if (url.protocol !== 'https:' || url.username || url.password) throw new Error('Enter a valid HTTPS link.');
  return url.href;
}

export async function validatePublication(bucket, id, data, current, unpublished) {
  const { name, address, website, contact, accent, floorCount, plans, maps, logo, outlines, contactUnits } = data.property;
  if (!Number.isInteger(floorCount) || floorCount < 1 || floorCount > 99 || (id === primary && floorCount !== 4)) {
    throw new Error('Check the number of floors.');
  }
  if (!validColor(accent)) throw new Error('Choose an accent color.');
  const property = { name: label(name, 64), address: unpublished && !address ? '' : label(address, 140),
    website: unpublished && !website ? '' : link(website), contact: unpublished && !contact ? '' : link(contact),
    accent, floorCount, plans: {}, maps: {} };
  const files = [];
  if (id !== primary) {
    property.contactUnits = contactUnits === true;
    if (data.property.palette !== undefined) property.palette = validatePalette(data.property.palette);
    const { site, buildings } = data.property;
    if (site || buildings) {
      if (typeof site !== 'string' || !mediaId.test(site)) throw new Error('Invalid site plan.');
      property.site = site;
      property.buildings = validateBuildings(buildings);
      if (current?.site !== site) files.push(`${site}.webp`);
    }
    if (logo) {
      if (typeof logo !== 'string' || !mediaId.test(logo)) throw new Error('Invalid logo.');
      property.logo = logo;
      if (current?.logo !== logo) files.push(`${logo}.webp`);
    }
  }
  for (const [file, title] of Object.entries(plans)) {
    if (!mediaId.test(file)) throw new Error('Invalid plan file.');
    property.plans[file] = label(title, 64);
    if (!current?.plans[file]) files.push(`${file}.webp`, `${file}-small.webp`);
  }
  for (const [floor, file] of Object.entries(maps)) {
    if (id === primary || !/^[1-9]\d?$/.test(floor) || Number(floor) > floorCount || typeof file !== 'string' || !mediaId.test(file)) {
      throw new Error('Invalid floor map.');
    }
    property.maps[floor] = file;
    if (current?.maps[floor] !== file) files.push(`${file}.webp`);
  }
  if (id !== primary) property.outlines = validateOutlines(outlines, property.maps);
  const units = validateCatalog(data.units, { ...property, preset: id === primary ? preset : undefined });
  for (let index = 0; index < files.length; index += 10) {
    const found = await Promise.all(files.slice(index, index + 10).map(file => bucket.head(mediaKey(id,file))));
    if (found.includes(null)) throw new Error('Upload each image to this property before publishing.');
  }
  return { property, units, unpublished };
}

export function published({ property, units }) {
  const visible = units.filter(unit => unit.visible);
  const plans = Object.fromEntries(visible.filter(unit => property.plans[unit.plan]).map(unit => [unit.plan, true]));
  const outlines = {};
  for (const unit of visible) {
    for (const floor of [unit.floor, unit.floor + 1]) {
      const points = property.outlines?.[floor]?.[unit.slot];
      if (points && onLevel(property,unit,floor)) (outlines[floor] ??= {})[unit.slot] = points;
    }
  }
  return { property: { ...property, plans, outlines }, units: visible };
}
