export const validId = id => typeof id === 'string' && /^[a-z][a-z0-9-]{0,47}$/.test(id);
export const floors = property => Array.from({ length: property.floorCount }, (_, index) => index + 1);
export const levels = property => property.preset?.levels[0] ? [0, ...floors(property)] : floors(property);
export const levelName = floor => floor === 0 ? 'Basement' : `Floor ${floor}`;
export const onLevel = (property, unit, floor) => unit.floor === floor ||
  (floor === 0 && unit.floor === 1 && unit.duplex && Object.hasOwn(property.preset?.levels[0] || {}, unit.slot));

export function validPin(slot) {
  if (!/^\d{1,3},\d{1,3}$/.test(slot)) return false;
  const [column, row] = slot.split(',').map(Number);
  return column >= 55 && column <= 905 && row >= 32 && row <= 608 && slot === `${column},${row}`;
}

export function validateCatalog(units, property) {
  if (!Array.isArray(units) || units.length > 1000) throw new Error('Expected a list of up to 1,000 units.');
  const numbers = new Set();
  const occupied = new Set();
  return units.map((unit, index) => {
    const { number, floor, plan, slot, beds, baths, area, duplex, visible } = unit || {};
    if (typeof number !== 'string' || !/^[A-Z0-9][A-Z0-9-]{0,5}$/.test(number)) {
      throw new Error(`Entry ${index + 1}: enter a unit number with up to six letters, digits or hyphens.`);
    }
    if (numbers.has(number)) throw new Error(`Unit ${number} already exists.`);
    numbers.add(number);
    if (!Number.isInteger(floor) || floor < 1 || floor > property.floorCount || typeof plan !== 'string' ||
        !(property.preset?.plans.includes(plan) || Object.hasOwn(property.plans, plan))) {
      throw new Error(`Unit ${number}: choose a floor and a plan.`);
    }
    if (slot !== '') {
      const slots = property.preset?.levels[floor];
      if (typeof slot !== 'string' || !(slots ? Object.hasOwn(slots, slot) : property.maps[floor] && validPin(slot))) {
        throw new Error(`Unit ${number}: invalid map position.`);
      }
      const position = `${floor}:${slot}`;
      if (occupied.has(position)) throw new Error(`Unit ${number}: map position is already assigned.`);
      occupied.add(position);
    }
    if (!Number.isInteger(beds) || beds < 0 || beds > 4 || !Number.isInteger(baths * 2) ||
        typeof baths !== 'number' || baths < .5 || baths > 5 || !Number.isInteger(area) || area < 1 || area > 99999 ||
        typeof duplex !== 'boolean' || typeof visible !== 'boolean') {
      throw new Error(`Unit ${number}: check the size, beds, baths and display settings.`);
    }
    return { number, floor, slot, plan, beds, baths, area, duplex, visible };
  });
}
