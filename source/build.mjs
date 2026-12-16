// Assemble page.html + main.js + data/portfolio.json + images dans ../index.html
import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { esc, home, sections } from './render.js';

const C = JSON.parse(await readFile('../data/portfolio.json', 'utf8'));
const { outputFiles } = await build({ entryPoints: ['main.js'], bundle: true, minify: true, format: 'iife', write: false });
const app = outputFiles[0].text.replaceAll('</script', '<\\/script');
const TYPES = { jpg: 'jpeg', png: 'png', webp: 'webp' };
const img = async f => `data:image/${TYPES[f.split('.').pop()]};base64,` + (await readFile('../' + f)).toString('base64');
const photo = await img(C.photo), tasse = await img(C.tasse);
const parts = {
  TITRE: esc(`${C.nom} - Portfolio, ${C.badge}, ${C.ecole} ${C.campus}`), DESCRIPTION: esc(`Portfolio de ${C.nom}. ${C.recherche}`),
  ACCUEIL: home(C, C.photo), RUBRIQUES: Object.entries(sections(C, C.photo)).map(([k, v]) => `<section data-id="${k}" hidden>${v}</section>`).join(''),
  DONNEES: JSON.stringify({ contenu: C, images: { [C.photo]: photo, [C.tasse]: tasse } }).replaceAll('<', '\\u003c'), APP: app,
};
const html = (await readFile('page.html', 'utf8')).replace(/\/\*([A-Z]+)\*\//g, (m, k) => parts[k] ?? m);
await writeFile('../index.html', html);
console.log('index.html mis à jour');
