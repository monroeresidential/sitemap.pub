import { areaLabel, asset, bathLabel, bedrooms, brand, byNumber, describe, drawing, escapeHTML, icon, loadJSON, propertyAsset } from './ui.js';
import { levelName, levels, onLevel, validId, validateCatalog } from './catalog.js';
import { building, enableZoom } from './map.js';

const sorters = {
  'Unit number': byNumber,
  'Smallest first': (left, right) => left.area - right.area,
  'Largest first': (left, right) => right.area - left.area,
  'Most bedrooms': (left, right) => right.beds - left.beds,
};

function options(values) {
  return values.map(([value, label]) => `<option value="${value}">${label}</option>`).join('');
}

function dropdown(name, symbol, label, choices) {
  return `<label class="select ${name}">${icon(symbol, 19)}
    <select name="${name}" aria-label="${label}">${options([['', label], ...choices])}</select>${icon('down', 16)}
  </label>`;
}

function favorite(unit) {
  return `<button class="favorite" data-save="${unit.number}" aria-label="Save unit ${unit.number}">${icon('heart', 22)}</button>`;
}

function card(property, unit) {
  return `<article class="card" data-unit="${unit.number}">
    <button data-open="${unit.number}" class="summary">
      <img src="${drawing(property, unit, true)}" alt="" width="110" height="110" loading="lazy">
      <span class="card-info">
        <span class="unit-name">Unit ${unit.number}</span>
        <span class="facts">${[bedrooms[unit.beds], bathLabel(unit), areaLabel(unit)].join('<i></i>')}</span>
        <span class="plan-link">View floor plan ${icon('arrow', 17)}</span>
      </span>
    </button>${favorite(unit)}
  </article>`;
}

function layout(standalone, units, property) {
  const levelOptions = levels(property);
  const floorControls = levelOptions.length > 5 ?
    `<select name="floor" aria-label="Select floor">${options(levelOptions.map(floor => [floor, levelName(floor)]))}</select>` :
    `<span>${icon('floor')}Floor</span>${levelOptions.map(floor => `<button data-floor="${floor}" aria-label="${levelName(floor)}" title="${levelName(floor)}">${floor || 'B'}</button>`).join('')}`;
  const saved = `<button class="saved" data-saved>${icon('heart',21)}<span>Saved</span> <span class="count"></span></button>`;
  const choices = field => [...new Set(units.map(unit => unit[field]))].sort((left, right) => left - right);
  return `${standalone ? `<header><div class="wrap">${brand(property)}<div class="actions">${saved}
      <a class="cta" data-inquiry>Contact us ${icon('out',17)}</a></div></div></header>
      <div class="hero"><div class="wrap"><h1>Floor Plans</h1>
        <p>${icon('pin',18)}${escapeHTML(property.address)}</p></div></div>` : ''}
    <div class="wrap explorer">
      <div class="toolbar">
        <div class="floors" role="group" aria-label="Floor">
          ${floorControls}
        </div>
        <div class="filters">
          ${dropdown('beds','bed','Bedrooms',choices('beds').map(value => [value, bedrooms[value]]))}
          ${dropdown('baths','bath','Bathrooms',choices('baths').map(value => [value, bathLabel({ baths: value })]))}
          ${dropdown('area','size','Sq ft',[['0','Under 600'],['600','600 – 799'],['800','800 – 999'],['1000','1,000+']])}
        </div>
        <div class="modes" role="group" aria-label="View">
          <button data-view="map">${icon('map',18)}Map</button>
          <button data-view="list">${icon('list',18)}List</button>
        </div>
        ${standalone ? '' : saved}
      </div>
      <div class="results">
        <div class="map-home"><section class="map-panel" aria-label="Interactive floor map"></section></div>
        <section class="list" aria-label="Units">
          <div class="list-header"><h2 aria-live="polite"></h2>
            <label class="select sort">${icon('sort',17)}<select name="sort" aria-label="Sort by">${options(Object.keys(sorters).map(key => [key,key]))}</select>${icon('down',16)}</label>
          </div>
          <div class="filter-state"></div>
          <div class="cards"></div>
        </section>
      </div>
      <div class="end"><p>Floor plans are illustrative. Dimensions and square footage are approximate. Furniture is not included.</p>
        <button data-top>Back to top ${icon('arrow',17)}</button></div>
    </div>
    <dialog class="saved-dialog" aria-label="Saved units"></dialog>
    <dialog class="map-dialog" aria-label="Expanded map"></dialog>
    <dialog class="detail" aria-label="Unit floor plan"></dialog>`;
}

