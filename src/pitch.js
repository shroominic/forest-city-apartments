// The pitch ("why here") and the place popups. All wording and photo choices are in this file.
// Photos and their credits: scripts/make_media.py -> public/media + src/media-credits.json.
// Facts, checked 2026-11-27: Changi ~170 cities / ~100 airlines (Jan 2026); drive ~55 min without border queues;
// home price "from $299 per month" as of 2026-11-27.
import CREDITS from './media-credits.json';
import './pitch.css';
import { LANG, t, t as tr } from './i18n.js';

// `match`: building label on the map. `pin`: data.pins kind. `planned`: not running yet, shown as such.
export const PLACES = {
  clinic: {
    title: 'Longevity Clinic', pin: 'clinic', match: 'Longevity Clinic', look: 14,
    where: 'Klinik 1 Hope Forest City · Starview Bay, Block B4',
    lead: 'Know your numbers where you live: longevity testing at Klinik 1 Hope Forest City.',
    photos: ['clinic-consult', 'ultrasound', 'ct-scanner', 'glucose-app', 'cgm-arm', 'cgm-box', 'redlight-loop', 'red-light', 'clinic-monitor'],
    features: [['🩸', 'Blood panels, 50+ biomarkers'], ['📈', 'Glucose and ketone monitors'], ['🦴', 'DEXA body scan'],
      ['🫀', 'CT calcium score'], ['🩻', 'Ultrasound and MRI'], ['🎗️', 'Multi-cancer blood test'], ['🫁', 'VO2max test'],
      ['🔴', 'Red light therapy'], ['💉', 'Peptides, only on prescription']],
    note: 'Some scans are done at other centres. This is not medical advice.',
  },
  gym: {
    title: 'Gym & Wellness', pin: 'gym', match: 'Gym & Wellness',
    where: 'Marina Hotel, lower wing · Block A',
    lead: 'Train, sweat, recover. All in one place.',
    features: [['🏋️', 'Full gym'], ['🧖', 'Sauna'], ['🧊', 'Ice bath'], ['🔴', 'Red light therapy'], ['🧘', 'Yoga classes'], ['🔥', 'Hyrox classes'], ['👟', 'Running club'], ['🎯', 'Fitness coaching']],
    photos: ['ice-night', 'gym-loop', 'redlight-loop', 'gym-rack', 'ice-baths', 'gym-machines', 'red-light'],
  },
  cowork: {
    title: '24/7 Coworking', pin: 'cowork', match: '24/7 Coworking',
    where: 'Starview Bay, Block A1',
    lead: 'A desk among people who build, a few minutes from your door.',
    photos: ['cowork-desks', 'cowork-floor', 'cowork-pods', 'cowork-meeting', 'cowork-standing', 'cowork-chairs', 'maker'],
    features: [['🕐', 'Open 24/7'], ['🧍', 'Standing desks'], ['📶', '500+ Mbps Wi-Fi'], ['🪑', 'Good office chairs'], ['☕', 'Free coffee'],
      ['🤝', 'Meeting rooms'], ['🎥', 'Content studio'], ['🛠️', 'Maker space']],
  },
  hub: {
    title: 'ZuForestCity', pin: 'hub', match: 'ZuForestCity',
    where: 'Nigella Park, Block B',
    lead: 'The community base: meet your neighbours.',
    photos: ['community-dinner', 'climb-group'],
    planned: [['🎉', 'Community events'], ['🎤', 'Guest speakers'], ['🧑‍🏫', 'Workshops'], ['💻', 'Tech tutorials']],
  },
  transport: {
    title: 'Transportation Hub', pin: 'transport', match: 'Transportation Hub',
    where: 'Block A · bus stop in front of KK Mart',
    lead: 'Singapore by taxi or bus, Kuala Lumpur by coach. Take your passport for Singapore.',
    photos: ['bus', 'second-link', 'checkpoint'],
    routes: [
      { icon: '🚕', title: 'Taxi to Singapore Changi', meta: 'About 1 hour, plus border queues',
        text: 'Only licensed cross-border taxis may do this trip, not private-hire cars. Book ahead.',
        link: ['Official taxi rules (LTA)', 'https://www.lta.gov.sg/content/dam/ltagov/who_we_are/our_work/Point-to-Point-Travel-Options/PDF/FAQs%20on%20P2P%20Enhanced%20Cross-Border%20Services.pdf'] },
      { icon: '🚌', title: 'Bus to Singapore (FC1)', meta: 'About 20 min to the Second Link checkpoint · RM4.50',
        text: 'At the checkpoint, change to CW3 or CW4 (Jurong East), CW6 (Boon Lay) or CW7 (Tuas Link). Immigration adds time.',
        times: [['From Forest City', '05:30 06:30 07:30 08:30 09:30 10:30 11:30 12:30 13:30 14:30 15:30 16:30 17:30 18:30 19:30'],
          ['Back from the checkpoint', '06:00 07:00 08:00 09:00 10:00 11:00 12:00 13:00 14:00 15:00 16:00 17:00 18:00 19:00 20:30']] },
      { icon: '🚍', title: 'Coach to Kuala Lumpur (TBS)', meta: 'About 4 h 40 min · from about RM60',
        text: 'Departures change by day. Check them when you book.',
        link: ['Causeway Link Express', 'https://express.causewaylink.com.my/'] },
      { icon: '🛍️', title: 'Bus to AEON Bukit Indah (FC2)', meta: 'Up to RM4.30 · via Eco Botanic and NSK',
        times: [['From Forest City', '09:00 12:00 14:40 17:30'], ['Back from Bukit Indah', '10:25 13:20 15:50 18:55']] },
      { icon: '✈️', title: 'Senai Airport, Johor (JHB)', meta: 'About 30 to 45 min by car',
        text: 'No direct bus: take a Grab or a taxi.' },
    ],
    note: 'Timetables from public listings, checked 27 November 2026. They change: confirm with Causeway Link before you travel.',
    link: ['Causeway Link: Forest City bus', 'https://www.causewaylink.com.my/forest-city-fc1'],
  },
  home: {
    title: 'Your home base', at: 'Starview Bay',
    where: 'Apartment towers across the island',
    lead: 'Keep a permanent place near SIN, from $299 per month.',
    photos: ['view-loop', 'skyline-now', 'towers'],
  },
  beach: {
    title: 'Beach & gardens', at: 'Gym & Wellness', shift: [-120, -90],
    where: 'South shore',
    lead: 'Sand, palms and sea views towards Singapore.',
    photos: ['view-loop', 'beach-view', 'beach', 'beach-deck', 'garden'],
  },
  food: {
    title: 'Food & shops', at: 'Coastal Commercial Street',
    where: 'Coastal Commercial Street',
    lead: 'Cafés, restaurants and duty-free shops on the island.',
    photos: ['meal-loop', 'meals-fridge', 'shops', 'shops-inside'],
    planned: [['🥗', 'Healthy meals']],
  },
};

