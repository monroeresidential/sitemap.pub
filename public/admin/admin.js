import { areaLabel, bathLabel, bedrooms, byNumber, drawing, icon, media } from '../floor-plans/ui.js';
import { floors, levels, levelName, onLevel, validateCatalog } from '../floor-plans/catalog.js';
import { upload } from './media.js';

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

for (const node of document.querySelectorAll('[data-icon]')) node.innerHTML = icon(node.dataset.icon, 18);
bedrooms.forEach((label, index) => fields.beds.add(new Option(label, index)));

function configure() {
  get('property-name').textContent = `${property.name} / Admin`;
  get('map-upload').hidden = !!property.preset;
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
  return property.preset ? `${floor}${slot.slice(1)}` : 'Pinned';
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
    <span class="level">${levelName(unit.floor)}${unit.duplex ? ' · Duplex' : ''}</span>
    <span class="layout">${bedrooms[unit.beds]} · ${bathLabel(unit)}</span>
    <span class="size">${areaLabel(unit)}</span>
    <span class="position">${position(unit.floor, unit.slot)}</span>
    <button class="status" data-toggle="${unit.number}" aria-label="Visible to visitors: unit ${unit.number}" aria-pressed="${unit.visible}">${unit.visible ? 'Visible' : 'Hidden'}</button>
    <button class="edit" data-edit="${unit.number}" aria-label="Edit unit ${unit.number}">Edit</button>
  </div>`).join('') || '<p class="empty">No units match these filters.</p>';
}

function refresh(units) {
  draft = validateCatalog(units,property).sort(byNumber);
  changed = JSON.stringify(original) !== JSON.stringify(draft) || JSON.stringify(originalProperty) !== JSON.stringify(property);
  get('publish').disabled = !changed;
  get('reset').hidden = !changed;
  get('state').textContent = changed ? 'Unpublished changes · Keep this tab open' : 'All changes published';
  render();
}

function hint() {
  if (!get('pin').hidden) {
    get('hint').textContent = 'Click the floor map to place a pin, or use the arrow keys to adjust it.';
    return;
  }
  const linked = onLevel(property, { floor: Number(fields.floor.value), slot: fields.slot.value, duplex: fields.duplex.checked }, 0);
  get('hint').textContent = !fields.slot.value ? 'This unit will appear in the list without a map position.' : linked ?
    'This duplex will appear on Floor 1 and in the basement.' : 'Map positions use the original numbers on the building drawings.';
}

function slots(selected) {
  const floor = Number(fields.floor.value);
  const occupied = new Set(draft.filter(unit => unit.number !== editing?.number && unit.floor === floor).map(unit => unit.slot));
  fields.slot.replaceChildren(new Option('List only',''));
  get('pin').hidden = !property.maps[floor];
  get('slot-label').hidden = !property.preset;
  for (const slot of Object.keys(property.preset?.levels[floor] || {})) {
    if (!occupied.has(slot)) fields.slot.add(new Option(position(floor,slot), slot));
  }
  if (property.maps[floor]) {
    get('pin-image').src = media(property,property.maps[floor],true);
    setPin(selected);
  } else fields.slot.value = selected;
  hint();
}

function setPin(slot) {
  fields.slot.replaceChildren(new Option('Pin',slot));
  get('dot').hidden = !slot;
  if (slot) {
    const [column,row] = slot.split(',').map(Number);
    get('dot').style.left = `${column/9.6}%`;
    get('dot').style.top = `${row/6.4}%`;
  }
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
  const [column,row] = (fields.slot.value || '480,320').split(',').map(Number);
  place(column+movement[0],row+movement[1]);
};
get('clear-pin').onclick = () => setPin('');
fields.plan.onchange = () => {
  get('preview').hidden = !fields.plan.value;
  if (fields.plan.value) get('preview').src = drawing(property,{plan:fields.plan.value},true,true);
};
fields.floor.onchange = () => slots(editing?.floor === Number(fields.floor.value) ? editing.slot : '');
fields.duplex.onchange = fields.slot.onchange = hint;

function edit(unit) {
  editing = unit;
  get('editor-title').textContent = unit ? `Edit Unit ${unit.number}` : 'Add unit';
  get('delete').hidden = !unit;
  get('error').textContent = '';
  fields.number.value = unit?.number ?? '';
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
    number: fields.number.value.toUpperCase(), floor: Number(fields.floor.value),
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
  if (!confirm('Discard all changes since the last publication?')) return;
  property = structuredClone(originalProperty);
  configure();
  refresh(original);
};

function download(name, units) {
  const anchor = document.createElement('a');
  anchor.download = name;
  anchor.href = URL.createObjectURL(new Blob([JSON.stringify(units, null, 2)], {type:'application/json'}));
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

get('publish').onclick = async () => {
  if (!draft.some(unit => unit.visible) && !confirm('Publish an empty unit list?')) return;
  get('workspace').inert = true;
  get('add').disabled = true;
  get('state').textContent = 'Publishing…';
  try {
    const response = await fetch(`${endpoint}/catalog.json`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json', 'If-Match': version }, body: JSON.stringify({ property, units: draft }),
    });
    const result = await response.json();
    if (!response.ok || !result.version) throw new Error(result.error || 'Could not publish.');
    original = draft;
    originalProperty = structuredClone(property);
    get('property').selectedOptions[0].textContent = property.name;
    version = result.version;
    refresh(original);
  } catch (error) {
    get('state').textContent = 'Not published';
    alert(`Your draft is still open. ${error.message}`);
  } finally {
    get('workspace').inert = false;
    get('add').disabled = false;
  }
};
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
  if (create && changed) return alert('Publish or discard changes before creating another property.');
  const current = create ? {} : property;
  details.slug.value = current.id || '';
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
  get('settings-error').textContent = '';
  get('save-settings').textContent = create ? 'Create property' : 'Save to draft';
  get('property-title').textContent = create ? 'New property' : 'Property settings';
  get('property-dialog').showModal();
}
get('create').onclick = () => settings(true);
get('settings').onclick = () => settings(false);
get('details').onsubmit = async event => {
  event.preventDefault();
  const values = { name: details.propertyName.value.trim(), address: details.address.value.trim(),
    website: details.website.value, contact: details.contact.value, accent: details.accent.value,
    floorCount: Number(details.floorCount.value), ...(!get('share-units').hidden ? {contactUnits:details.contactUnits.checked} : {}) };
  get('save-settings').disabled = true;
  try {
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
  properties.forEach(item => get('property').add(new Option(item.name,item.id)));
  get('property').hidden = false;
  get('property').value = id;
  get('view').href = `/${id}/`;
  get('view').hidden = false;
  const response = await fetch(`${endpoint}/catalog.json`, { cache: 'no-store' });
  if (!response.ok) throw new Error('Unavailable');
  const catalog = await response.json();
  originalProperty = catalog.property;
  property = structuredClone(originalProperty);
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
