import { areaLabel, bathLabel, bedrooms, byNumber, drawing, icon, media } from '../floor-plans/ui.js';
import { buildingIds, floors, levels, levelName, onLevel, validPin, validateCatalog } from '../floor-plans/catalog.js';
import { validTetonUnit } from '../floor-plans/listings.js';
import { upload } from './media.js';
import { artwork, matchingPosition } from './artwork.js';
import { columns, importKit, readInventory } from './imports.js';

const get = id => document.getElementById(id);
const dialog = get('unit-dialog');
const fields = get('editor').elements;
const id = location.pathname.split('/')[2];
const endpoint = `/admin/properties/${id}`;
let property;
let originalProperty;
let original;
let draft;
let version;
let editing;
let changed = false;
let unpublished = false;
let step = '';
const steps = ['maps','plans','units','review'];

for (const node of document.querySelectorAll('[data-icon]')) node.innerHTML = icon(node.dataset.icon, 18);
bedrooms.forEach((label, index) => fields.beds.add(new Option(label, index)));

function configure() {
  get('property-name').textContent = `${property.name} / Admin`;
  get('building-label').hidden = !property.buildings;
  fields.building.replaceChildren(...buildingIds(property).map(key => new Option(`Building ${key}`,key)));
  const selected = get('level').value;
  get('level').replaceChildren(new Option('All floors',''));
  levels(property).forEach(floor => get('level').add(new Option(levelName(floor), floor)));
  if (selected && levels(property).includes(Number(selected))) get('level').value = selected;
  for (const select of [fields.floor, get('map-level')]) {
    select.replaceChildren(...floors(property).map(floor => new Option(levelName(floor),floor)));
  }
  fields.plan.replaceChildren();
  property.preset?.plans.forEach((number,index) => fields.plan.add(new Option(`Plan ${number} · Page ${index + 1}`,number)));
  for (const [key,title] of Object.entries(property.plans)) fields.plan.add(new Option(title,key));
}

function position(floor, slot) {
  if (!slot) return 'List only';
  return property.preset ? `${floor}${slot.slice(1)}` : validPin(slot) ? 'Pinned' : slot;
}

function render() {
  const query = get('search').value.toUpperCase().trim();
  const floor = get('level').value;
  const status = get('status').value;
  const shown = draft.filter(unit => unit.number.includes(query) && (!floor || onLevel(property, unit, Number(floor))) &&
    (!status || status === String(unit.visible)));
  get('count').textContent = `${shown.length} of ${draft.length} units`;
  get('rows').innerHTML = shown.map(unit => `<div class="row">
    <button class="unit" data-edit="${unit.number}"><img width="51" height="51" loading="lazy" src="${drawing(property,unit,true,true)}" alt="">Unit ${unit.number}</button>
    <span class="level">${unit.building ? `Bldg ${unit.building} · ` : ''}${levelName(unit.floor)}${unit.duplex ? ' · Duplex' : ''}</span>
    <span class="layout">${bedrooms[unit.beds]} · ${bathLabel(unit)}</span>
    <span class="size">${areaLabel(unit)}</span>
    <span class="position">${position(unit.floor, unit.slot)}</span>
    <button class="status" data-toggle="${unit.number}" aria-label="Visible to visitors: unit ${unit.number}" aria-pressed="${unit.visible}">${unit.visible ? 'Visible' : 'Hidden'}</button>
    <button class="edit" data-edit="${unit.number}" aria-label="Edit unit ${unit.number}">Edit</button>
  </div>`).join('') || '<p class="empty">No units match these filters.</p>';
}

function missingDetails() {
  const missing = [];
  if (!property.address) missing.push('street address');
  if (!property.website) missing.push('website');
  if (!property.contact) missing.push('contact URL');
  if (unpublished && !draft.some(unit => unit.visible)) missing.push('a visible unit');
  if (id === 'teton-flats' && !draft.every(validTetonUnit)) missing.push('unit numbers 1–72 without leading zeros in the correct buildings');
  return missing;
}