const CARDS = [
  ['home', 'Home', 'From $299 per month', 'view-loop'],
  ['cowork', '24/7 Coworking', '500+ Mbps, studio, maker space', 'cowork-desks'],
  ['clinic', 'Longevity Clinic', '50+ biomarkers, CGM, DEXA, MRI', 'clinic-consult'],
  ['gym', 'Gym & Wellness', 'Sauna, ice bath, classes', 'ice-night'],
  ['hub', 'ZuForestCity', 'Your community', 'community-dinner'],
  ['beach', 'Beach & gardens', 'Palms and sea views', 'beach-view'],
  ['food', 'Food & shops', 'Duty-free island', 'meal-loop'],
  ['transport', 'To Changi', 'About 1 hour by taxi', 'second-link'],
];
const BUILDING = [['🥗', 'Healthy meals'], ['🎤', 'Guest speakers'], ['🎉', 'Community events'], ['🧑‍🏫', 'Workshops'], ['💻', 'Tech tutorials']];

// every piece of text passes through t(), so it follows the page language
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = t(text); return e; };
const link = (text, href, cls) => { const a = el('a', cls, text); a.href = href; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a; };
const img = (name, alt, eager) => { const c = CREDITS[name]; const i = el('img'); i.src = `media/${name}.jpg`; i.alt = alt ? t(alt) : ''; i.width = c.w; i.height = c.h; if (!eager) i.loading = 'lazy'; i.decoding = 'async'; return i; };
const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function media(name, alt) {
  const c = CREDITS[name];
  if (!c.video) { const i = img(name, alt, true); if (c.h > c.w) i.classList.add('tall'); return i; }
  const v = el('video'); v.muted = true; v.loop = true; v.playsInline = true; v.autoplay = !still; v.controls = still;
  v.poster = `media/${name}.jpg`; v.src = `media/${name}.mp4`; v.setAttribute('aria-label', t(alt));
  if (c.h > c.w) v.classList.add('tall');
  return v;
}
const credit = (name) => (CREDITS[name].by ? link(CREDITS[name].by, CREDITS[name].url, 'ph-credit') : '');
const withIcon = (li, icon, text) => { const i = el('span', 'ico', icon); i.setAttribute('aria-hidden', 'true'); li.append(i, el('span', '', text)); return li; };
const chips = (items) => { const u = el('ul', 'chips-planned'); for (const [icon, t] of items) u.append(withIcon(el('li'), icon, t)); return u; };
function route(r) {
  const box = el('article', 'route');
  const head = el('div'); head.append(el('h4', '', r.title), el('p', 'meta', r.meta));
  const i = el('span', 'ico', r.icon); i.setAttribute('aria-hidden', 'true');
  box.append(i, head);
  if (r.text) head.append(el('p', '', r.text));
  if (r.times) {
    const d = el('details'); d.append(el('summary', '', 'Timetable'));
    for (const [label, list] of r.times) {
      const u = el('ul', 'times'); for (const t of list.split(' ')) u.append(el('li', '', t));
      d.append(el('p', 'dir', label), u);
    }
    head.append(d);
  }
  if (r.link) head.append(link(r.link[0] + ' ↗', r.link[1], 'more'));
  return box;
}

