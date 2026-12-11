// Generate browser chunks from the same footprint and plan files used by the
// offline inventory and the waitlist. Keep only names and map pins in the index.
import { readFileSync } from 'node:fs';
import { flatMapData } from './flat-map-data.mjs';

const prefix = 'virtual:apartments/';
const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));

function moduleMap(entries, directory) {
  return '{' + Object.keys(entries).map(key =>
    JSON.stringify(key) + ': () => import(' + JSON.stringify(prefix + directory + '/' + key) + ')',
  ).join(',') + '}';
}

export function apartmentChunks() {
  let overview, developments, plans, flatMap;
  return {
    name: 'apartment-chunks',
    buildStart() {
      const scene = read('public/data/scene.json');
      const footprints = read('src/apartments/footprints.json');
      const plates = read('src/apartments/published-plates.json');
      flatMap = flatMapData(scene, footprints);
      overview = {};
      developments = {};
      for (const b of scene.buildings) {
        const footprint = footprints[b.id];
        if (!b.isl || !footprint) continue;
        const label = footprint.street || b.label;
        (overview[label] ??= []).push([b.id, ...footprint.center]);
        (developments[label] ??= {})[b.id] = { ...footprint, publishedPlate: plates[b.id] };
      }
      plans = Object.assign({}, ...['compact-interiors', 'interior-plans', 'nigella-interiors'].map(
        name => read('src/apartments/' + name + '.json'),
      ));
    },
    resolveId(id) {
      if (id.startsWith(prefix)) return '\0' + id;
    },
    load(id) {
      if (!id.startsWith('\0' + prefix)) return;
      const [name, key] = id.slice(prefix.length + 1).split('/');
      if (name === 'overview') {
        return 'export const pins = ' + JSON.stringify(overview) + ';\n' +
          'export const loadDevelopment = ' + moduleMap(developments, 'development') + ';';
      }
      if (name === 'flat-map') return 'export default ' + JSON.stringify(flatMap);
      if (name === 'plans') return 'export default ' + moduleMap(plans, 'plan');
      const data = name === 'development' ? developments[key] : plans[key];
      if (!data) throw Error('Unknown apartment data set ' + id);
      return 'export default ' + JSON.stringify(data);
    },
  };
}