class PropertyFloorPlans extends HTMLElement {
  static observedAttributes = ['property'];
  floor = 1;
  view = 'map';
  saved = new Set();
  root = this.attachShadow({ mode: 'open' });
  find = selector => this.root.querySelector(selector);
  all = selector => this.root.querySelectorAll(selector);

  attributeChangedCallback() {
    if (this.isConnected) this.connectedCallback();
  }

  async connectedCallback() {
    const id = this.getAttribute('property');
    if (this.root.childElementCount && this.loadedId === id) return;
    this.loadedId = id;
    this.savedKey = `floor-plans:${id}:saved`;
    this.saved = new Set();
    this.floor = 1;
    this.view = 'map';
    if (!document.querySelector(`link[rel="stylesheet"][href="${asset('fonts.css')}"]`) && ![...document.styleSheets].some(sheet => sheet.href === asset('fonts.css'))) {
      const fonts = document.createElement('link');
      fonts.rel = 'stylesheet';
      fonts.href = asset('fonts.css');
      document.head.append(fonts);
    }
    this.root.innerHTML = `<link rel="stylesheet" href="${asset('styles.css')}"><div class="app" aria-busy="true">Loading floor plans…</div>`;
    const app = this.find('.app');
    try {
      if (!validId(id)) throw new Error('Invalid property');
      const { property, units } = await loadJSON(`../api/properties/${id}/catalog.json`);
      if (app !== this.find('.app')) return;
      if (property.id !== id) throw new Error('Incorrect property');
      this.property = property;
      this.units = validateCatalog(units, property).filter(unit => unit.visible).sort(byNumber);
      this.floor = this.units.length ? Math.min(...this.units.map(unit => unit.floor)) : 1;
      app.style.setProperty('--rust', property.accent);
      if (property.preset?.hero) app.style.setProperty('--hero', `url("${propertyAsset(property,property.preset.hero)}")`);
    } catch {
      app.innerHTML = '<p>Floor plans could not load. <button>Try again</button></p>';
      app.removeAttribute('aria-busy');
      app.querySelector('button').onclick = () => {
        this.root.replaceChildren();
        this.connectedCallback();
      };
      return;
    }
    try {
      const stored = new Set(JSON.parse(localStorage.getItem(this.savedKey)));
      this.saved = new Set(this.units.filter(unit => stored.has(unit.number)).map(unit => unit.number));
    } catch {}
    app.innerHTML = layout(this.hasAttribute('standalone'), this.units, this.property);
    app.removeAttribute('aria-busy');
    app.onclick = event => this.handleClick(event);
    app.onchange = event => {
      if (event.target.name === 'floor') this.floor = Number(event.target.value);
      this.update(event.target.name !== 'sort');
    };
    for (const type of ['pointerover','pointerout','focusin','focusout']) {
      app.addEventListener(type, event => this.highlight(event, type === 'pointerover' || type === 'focusin'));
    }
    this.find('.map-dialog').onclose = () => this.expandMap(false);
    this.update();
    this.dispatchEvent(new CustomEvent('plans-ready', { detail: { name: this.property.name } }));
  }

