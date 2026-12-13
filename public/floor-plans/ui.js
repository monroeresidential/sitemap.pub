export const asset = path => new URL(path, import.meta.url).href;
export const escapeHTML = text => String(text).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
export const propertyAsset = (property, path) => asset(`properties/${property.id}/${path}`);
export const media = (property, file, admin = false) => asset(`../${admin || property.adminPreview ? 'admin' : 'api'}/properties/${property.id}/media/${file}.webp`);
export const bedrooms = ['Studio', '1 Bed', '2 Beds', '3 Beds', '4 Beds'];
export const areaLabel = unit => `${unit.area.toLocaleString('en-US')} sq ft`;
export const bathLabel = unit => `${unit.baths} Bath${unit.baths === 1 ? '' : 's'}`;
export const describe = unit => [bedrooms[unit.beds], bathLabel(unit), areaLabel(unit)].join(' · ');
export const byNumber = (left, right) => left.number.localeCompare(right.number, 'en', { numeric: true });
export function drawing(property, unit, small = false, admin = false) {
  const file = `${unit.plan}${small ? '-small' : ''}`;
  return property.preset?.plans.includes(unit.plan) ? propertyAsset(property, `plans/${file}.webp`) : media(property, file, admin);
}

export async function loadJSON(file) {
  const response = await fetch(asset(file), { cache: 'no-cache' });
  if (!response.ok) throw new Error('Could not load floor plans.');
  return response.json();
}

const paths = {
  heart: '<path d="M20.6 5.6C18.4 3.3 14.9 3.5 12 6.5 9.1 3.5 5.6 3.3 3.4 5.6c-2.3 2.4-1.8 6.1.5 8.4l8.1 7.1 8.1-7.1c2.3-2.3 2.8-6 .5-8.4Z"/>',
  arrow: '<path d="M3 12h17m-7-7 7 7-7 7"/>',
  out: '<path d="M5 19 19 5M6 5h13v13"/>',
  pin: '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.8"/>',
  floor: '<path d="m2 7 10-5 10 5-10 5L2 7Zm0 5 10 5 10-5M2 17l10 5 10-5"/>',
  bed: '<path d="M2 20v-7a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v7M2 17h20M4 11V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v5M7 11V8h4v3m2 0V8h4v3"/>',
  bath: '<path d="M2 12h20m-19 0 1 5a3 3 0 0 0 3 2h10a3 3 0 0 0 3-2l1-5M5 12V5a2.5 2.5 0 0 1 4.3-1.7L11 5m-2 2 4-4M7 19l-1 2m11-2 1 2"/>',
  size: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="m7 17 10-10M7 12v5h5m0-10h5v5"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  map: '<path d="m2 5 7-3 6 3 7-3v17l-7 3-6-3-7 3V5Zm7-3v17m6-14v17"/>',
  list: '<path d="M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5" stroke-width="2"/>',
  sort: '<path d="M7 20V4L3 8m4-4 4 4m6-4v16l4-4m-4 4-4-4"/>',
  expand: '<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
  shrink: '<path d="M9 3v6H3m12-6v6h6m0 6h-6v6m-6 0v-6H3"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  close: '<path d="m5 5 14 14M5 19 19 5"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M3 15v5h18v-5"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  search: '<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
};

export function icon(name, size = 20) {
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
}

export function brand(property) {
  const mark = property.preset?.mark;
  const image = mark ? propertyAsset(property,mark) : property.logo && media(property,property.logo);
  return `<a class="brand" ${property.website ? `href="${escapeHTML(property.website)}"` : ''}>${image ? `<img src="${image}" alt="" width="44" height="40">` : ''}${escapeHTML(property.name)}</a>`;
}
