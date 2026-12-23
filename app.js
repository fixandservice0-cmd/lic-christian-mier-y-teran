/* Motor del perfil: muestra los datos de datos.json, agenda citas y permite editar.
   El diseño vive en index.html y estilo.css; lo propio de cada perfil, en perfil.js. */
(() => {
'use strict';

const P = window.PERFIL || {};
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const ORDEN = [1, 2, 3, 4, 5, 6, 0];

let datos = null;      // lo que se ve publicado
let borrador = null;   // lo que se está editando
let acceso = null;     // acceso.json
let llaveAES = null;   // sale de la contraseña, solo en memoria
let token = null;      // llave de GitHub descifrada, solo en memoria
let fotoNueva = null;  // { base64, url }

/* ---------- utilidades ---------- */
function h(tag, attrs = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else if (k === 'checked') e.checked = true;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...hijos.flat().filter(x => x != null && x !== false));
  return e;
}
const leer = (o, ruta) => ruta.split('.').reduce((a, k) => (a == null ? a : a[k]), o);
function poner(o, ruta, valor) {
  const ks = ruta.split('.');
  const ult = ks.pop();
  const dest = ks.reduce((a, k) => (a[k] ??= {}), o);
  dest[ult] = valor;
}
const limpio = v => String(v ?? '').trim();
const digitos = v => limpio(v).replace(/\D/g, '');
const dos = n => String(n).padStart(2, '0');
const iso = d => `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`;
const minutos = t => { const [a, b] = limpio(t).split(':').map(Number); return a * 60 + (b || 0); };
const horaTexto = min => new Date(2000, 0, 1, Math.floor(min / 60), min % 60)
  .toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' });
const fechaTexto = d => d.toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const nombreCompleto = d => [limpio(d.titulo), limpio(d.nombre)].filter(Boolean).join(' ');

function internacional(tel) {
  const t = limpio(tel), n = digitos(t);
  if (!n) return '';
  if (t.startsWith('+')) return n;
  return n.length === 10 ? '52' + n : n;
}
function urlSegura(u) {
  try {
    const x = new URL(u);
    return x.protocol === 'https:' || x.protocol === 'http:' ? x.href : '';
  } catch { return ''; }
}

let avisoT;
function aviso(texto) {
  let a = $('#aviso');
  if (!a) a = h('div', { id: 'aviso', role: 'status' });
  // dentro del diálogo abierto, para que no quede tapado
  ($('dialog[open]') || document.body).append(a);
  a.textContent = texto;
  a.classList.add('visible');
  clearTimeout(avisoT);
  avisoT = setTimeout(() => a.classList.remove('visible'), 4200);
}
async function copiar(texto, que) {
  try { await navigator.clipboard.writeText(texto); aviso(`${que} copiado`); }
  catch { aviso(`No se pudo copiar. ${que}: ${texto}`); }
}
function descargar(nombre, tipo, contenido) {
  const url = URL.createObjectURL(new Blob([contenido], { type: tipo }));
  const a = h('a', { href: url, download: nombre });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/* ---------- redes ---------- */
const REDES = {
  facebook:  { n: 'Facebook',  base: 'https://www.facebook.com/', d: 'M14 8.5h2.5V5H14c-2.5 0-4 1.6-4 4v2H7.5v3.5H10V21h3.6v-6.500h2.700l.6-3.500h-3.300V9.300c0-.5.2-.8.4-.8z' },
  instagram: { n: 'Instagram', base: 'https://www.instagram.com/', d: 'M8 3h8a5 5 0 0 1 5 5v8a5 5 0 0 1-5 5H8a5 5 0 0 1-5-5V8a5 5 0 0 1 5-5zm0 2a3 3 0 0 0-3 3v8a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3V8a3 3 0 0 0-3-3H8zm4 2.700a4.300 4.300 0 1 1 0 8.600 4.300 4.300 0 0 1 0-8.600zm0 2a2.300 2.300 0 1 0 0 4.600 2.300 2.300 0 0 0 0-4.600zM16.700 6.200a1.100 1.100 0 1 1 0 2.200 1.100 1.100 0 0 1 0-2.200z' },
  tiktok:    { n: 'TikTok',    base: 'https://www.tiktok.com/@', d: 'M12.500 3h3.200c.3 2.200 1.700 3.800 3.800 4v3.200c-1.400 0-2.700-.4-3.800-1.100v6.200A5.700 5.700 0 1 1 10 9.600c.3 0 .6 0 .9.1V13a2.500 2.500 0 1 0 1.600 2.300V3z' },
  linkedin:  { n: 'LinkedIn',  base: 'https://www.linkedin.com/in/', d: 'M4.500 9.500H8V20H4.500V9.500zM6.200 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM10 9.500h3.300V11c.6-1 1.700-1.800 3.300-1.800 2.900 0 3.900 1.800 3.900 4.600V20H17v-5.600c0-1.400-.4-2.200-1.600-2.200-1.300 0-1.900.9-1.900 2.300V20H10V9.500z' },
  x:         { n: 'X',         base: 'https://x.com/', d: 'M4 4h5l3.600 5L17 4h2.300l-5.700 6.500L20.500 20h-5l-4-5.600L6.500 20H4.200l6.200-7.100L4 4zm3.300 1.700 9.100 12.600h1L8.300 5.700h-1z' },
  youtube:   { n: 'YouTube',   base: 'https://www.youtube.com/@', d: 'M5.500 5.500h13A2.500 2.500 0 0 1 21 8v8a2.500 2.500 0 0 1-2.500 2.500h-13A2.500 2.500 0 0 1 3 16V8a2.500 2.500 0 0 1 2.500-2.500zM10 8.700v6.600l5.600-3.300L10 8.700z' },
  web:       { n: 'Sitio web', base: 'https://', d: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zm-1.500 2.300A7 7 0 0 0 5.100 11h3c.1-2.300 1-4.300 2.400-5.700zm3 0c1.400 1.400 2.300 3.400 2.400 5.700h3a7 7 0 0 0-5.400-5.700zM12 5.700c-1.100 1.200-1.800 3-1.900 5.300h3.800c-.1-2.300-.8-4.100-1.900-5.300zM5.100 13a7 7 0 0 0 5.400 5.700C9.100 17.300 8.200 15.300 8.100 13h-3zm5 0c.1 2.300.8 4.100 1.900 5.300 1.100-1.200 1.800-3 1.900-5.300h-3.800zm5.800 0c-.1 2.300-1 4.300-2.400 5.700a7 7 0 0 0 5.400-5.700h-3z' },
};
function urlRed(clave, valor) {
  const v = limpio(valor);
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return urlSegura(v);
  if (clave === 'web' || /^(www\.)?[\w-]+(\.[\w-]+)+\//i.test(v)) return urlSegura('https://' + v);
  return urlSegura(REDES[clave].base + encodeURIComponent(v.replace(/^@/, '')));
}
function icono(d) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d); p.setAttribute('fill', 'currentColor'); p.setAttribute('fill-rule', 'evenodd');
  s.append(p);
  return s;
}

/* ---------- mostrar datos ---------- */
const enlaces = {
  llamar: d => internacional(d.telefono) && 'tel:+' + internacional(d.telefono),
  whatsapp: d => internacional(d.whatsapp) && 'https://wa.me/' + internacional(d.whatsapp),
  correo: d => limpio(d.correo) && 'mailto:' + encodeURIComponent(limpio(d.correo)).replace('%40', '@'),
  mapa: d => urlSegura(limpio(d.mapa)) || (limpio(d.direccion) &&
    'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(limpio(d.direccion))),
};
const FALTA = { llamar: 'el teléfono', whatsapp: 'el WhatsApp', correo: 'el correo', mapa: 'la dirección' };

function mostrar(d) {
  const previo = !d.configurado;
  document.title = nombreCompleto(d) || document.title;

  $$('[data-t]').forEach(e => {
    const v = e.dataset.t === 'nombreCompleto' ? nombreCompleto(d) : limpio(leer(d, e.dataset.t));
    e.textContent = v;
    (e.closest('[data-si]') || e).hidden = !v;
  });

  $$('[data-previo]').forEach(e => { e.hidden = !previo; });

  $$('[data-foto]').forEach(e => {
    const src = fotoNueva && d === datos ? fotoNueva.url : limpio(d.foto);
    e.hidden = !src;
    const img = $('img', e);
    if (src) { img.src = src; img.alt = 'Foto de ' + nombreCompleto(d); }
  });
  document.body.classList.toggle('con-foto', !!(fotoNueva || limpio(d.foto)));

  $$('[data-a]').forEach(e => {
    const f = enlaces[e.dataset.a];
    if (!f) return;
    const url = f(d);
    e.classList.toggle('pendiente', !url && previo);
    e.hidden = !url && !previo;
    if (url) {
      e.href = url;
      if (url.startsWith('http')) { e.target = '_blank'; e.rel = 'noopener'; }
    } else { e.href = '#'; e.removeAttribute('target'); }
  });

  $$('[data-lista]').forEach(cont => {
    const plantilla = $('template', cont);
    $$(':scope > :not(template)', cont).forEach(x => x.remove());
    let items = leer(d, cont.dataset.lista) || [];
    if (cont.dataset.donde) {
      const [k, v] = cont.dataset.donde.split('=');
      items = items.filter(i => limpio(i[k]) === v);
    }
    items.forEach(item => {
      const n = plantilla.content.cloneNode(true);
      $$('[data-c]', n).forEach(e => {
        const v = limpio(item[e.dataset.c]);
        e.textContent = v; e.hidden = !v;
      });
      $$('[data-agendar]', n).forEach(e => { e.dataset.agendar = limpio(item.nombre); });
      cont.append(n);
    });
    (cont.closest('[data-si-lista]') || cont).hidden = !items.length;
  });

  $$('[data-redes]').forEach(cont => {
    cont.replaceChildren();
    for (const [k, r] of Object.entries(REDES)) {
      const url = urlRed(k, leer(d, 'redes.' + k));
      const muestra = previo && ['facebook', 'instagram', 'tiktok'].includes(k);
      if (!url && !muestra) continue;
      const a = h('a', { href: url || '#', class: 'red' + (url ? '' : ' pendiente') }, icono(r.d), h('span', {}, r.n));
      if (url) { a.target = '_blank'; a.rel = 'noopener'; } else a.dataset.falta = r.n;
      cont.append(a);
    }
    (cont.closest('[data-si-redes]') || cont).hidden = !cont.children.length;
  });

  mostrarBanco(d, previo);
  mostrarHorario(d);
  mostrarCitas(d, previo);
  document.dispatchEvent(new CustomEvent('perfil:datos', { detail: d }));
}

function mostrarBanco(d, previo) {
  const sec = $('[data-banco]');
  if (!sec) return;
  const b = d.banco || {};
  const filas = [
    ['Banco', b.banco], ['Titular', b.titular], ['Número de cuenta', b.cuenta, 1],
    ['CLABE', b.clabe, 1], ['Número de tarjeta', b.tarjeta, 1], ['Concepto', b.nota],
  ].filter(f => limpio(f[1]));
  sec.hidden = b.mostrar === false || (!filas.length && !previo);
  const cont = $('[data-banco-datos]', sec);
  cont.replaceChildren(...(filas.length ? filas.map(([n, v, num]) => h('div', { class: 'dato' },
    h('dt', {}, n), h('dd', {}, limpio(v)),
    num && h('button', { type: 'button', class: 'copiar', 'aria-label': 'Copiar ' + n, onclick: () => copiar(digitos(v) || limpio(v), n) }, 'Copiar')))
    : [h('p', { class: 'vacio' }, 'Aquí aparecerán el banco, el titular, la cuenta y la CLABE en cuanto se agreguen desde el editor.')]));
}

function mostrarHorario(d) {
  const cont = $('[data-horario]');
  if (!cont) return;
  const hr = d.horario || {};
  const txt = k => hr[k]?.abierto ? `${horaTexto(minutos(hr[k].de))} a ${horaTexto(minutos(hr[k].a))}` : 'Cerrado';
  const grupos = [];
  ORDEN.forEach(k => {
    const u = grupos.at(-1);
    if (u && u.t === txt(k)) u.fin = k; else grupos.push({ ini: k, fin: k, t: txt(k) });
  });
  cont.replaceChildren(...grupos.map(g => h('div', { class: 'dato' },
    h('dt', {}, g.ini === g.fin ? DIAS[g.ini] : `${DIAS[g.ini]} ${ORDEN.indexOf(g.fin) - ORDEN.indexOf(g.ini) === 1 ? "y" : "a"} ${DIAS[g.fin].toLowerCase()}`), h('dd', {}, g.t))));
}

/* ---------- citas ---------- */
const duracion = d => Math.max(10, Number(d.citas?.duracion) || 60);
function horasLibres(d, dia) {
  const hr = d.horario?.[dia.getDay()];
  if (!hr?.abierto) return [];
  const bloq = d.citas?.bloqueadas || [];
  const f = iso(dia);
  if (bloq.includes(f)) return [];
  const ocupadas = bloq.filter(b => b.startsWith(f + 'T')).map(b => minutos(b.slice(11)));
  const dur = duracion(d);
  const limite = Date.now() + (Number(d.citas?.anticipacion) || 0) * 3600000;
  const libres = [];
  for (let m = minutos(hr.de); m + dur <= minutos(hr.a); m += dur) {
    const inicio = new Date(dia.getFullYear(), dia.getMonth(), dia.getDate(), 0, m);
    if (inicio.getTime() < limite) continue;
    if (ocupadas.some(o => o >= m && o < m + dur)) continue;
    libres.push(m);
  }
  return libres;
}

function mostrarCitas(d, previo) {
  const sec = $('[data-citas]');
  if (!sec) return;
  const cont = $('[data-citas-form]', sec);
  const c = d.citas || {};
  const externa = urlSegura(limpio(c.agendaUrl));
  const wa = internacional(d.whatsapp), mail = limpio(d.correo);
  const activo = c.activo !== false && (externa || wa || mail || previo);
  sec.hidden = !activo;
  $$('[data-agendar], [data-ir-citas]').forEach(b => { b.hidden = !activo; });
  if (!activo) return;

  if (externa) {
    cont.replaceChildren(h('p', {}, 'Elige día y hora en la agenda en línea. El horario se aparta al momento.'),
      h('a', { class: 'boton', href: externa, target: '_blank', rel: 'noopener' }, 'Abrir la agenda'));
    return;
  }

  const estado = { dia: null, min: null };
  const dias = [];
  const hoy = new Date();
  for (let i = 0; i < Math.min(90, Number(c.dias) || 21); i++) {
    const x = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + i);
    if (horasLibres(d, x).length) dias.push(x);
  }

  const servicios = (d.servicios || []).map(s => limpio(s.nombre)).filter(Boolean);
  const zonas = (d.zonas || []).map(z => limpio(z.nombre)).filter(Boolean);
  const selServicio = h('select', { id: 'cita-servicio' },
    h('option', { value: '' }, 'Elige una opción'),
    servicios.map(s => h('option', { value: s }, s)),
    zonas.length ? h('optgroup', { label: 'Molestia en' }, zonas.map(z => h('option', { value: z }, z))) : null,
    h('option', { value: 'Otro asunto' }, 'Otro asunto'));

  const cajaHoras = h('div', { class: 'cita-horas' }, h('p', { class: 'vacio' }, 'Primero elige un día.'));
  const pintarHoras = () => {
    estado.min = null;
    cajaHoras.replaceChildren(...horasLibres(d, estado.dia).map(m => h('label', { class: 'ficha' },
      h('input', { type: 'radio', name: 'hora', value: m, onchange: () => { estado.min = m; errH.textContent = ''; } }),
      h('span', {}, horaTexto(m)))));
  };
  const cajaDias = h('div', { class: 'cita-dias' }, dias.length ? dias.map(x => h('label', { class: 'ficha' },
    h('input', { type: 'radio', name: 'dia', value: iso(x), 'aria-label': fechaTexto(x), onchange: () => { estado.dia = x; errD.textContent = ''; pintarHoras(); } }),
    h('span', { 'aria-hidden': 'true' }, h('small', {}, x.toLocaleDateString('es-MX', { weekday: 'short' }).replace('.', '')),
      h('b', {}, x.getDate()), h('small', {}, x.toLocaleDateString('es-MX', { month: 'short' }).replace('.', '')))))
    : h('p', { class: 'vacio' }, 'No hay horarios libres en estos días. Escríbenos y buscamos un espacio.'));

  const err = () => h('p', { class: 'error', role: 'alert' });
  const errD = err(), errH = err(), errN = err(), errT = err();
  const nom = h('input', { id: 'cita-nombre', autocomplete: 'name', oninput: () => { errN.textContent = ''; } });
  const tel = h('input', { id: 'cita-telefono', type: 'tel', autocomplete: 'tel', inputmode: 'tel', oninput: () => { errT.textContent = ''; } });
  const com = h('textarea', { id: 'cita-comentario', rows: 3 });
  const listo = h('div', { class: 'cita-lista', hidden: true, tabindex: '-1' });

  const enviar = via => {
    errD.textContent = estado.dia ? '' : 'Elige un día.';
    errH.textContent = estado.dia && estado.min == null ? 'Elige una hora.' : '';
    errN.textContent = limpio(nom.value) ? '' : 'Escribe tu nombre.';
    errT.textContent = digitos(tel.value).length >= 10 ? '' : 'Escribe un teléfono de 10 dígitos.';
    if (!estado.dia || estado.min == null) { (estado.dia ? cajaHoras : cajaDias).scrollIntoView({ block: 'center' }); return; }
    if (errN.textContent) return nom.focus();
    if (errT.textContent) return tel.focus();
    if (via === 'whatsapp' ? !wa : !mail) return aviso(`Todavía no se agrega ${FALTA[via]} de este perfil.`);

    const ini = new Date(estado.dia.getFullYear(), estado.dia.getMonth(), estado.dia.getDate(), 0, estado.min);
    const texto = [
      `Hola, ${nombreCompleto(d)}. Quiero agendar una cita.`, '',
      `Motivo: ${selServicio.value || 'Por comentar'}`,
      `Día: ${fechaTexto(ini)}`,
      `Hora: ${horaTexto(estado.min)}`,
      `Nombre: ${limpio(nom.value)}`,
      `Teléfono: ${limpio(tel.value)}`,
      limpio(com.value) ? `Comentario: ${limpio(com.value)}` : null,
    ].filter(x => typeof x === 'string').join('\n').trim();
    const url = via === 'whatsapp'
      ? `https://wa.me/${wa}?text=${encodeURIComponent(texto)}`
      : `${enlaces.correo(d)}?subject=${encodeURIComponent('Solicitud de cita: ' + limpio(nom.value))}&body=${encodeURIComponent(texto)}`;
    const a = h('a', via === 'whatsapp' ? { href: url, target: '_blank', rel: 'noopener' } : { href: url });
    document.body.append(a); a.click(); a.remove();
    pintarListo(ini, via, url);
  };

  function pintarListo(ini, via, url) {
    const fin = new Date(ini.getTime() + duracion(d) * 60000);
    const utc = x => x.toISOString().replace(/[-:]|\.\d{3}/g, '');
    const tituloEv = 'Cita con ' + nombreCompleto(d);
    const lugar = limpio(d.direccion);
    const google = 'https://calendar.google.com/calendar/render?action=TEMPLATE'
      + `&text=${encodeURIComponent(tituloEv)}&dates=${utc(ini)}/${utc(fin)}&location=${encodeURIComponent(lugar)}`;
    const esc = t => t.replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
    const ics = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Perfil//Citas//ES', 'BEGIN:VEVENT',
      `UID:${utc(ini)}-${Math.random().toString(36).slice(2)}@perfil`, `DTSTAMP:${utc(new Date())}`,
      `DTSTART:${utc(ini)}`, `DTEND:${utc(fin)}`, `SUMMARY:${esc(tituloEv)}`, lugar && `LOCATION:${esc(lugar)}`,
      'BEGIN:VALARM', 'TRIGGER:-PT2H', 'ACTION:DISPLAY', `DESCRIPTION:${esc(tituloEv)}`, 'END:VALARM',
      'END:VEVENT', 'END:VCALENDAR'].filter(Boolean).join('\r\n');
    listo.replaceChildren(
      h('h3', {}, `Envía el mensaje que abrimos en ${via === 'whatsapp' ? 'WhatsApp' : 'tu correo'}`),
      h('p', {}, `Pediste el ${fechaTexto(ini)}, a las ${horaTexto(ini.getHours() * 60 + ini.getMinutes()).replace(/\.$/, "")}. La cita queda confirmada cuando te respondan.`),
      h('div', { class: 'fila' },
        h('a', { class: 'boton', href: url, ...(via === 'whatsapp' ? { target: '_blank', rel: 'noopener' } : {}) }, 'Abrir el mensaje otra vez'),
        h('a', { class: 'boton suave', href: google, target: '_blank', rel: 'noopener' }, 'Agregar a Google Calendar'),
        h('button', { class: 'boton suave', type: 'button', onclick: () => descargar('cita.ics', 'text/calendar;charset=utf-8', ics) }, 'Agregar a otro calendario')));
    listo.hidden = false;
    listo.focus({ preventScroll: true });
    listo.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  cont.replaceChildren(h('form', { class: 'cita-form', novalidate: true, onsubmit: e => { e.preventDefault(); enviar(wa || !mail ? 'whatsapp' : 'correo'); } },
    h('div', { class: 'campo' }, h('label', { for: 'cita-servicio' }, 'Motivo de la cita'), selServicio),
    h('fieldset', {}, h('legend', {}, 'Día'), cajaDias, errD),
    h('fieldset', {}, h('legend', {}, 'Hora'), cajaHoras, errH),
    h('div', { class: 'dos' },
      h('div', { class: 'campo' }, h('label', { for: 'cita-nombre' }, 'Tu nombre'), nom, errN),
      h('div', { class: 'campo' }, h('label', { for: 'cita-telefono' }, 'Tu teléfono'), tel, errT)),
    h('div', { class: 'campo' }, h('label', { for: 'cita-comentario' }, 'Comentario (opcional)'), com),
    h('div', { class: 'fila' },
      (wa || previo) && h('button', { class: 'boton', type: 'submit' }, 'Pedir cita por WhatsApp'),
      (mail || previo) && h('button', { class: 'boton' + (wa || previo ? ' suave' : ''), type: 'button', onclick: () => enviar('correo') }, 'Pedir cita por correo')),
    listo));
}

function irACitas(motivo) {
  const sec = $('[data-citas]');
  if (!sec || sec.hidden) return;
  const sel = $('#cita-servicio');
  if (sel && motivo && [...sel.options].some(o => o.value === motivo)) sel.value = motivo;
  sec.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/* ---------- tarjeta de contacto ---------- */
function guardarContacto(d) {
  const esc = t => limpio(t).replace(/([\\;,])/g, '\\$1').replace(/\r?\n/g, '\\n');
  const t = internacional(d.telefono), w = internacional(d.whatsapp);
  const v = ['BEGIN:VCARD', 'VERSION:3.0', `N:;${esc(d.nombre)};;${esc(d.titulo)};`, `FN:${esc(nombreCompleto(d))}`,
    d.especialidad && `TITLE:${esc(d.especialidad)}`, t && `TEL;TYPE=WORK,VOICE:+${t}`, w && w !== t && `TEL;TYPE=CELL:+${w}`,
    limpio(d.correo) && `EMAIL;TYPE=INTERNET:${esc(d.correo)}`, limpio(d.direccion) && `ADR;TYPE=WORK:;;${esc(d.direccion)};;;;`,
    `URL:${location.origin + location.pathname}`, 'END:VCARD'].filter(Boolean).join('\r\n');
  descargar('contacto.vcf', 'text/vcard;charset=utf-8', v);
}

document.addEventListener('click', e => {
  const a = e.target.closest('[data-a], [data-agendar], [data-ir-citas], [data-acceso], .red.pendiente');
  if (!a || !datos) return;
  if (a.classList.contains('pendiente')) {
    e.preventDefault();
    aviso(`Todavía no se agrega ${a.dataset.falta || FALTA[a.dataset.a]} de este perfil.`);
  } else if (a.dataset.a === 'contacto') guardarContacto(datos);
  else if (a.dataset.a === 'compartir') {
    const url = location.origin + location.pathname;
    if (navigator.share) navigator.share({ title: nombreCompleto(datos), url }).catch(() => {});
    else copiar(url, 'Enlace');
  } else if ('agendar' in a.dataset) { e.preventDefault(); irACitas(a.dataset.agendar); }
  else if ('irCitas' in a.dataset) { e.preventDefault(); irACitas(); }
  else if ('acceso' in a.dataset) { e.preventDefault(); token || llaveAES ? abrirEditor() : abrirLogin(); }
});

/* ---------- acceso ----------
   acceso.json guarda el usuario y una huella de la contraseña (PBKDF2), nunca la contraseña.
   La llave de GitHub se guarda cifrada (AES-GCM) con esa misma contraseña. */
const enc = t => new TextEncoder().encode(t);
const aB64 = u8 => { let s = ''; for (const b of u8) s += String.fromCharCode(b); return btoa(s); };
const deB64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));

async function derivar(usuario, clave) {
  const base = await crypto.subtle.importKey('raw', enc(clave), 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-512', iterations: acceso.vueltas,
    salt: enc(`${acceso.sal}:${usuario.trim().toLowerCase()}`),
  }, base, 512));
  return {
    huella: aB64(bits.slice(0, 32)),
    aes: await crypto.subtle.importKey('raw', bits.slice(32), 'AES-GCM', false, ['encrypt', 'decrypt']),
  };
}
async function cifrar(texto) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const c = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, llaveAES, enc(texto));
  return { iv: aB64(iv), dato: aB64(new Uint8Array(c)) };
}
async function descifrar(o) {
  const c = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(o.iv) }, llaveAES, deB64(o.dato));
  return new TextDecoder().decode(c);
}