async function review() {
  get('review-url').textContent = `https://sitemap.pub/${id}/`;
  const count = draft.filter(unit => unit.visible).length;
  get('summary').textContent = `${Object.keys(property.maps).length} maps · ${Object.keys(property.plans).length} plans · ${count} of ${draft.length} units visible`;
  const missing = missingDetails();
  get('checks').textContent = missing.length ? `Before publishing, add: ${missing.join(', ')}.` : 'Review the map positions and unit details before publishing.';
  get('logo').hidden = get('clear-logo').hidden = !property.logo;
  if (property.logo) get('logo').src = media(property,property.logo,true);
  await import('../floor-plans/index.js');
  if (step !== 'review') return;
  const preview = document.createElement('property-floor-plans');
  preview.setAttribute('property',id);
  preview.setAttribute('standalone','');
  preview.previewCatalog = {property:{...property,adminPreview:true},units:draft};
  get('site-preview').replaceChildren(preview);
}

function showStep(next, repaint = true) {
  step = next;
  get('title').textContent = step ? 'Property setup' : 'Unit manager';
  get('setup').hidden = unpublished || !!property.preset;
  get('setup').textContent = step ? 'Unit manager' : 'Property setup';
  get('steps').hidden = !step;
  get('view').hidden = get('embed').hidden = unpublished;
  get('map-upload').hidden = !!step || !!property.preset;
  get('save-draft').hidden = !unpublished;
  get('save-draft').disabled = !changed;
  get('publish').hidden = !!step && step !== 'review';
  get('publish').textContent = unpublished ? 'Publish property' : 'Publish changes';
  get('publish').disabled = (!changed && !unpublished) || missingDetails().length > 0;
  get('next').hidden = !step || step === 'review';
  get('back').hidden = !step || step === 'maps';
  get('inventory').hidden = step !== 'units';
  get('add').hidden = !!step && step !== 'units';
  get('kit').hidden = !unpublished || !!(draft.length || Object.keys(property.maps).length || Object.keys(property.plans).length || property.site);
  for (const button of get('steps').children) {
    const name = button.dataset.step;
    get(name).hidden = name !== (step || 'units');
    button.setAttribute('aria-current',name === step ? 'step' : 'false');
  }
  if (!repaint) return;
  get('site-preview').replaceChildren();
  if (step === 'review') review();
  if (step === 'plans' || step === 'maps') artwork(step,property,draft,endpoint,(units, paint) => {
    configure();
    refresh(units,paint);
  });
}

