import { describe, escapeHTML, icon, media, propertyAsset } from './ui.js';
import { buildingIds, levelName } from './catalog.js';

function residence([column, row, path, span], unit, offer) {
  if (!unit) return `<path class="unlisted" d="${path}"/>`;
  const size = Math.min(28, (span ? span * 1.28 : 104) / unit.number.length);
  const label = offer ? `, ${offer.price}, ${escapeHTML(offer.status)}` : '';
  return `<g role="button" tabindex="0" class="footprint beds-${unit.beds} ${span ? 'traced' : unit.number.length <= 3 ? 'short' : ''} ${offer ? 'offered' : ''}" data-open="${unit.number}" aria-label="Unit ${unit.number}, ${describe(unit)}${label}">
    <path d="${path}"/>
    ${offer ? `<circle cx="${column}" cy="${row}" r="32"/>` : ''}
    <text x="${column}" y="${row}" dy=".35em" font-size="${size}">${unit.number}</text>
  </g>`;
}

function sitePlan(property, floor, units) {
  const { levels, amenities, street } = property.preset;
  const matched = new Map(units.map(unit => [unit.slot, unit]));
  const shapes = Object.entries(levels[floor])
    .map(([slot, shape]) => residence(shape, matched.get(slot))).join('');
  const labels = floor === 0 ? amenities.map(([column,row,name]) => `<text x="${column}" y="${row}">${escapeHTML(name)}</text>`).join('') : '';
  return `
    <image href="${propertyAsset(property,'surrounds.webp')}" x="-120" y="-100" width="1200" height="840"/>
    <text class="street" x="480" y="31">${escapeHTML(street)}</text>
    <text class="street" transform="translate(136 385) rotate(-90)">${escapeHTML(property.preset.alley)}</text>
    <g transform="translate(180 135) scale(${600/824})">
      <rect width="824" height="687" fill="#fffdf8" stroke="#fffdf8" stroke-width="16"/>
      ${shapes}
      <image class="linework" href="${propertyAsset(property,`levels/${floor}.webp`)}" width="824" height="687"/>
      <rect width="824" height="687" fill="none" stroke="#5a544a" stroke-width="3" pointer-events="none"/>
      <g class="amenities">${labels}</g>
    </g>`;
}

function polygon(points) {
  const columns = points.map(point => point[0]);
  const rows = points.map(point => point[1]);
  const center = values => (Math.min(...values) + Math.max(...values)) / 2;
  return [center(columns),center(rows),`M${points.join('L')}Z`,Math.max(...columns)-Math.min(...columns)];
}

function overview(property, counts, offers) {
  const blocks = buildingIds(property).map(id => {
    const [column,row,path] = polygon(property.buildings[id]);
    const count = counts.get(id) ?? 0;
    const label = offers ? `${count} available` : `${count} ${count === 1 ? 'unit' : 'units'}`;
    const marker = offers ? `<rect x="${column-48}" y="${row-33}" width="96" height="66" rx="13"/>
      <text x="${column}" y="${row-11}" dy=".35em" font-size="${Math.min(30,110/id.length)}">${id}</text>
      <text x="${column}" y="${row+16}" dy=".35em" font-size="21">${count} avail.</text>` :
      `<circle cx="${column}" cy="${row}" r="36"/><text x="${column}" y="${row}" dy=".35em" font-size="${Math.min(36,90/id.length)}">${id}</text>`;
    return `<g class="block" role="button" data-building="${id}" tabindex="0" aria-label="Building ${id}, ${label}">
      <path d="${path}"/>${marker}</g>`;
  });
  return `<image href="${media(property,property.site)}" width="960" height="640"/>${blocks.join('')}`;
}

function uploadedMap(property, floor, units, offers) {
  const pins = units.filter(unit => unit.slot).map(unit => {
    const offer = offers?.get(unit.number);
    const points = property.outlines?.[floor]?.[unit.slot];
    if (points) return residence(polygon(points), unit, offer);
    const [column, row] = unit.slot.split(',').map(Number);
    const width = unit.number.length > 3 ? 104 : 80;
    return residence([column, row, `M${column-width/2} ${row-25}h${width}v50h-${width}Z`], unit, offer);
  });
  return `<image href="${media(property,property.maps[floor])}" width="960" height="640"/>${pins.join('')}`;
}

