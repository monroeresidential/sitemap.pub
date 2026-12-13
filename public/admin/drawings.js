import { floors, levelName } from '../floor-plans/catalog.js';
import { uploadDrawing } from './media.js';

const get = id => document.getElementById(id);
const vendor = filename => new URL(`./vendor/${filename}`, import.meta.url).href;
const fullPage = [0, 0, 1, 1];

async function pagesFor(file, documents) {
  const name = file.name.replace(/\.[^.]+$/, '').trim().slice(0, 54) || 'Plan';
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    if (file.size > 64000000) throw new Error('Choose a PDF under 64 MB.');
    const pdf = await import('./vendor/pdf.min.mjs');
    pdf.GlobalWorkerOptions.workerSrc = vendor('pdf.worker.min.mjs');
    const task = pdf.getDocument({ data: await file.arrayBuffer(), standardFontDataUrl: vendor('standard_fonts/'),
      cMapUrl: vendor('cmaps/'), wasmUrl: vendor('wasm/'), useWasm: false, disableFontFace: true });
    documents.push(task);
    const document = await task.promise;
    return Array.from({ length: document.numPages }, (_, index) => ({
      name: document.numPages > 1 ? `${name}-${index + 1}` : name,
      label: `${file.name} · Page ${index + 1}`,
      async draw(canvas) {
        const page = await document.getPage(index + 1);
        const size = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: 3000 / Math.max(size.width, size.height) });
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        try { await page.render({ canvas, viewport }).promise; }
        finally { page.cleanup(); }
      },
    }));
  }
  if (!['image/png','image/jpeg','image/webp'].includes(file.type) || file.size > 16000000) {
    throw new Error('Choose PDFs under 64 MB or PNG, JPEG or WebP images under 16 MB.');
  }
  return [{ name, label: file.name, async draw(canvas) {
    const source = await createImageBitmap(file);
    const ratio = Math.min(1, 3600 / Math.max(source.width,source.height));
    canvas.width = Math.round(source.width * ratio);
    canvas.height = Math.round(source.height * ratio);
    const context = canvas.getContext('2d');
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    source.close();
  } }];
}

function cropDrawing(source, crop, trim) {
  let [left, top, right, bottom] = crop.map((value, index) => Math.round(value * (index % 2 ? source.height : source.width)));
  if (trim) {
    const width = right - left;
    const height = bottom - top;
    const { data } = source.getContext('2d').getImageData(left, top, width, height);
    let start = width, end = 0, first = height, last = 0;
    for (let pixel = 0; pixel < data.length; pixel += 4) {
      if (Math.min(data[pixel], data[pixel + 1], data[pixel + 2]) > 241) continue;
      const column = (pixel / 4) % width;
      const row = Math.floor(pixel / 4 / width);
      start = Math.min(start, column);
      end = Math.max(end, column + 1);
      first = Math.min(first, row);
      last = Math.max(last, row + 1);
    }
    if (start >= end) throw new Error('No drawing found in the crop.');
    right = left + end;
    bottom = top + last;
    left += start;
    top += first;
  }
  const output = document.createElement('canvas');
  output.width = right - left;
  output.height = bottom - top;
  output.getContext('2d').drawImage(source, -left, -top);
  return output;
}