function navigate(next) {
  showStep(next);
  history.replaceState(null,'',`${location.pathname}${next ? `#${next}` : ''}`);
  window.scrollTo(0,0);
}
get('setup').onclick = () => navigate(step ? '' : 'maps');
get('steps').onclick = event => { if (event.target.dataset.step) navigate(event.target.dataset.step); };
get('next').onclick = () => navigate(steps[steps.indexOf(step)+1]);
get('back').onclick = () => navigate(steps[steps.indexOf(step)-1]);
get('review-settings').onclick = () => settings(false);
get('clear-logo').onclick = () => { delete property.logo; refresh(draft); };
get('add-logo').onclick = () => get('logo-file').click();
get('logo-file').onchange = async event => {
  if (!event.target.files.length) return;
  get('workspace').inert = true;
  try {
    property.logo = await upload(endpoint,event.target.files[0],'logo');
    refresh(draft);
  } catch (error) { alert(error.message); }
  finally { event.target.value = ''; get('workspace').inert = false; }
};

function refresh(units, repaint = true) {
  draft = validateCatalog(units,property).sort(byNumber);
  changed = JSON.stringify(original) !== JSON.stringify(draft) || JSON.stringify(originalProperty) !== JSON.stringify(property);
  get('reset').hidden = !changed;
  get('state').textContent = unpublished ? (changed ? 'Private draft · Unsaved changes' : 'Private draft saved') :
    changed ? 'Unpublished changes · Keep this tab open' : 'All changes published';
  showStep(step,repaint);
  render();
}

get('load-kit').onclick = () => get('kit-folder').click();
get('kit-folder').onchange = async event => {
  if (!event.target.files.length) return;
  get('workspace').inert = true;
  const progress = text => get('kit-report').textContent = text;
  try {
    const kit = await importKit(event.target.files,endpoint,property,progress);
    property = kit.property;
    configure();
    refresh(kit.units);
    progress(`Imported ${draft.length} units. Check the building and unit numbers before publishing. Save the draft to keep it.`);
  } catch (error) { progress(`Package not added. ${error.message}`); }
  finally { event.target.value = ''; get('workspace').inert = false; }
};

get('csv').onclick = () => get('csv-file').click();
get('csv-file').onchange = async event => {
  if (!event.target.files.length) return;
  try {
    const incoming = await readInventory(event.target.files[0],property,draft);
    refresh([...draft,...incoming]);
    get('inventory-result').textContent = `Added ${incoming.length} units to this draft.`;
  } catch (error) { get('inventory-result').textContent = `No units added. ${error.message}`; }
  finally { event.target.value = ''; }
};
get('template').onclick = () => download('units.csv',`${columns}\r\n`,'text/csv');

function hint() {
  if (!get('pin').hidden) {
    const floor = Number(fields.floor.value);
    const linked = fields.duplex.checked && property.outlines?.[floor+1]?.[fields.slot.value];
    get('hint').textContent = linked ? `Linked to floors ${floor} and ${floor+1}.` :
      'Choose an outline, or click the map to place a pin and use arrow keys to adjust it.';
    return;
  }
  const linked = onLevel(property, { floor: Number(fields.floor.value), slot: fields.slot.value, duplex: fields.duplex.checked }, 0);
  get('hint').textContent = !fields.slot.value ? 'This unit will appear in the list without a map position.' : linked ?
    'This duplex will appear on Floor 1 and in the basement.' : 'Map positions use the original numbers on the building drawings.';
}

function slots(selected) {
  const floor = Number(fields.floor.value);
  const occupied = new Set(draft.filter(unit => unit.number !== editing?.number && onLevel(property,unit,floor) &&
    (!property.buildings || unit.building === fields.building.value)).map(unit => unit.slot));
  fields.slot.replaceChildren(new Option('List only',''));
  get('pin').hidden = !property.maps[floor];
  get('slot-label').hidden = !property.preset && !property.maps[floor];
  for (const slot of Object.keys(property.preset?.levels[floor] ?? property.outlines?.[floor] ?? {})) {
    if (!occupied.has(slot)) fields.slot.add(new Option(position(floor,slot), slot));
  }
  if (property.maps[floor]) {
    get('pin-image').src = media(property,property.maps[floor],true);
    setPin(occupied.has(selected) ? '' : selected);
  } else fields.slot.value = selected;
  hint();
}

function setPin(slot) {
  fields.slot.querySelector('[data-pin]')?.remove();
  get('dot').hidden = !validPin(slot);
  if (validPin(slot)) {
    const option = new Option('Pin',slot);
    option.dataset.pin = '';
    fields.slot.add(option);
    const [column,row] = slot.split(',').map(Number);
    get('dot').style.left = `${column/9.6}%`;
    get('dot').style.top = `${row/6.4}%`;
  }
  fields.slot.value = slot;
  hint();
}
function place(column,row) {
  setPin(`${Math.min(905,Math.max(55,Math.round(column)))},${Math.min(608,Math.max(32,Math.round(row)))}`);
}
get('place').onclick = event => {
  const rect = get('pin-image').getBoundingClientRect();
  if (!event.detail) return setPin(fields.slot.value || '480,320');
  place(960*(event.clientX-rect.left)/rect.width,640*(event.clientY-rect.top)/rect.height);
};
get('place').onkeydown = event => {
  const movement = { ArrowUp:[0,-5], ArrowDown:[0,5], ArrowRight:[5,0], ArrowLeft:[-5,0] }[event.key];
  if (!movement) return;
  event.preventDefault();
  const [column,row] = (validPin(fields.slot.value) ? fields.slot.value : '480,320').split(',').map(Number);
  place(column+movement[0],row+movement[1]);
};
get('clear-pin').onclick = () => setPin('');
fields.plan.onchange = () => {
  get('preview').hidden = !fields.plan.value;
  if (fields.plan.value) get('preview').src = drawing(property,{plan:fields.plan.value},true,true);
};
function matched() {
  return matchingPosition(property,draft,Number(fields.floor.value),fields.number.value.toUpperCase(),fields.building.value || undefined);
}
fields.floor.onchange = fields.building.onchange = () => slots(editing?.floor === Number(fields.floor.value) ? editing.slot : matched());
fields.number.onchange = () => { if (!editing && !fields.slot.value && matched()) setPin(matched()); };
fields.duplex.onchange = hint;
fields.slot.onchange = () => { get('dot').hidden = !validPin(fields.slot.value); hint(); };

function edit(unit) {
  editing = unit;
  get('editor-title').textContent = unit ? `Edit Unit ${unit.number}` : 'Add unit';
  get('delete').hidden = !unit;
  get('error').textContent = '';
  fields.number.value = unit?.number ?? '';
  fields.building.value = unit?.building ?? fields.building.options[0]?.value ?? '';
  fields.floor.value = unit?.floor ?? (Number(get('level').value) || 1);
  fields.plan.value = unit?.plan ?? fields.plan.options[0]?.value ?? '';
  fields.beds.value = unit?.beds ?? 1;
  fields.baths.value = unit?.baths ?? 1;
  fields.area.value = unit?.area ?? '';
  fields.duplex.checked = unit?.duplex ?? false;
  fields.visible.checked = unit?.visible ?? true;
  slots(unit?.slot ?? '');
  fields.plan.onchange();
  dialog.showModal();
  fields.number.focus({ preventScroll: true });
}

get('add').onclick = () => edit();
get('search').oninput = get('level').onchange = get('status').onchange = render;
get('rows').onclick = event => {
  const button = event.target.closest('button');
  if (!button) return;
  const { edit: number, toggle } = button.dataset;
  const current = draft.find(unit => unit.number === (number || toggle));
  if (number) return edit(current);
  refresh(draft.map(unit => unit === current ? {...unit, visible: !unit.visible} : unit));
  document.querySelector(`[data-toggle="${toggle}"]`)?.focus({ preventScroll: true });
};
document.querySelectorAll('[data-cancel]').forEach(button => button.onclick = () => button.closest('dialog').close());
get('editor').onsubmit = event => {
  event.preventDefault();
  const unit = {
    number: fields.number.value.toUpperCase(), floor: Number(fields.floor.value), building: fields.building.value,
    slot: fields.slot.value, plan: fields.plan.value, beds: Number(fields.beds.value),
    baths: Number(fields.baths.value), area: Number(fields.area.value),
    duplex: fields.duplex.checked, visible: fields.visible.checked,
  };
  try {
    refresh([...draft.filter(row => row.number !== editing?.number), unit]);
    dialog.close();
  } catch (error) { get('error').textContent = error.message; }
};
get('delete').onclick = () => {
  if (!confirm(`Remove Unit ${editing.number} from the draft?`)) return;
  refresh(draft.filter(unit => unit.number !== editing.number));
  dialog.close();
};
get('reset').onclick = () => {
  if (!confirm('Discard changes since the last save?')) return;
  get('kit-report').textContent = get('inventory-result').textContent = '';
  property = structuredClone(originalProperty);
  configure();
  refresh(original);
};

function download(name, units, type = 'application/json') {
  const anchor = document.createElement('a');
  anchor.download = name;
  anchor.href = URL.createObjectURL(new Blob([typeof units === 'string' ? units : JSON.stringify(units, null, 2)], {type}));
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000);
}
get('export').onclick = () => download(`${id}-draft.json`, { property, units: draft });
get('static').onclick = () => download('units.json', draft.filter(unit => unit.visible));
get('import').onclick = () => get('file').click();
get('file').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 1000000) throw new Error('File must be smaller than 1 MB.');
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data) && data.property?.id !== id) throw new Error('Choose a draft from this property.');
    const incoming = validateCatalog(Array.isArray(data) ? data : data.units,property);
    if (confirm(`Replace the units in this draft with ${incoming.length} units? Property settings remain unchanged.`)) refresh(incoming);
  } catch (error) { alert(`Import failed: ${error.message}`); }
  event.target.value = '';
};