export function building(property, floor, units, siteCounts, offers) {
  const site = !!siteCounts;
  const custom = property.preset?.levels[floor];
  const landscape = site ? overview(property,siteCounts,offers) : custom ? sitePlan(property, floor, units) : uploadedMap(property, floor, units, offers);
  const categories = [...new Set(units.map(unit => unit.beds))].sort();
  return `<div class="map-scene">
    <svg class="drawing" viewBox="0 0 960 ${custom ? 690 : 640}" role="group" aria-label="${site ? 'Site plan' : `${levelName(floor)} unit map`}">
      <g class="landscape">${landscape}</g>
    </svg>
    ${custom ? `<svg class="north" viewBox="0 0 40 60" aria-label="North" role="img">
      <text x="20" y="14" font-size="14" font-weight="700">N</text>
      <path d="M20 21 31 53 20 46 9 53Z" fill="#fff" stroke="currentColor" stroke-width="1.5"/>
      <path d="M20 21V46L9 53Z" fill="currentColor"/>
    </svg>` : ''}
    <div class="map-tools">
      <div class="pan" hidden>${['up','left','right','down'].map(direction => `<button type="button" data-pan="${direction}" aria-label="Pan ${direction}">${icon('down')}</button>`).join('')}</div>
      <div>
        <button type="button" aria-label="Zoom in" data-zoom="1">${icon('plus',22)}</button>
        <button type="button" aria-label="Zoom out" data-zoom="-1" disabled>${icon('minus',22)}</button>
      </div>
      <button type="button" aria-label="Expand map" data-expand-map>${icon('expand')}</button>
    </div>
    <div class="map-caption" hidden></div>
  </div>
  <div class="legend">
    ${!site && !units.length ? 'No matching units on this floor' : ''}
    ${!site && units.some(unit => offers?.has(unit.number)) ? '<span class="offered">Available</span>' : ''}
    ${site ? 'Choose a building to see its floor plan' : categories.map(beds => `<span class="beds-${beds}">${beds ? `${beds} Bedroom${beds === 1 ? '' : 's'}` : 'Studio'}</span>`).join('')}
    ${custom ? '<span class="other">Common area</span>' : ''}
  </div>`;
}

export function enableZoom(container) {
  const landscape = container.querySelector('.landscape');
  const middle = landscape.ownerSVGElement.viewBox.baseVal.height / 2;
  const plus = container.querySelector('[data-zoom="1"]');
  const minus = container.querySelector('[data-zoom="-1"]');
  const pan = container.querySelector('.pan');
  let zoom = 1;
  let horizontal = 0;
  let vertical = 0;

  function move(direction, increment = 0) {
    zoom = Math.max(1, Math.min(3, zoom + increment));
    const delta = 180 / zoom;
    const bound = (value, half) => Math.sign(value) * Math.min(Math.abs(value), half * (1 - 1 / zoom));
    horizontal = bound(horizontal + (direction === 'left' ? -delta : direction === 'right' ? delta : 0), 480);
    vertical = bound(vertical + (direction === 'up' ? -delta : direction === 'down' ? delta : 0), middle);
    landscape.setAttribute('transform', `translate(480 ${middle}) scale(${zoom}) translate(${-480-horizontal} ${-middle-vertical})`);
    plus.disabled = zoom === 3;
    minus.disabled = zoom === 1;
    pan.hidden = zoom === 1;
  }
  plus.onclick = () => move(null, .5);
  minus.onclick = () => move(null, -.5);
  for (const button of pan.children) button.onclick = () => move(button.dataset.pan);
  for (const shape of container.querySelectorAll('.footprint, .block')) {
    shape.onfocus = () => {
      if (zoom === 1 || !shape.matches(':focus-visible')) return;
      const center = shape.querySelector('text');
      const point = new DOMPoint(center.x.baseVal[0].value, center.y.baseVal[0].value);
      const position = point.matrixTransform(landscape.getCTM().inverse().multiply(center.getCTM()));
      horizontal = position.x - 480;
      vertical = position.y - middle;
      move();
    };
    shape.onkeydown = event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        shape.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      }
    };
  }
}
