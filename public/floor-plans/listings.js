const origin = 'https://tetonflats.com';
const addresses = ['100', '70', '40', '10'];

export function validTetonUnit({ number, building }) {
  const value = Number(number);
  return Number.isInteger(value) && value >= 1 && value <= 72 && String(value) === number &&
    building === addresses[Math.floor((value - 1) / 18)];
}

export async function loadListings(units) {
  try {
    const response = await fetch(`${origin}/api/listings`, { credentials:'omit', signal:AbortSignal.timeout(6000) });
    if (!response.ok) return null;
    const { listings, count } = await response.json();
    if (!Array.isArray(listings) || listings.length !== count) return null;
    const inventory = new Map(units.filter(validTetonUnit).map(unit => [unit.number, unit]));
    const offers = new Map();
    for (const listing of listings) {
      const url = new URL(listing.detail_url);
      const number = /^\/availability\/unit-(\d+)\/?$/.exec(url.pathname)?.[1];
      if (url.origin !== origin || !number) return null;
      const unit = inventory.get(number);
      if (!unit || unit.beds !== listing.bedrooms || unit.baths !== listing.bathrooms || unit.area !== listing.square_feet) continue;
      const rent = listing.market_rent;
      const price = Number.isFinite(rent) && rent > 0 ?
        `${rent.toLocaleString('en-US', { style:'currency', currency:'USD', minimumFractionDigits:Number.isInteger(rent) ? 0 : 2 })}/mo` : 'Ask for rent';
      const text = listing.available_text?.trim();
      const now = /^(available )?now$/i.test(text);
      const date = Date.parse(listing.available_date);
      const when = Number.isFinite(date) ? new Date(date).toLocaleDateString('en-US', { month:'short', day:'numeric', timeZone:'UTC' }) : text;
      const status = now ? 'Available now' : when ? `Available ${when.replace(/^available\s+/i, '')}` : 'Check move-in date';
      const takeover = /\blease takeover\b/i.test(listing.marketing_title);
      const order = now ? -Infinity : Number.isFinite(date) ? date : Number.MAX_SAFE_INTEGER;
      offers.set(number, { price, status, takeover, order, href:origin + url.pathname });
    }
    return count && !offers.size ? null : offers;
  } catch {
    return null;
  }
}