function abrirLogin() {
  const usuario = h('input', { id: 'ed-usuario', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false' });
  const clave = h('input', { id: 'ed-clave', type: 'password', autocomplete: 'current-password', autocapitalize: 'none' });
  const error = h('p', { class: 'ed-error', role: 'alert' });
  const entrar = h('button', { class: 'ed-boton', type: 'submit' }, 'Entrar');
  const dlg = h('dialog', { class: 'ed ed-login', 'aria-labelledby': 'ed-login-t', onclose: () => dlg.remove() },
    h('form', { onsubmit: async e => {
      e.preventDefault();
      error.textContent = '';
      entrar.disabled = true; entrar.textContent = 'Revisando…';
      try {
        acceso = await traer('acceso.json');
        const r = await derivar(usuario.value, clave.value);
        if (r.huella !== acceso.huella) throw new Error('mal');
        llaveAES = r.aes;
        token = acceso.llave ? await descifrar(acceso.llave) : null;
        dlg.close();
        abrirEditor();
      } catch (x) {
        error.textContent = x.message === 'mal' ? 'El usuario o la contraseña no coinciden.' : 'No se pudo revisar el acceso. Revisa tu conexión e intenta otra vez.';
        entrar.disabled = false; entrar.textContent = 'Entrar';
        clave.select();
      }
    } },
      h('h2', { id: 'ed-login-t' }, 'Editar perfil'),
      h('div', { class: 'ed-campo' }, h('label', { for: 'ed-usuario' }, 'Usuario'), usuario),
      h('div', { class: 'ed-campo' }, h('label', { for: 'ed-clave' }, 'Contraseña'), clave,
        h('label', { class: 'ed-check' }, h('input', { type: 'checkbox', onchange: e => { clave.type = e.target.checked ? 'text' : 'password'; } }), 'Mostrar contraseña')),
      error,
      h('div', { class: 'ed-fila' }, entrar, h('button', { class: 'ed-boton claro', type: 'button', onclick: () => dlg.close() }, 'Cancelar'))));
  document.body.append(dlg);
  dlg.showModal();
}

/* ---------- GitHub ---------- */
function repositorio() {
  const fijo = $('meta[name="repositorio"]')?.content;
  if (fijo) return fijo;
  return `${location.hostname.split('.')[0]}/${location.pathname.split('/').filter(Boolean)[0]}`;
}
async function gh(ruta, opciones = {}) {
  const r = await fetch(`https://api.github.com/repos/${repositorio()}/contents/${ruta}`, {
    ...opciones, cache: 'no-store',
    headers: { Accept: 'application/vnd.github+json', Authorization: 'Bearer ' + token, 'X-GitHub-Api-Version': '2022-11-28' },
  });
  return r;
}
async function subir(ruta, base64, mensaje) {
  const quien = { name: 'Editor del perfil', email: `${repositorio().split('/')[0]}@users.noreply.github.com` };
  for (let intento = 0; ; intento++) {
    const previo = await gh(ruta);
    if (!previo.ok && previo.status !== 404) throw Object.assign(new Error('github'), { status: previo.status });
    const sha = previo.ok ? (await previo.json()).sha : undefined;
    const r = await gh(ruta, { method: 'PUT', body: JSON.stringify({ message: mensaje, content: base64, sha, author: quien, committer: quien }) });
    if (r.ok) return;
    if (r.status === 409 && intento < 2) continue;
    throw Object.assign(new Error('github'), { status: r.status });
  }
}
const jsonB64 = o => aB64(enc(JSON.stringify(o, null, 2) + '\n'));
function motivoError(x) {
  if (x.status === 401) return 'GitHub ya no acepta la llave guardada. Pega una nueva para volver a guardar.';
  if (x.status === 403 || x.status === 404) return 'La llave no tiene permiso de escritura (Contents: Read and write) en este repositorio.';
  return 'No se pudo guardar. Revisa tu conexión e intenta otra vez; tus cambios siguen aquí.';
}

/* ---------- editor ---------- */
const LISTA_SERVICIOS = { titulo: 'Servicios', uno: 'servicio', campos: [['nombre', 'Nombre'], ['descripcion', 'Descripción', 'area']] };

function campo(obj, ruta, etiqueta, o = {}) {
  const id = 'ed-' + (o.id || ruta).replace(/\W/g, '-');
  const cambio = e => poner(obj, ruta, o.tipo === 'number' ? Number(e.target.value) : e.target.value);
  const val = leer(obj, ruta) ?? '';
  const c = o.opciones ? h('select', { id, onchange: cambio }, o.opciones.map(x => { const [v, t] = Array.isArray(x) ? x : [x, x]; return h('option', { value: v }, t); }))
    : o.tipo === 'area' ? h('textarea', { id, rows: 4, oninput: cambio })
    : h('input', { id, type: o.tipo || 'text', inputmode: o.teclado, placeholder: o.ejemplo, min: o.min, oninput: cambio });
  c.value = String(val);
  return h('div', { class: 'ed-campo' }, h('label', { for: id }, etiqueta), c, o.ayuda && h('p', { class: 'ed-ayuda' }, o.ayuda));
}
const grupo = (titulo, abierto, ...hijos) => h('details', { class: 'ed-grupo', open: abierto }, h('summary', {}, titulo), h('div', { class: 'ed-cuerpo' }, ...hijos));

function editorLista(clave, def) {
  const caja = h('div', { class: 'ed-lista' });
  const pintar = () => {
    const lista = (borrador[clave] ??= []);
    const mover = (i, j) => { [lista[i], lista[j]] = [lista[j], lista[i]]; pintar(); };
    caja.replaceChildren(...lista.map((it, i) => h('div', { class: 'ed-item' },
      def.campos.map(([k, n, t]) => campo(it, k, n, { id: `${clave}-${i}-${k}`, ...(Array.isArray(t) ? { opciones: t } : { tipo: t }) })),
      !def.fija && h('div', { class: 'ed-fila' },
        h('button', { type: 'button', class: 'ed-mini', disabled: i === 0, onclick: () => mover(i, i - 1) }, 'Subir'),
        h('button', { type: 'button', class: 'ed-mini', disabled: i === lista.length - 1, onclick: () => mover(i, i + 1) }, 'Bajar'),
        h('button', { type: 'button', class: 'ed-mini rojo', onclick: () => { lista.splice(i, 1); pintar(); } }, 'Quitar')))),
      ...(def.fija ? [] : [h('button', { type: 'button', class: 'ed-boton claro', onclick: () => {
        lista.push(Object.fromEntries(def.campos.map(([k, , t]) => [k, Array.isArray(t) ? t[0] : ''])));
        pintar();
        $$('.ed-item', caja).at(-1).querySelector('input,textarea,select').focus();
      } }, `Agregar ${def.uno}`)]));
  };
  pintar();
  return caja;
}

function editorHorario() {
  borrador.horario ??= {};
  return h('div', { class: 'ed-horario' }, ORDEN.map(k => {
    const d = (borrador.horario[k] ??= { abierto: false, de: '09:00', a: '18:00' });
    const de = h('input', { type: 'time', value: d.de, 'aria-label': `${DIAS[k]}, abre`, oninput: e => { d.de = e.target.value || d.de; } });
    const a = h('input', { type: 'time', value: d.a, 'aria-label': `${DIAS[k]}, cierra`, oninput: e => { d.a = e.target.value || d.a; } });
    const ver = () => { de.disabled = a.disabled = !d.abierto; };
    ver();
    return h('div', { class: 'ed-dia' },
      h('label', { class: 'ed-check' }, h('input', { type: 'checkbox', checked: d.abierto, onchange: e => { d.abierto = e.target.checked; ver(); } }), DIAS[k]), de, a);
  }));
}

function editorBloqueos() {
  borrador.citas ??= {};
  const hoy = iso(new Date());
  const lista = (borrador.citas.bloqueadas = (borrador.citas.bloqueadas || []).filter(b => b.slice(0, 10) >= hoy).sort());
  const fichas = h('div', { class: 'ed-fila' });
  const pintar = () => fichas.replaceChildren(...(lista.length ? lista.map((b, i) => {
    const [y, m, d] = b.slice(0, 10).split('-').map(Number);
    const t = new Date(y, m - 1, d).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' })
      + (b.length > 10 ? ', ' + horaTexto(minutos(b.slice(11))) : ', todo el día');
    return h('button', { type: 'button', class: 'ed-mini', 'aria-label': 'Quitar ' + t, onclick: () => { lista.splice(i, 1); pintar(); } }, t + '  ×');
  }) : [h('p', { class: 'ed-ayuda' }, 'No hay días ni horas bloqueadas.')]));
  pintar();
  const f = h('input', { type: 'date', id: 'ed-bloq-f', min: hoy });
  const hr = h('input', { type: 'time', id: 'ed-bloq-h' });
  return h('div', { class: 'ed-item' },
    h('p', { class: 'ed-sub' }, 'Días u horas ocupadas'),
    h('p', { class: 'ed-ayuda' }, 'Agrega aquí tus citas confirmadas o vacaciones para que nadie más pida ese horario. Sin hora se bloquea el día completo.'),
    fichas,
    h('div', { class: 'ed-dos' },
      h('div', { class: 'ed-campo' }, h('label', { for: 'ed-bloq-f' }, 'Día'), f),
      h('div', { class: 'ed-campo' }, h('label', { for: 'ed-bloq-h' }, 'Hora (opcional)'), hr)),
    h('button', { type: 'button', class: 'ed-boton claro', onclick: () => {
      if (!f.value) return aviso('Elige el día que quieres bloquear.');
      const b = f.value + (hr.value ? 'T' + hr.value : '');
      if (!lista.includes(b)) { lista.push(b); lista.sort(); }
      f.value = hr.value = ''; pintar();
    } }, 'Bloquear'));
}

function editorFoto() {
  const vista = h('img', { alt: '', class: 'ed-foto' });
  const quitar = h('button', { type: 'button', class: 'ed-mini rojo', onclick: () => { fotoNueva = null; borrador.foto = ''; ver(); } }, 'Quitar foto');
  const ver = () => {
    const s = fotoNueva?.url || borrador.foto;
    vista.hidden = quitar.hidden = !s;
    if (s) vista.src = s;
  };
  ver();
  return h('div', { class: 'ed-campo' }, h('label', { for: 'ed-foto' }, 'Foto de perfil'), vista,
    h('input', { type: 'file', id: 'ed-foto', accept: 'image/*', onchange: async e => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const bmp = await createImageBitmap(f);
        const k = Math.min(1, 1000 / Math.max(bmp.width, bmp.height));
        const c = h('canvas', { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
        c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        const url = c.toDataURL('image/jpeg', 0.86);
        fotoNueva = { url, base64: url.split(',')[1] };
        ver();
      } catch { aviso('No se pudo leer esa imagen. Usa una foto JPG o PNG.'); }
    } }), quitar);
}

function tarjetaLlave(alGuardar) {
  const [dueno, repo] = repositorio().split('/');
  const crear = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({
    name: ('Editor ' + repo).slice(0, 40), description: 'Permite guardar cambios desde la página del perfil',
    target_name: dueno, expires_in: 'none', contents: 'write',
  });
  const inp = h('input', { id: 'ed-llave', type: 'password', autocomplete: 'off', placeholder: 'github_pat_…' });
  const error = h('p', { class: 'ed-error', role: 'alert' });
  const bot = h('button', { type: 'button', class: 'ed-boton', onclick: async () => {
    const t = limpio(inp.value);
    if (!t) { error.textContent = 'Pega la llave que te dio GitHub.'; return; }
    const antes = token;
    token = t; bot.disabled = true; bot.textContent = 'Conectando…'; error.textContent = '';
    try {
      const nuevo = { ...acceso, llave: await cifrar(t) };
      await subir('acceso.json', jsonB64(nuevo), 'Conectar el editor');
      acceso = nuevo;
      inp.value = '';
      alGuardar();
    } catch (x) {
      token = antes; error.textContent = motivoError(x);
      bot.disabled = false; bot.textContent = 'Conectar';
    }
  } }, 'Conectar');
  return h('div', { class: 'ed-llave' },
    h('h3', {}, 'Conecta el editor con GitHub'),
    h('p', {}, 'Se hace una sola vez. Después bastan el usuario y la contraseña, desde cualquier teléfono o computadora.'),
    h('ol', {},
      h('li', {}, h('a', { href: crear, target: '_blank', rel: 'noopener' }, 'Abre esta página de GitHub'), ' con la cuenta dueña de la página.'),
      h('li', {}, 'En «Repository access» elige «Only select repositories» y marca ', h('b', {}, repo), '.'),
      h('li', {}, 'Pulsa «Generate token», copia la llave y pégala aquí.')),
    h('div', { class: 'ed-campo' }, h('label', { for: 'ed-llave' }, 'Llave de GitHub'), inp,
      h('p', { class: 'ed-ayuda' }, 'Se guarda cifrada con tu contraseña. Nadie puede leerla sin ella.')),
    error, bot);
}

function abrirEditor() {
  borrador = structuredClone(datos);
  borrador.redes ??= {}; borrador.banco ??= {}; borrador.citas ??= {};
  const b = borrador;
  const inicial = JSON.stringify(b);
  const fotoInicial = fotoNueva;
  const cambiado = () => JSON.stringify(borrador) !== inicial || fotoNueva !== fotoInicial;

  const estado = h('p', { class: 'ed-estado', role: 'status' });
  const guardar = h('button', { type: 'submit', class: 'ed-boton' }, 'Guardar cambios');
  const hueco = h('div');
  const ponerLlave = () => {
    guardar.disabled = !token;
    estado.textContent = token ? '' : 'Conecta GitHub para poder guardar.';
    hueco.replaceChildren(...(token ? [] : [tarjetaLlave(() => { ponerLlave(); aviso('Editor conectado. Ya puedes guardar cambios.'); })]));
  };

  let salirSeguro = false;
  const salir = () => {
    if (cambiado() && !salirSeguro) {
      salirSeguro = true;
      estado.textContent = 'Hay cambios sin guardar. Pulsa «Salir sin guardar» para descartarlos.';
      botSalir.textContent = 'Salir sin guardar';
      return;
    }
    fotoNueva = fotoInicial;
    dlg.close();
  };
  const botSalir = h('button', { type: 'button', class: 'ed-boton claro', onclick: salir }, 'Salir');

  const listas = { servicios: LISTA_SERVICIOS, ...(P.listas || {}) };
  const form = h('form', { novalidate: true, onsubmit: async e => {
    e.preventDefault();
    guardar.disabled = true; guardar.textContent = 'Guardando…'; estado.textContent = '';
    try {
      if (fotoNueva && fotoNueva !== fotoInicial) {
        await subir('foto.jpg', fotoNueva.base64, 'Actualizar foto');
        borrador.foto = 'foto.jpg?v=' + Date.now();
      }
      borrador.configurado = true;
      borrador.actualizado = new Date().toISOString();
      await subir('datos.json', jsonB64(borrador), 'Actualizar datos del perfil');
      datos = structuredClone(borrador);
      mostrar(datos);
      dlg.close();
      aviso('Guardado. En uno o dos minutos lo verá todo el mundo.');
    } catch (x) {
      estado.textContent = motivoError(x);
      guardar.disabled = false;
      if (x.status === 401) { token = null; ponerLlave(); estado.textContent = motivoError(x); hueco.scrollIntoView(); }
    }
    guardar.textContent = 'Guardar cambios';
  } },
    h('div', { class: 'ed-cabeza' }, h('h2', { id: 'ed-t' }, 'Editar perfil'), h('p', { class: 'ed-ayuda' }, 'Lo que dejes vacío no aparece en la página.')),
    hueco,
    grupo('Nombre y presentación', true, editorFoto(),
      campo(b, 'titulo', 'Título', { ejemplo: 'Lic., Dra., Mtro.' }), campo(b, 'nombre', 'Nombre completo'),
      campo(b, 'especialidad', 'Especialidad o negocio'), campo(b, 'lema', 'Frase de presentación', { tipo: 'area' }),
      campo(b, 'acerca', 'Acerca de', { tipo: 'area' }), campo(b, 'cedula', 'Cédula profesional', { teclado: 'numeric' }),
      'aviso' in b && campo(b, 'aviso', 'Aviso para pacientes', { tipo: 'area' })),
    grupo('Contacto', false,
      campo(b, 'telefono', 'Teléfono para llamadas', { tipo: 'tel', ayuda: '10 dígitos. Para otro país, empieza con + y la clave.' }),
      campo(b, 'whatsapp', 'WhatsApp', { tipo: 'tel', ayuda: 'Aquí llegan las solicitudes de cita.' }),
      campo(b, 'correo', 'Correo electrónico', { tipo: 'email' }), campo(b, 'direccion', 'Dirección', { tipo: 'area' }),
      campo(b, 'mapa', 'Enlace de Google Maps (opcional)', { tipo: 'url', ayuda: 'Si lo dejas vacío, el mapa busca la dirección.' })),
    grupo('Redes sociales', false, h('p', { class: 'ed-ayuda' }, 'Escribe el usuario o pega el enlace completo.'),
      Object.entries(REDES).map(([k, r]) => campo(b, 'redes.' + k, r.n))),
    grupo('Datos para depósito', false,
      h('p', { class: 'ed-ayuda' }, 'Cualquiera que abra la página puede ver estos datos. Nunca escribas NIP, CVV ni contraseñas.'),
      h('label', { class: 'ed-check' }, h('input', { type: 'checkbox', checked: b.banco.mostrar !== false, onchange: e => { b.banco.mostrar = e.target.checked; } }), 'Mostrar esta sección'),
      campo(b, 'banco.banco', 'Banco'), campo(b, 'banco.titular', 'Titular'), campo(b, 'banco.cuenta', 'Número de cuenta', { teclado: 'numeric' }),
      campo(b, 'banco.clabe', 'CLABE (18 dígitos)', { teclado: 'numeric' }), campo(b, 'banco.tarjeta', 'Número de tarjeta para depósito (opcional)', { teclado: 'numeric' }),
      campo(b, 'banco.nota', 'Concepto o indicaciones')),
    Object.entries(listas).map(([k, def]) => grupo(def.titulo, false, editorLista(k, def))),
    grupo('Horario y citas', false, editorHorario(),
      h('label', { class: 'ed-check' }, h('input', { type: 'checkbox', checked: b.citas.activo !== false, onchange: e => { b.citas.activo = e.target.checked; } }), 'Permitir pedir citas desde la página'),
      campo(b, 'citas.duracion', 'Duración de cada cita', { tipo: 'number', opciones: [[20, '20 minutos'], [30, '30 minutos'], [45, '45 minutos'], [60, '1 hora'], [90, '1 hora y media'], [120, '2 horas']] }),
      campo(b, 'citas.anticipacion', 'Anticipación mínima, en horas', { tipo: 'number', teclado: 'numeric', min: 0 }),
      editorBloqueos(),
      campo(b, 'citas.agendaUrl', 'Enlace de agenda en línea (opcional)', { tipo: 'url', ayuda: 'Si usas Google Calendar o Calendly, pega tu enlace de reservas: sustituye al formulario y aparta el horario al momento.' })),
    h('div', { class: 'ed-pie' }, estado, h('div', { class: 'ed-fila' }, guardar, botSalir)));

  form.addEventListener('input', () => { salirSeguro = false; botSalir.textContent = 'Salir'; });
  const dlg = h('dialog', { class: 'ed ed-panel', 'aria-labelledby': 'ed-t', oncancel: e => { e.preventDefault(); salir(); }, onclose: () => dlg.remove() }, form);
  document.body.append(dlg);
  ponerLlave();
  dlg.showModal();
  dlg.scrollTop = 0;
}

/* ---------- inicio ---------- */
async function traer(archivo) {
  const r = await fetch(`${archivo}?t=${Date.now()}`, { cache: 'no-store' });
  if (!r.ok) throw new Error('http ' + r.status);
  return r.json();
}
async function iniciar() {
  try {
    datos = await traer('datos.json');
    mostrar(datos);
    document.body.classList.remove('cargando');
    if (location.hash === '#editar') abrirLogin();
  } catch (x) {
    console.error(x);
    document.body.classList.remove('cargando');
    document.body.prepend(h('div', { class: 'sin-datos', role: 'alert' }, 'No se pudieron cargar los datos. Revisa tu conexión. ',
      h('button', { type: 'button', onclick: () => location.reload() }, 'Intentar otra vez')));
  }
}
iniciar();
})();
