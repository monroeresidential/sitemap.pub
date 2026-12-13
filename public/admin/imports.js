import { floors, validColor, validateBuildings, validateCatalog, validateOutlines, validatePalette } from '../floor-plans/catalog.js';
import { matchingPosition } from './artwork.js';

export async function importKit(files, endpoint, property, progress) {
  const paths = new Map([...files].map(file => [file.webkitRelativePath.split('/').slice(1).join('/'),file]));
  const manifest = paths.get('setup.json');
  if (!manifest || manifest.size > 400000) throw new Error('Choose the folder containing setup.json (up to 400 KB).');
  const { buildings, floorCount, plans, outlines, units, accent, palette } = JSON.parse(await manifest.text());
  if (!Number.isInteger(floorCount) || floorCount < 1 || floorCount > 99) throw new Error('Check the floor count.');
  const next = { ...property, floorCount, buildings: validateBuildings(buildings), plans: {}, maps: {} };
  if (accent !== undefined) {
    if (!validColor(accent)) throw new Error('Check the accent color in setup.json.');
    next.accent = accent;
  }
  if (palette !== undefined) next.palette = validatePalette(palette);
  const keys = Object.keys(plans);
  if (!keys.length || keys.length > 150 || keys.some(key => !/^[a-z0-9-]+$/.test(key) ||
    typeof plans[key] !== 'string' || !plans[key].trim() || plans[key].length > 64)) throw new Error('Check the plan library.');
  const maps = Object.fromEntries(floors(next).map(floor => [floor,true]));
  next.outlines = validateOutlines(outlines,maps);
  const inventory = validateCatalog(units,{...next,plans,maps});
  async function upload(path, kind = 'map') {
    progress(`Importing ${path}.webp…`);
    const body = new FormData();
    body.append('kind',kind);
    for (const field of kind === 'plan' ? ['image','small'] : ['image']) {
      const filename = `${path}${field === 'small' ? '-small' : ''}.webp`;
      const file = paths.get(filename);
      if (!file || file.size > 4000000) throw new Error(`Missing or oversized image: ${filename}`);
      body.append(field,file);
    }
    const response = await fetch(`${endpoint}/media`,{method:'POST',body});
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Upload failed.');
    return result.file;
  }
  if (!next.logo && paths.has('logo.webp')) next.logo = await upload('logo','logo');
  next.site = await upload('site');
  for (const floor of floors(next)) next.maps[floor] = await upload(`levels/${floor}`);
  const references = new Map();
  for (const key of keys) {
    const file = await upload(`plans/${key}`,'plan');
    next.plans[file] = plans[key];
    references.set(key,file);
  }
  return { property:next, units:inventory.map(unit => ({ ...unit, plan:references.get(unit.plan) })) };
}

export const columns = 'number,floor,plan,beds,baths,area,duplex,visible,slot,building';

export async function readInventory(file, property, draft) {
  if (file.size > 1000000) throw new Error('Choose a CSV under 1 MB.');
  const { data,errors } = window.Papa.parse(await file.text(),{header:true,skipEmptyLines:'greedy',delimiter:',',
    transformHeader: text => text.trim().toLowerCase(), transform: text => text.trim()});
  if (errors.length || !data.length || data.length > 1000) throw new Error(errors[0]?.message || 'Expected 1–1,000 rows.');
  const boolean = (value, fallback) => {
    if (!value) return fallback;
    if (/^(true|yes|1)$/i.test(value)) return true;
    if (/^(false|no|0)$/i.test(value)) return false;
    throw new Error('Enter yes or no for duplex and visible.');
  };
  return data.map((row,index) => {
    if (['number','floor','plan','beds','baths','area'].some(field => !row[field])) {
      throw new Error(`Row ${index+2}: enter number, floor, plan, beds, baths and area.`);
    }
    const matches = Object.keys(property.plans).filter(key => property.plans[key].toUpperCase() === row.plan.toUpperCase());
    if (matches.length !== 1) throw new Error(`Row ${index+2}: match one plan name in the library.`);
    const number = row.number.toUpperCase();
    const floor = Number(row.floor);
    const building = row.building?.toUpperCase() || undefined;
    const slot = row.slot?.toUpperCase() || matchingPosition(property,draft,floor,number,building);
    return { number,floor,plan:matches[0],slot,building,beds:Number(row.beds),baths:Number(row.baths),area:Number(row.area),
      duplex:boolean(row.duplex,false), visible:boolean(row.visible,true) };
  });
}
