export const validId = id => typeof id === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(id);
export const validNumber = number => typeof number === 'string' && /^[A-Z0-9][A-Z0-9-]{0,5}$/.test(number);
export const validColor = color => typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color);

export function validatePalette(palette) {
  if (!palette || typeof palette !== 'object' || Array.isArray(palette)) throw new Error('Invalid property palette.');
  for (const [role, color] of Object.entries(palette)) {
    if (!/^(ink|paper|line|accent-hover|beds-[0-4])$/.test(role) || !validColor(color)) {
      throw new Error('Check the property palette roles and six-digit hex colors.');
    }
  }
  return palette;
}

export const floors = property => Array.from({ length: property.floorCount }, (_, index) => index + 1);
export const levels = property => property.preset?.levels[0] ? [0, ...floors(property)] : floors(property);
export const levelName = floor => floor === 0 ? 'Basement' : `Floor ${floor}`;
export const onLevel = (property, unit, floor) => unit.floor === floor ||
  (unit.duplex && (floor === 0 && unit.floor === 1 && Object.hasOwn(property.preset?.levels[0] || {}, unit.slot) ||
    floor === unit.floor + 1 && Object.hasOwn(property.outlines?.[floor] ?? {}, unit.slot)));

export function buildingIds(property) {
  const leftEdge = id => Math.min(...property.buildings[id].map(([column]) => column));
  return Object.keys(property.buildings ?? {}).sort((first, second) => leftEdge(first) - leftEdge(second));
}

export function validPin(slot) {
  if (!/^\d{1,3},\d{1,3}$/.test(slot)) return false;
  const [column, row] = slot.split(',').map(Number);
  return column >= 55 && column <= 905 && row >= 32 && row <= 608 && slot === `${column},${row}`;
}

export function validateOutlines(outlines = {}, maps) {
  const result = {};
  for (const [floor, shapes] of Object.entries(outlines)) {
    if (!Object.hasOwn(maps, floor)) throw new Error('Upload a map before tracing outlines.');
    result[floor] = {};
    for (const [name, points] of Object.entries(shapes)) {
      if (!validNumber(name)) throw new Error('Use up to six letters, digits or hyphens for the position.');
      if (!Array.isArray(points) || points.length < 3 || points.length > 100 || points.some(point =>
        !Array.isArray(point) || point.length !== 2 || !Number.isInteger(point[0]) || !Number.isInteger(point[1]) ||
        point[0] < 0 || point[0] > 960 || point[1] < 0 || point[1] > 640)) {
        throw new Error(`Position ${name}: mark 3–100 corners on the map.`);
      }
      const area = points.reduce((total, [column,row], index) => {
        const next = points[(index + 1) % points.length];
        return total + column * next[1] - row * next[0];
      }, 0);
      if (Math.abs(area) < 2) throw new Error(`Position ${name}: trace around the unit in order.`);
      result[floor][name] = points;
    }
  }
  return result;
}

export function validateBuildings(buildings) {
  const shapes = validateOutlines({site: buildings}, {site: true}).site;
  if (!Object.keys(shapes).length) throw new Error('Mark at least one building on the site plan.');
  return shapes;
}

export function validateCatalog(units, property) {
  if (!Array.isArray(units) || units.length > 1000) throw new Error('Expected a list of up to 1,000 units.');
  const numbers = new Set();
  const occupied = new Set();
  return units.map((unit, index) => {
    const { number, floor, plan, slot, beds, baths, area, duplex, visible, building } = unit || {};
    if (!validNumber(number)) {
      throw new Error(`Entry ${index + 1}: enter a unit number with up to six letters, digits or hyphens.`);
    }
    if (numbers.has(number)) throw new Error(`Unit ${number} already exists.`);
    numbers.add(number);
    if (property.buildings && (typeof building !== 'string' || !Object.hasOwn(property.buildings, building))) {
      throw new Error(`Unit ${number}: choose a building.`);
    }
    if (!Number.isInteger(floor) || floor < 1 || floor > property.floorCount || typeof plan !== 'string' ||
        !(property.preset?.plans.includes(plan) || Object.hasOwn(property.plans, plan))) {
      throw new Error(`Unit ${number}: choose a floor and a plan.`);
    }
    if (slot !== '') {
      const slots = property.preset?.levels[floor] ?? property.outlines?.[floor] ?? {};
      if (typeof slot !== 'string' || !(Object.hasOwn(slots, slot) || (property.maps[floor] && validPin(slot)))) {
        throw new Error(`Unit ${number}: invalid map position.`);
      }
      for (const level of [floor, floor+1]) {
        if (!onLevel(property, unit, level)) continue;
        const position = `${property.buildings ? building : ''}:${level}:${slot}`;
        if (occupied.has(position)) throw new Error(`Unit ${number}: map position is already assigned.`);
        occupied.add(position);
      }
    }
    if (!Number.isInteger(beds) || beds < 0 || beds > 4 || !Number.isInteger(baths * 2) ||
        typeof baths !== 'number' || baths < .5 || baths > 5 ||
        !Number.isInteger(area) || area < 1 || area > 99999 ||
        typeof duplex !== 'boolean' || typeof visible !== 'boolean') {
      throw new Error(`Unit ${number}: check the size, beds, baths and display settings.`);
    }
    return { number, floor, slot, plan, beds, baths, area, duplex, visible, ...(property.buildings ? { building } : {}) };
  });
}
