const query = new URLSearchParams(location.search);
const explorer = document.querySelector('property-floor-plans');
explorer.setAttribute('property', location.pathname.split('/')[1]);
explorer.toggleAttribute('standalone', !query.has('embed'));
explorer.addEventListener('plans-ready', event => { document.title = `Floor Plans | ${event.detail.name}`; });
await import('./floor-plans/index.js');