get('publish').onclick = () => save(false);
get('save-draft').onclick = () => save(true);
async function save(privateSave) {
  const launch = unpublished && !privateSave;
  if (launch && !confirm(`Publish ${property.name} and its visible units at /${id}/?`)) return;
  if (!privateSave && !draft.some(unit => unit.visible) && !confirm('Publish an empty unit list?')) return;
  get('workspace').inert = true;
  get('add').disabled = true;
  get('state').textContent = privateSave ? 'Saving…' : 'Publishing…';
  try {
    const response = await fetch(`${endpoint}/${privateSave ? 'draft' : 'catalog'}.json`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': version }, body: JSON.stringify({ property, units: draft }),
    });
    const result = await response.json();
    if (!response.ok || !result.version) throw new Error(result.error || 'Could not save.');
    unpublished = privateSave;
    original = draft;
    originalProperty = structuredClone(property);
    get('property').selectedOptions[0].textContent = `${property.name}${unpublished ? ' · Draft' : ''}`;
    get('kit-report').textContent = get('inventory-result').textContent = '';
    version = result.version;
    refresh(original);
    if (launch) { navigate(''); get('embed').click(); }
  } catch (error) {
    get('state').textContent = 'Not saved';
    alert(`Your draft is still open. ${error.message}`);
  } finally {
    get('workspace').inert = false;
    get('add').disabled = false;
  }
}
window.addEventListener('beforeunload', event => {
  if (changed) event.preventDefault();
});