  update(rebuildMap = true) {
    const filters = [...this.all('.filters select')].filter(select => select.value !== '');
    this.all('.filters select').forEach(select => select.parentNode.classList.toggle('active', !!select.value));
    const filtered = this.units.filter(unit => filters.every(({name, value}) => {
      if (name === 'area') return unit.area >= Number(value) && unit.area < ({0:600,600:800,800:1000,1000:Infinity})[value];
      return unit[name] === Number(value);
    }));
    const visible = filtered.filter(unit => onLevel(this.property, unit, this.floor)).sort(sorters[this.find('.sort select').value]);
    const hasMap = !!(this.property.preset?.levels[this.floor] || this.property.maps[this.floor]);
    const view = hasMap ? this.view : 'list';
    this.find('.modes').hidden = !hasMap;
    if (this.find('.floors select')) this.find('.floors select').value = this.floor;
    this.all('[data-floor]').forEach(button => button.setAttribute('aria-pressed', Number(button.dataset.floor) === this.floor));
    this.all('[data-view]').forEach(button => button.setAttribute('aria-pressed', button.dataset.view === view));
    this.find('.results').classList.toggle('list-only', view === 'list');
    const panel = this.find('.map-panel');
    if (rebuildMap) {
      panel.innerHTML = view === 'map' ? building(this.property, this.floor, visible) : '';
      if (view === 'map') enableZoom(panel);
    }
    this.find('.list-header h2').textContent = `${visible.length} ${visible.length === 1 ? 'unit' : 'units'}`;
    this.find('.filter-state').innerHTML = filters.length ? '<button data-reset>Clear filters</button>' : '';
    const nextFloor = filtered[0]?.floor;
    this.find('.cards').innerHTML = visible.length ? visible.map(unit => card(this.property, unit)).join('') : `
      <div class="empty"><h3>No matching units on this level</h3>
        ${nextFloor ? `<button class="cta" data-floor="${nextFloor}">See matches on Floor ${nextFloor}</button>` :
          filters.length ? '<button class="cta" data-reset>Show all units on this floor</button>' : '<a class="cta" data-inquiry>Contact us</a>'}</div>`;
    this.renderSaved();
  }

  highlight(event, active) {
    const target = event.target.closest('.footprint, .cards .card');
    if (!target || target.contains(event.relatedTarget)) return;
    const number = target.dataset.open || target.dataset.unit;
    for (const element of this.all(`.footprint[data-open="${number}"], .card[data-unit="${number}"]`)) {
      element.classList.toggle('highlight', active);
    }
    if (target.matches('.footprint')) {
      const caption = this.find('.map-caption');
      caption.hidden = !active;
      if (active) caption.textContent = `Unit ${number}  ·  ${describe(this.units.find(unit => unit.number === number))}`;
    }
  }

