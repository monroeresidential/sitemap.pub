import { floors, levelName, onLevel, validateCatalog, validateOutlines } from '../floor-plans/catalog.js';
import { escapeHTML, icon, media } from '../floor-plans/ui.js';
import { prepareDrawings } from './drawings.js';

const get = id => document.getElementById(id);

export function matchingPosition(property, units, floor, number, building) {
  return Object.hasOwn(property.outlines?.[floor] ?? {}, number) &&
    !units.some(unit => unit.building === building && onLevel(property,unit,floor) && unit.slot === number) ? number : '';
}

function assignPositions(property, units, floor) {
  return units.map(unit => unit.floor === floor && !unit.slot ?
    { ...unit, slot: matchingPosition(property, units, floor, unit.number, unit.building) } : unit);
}

function trace(property, units, floor, change) {
  const dialog = get('trace-dialog');
  const svg = get('trace');
  const name = get('outline-name');
  const saved = get('outlines');
  const error = get('trace-error');
  const shapes = { ...property.outlines?.[floor] };
  const points = [];
  const path = corners => corners.map(point => point.join(',')).join(' ');
  const image = media(property, property.maps[floor], true);

  function paint() {
    const entries = Object.entries(shapes);
    svg.innerHTML = `<image href="${image}" width="960" height="640"/>` + entries.map(([key, corners]) => {
      const [column,row] = corners[0];
      return `<polygon points="${path(corners)}"/><text x="${column}" y="${row}" dx="4" dy="21">${key}</text>`;
    }).join('') + `<polyline points="${path(points)}"/>` + points.map(([column,row]) => `<circle cx="${column}" cy="${row}" r="5"/>`).join('');
    saved.replaceChildren(...entries.map(([key]) => new Option(key, key)));
    saved.hidden = get('remove-shape').hidden = !entries.length;
    get('undo-point').disabled = !points.length;
    get('save-shape').disabled = points.length < 3;
    error.textContent = '';
  }
  function apply(nextUnits) {
    const outlines = { ...property.outlines, [floor]: { ...shapes } };
    const updated = { ...property, outlines };
    units = validateCatalog(nextUnits ?? assignPositions(updated, units, floor),updated);
    property.outlines = outlines;
    change(units);
    points.length = 0;
    name.value = '';
    paint();
  }
  svg.onclick = event => {
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
    if (points.length < 100) points.push([Math.round(point.x), Math.round(point.y)]);
    paint();
  };
  get('undo-point').onclick = () => { points.pop(); paint(); };
  get('save-shape').onclick = () => {
    const key = name.value.trim().toUpperCase();
    try {
      if (Object.hasOwn(shapes, key)) throw new Error('This position already exists.');
      validateOutlines({ [floor]: { [key]: points } }, property.maps);
      shapes[key] = points.slice();
      apply();
    } catch (reason) {
      if (!property.outlines?.[floor]?.[key]) delete shapes[key];
      error.textContent = reason.message;
    }
  };
  get('remove-shape').onclick = () => {
    if (!confirm(`Remove ${saved.value} and unlink any unit at this position?`)) return;
    delete shapes[saved.value];
    apply(units.map(unit => unit.floor === floor && unit.slot === saved.value ? { ...unit, slot: '' } : unit));
  };
  get('trace-title').textContent = `${levelName(floor)} · Trace positions`;
  name.value = '';
  paint();
  dialog.showModal();
}

function copyFloor(property, units, floor, change) {
  const dialog = get('copy-dialog');
  const target = get('copy-level');
  target.replaceChildren(...floors(property).filter(level => !property.maps[level]).map(level => new Option(levelName(level),level)));
  get('copy-title').textContent = `Copy ${levelName(floor)}`;
  get('copy-map').onsubmit = event => {
    event.preventDefault();
    const destination = Number(target.value);
    const copy = {};
    for (const [key, points] of Object.entries(property.outlines?.[floor] ?? {})) {
      const next = get('renumber').checked ? key.replace(new RegExp(`^${floor}(?=\\d)`), target.value) : key;
      if (copy[next] || next.length > 6) return alert('Renumbering creates duplicate or long positions. Turn it off and try again.');
      copy[next] = points;
    }
    property.maps[destination] = property.maps[floor];
    property.outlines = { ...property.outlines, [destination]: copy };
    change(assignPositions(property, units, destination));
    dialog.close();
  };
  dialog.showModal();
}

