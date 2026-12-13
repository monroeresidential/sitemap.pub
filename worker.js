import { createRemoteJWKSet, jwtVerify } from 'jose';
import { validTetonUnit } from './public/floor-plans/listings.js';
import { catalogKey, directory, mediaId, mediaKey, permissions, primary, published, readCatalog, validProperty, validatePublication } from './properties.js';

const privateHeaders = { 'Cache-Control': 'private, no-store' };
const publicHeaders = { 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' };
let accessKeys;

async function authorize(request, env, url) {
  if (env.LOCAL_ADMIN === 'true' && ['127.0.0.1','localhost'].includes(url.hostname)) {
    return { manager: true, allows: () => true };
  }
  const token = request.headers.get('Cf-Access-Jwt-Assertion');
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD || !token) return null;
  const issuer = `https://${env.ACCESS_TEAM_DOMAIN}`;
  try {
    accessKeys ??= createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer));
    const { payload } = await jwtVerify(token, accessKeys, {
      issuer, audience: env.ACCESS_AUD, algorithms: ['RS256'], requiredClaims: ['exp','email'],
    });
    if (typeof payload.email === 'string' && payload.email) return permissions(env, payload.email);
  } catch {}
  return null;
}

function error(message, status) {
  return Response.json({ error: message }, { status, headers: privateHeaders });
}

async function save(request, bucket, id, catalog, unpublished) {
  const create = request.method === 'POST';
  if (request.headers.get('Content-Type') !== 'application/json') return error('Expected JSON.', 415);
  if (create && catalog) return error('This property URL is already in use.', 409);
  if (!create && unpublished && !catalog.unpublished) return error('This property has already launched. Reload before editing.', 409);
  const version = request.headers.get('If-Match');
  const conflict = () => error('Another editor saved changes. Export your draft and reload.', 409);
  if (!create && version !== catalog.version) return conflict();
  const body = await request.text();
  if (body.length > 400000) return error('Catalog too large.', 413);
  let data;
  try {
    data = await validatePublication(bucket, id, JSON.parse(body), catalog?.property, unpublished);
    if (catalog?.unpublished && !unpublished && !data.units.some(unit => unit.visible)) {
      return error('Add at least one visible unit before launching.', 400);
    }
    if (id === 'teton-flats' && !unpublished && !data.units.every(validTetonUnit)) {
      return error('Use unit numbers 1–72 without leading zeros in the correct buildings.', 400);
    }
  } catch (reason) {
    return error(reason.message, 400);
  }
  const onlyIf = new Headers(create || version === '"initial"' ? { 'If-None-Match': '*' } : { 'If-Match': version });
  const stored = await bucket.put(catalogKey(id), JSON.stringify(data), {
    onlyIf, customMetadata: { name: data.property.name, status: unpublished ? 'draft' : 'live' },
  });
  if (!stored) return conflict();
  return Response.json({ version: stored.httpEtag }, { headers: privateHeaders });
}

async function upload(request, bucket, id) {
  let form;
  try { form = await request.formData(); } catch { return error('Expected image upload.', 400); }
  const file = crypto.randomUUID();
  const images = form.get('kind') === 'plan' ? ['image','small'] : ['image'];
  const files = [];
  for (const field of images) {
    const image = form.get(field);
    if (!(image instanceof File) || image.type !== 'image/webp' || image.size > 4000000) return error('Invalid WebP image.', 400);
    const header = new TextDecoder().decode(await image.slice(0,12).arrayBuffer());
    if (!header.startsWith('RIFF') || !header.endsWith('WEBP')) return error('Invalid image header.', 400);
    files.push([mediaKey(id, `${file}${field === 'small' ? '-small' : ''}.webp`), image]);
  }
  await Promise.all(files.map(([key,image]) => bucket.put(key, image.stream())));
  return Response.json({ file }, { headers: privateHeaders });
}

async function imageResponse(bucket, catalog, filename, admin) {
  const file = filename.replace(/(-small)?\.webp$/, '');
  const property = admin ? catalog.property : published(catalog).property;
  if (!mediaId.test(file) || (!admin && !property.plans[file] && property.logo !== file && property.site !== file && !Object.values(property.maps).includes(file))) return error('Unknown image.', 404);
  const object = await bucket.get(mediaKey(property.id, filename));
  if (!object) return error('Unknown image.', 404);
  return new Response(object.body, { headers: {
    'Content-Type': 'image/webp', 'X-Content-Type-Options': 'nosniff',
    ...(admin ? privateHeaders : { ...publicHeaders, 'Cache-Control': 'public, max-age=86400' }),
  } });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;
    const admin = path === '/admin' || path.startsWith('/admin/');
    const bucket = env.CATALOG;
    const access = admin ? await authorize(request, env, url) : null;
    if (admin && !access) return error('Cloudflare Access login required.', 403);
    const reading = ['GET','HEAD'].includes(request.method);
    if (!reading && (!admin || request.headers.get('Origin') !== url.origin)) return error('Publish from the admin page on this site.', 403);
    if (path === '/admin/properties' && reading) {
      return Response.json({ manager: access.manager, properties: await directory(bucket, access) }, { headers: privateHeaders });
    }
    const match = path.match(/^\/(?:admin|api)\/properties\/([^/]+)\/(catalog\.json|draft\.json|media|media\/[a-f0-9-]+(?:-small)?\.webp)$/);
    if (match) {
      const [,id, action] = match;
      if (!validProperty(id)) return error('Choose a different property URL.', 400);
      if (admin && !access.allows(id)) return error('Property access required.', 403);
      const catalog = await readCatalog(bucket, id);
      if (admin && action === 'catalog.json' && request.method === 'POST') {
        if (!access.manager) return error('Portfolio administrator access required.', 403);
        return save(request, bucket, id, catalog, true);
      }
      if (!catalog || (!admin && catalog.unpublished)) return error('Unknown property.', 404);
      if (!reading) {
        if (['catalog.json','draft.json'].includes(action) && request.method === 'PUT') return save(request, bucket, id, catalog, action === 'draft.json');
        if (action === 'media' && request.method === 'POST') return upload(request, bucket, id);
        return error('Method not allowed.', 405);
      }
      if (action.startsWith('media/')) return imageResponse(bucket, catalog, action.slice(6), admin);
      if (action !== 'catalog.json') return error('Unknown resource.', 404);
      return Response.json(admin ? catalog : published(catalog), { headers: admin ? privateHeaders : publicHeaders });
    }
    if (!reading) return error('Method not allowed.', 405);
    if (path === '/') return Response.redirect(new URL(`/${primary}/${url.search}`,url), 302);
    const route = path.match(/^\/(admin\/)?([a-z][a-z0-9-]*)\/?$/);
    if (route && validProperty(route[2])) {
      const id = route[2];
      if (admin && !access.allows(id)) return error('Property access required.', 403);
      if (id !== primary) {
        const entry = await bucket.head(catalogKey(id));
        if (!entry || (!admin && entry.customMetadata?.status === 'draft')) return error('Unknown property.', 404);
      }
      if (!path.endsWith('/')) return Response.redirect(new URL(`${path}/${url.search}`,url), 302);
      return env.ASSETS.fetch(new URL(admin ? '/admin/' : '/',url));
    }
    return env.ASSETS.fetch(request);
  },
};