get('property').onchange = event => {
  const next = event.target.value;
  event.target.value = id;
  location.assign(`/admin/${next}/`);
};
get('embed').onclick = () => {
  get('link').value = `https://sitemap.pub/${id}/`;
  get('inline-preview').href = `/${id}/?embed`;
  get('snippet').value = `<script type="module" src="https://sitemap.pub/floor-plans/index.js"></script>\n<property-floor-plans property="${id}"></property-floor-plans>`;
  get('copy').textContent = 'Copy embed';
  get('embed-dialog').showModal();
};
get('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(get('snippet').value);
    get('copy').textContent = 'Copied';
  } catch { get('snippet').select(); }
};

const details = get('details').elements;
function settings(create) {
  if (create && changed) return alert('Save or discard changes before creating another property.');
  const current = create ? {} : property;
  details.slug.value = current.id || '';
  details.slug.dataset.suggested = '';
  details.slug.disabled = !create;
  details.propertyName.value = current.name || '';
  details.address.value = current.address || '';
  details.website.value = current.website || '';
  details.contact.value = current.contact || '';
  details.accent.value = current.accent || '#a44930';
  details.floorCount.value = current.floorCount || 1;
  details.floorCount.disabled = !!current.preset;
  details.contactUnits.checked = !!current.contactUnits;
  get('share-units').hidden = !!current.preset;
  get('create-note').hidden = !create;
  for (const key of ['address','website','contact']) details[key].required = !create && !unpublished;
  get('settings-error').textContent = '';
  get('save-settings').textContent = create ? 'Create property' : 'Save to draft';
  get('property-title').textContent = create ? 'New property' : 'Property settings';
  get('property-dialog').showModal();
}
get('create').onclick = () => settings(true);
get('settings').onclick = () => settings(false);
details.propertyName.oninput = () => {
  if (!details.slug.disabled && details.slug.value === details.slug.dataset.suggested) {
    details.slug.value = details.propertyName.value.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-').slice(0,48).replace(/-$/,'');
    details.slug.dataset.suggested = details.slug.value;
  }
};
get('details').onsubmit = async event => {
  event.preventDefault();
  const values = { name: details.propertyName.value.trim(), address: details.address.value.trim(),
    website: details.website.value, contact: details.contact.value, accent: details.accent.value,
    floorCount: Number(details.floorCount.value), ...(!get('share-units').hidden ? {contactUnits:details.contactUnits.checked} : {}) };
  get('save-settings').disabled = true;
  try {
    for (const key of ['website','contact']) if (values[key]) values[key] = new URL(values[key]).href;
    if (!details.slug.disabled) {
      const slug = details.slug.value;
      const response = await fetch(`/admin/properties/${slug}/catalog.json`, {
        method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ property:{...values,plans:{},maps:{}},units:[] }),
      });
      if (!response.ok) throw new Error((await response.json()).error);
      location.assign(`/admin/${slug}/`);
      return;
    }
    if (Object.keys(property.maps).some(floor => Number(floor) > values.floorCount)) throw new Error('A higher floor has an uploaded map.');
    validateCatalog(draft,{...property,...values});
    Object.assign(property,values);
    configure();
    refresh(draft);
    get('property-dialog').close();
  } catch (error) { get('settings-error').textContent = error.message; }
  finally { get('save-settings').disabled = false; }
};