function shell(id, label) {
  const d = el('dialog', 'sheet'); d.id = id; d.setAttribute('aria-label', t(label));
  const x = el('button', 'sheet-x', '×'); x.type = 'button'; x.setAttribute('aria-label', t('Close')); x.addEventListener('click', () => d.close());
  const body = el('div', 'sheet-body');
  d.append(x, body);
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });   // the dimmed area outside
  document.body.append(d);
  return { d, body };
}

/** `openJoin()` shows the sign-up popup; `focus(placeId)` moves the map to a place; `blur()` moves it back. */
export function initPitch({ openJoin, focus, blur }) {
  const place = shell('place', 'Place');
  // X, Escape or a click outside. (The event comes later than close(), so a switch to another place is skipped.)
  place.d.addEventListener('close', () => { if (!place.d.open) blur(); });
  const pitch = shell('pitch', 'Why Forest City');
  const closeAll = () => { place.d.close(); pitch.d.close(); };
  const joinButton = (text) => { const b = el('button', 'cta primary', text); b.type = 'button'; b.addEventListener('click', () => { closeAll(); openJoin(); }); return b; };

  function openPlace(id) {
    const p = PLACES[id];
    if (!p) return;
    closeAll();
    focus(id);
    const b = place.body;
    b.textContent = '';
    const stage = el('figure', 'stage'), thumbs = el('div', 'thumbs');
    const show = (name) => {
      stage.textContent = '';
      stage.append(media(name, p.title), credit(name));
      for (const t of thumbs.children) t.classList.toggle('on', t.dataset.name === name);
    };
    for (const name of p.photos) {
      const t = el('button'); t.type = 'button'; t.dataset.name = name; t.setAttribute('aria-label', tr('Show photo'));
      t.append(img(name, '', false)); if (CREDITS[name].video) t.classList.add('loop'); t.addEventListener('click', () => show(name)); thumbs.append(t);
    }
    b.append(stage);
    if (p.photos.length > 1) b.append(thumbs);
    const text = el('div', 'place-text');
    text.append(el('h2', '', p.title), el('p', 'where', p.where), el('p', 'lead', p.lead));
    if (p.features) { const u = el('ul', 'feats'); for (const [icon, t] of p.features) u.append(withIcon(el('li'), icon, t)); text.append(u); }
    if (p.routes) { for (const r of p.routes) text.append(route(r)); }
    if (p.planned) text.append(el('h3', '', 'Planned here'), chips(p.planned));
    if (p.note) text.append(el('p', 'note', p.note));
    if (p.link) text.append(link(p.link[0] + ' ↗', p.link[1], 'more'));
    text.append(joinButton('Join'));
    b.append(text);
    show(p.photos[0]);
    place.d.showModal();
    place.d.scrollTop = 0;
  }

  let built = false;
  function build() {
    const b = pitch.body;
    const hero = el('header', 'hero');
    const words = el('div', 'hero-words');
    words.append(el('h2', '', 'Your island base, one hour from Singapore Changi.'),
      el('p', '', 'A low-cost home for nomads in Forest City, across the water from Singapore.'), joinButton('Join'));
    hero.append(img('skyline-now', 'The Forest City skyline seen across the water', true), words);

    const stats = el('ul', 'stats');
    for (const [big, small] of [['~1 h', 'by taxi to Changi, plus border queues'], ['170', 'cities from Changi, on about 100 airlines'], ['$299', 'from, per month, for your home base']]) {
      const li = el('li'); li.append(el('strong', '', big), el('span', '', small)); stats.append(li);
    }

    const fly = el('section');
    const map = el('img', 'flights'); map.src = LANG === 'zh' ? 'media/flights-zh.svg' : 'media/flights.svg'; map.alt = t('Map of selected nonstop flights from Singapore Changi to Asia, Europe, Africa, Australia and North America'); map.loading = 'lazy';
    const scroller = el('div', 'flights-wrap'); scroller.append(map);
    fly.append(el('h3', '', 'The world from your door'), scroller, el('p', 'note', 'Selected nonstop routes from Singapore Changi. Check airlines for current schedules.'));

    const life = el('section');
    const reel = el('div', 'reel');
    for (const [name, text] of [['view-loop', 'The view from a balcony'], ['gym-loop', 'The gym'], ['redlight-loop', 'Red light']]) {
      const f = el('figure'); f.append(media(name, text), el('figcaption', '', text)); reel.append(f);
    }
    life.append(el('h3', '', 'Life here'), reel);

    const island = el('section');
    const grid = el('div', 'cards');
    for (const [id, name, line, photo] of CARDS) {
      const c = el('button', 'card-p'); c.type = 'button';
      const label = el('span'); label.append(el('strong', '', name), el('small', '', line));
      c.append(img(photo, '', false), label);
      c.addEventListener('click', () => openPlace(id));
      grid.append(c);
    }
    island.append(el('h3', '', 'Everything on one island'), grid, el('p', 'note', 'Tap a card to see it on the map.'));

    const next = el('section');
    next.append(el('h3', '', 'What we are building'), chips(BUILDING), el('p', 'note', 'Planned. Join to hear when each one starts.'), joinButton('Join'));

    const credits = el('details', 'ph-credits'); credits.append(el('summary', '', 'Photo credits'));
    const list = el('ul');
    for (const c of Object.values(CREDITS).filter((x) => x.by)) { const li = el('li'); li.append(link(c.by, c.url)); list.append(li); }
    credits.append(list);
    const footer = document.querySelector('#credits');      // map data credits and the language button
    footer.insertBefore(credits, footer.querySelector('#lang'));
    b.append(hero, stats, life, fly, island, next, footer);
  }

  function openPitch() {
    if (!built) { build(); built = true; }
    closeAll();
    pitch.d.showModal();
    pitch.d.scrollTop = 0;
  }

  return {
    openPlace,
    openPitch,
    placeByPin: (kind) => Object.keys(PLACES).find((k) => PLACES[k].pin === kind),
    placeByLabel: (label) => Object.keys(PLACES).find((k) => PLACES[k].match === label),
  };
}