  handleClick(event) {
    if (event.target.matches('dialog')) {
      const rect = event.target.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) event.target.close();
      return;
    }
    const button = event.target.closest('button, [data-open]');
    if (!button) return;
    const data = button.dataset;
    if ('close' in data) return button.closest('dialog').close();
    if ('top' in data) return this.find('.toolbar').scrollIntoView({ block: 'start' });
    if ('expandMap' in data) return this.expandMap(!this.find('.map-dialog').open);
    if ('enlarge' in data) {
      const expanded = this.find('.detail').classList.toggle('enlarged');
      button.innerHTML = icon(expanded ? 'shrink' : 'expand');
      button.setAttribute('aria-label', expanded ? 'Restore plan' : 'Enlarge plan');
      return;
    }
    if ('open' in data) return this.openUnit(data.open);
    if ('saved' in data) {
      this.find('.saved-dialog').showModal();
      this.renderSaved();
      this.find('.saved-dialog [data-close]').focus();
      return;
    }
    if ('save' in data) {
      const number = data.save;
      if (!this.saved.delete(number)) this.saved.add(number);
      try { localStorage.setItem(this.savedKey, JSON.stringify([...this.saved])); } catch {}
      this.renderSaved();
      return;
    }
    if ('floor' in data || 'view' in data || 'reset' in data) {
      if ('reset' in data) this.all('.filters select').forEach(select => select.value = '');
      if ('floor' in data) this.floor = Number(data.floor);
      if ('view' in data) this.view = data.view;
      this.update();
      if (!button.isConnected) this.find('.toolbar').scrollIntoView({block:'start'});
    }
  }

  renderSaved() {
    const share = this.property.contactUnits || this.property.preset?.contactUnits;
    const dialog = this.find('.saved-dialog');
    const saved = this.units.filter(unit => this.saved.has(unit.number));
    this.find('.count').textContent = `(${this.saved.size})`;
    this.find('.saved').setAttribute('aria-label', `Saved units (${this.saved.size})`);
    if (dialog.open) {
      const inquiry = share && saved.length ?
        `<a class="cta" data-inquiry>Ask about ${saved.length === 1 ? 'this unit' : 'saved units'} ${icon('arrow',17)}</a>` : '';
      dialog.innerHTML = `<div class="dialog-title"><h2>Saved units</h2><button data-close aria-label="Close saved units">${icon('close')}</button></div>
        ${inquiry}${saved.length ? saved.map(unit => card(this.property, unit)).join('') :
          `<div class="empty">${icon('heart',32)}<h3>No saved units yet</h3><p>Use the heart on a unit to save it here.</p><button class="cta" data-close>Explore units</button></div>`}`;
    }
    this.all('[data-inquiry]').forEach(link => {
      if (!this.property.contact) { link.hidden = true; return; }
      const url = new URL(this.property.contact);
      const numbers = new Set(saved.map(unit => unit.number));
      if (link.dataset.inquiry) numbers.add(link.dataset.inquiry);
      if (share && numbers.size) url.searchParams.set('units', [...numbers].join(','));
      link.href = url.href;
    });
    this.all('[data-save]').forEach(button => {
      const saved = this.saved.has(button.dataset.save);
      button.setAttribute('aria-pressed', saved);
      button.setAttribute('aria-label', `${saved ? 'Unsave' : 'Save'} unit ${button.dataset.save}`);
    });
  }

  expandMap(expand) {
    const dialog = this.find('.map-dialog');
    const panel = this.find('.map-panel');
    const button = panel.querySelector('[data-expand-map]');
    button.innerHTML = icon(expand ? 'shrink' : 'expand');
    button.setAttribute('aria-label', expand ? 'Close expanded map' : 'Expand map');
    if (expand) {
      dialog.append(panel);
      dialog.showModal();
    } else {
      if (dialog.open) return dialog.close();
      this.find('.map-home').append(panel);
    }
    button.focus({preventScroll:true});
  }

  openUnit(number) {
    const unit = this.units.find(item => item.number === number);
    const dialog = this.find('.detail');
    dialog.classList.remove('enlarged');
    dialog.innerHTML = `
      <div class="dialog-title">${favorite(unit)}<button aria-label="Close unit" data-close>${icon('close',23)}</button></div>
      <div class="plan-image">
        <img src="${drawing(this.property, unit)}" alt="Unit ${number} floor plan" width="1800" height="1800">
        <button data-enlarge aria-label="Enlarge plan">${icon('expand')}</button>
      </div>
      <div class="unit-info">
        <div class="kicker">${levelName(unit.floor)}${unit.duplex ? ' &nbsp;·&nbsp; Duplex' : ''}</div>
        <h2>Unit ${number}</h2>
        <div class="specs">
          <span>${icon('bed')}${bedrooms[unit.beds]}</span><span>${icon('bath')}${bathLabel(unit)}</span><span>${icon('size')}${areaLabel(unit)}</span>
        </div>
        <a class="cta" data-inquiry="${number}">Contact us ${icon('out',18)}</a>
        <a class="download" download="${this.property.id}-${number}.webp" href="${drawing(this.property,unit)}">${icon('download',18)}Download floor plan</a>
      </div>`;
    const link = dialog.querySelector('.download');
    if (link.origin !== location.origin) link.onclick = async event => {
      event.preventDefault();
      try {
        const response = await fetch(link.href);
        if (!response.ok) throw new Error();
        const download = document.createElement('a');
        download.download = link.download;
        download.href = URL.createObjectURL(await response.blob());
        download.click();
        setTimeout(() => URL.revokeObjectURL(download.href), 1000);
      } catch { location.assign(link.href); }
    };
    this.renderSaved();
    dialog.showModal();
    dialog.scrollTop = 0;
    dialog.querySelector('[data-close]').focus({ preventScroll: true });
  }
}

if (!customElements.get('property-floor-plans')) customElements.define('property-floor-plans', PropertyFloorPlans);