export async function prepareDrawings(files, kind, property, endpoint, firstFloor, commit) {
  const dialog = get('crop-dialog');
  const sheet = get('sheet');
  const select = get('page');
  const submit = get('import-drawings');
  const status = get('crop-status');
  const source = document.createElement('canvas');
  const maps = kind === 'map';
  const documents = [];
  const pages = [];
  let current;
  let origin;

  function busy(value) {
    get('crop-tools').inert = value;
    submit.disabled = value;
    dialog.querySelectorAll('[data-cancel]').forEach(button => button.disabled = value);
  }
  function paint() {
    const context = sheet.getContext('2d');
    const width = sheet.width, height = sheet.height;
    const [left, top, right, bottom] = current.crop;
    context.drawImage(source, 0, 0, width, height);
    context.fillStyle = '#211e1999';
    context.beginPath();
    context.rect(0, 0, width, height);
    context.rect(left * width, top * height, (right - left) * width, (bottom - top) * height);
    context.fill('evenodd');
    context.lineWidth = 3;
    context.strokeStyle = '#a44930';
    context.strokeRect(left * width, top * height, (right - left) * width, (bottom - top) * height);
  }
  function update() {
    const selected = pages.filter(page => page.include);
    submit.textContent = `Import ${selected.length} ${maps ? 'map' : 'plan'}${selected.length === 1 ? '' : 's'}`;
    submit.disabled = !selected.length || !current;
    pages.forEach((page, index) => {
      select.options[index].textContent = `${page.include ? '✓' : '–'} ${page.label}`;
    });
  }
  async function show(index) {
    busy(true);
    status.textContent = 'Opening drawing…';
    select.selectedIndex = index;
    current = pages[index];
    get('include').checked = current.include;
    get('target-name').value = current.name;
    get('target-floor').value = current.floor;
    get('previous-page').disabled = index === 0;
    get('next-page').disabled = index === pages.length - 1;
    try {
      await current.draw(source);
      const scale = Math.min(1, 1440 / Math.max(source.width, source.height));
      sheet.width = Math.round(source.width * scale);
      sheet.height = Math.round(source.height * scale);
      paint();
      status.textContent = '';
    } catch (error) {
      current.include = false;
      get('include').checked = false;
      current = null;
      status.textContent = `Could not open this drawing. ${error.message}`;
    }
    sheet.hidden = !current;
    get('include').disabled = get('full').disabled = get('copy-crop').disabled = !current;
    get('target-name').disabled = get('target-floor').disabled = get('only-page').disabled = !current;
    busy(false);
    update();
  }
  function position(event) {
    const rect = sheet.getBoundingClientRect();
    const limit = value => Math.min(1, Math.max(0, value));
    return [limit((event.clientX - rect.left) / rect.width), limit((event.clientY - rect.top) / rect.height)];
  }
  sheet.onpointerdown = event => {
    if (!event.isPrimary) return;
    sheet.setPointerCapture(event.pointerId);
    origin = position(event);
  };
  sheet.onpointermove = event => {
    if (!origin || !event.isPrimary) return;
    const [column, row] = position(event);
    if (Math.abs(column - origin[0]) < .01 || Math.abs(row - origin[1]) < .01) return;
    current.crop = [Math.min(origin[0], column), Math.min(origin[1], row), Math.max(origin[0], column), Math.max(origin[1], row)];
    paint();
  };
  sheet.onlostpointercapture = () => { origin = null; };
  get('full').onclick = () => { current.crop = fullPage; paint(); };
  get('copy-crop').onclick = () => {
    pages.forEach(page => page.crop = current.crop);
    status.textContent = `Crop applied to all ${pages.length} drawings.`;
  };
  get('only-page').onclick = () => {
    pages.forEach(page => page.include = page === current);
    get('include').checked = true;
    update();
  };
  get('include').onchange = event => { current.include = event.target.checked; update(); };
  get('target-name').oninput = event => { current.name = event.target.value.trim(); };
  get('target-floor').onchange = event => { current.floor = Number(event.target.value); };
  get('previous-page').onclick = () => show(select.selectedIndex - 1);
  get('next-page').onclick = () => show(select.selectedIndex + 1);
  select.onchange = () => show(select.selectedIndex);

  submit.onclick = async () => {
    const selected = pages.filter(page => page.include);
    const names = new Set(maps ? [] : Object.values(property.plans).map(name => name.toUpperCase()));
    for (const page of selected) {
      const key = maps ? page.floor : page.name.toUpperCase();
      if (!key || names.has(key)) {
        await show(pages.indexOf(page));
        status.textContent = maps ? 'Choose a different floor for each drawing.' : 'Give each plan a unique name.';
        return;
      }
      names.add(key);
    }
    if (maps && selected.some(page => property.maps[page.floor]) && !confirm('Replace existing maps? Check the original outlines and pins before publishing.')) return;
    busy(true);
    const uploaded = [];
    try {
      for (const page of selected) {
        status.textContent = `Preparing ${uploaded.length + 1} of ${selected.length} · ${page.label}`;
        await page.draw(source);
        const cropped = cropDrawing(source, page.crop, !maps && get('trim').checked);
        const file = await uploadDrawing(endpoint, cropped, kind);
        cropped.width = 0;
        uploaded.push({ file, floor: page.floor, name: page.name });
      }
      commit(uploaded);
      dialog.close();
    } catch (error) {
      await show(pages.indexOf(selected[uploaded.length] ?? current));
      status.textContent = `Batch not added. ${error.message}`;
    }
  };

  dialog.oncancel = event => { if (get('crop-tools').inert) event.preventDefault(); };
  dialog.onclose = () => {
    source.width = sheet.width = 0;
    documents.forEach(task => task.destroy());
    pages.length = documents.length = 0;
    current = null;
    select.replaceChildren();
  };
  get('crop-tools').hidden = true;
  get('crop-title').textContent = maps ? 'Prepare floor maps' : 'Prepare unit plans';
  get('page-floor').hidden = !maps;
  get('page-name').hidden = get('trim-option').hidden = maps;
  get('target-floor').replaceChildren(...floors(property).map(floor => new Option(levelName(floor),floor)));
  status.textContent = 'Reading files…';
  busy(true);
  dialog.showModal();
  try {
    for (const file of files) {
      pages.push(...await pagesFor(file, documents));
      if (pages.length > 150) throw new Error('Import at most 150 drawings per batch.');
    }
    pages.forEach((page, index) => {
      page.include = !maps || firstFloor + index <= property.floorCount;
      page.floor = Math.min(firstFloor + index, property.floorCount);
      page.crop = fullPage;
      select.add(new Option(page.label, index));
    });
    get('only-page').hidden = get('copy-crop').hidden = pages.length === 1;
    get('crop-tools').hidden = false;
    await show(0);
  } catch (error) {
    busy(false);
    submit.disabled = true;
    status.textContent = error.message;
  }
}