get('add-plan').onclick = () => get('plan-file').click();
get('plan-file').onchange = async event => {
  const file = event.target.files[0];
  if (!file) return;
  event.target.value = '';
  get('editor').inert = true;
  get('add-plan').textContent = 'Uploading…';
  try {
    const key = await upload(endpoint,file,'plan');
    const title = file.name.replace(/\.[^.]+$/,'').trim().slice(0,64) || 'New plan';
    property.plans[key] = title;
    fields.plan.add(new Option(title,key));
    fields.plan.value = key;
    fields.plan.onchange();
    refresh(draft);
  } catch (error) { get('error').textContent = error.message; }
  finally { get('editor').inert = false; get('add-plan').textContent = 'Upload new plan'; }
};
get('map-upload').onclick = () => {
  get('map-level').value = get('level').value || 1;
  get('map-dialog').showModal();
};
get('upload-map').onsubmit = async event => {
  event.preventDefault();
  get('upload-map').inert = true;
  try {
    const floor = get('map-level').value;
    property.maps[floor] = await upload(endpoint,get('map-file').files[0],'map');
    refresh(draft);
    get('map-file').value = '';
    get('map-dialog').close();
  } catch (error) { alert(error.message); }
  finally { get('upload-map').inert = false; }
};

async function start() {
  const listing = await fetch('/admin/properties', { cache:'no-store' });
  if (!listing.ok) throw new Error('Unavailable');
  const { manager, properties } = await listing.json();
  get('create').hidden = !manager;
  if (!properties.length) {
    get('message').textContent = 'No properties are assigned to your login. Contact your portfolio administrator.';
    return;
  }
  if (!id) return location.replace(`/admin/${properties[0].id}/`);
  if (!properties.some(item => item.id === id)) throw new Error('Unavailable');
  properties.forEach(item => get('property').add(new Option(`${item.name}${item.unpublished ? ' · Draft' : ''}`,item.id)));
  get('property').hidden = false;
  get('property').value = id;
  get('view').href = `/${id}/`;
  const response = await fetch(`${endpoint}/catalog.json`, { cache: 'no-store' });
  if (!response.ok) throw new Error('Unavailable');
  const catalog = await response.json();
  originalProperty = catalog.property;
  property = structuredClone(originalProperty);
  unpublished = catalog.unpublished;
  const savedStep = location.hash.slice(1);
  step = !property.preset && steps.includes(savedStep) ? savedStep : unpublished ? 'maps' : '';
  configure();
  version = catalog.version;
  original = validateCatalog(catalog.units,property).sort(byNumber);
  refresh(original);
  get('workspace').hidden = false;
  get('message').hidden = true;
  get('add').disabled = false;
}
start().catch(() => {
  get('message').textContent = 'Could not load the catalog. Check your Cloudflare Access login or start the local admin server, then reload.';
});
