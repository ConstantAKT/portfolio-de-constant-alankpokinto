// Transforme data/portfolio.json en HTML. Utilisé par la page et par build.mjs.
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// Seuls les liens http(s) et les fichiers du site sont acceptés.
export const safe = u => /^(https?:\/\/[^\s]+|(assets|documents)\/[\w.-]+)$/i.test(u || '') ? u : '';
const short = u => safe(u).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
const last = u => short(u).split('/').pop();
const ps = cmd => { const [c, ...a] = cmd.split(' '); return `<p class="ps" aria-hidden="true">┌──(<b>constant㉿kali</b>)-[<i>~</i>]<br>└─<b>$</b> <u>${c}</u> <span style="color:var(--ink)">${a.join(' ')}</span></p>`; };
const p = (t, c) => t ? `<p${c ? ` class="${c}"` : ''}>${esc(t)}</p>` : '';
const li = (o, more = '') => `<li class="it">${p(o.periode, 'd')}<h3>${esc(o.titre)}</h3>${p(o.lieu || o.texte)}${more}</li>`;
const link = (u, t, c = '') => safe(u) ? `<a${c} href="${esc(safe(u))}"${c ? ' target="_blank" rel="noopener"' : ''}>${esc(t)}</a>` : '';
const dl = rows => `<dl>${rows.filter(r => r[1]).map(([a, b]) => `<dt>${esc(a)}</dt><dd>${b}</dd>`).join('')}</dl>`;

const ext = s => (s.split('.').pop() || '').toLowerCase();
const media = x => {
  const im = (x.images || []).filter(i => safe(i.src)), fi = (x.fichiers || []).filter(f => safe(f.src));
  return (im.length ? `<div class="shots">${im.map(i => `<button type="button" class="shot" data-src="${esc(i.src)}" data-t="${esc(i.legende)}" aria-label="Agrandir : ${esc(i.legende || x.titre)}"><img src="${esc(i.src)}" alt="" loading="lazy"></button>`).join('')}</div>` : '')
    + (fi.length ? `<div class="files">${fi.map(f => { const e = ext(f.src), n = ext(f.nom) === e ? f.nom : `${f.nom}.${e}`; return `<a href="${esc(f.src)}" ${e === 'pdf' ? 'target="_blank" rel="noopener"' : `download="${esc(n)}"`}><b>${esc(e)}</b><span>${esc(f.nom)}</span>${f.taille ? `<i>${esc(f.taille)}</i>` : ''}</a>`; }).join('')}</div>` : '');
};

export const home = (C, photo) => `${ps('whoami')}<div class="id"><img class="ph" src="${esc(photo)}" width="400" height="485" alt="Portrait de ${esc(C.nom)}"><h1>${esc(C.nom)}</h1></div>${ps('cat recherche.txt')}${p(C.recherche, 't')}<div class="row"><a class="btn" href="#projets">Voir mes projets</a><a class="btn" href="#contact">Me contacter</a></div>`;

export const sections = (C, photo, bio) => ({
  'a-propos': `<h2 class="sr">À propos</h2>${ps('display photo.jpg')}<img class="ph" src="${esc(photo)}" width="400" height="485" alt="">${ps('cat a-propos.txt')}${p(C.apropos, 't')}${ps('cat formation.txt')}<ul>${C.formations.map(f => li(f)).join('')}</ul>${ps('cat infos.txt')}${dl(C.infos.map(i => [i.nom, esc(i.valeur)]))}${bio ? '<div class="row"><a class="btn" href="/biographie">Lire ma biographie</a></div>' : ''}`,
  competences: `<h2 class="sr">Compétences</h2>${ps('cat competences.txt')}<ul>${C.competences.map(c => li(c)).join('')}</ul>`,
  projets: `<h2 class="sr">Projets</h2>${ps('cat projets.txt')}<ul>${C.projets.map(x => li(x, p(x.technos, 'k') + (safe(x.lien) ? `<p>${link(x.lien, 'Voir le projet')}</p>` : '') + media(x))).join('')}</ul>`,
  experiences: `<h2 class="sr">Expériences</h2>${ps('cat experiences.log')}<ul>${C.experiences.map(x => { const m = x.missions.split('\n').map(s => s.trim()).filter(Boolean); return li(x, (m.length ? `<ul>${m.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : '') + media(x)); }).join('')}</ul>`,
  contact: `<h2 class="sr">Contact</h2>${ps('cat contact.txt')}${p(C.contact, 't')}${dl([['E-mail', C.email && `<a href="mailto:${esc(C.email)}">${esc(C.email)}</a>`], ['Téléphone', C.telephone && `<a href="tel:${esc(C.telephone.replace(/[^\d+]/g, ''))}">${esc(C.telephone)}</a>`], ['LinkedIn', link(C.linkedin, last(C.linkedin))], ['GitHub', link(C.github, last(C.github))], ['Site', link(C.site, short(C.site))]])}${ps('ls documents/')}<div class="row">${C.email ? '<button class="btn" id="copy" type="button">Copier l\'adresse</button>' : ''}${link(C.cv, 'Voir mon CV', ' class="btn"')}${link(C.lettre, 'Lettre de motivation', ' class="btn"')}</div>`,
});
