import { glob, readFile } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { getPlatformProxy } from 'wrangler';
import { catalogKey, mediaKey, validatePublication } from '../properties.js';

async function restore(bucket, snapshot) {
  const folder = dirname(snapshot);
  const id = basename(folder);
  const key = catalogKey(id);
  if (await bucket.head(key)) {
    console.log(`Skipping ${id}: a local catalog already exists.`);
    return;
  }

  const { planIds, ...details } = JSON.parse(await readFile(snapshot, 'utf8'));
  const { plans, units, ...layout } = JSON.parse(await readFile(`${folder}/setup.json`, 'utf8'));
  const property = { ...details, ...layout, plans: {} };
  const onlyIf = new Headers({ 'If-None-Match': '*' });
  async function copyImage(path, file) {
    const image = await readFile(`${folder}/${path}.webp`);
    await bucket.put(mediaKey(id, `${file}.webp`), image, { onlyIf });
  }
  if (property.logo) await copyImage('logo', property.logo);
  if (property.site) await copyImage('site', property.site);
  for (const [floor, file] of Object.entries(property.maps)) await copyImage(`levels/${floor}`, file);
  for (const [plan, title] of Object.entries(plans)) {
    const file = planIds[plan];
    property.plans[file] = title;
    await copyImage(`plans/${plan}`, file);
    await copyImage(`plans/${plan}-small`, `${file}-small`);
  }
  const inventory = units.map(unit => ({ ...unit, plan: planIds[unit.plan] }));
  const catalog = await validatePublication(bucket, id, { property, units: inventory }, null, false);
  const stored = await bucket.put(key, JSON.stringify(catalog), {
    onlyIf, customMetadata: { name: property.name, status: 'live' },
  });
  if (stored) console.log(`Restored ${id}: ${inventory.length} units in local R2.`);
}

const { env, dispose } = await getPlatformProxy({ remoteBindings: false });
try {
  for await (const snapshot of glob('properties/*/snapshot.json')) await restore(env.CATALOG, snapshot);
} finally {
  await dispose();
}