export function artwork(step, property, units, endpoint, change) {
  const maps = step === 'maps';
  const input = get('drawings');
  const unassigned = floors(property).find(floor => !property.maps[floor]);
  function choose(firstFloor = unassigned || 1) {
    input.value = '';
    input.onchange = () => {
      if (!input.files.length) return;
      prepareDrawings([...input.files], maps ? 'map' : 'plan', property, endpoint, firstFloor, uploaded => {
        for (const { floor, name, file } of uploaded) {
          if (maps) property.maps[floor] = file;
          else property.plans[file] = name;
        }
        change(units);
      });
    };
    input.click();
  }
  get(maps ? 'add-maps' : 'add-plans').onclick = () => choose();
  if (maps) {
    get('site-art').hidden = !property.site;
    if (property.site) {
      get('site-image').src = media(property,property.site,true);
      get('buildings-note').textContent = `${Object.keys(property.buildings).length} buildings share these typical floors. Positions are assigned separately in each building.`;
    }
    const gallery = get('floor-gallery');
    gallery.innerHTML = floors(property).map(floor => {
      const file = property.maps[floor];
      const count = Object.keys(property.outlines?.[floor] ?? {}).length;
      return `<article data-floor="${floor}">
        ${file ? `<img loading="lazy" src="${media(property,file,true)}" alt="${levelName(floor)}">` :
          `<button class="placeholder" data-action="upload">${icon('floor',30)}Add floor map</button>`}
        <div class="tile"><strong>${levelName(floor)}</strong><span>${file ? `${count} outlined` : 'List only'}</span></div>
        ${file ? `<div class="tile actions"><button data-action="trace">Trace</button><button data-action="copy" ${unassigned ? '' : 'disabled'}>Copy</button>
          <button data-action="upload">Replace</button><button data-action="remove">Remove</button></div>` : ''}</article>`;
    }).join('');
    gallery.onclick = event => {
      const button = event.target.closest('button');
      if (!button) return;
      const floor = Number(button.closest('article').dataset.floor);
      switch (button.dataset.action) {
        case 'upload': return choose(floor);
        case 'trace': return trace(property, units, floor, change);
        case 'copy': return copyFloor(property, units, floor, change);
        case 'remove':
          if (!confirm(`Remove the map and all positions on Floor ${floor}? The units will stay in the list.`)) return;
          delete property.maps[floor];
          delete property.outlines?.[floor];
          change(units.map(unit => unit.floor === floor ? { ...unit, slot: '' } : unit));
      }
    };
    return;
  }
  const gallery = get('plan-gallery');
  gallery.innerHTML = Object.entries(property.plans).map(([file, name]) => {
    const count = units.filter(unit => unit.plan === file).length;
    return `<article data-plan="${file}"><a href="${media(property,file,true)}" target="_blank" rel="noopener">
      <img loading="lazy" src="${media(property,`${file}-small`,true)}" alt="Inspect ${escapeHTML(name)}"></a>
      <div class="tile"><input aria-label="Plan name" value="${escapeHTML(name)}" maxlength="64"></div>
      <div class="tile actions"><span>${count} assigned</span><button ${count ? 'disabled' : ''}>Remove</button></div></article>`;
  }).join('') || '<p class="empty">Choose a marketing PDF or one image per layout. Plans are centered on 1,800 × 1,800 px canvases.</p>';
  gallery.onchange = event => {
    const file = event.target.closest('article').dataset.plan;
    const name = event.target.value.trim();
    if (!name || Object.entries(property.plans).some(([key,title]) => key !== file && title.toUpperCase() === name.toUpperCase())) {
      event.target.value = property.plans[file];
      return alert('Enter a unique plan name.');
    }
    property.plans[file] = name;
    event.target.value = name;
    change(units, false);
  };
  gallery.onclick = event => {
    if (!event.target.closest('button')) return;
    const file = event.target.closest('article').dataset.plan;
    if (!confirm(`Remove ${property.plans[file]} from the library?`)) return;
    delete property.plans[file];
    change(units);
  };
}
