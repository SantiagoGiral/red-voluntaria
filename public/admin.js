// Panel de organizaciones: acceso con clave, publicar, ver inscritos y eliminar convocatorias.

const $ = (selector) => document.querySelector(selector);
const formAcceso = $('#form-acceso');
const inputClave = $('#clave');
const estadoAcceso = $('#estado-acceso');
const panel = $('#panel');
const form = $('#form-convocatoria');
const lista = $('#lista-admin');
const alerta = $('#alerta-admin');
const dialogo = $('#dialogo-inscritos');
const buscador = $('#buscar-inscrito');
const cuerpoTabla = $('#tabla-inscritos');

const formatoFecha = new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
const estado = { clave: '', convocatoria: null, inscritos: [] };

function mostrar(texto, tipo) {
  alerta.textContent = texto;
  alerta.className = `alerta alerta--${tipo}`;
  alerta.hidden = false;
  alerta.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

async function pedir(url, opciones = {}) {
  const res = await fetch(url, {
    ...opciones,
    headers: { 'content-type': 'application/json', 'x-admin-key': estado.clave, ...opciones.headers },
  });
  const cuerpo = res.status === 204 ? null : await res.json();
  if (res.status === 401) cerrarSesion('La clave no es correcta.');
  if (!res.ok) throw new Error(cuerpo?.error ?? cuerpo?.errores?.join('. ') ?? 'Error inesperado');
  return cuerpo;
}

function elemento(etiqueta, texto, clase) {
  const el = document.createElement(etiqueta);
  if (texto !== undefined) el.textContent = texto;
  if (clase) el.className = clase;
  return el;
}

// ------------------------------- Acceso -------------------------------

function cerrarSesion(motivo) {
  estado.clave = '';
  panel.hidden = true;
  estadoAcceso.textContent = '';
  try { sessionStorage.removeItem('adminKey'); } catch { /* almacenamiento bloqueado */ }
  if (motivo) mostrar(motivo, 'error');
  inputClave.focus();
}

async function entrar(clave) {
  estado.clave = clave;
  // Se valida la clave pidiendo un dato protegido; si falla, pedir() cierra la sesión.
  const { items } = await pedir('/api/convocatorias?todas=1&porPagina=1');
  if (items[0]) await pedir(`/api/convocatorias/${items[0].id}/inscripciones`);
  try { sessionStorage.setItem('adminKey', clave); } catch { /* almacenamiento bloqueado */ }
  panel.hidden = false;
  alerta.hidden = true;
  estadoAcceso.textContent = '✓ Sesión iniciada';
  await cargar();
}

formAcceso.addEventListener('submit', (evento) => {
  evento.preventDefault();
  entrar(inputClave.value).catch((error) => mostrar(error.message, 'error'));
});

// ---------------------------- Convocatorias ----------------------------

async function cargar() {
  const { items } = await pedir('/api/convocatorias?todas=1&porPagina=50');
  lista.replaceChildren();
  if (!items.length) lista.append(elemento('li', 'No hay convocatorias publicadas.'));
  for (const c of items) {
    const li = elemento('li');
    const lleno = c.inscritos >= c.cupos ? ' · LLENA' : '';
    li.append(
      elemento('strong', c.titulo),
      elemento('span', `${c.ciudad} · ${new Date(c.fecha).toLocaleDateString('es-CO')} · ${c.inscritos}/${c.cupos} inscritos${lleno}`),
    );
    const acciones = elemento('div', undefined, 'acciones');
    const bVer = elemento('button', `Ver inscritos (${c.inscritos})`, 'boton boton--secundario');
    bVer.type = 'button';
    bVer.addEventListener('click', () => abrirInscritos(c, bVer));
    const bEliminar = elemento('button', 'Eliminar', 'boton boton--peligro');
    bEliminar.type = 'button';
    bEliminar.addEventListener('click', () => eliminar(c));
    acciones.append(bVer, bEliminar);
    li.append(acciones);
    lista.append(li);
  }
}

async function eliminar(c) {
  if (!confirm(`¿Eliminar "${c.titulo}" y sus ${c.inscritos} inscripciones?`)) return;
  try {
    await pedir(`/api/convocatorias/${c.id}`, { method: 'DELETE' });
    mostrar('Convocatoria eliminada.', 'exito');
    cargar();
  } catch (error) {
    mostrar(error.message, 'error');
  }
}

form.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  const datos = Object.fromEntries(new FormData(form));
  datos.cupos = Number(datos.cupos);
  datos.fecha = `${datos.fecha}T08:00:00`;
  datos.habilidades = datos.habilidades.split(',').map((h) => h.trim()).filter(Boolean);
  try {
    const creada = await pedir('/api/convocatorias', { method: 'POST', body: JSON.stringify(datos) });
    mostrar(`Publicada: "${creada.titulo}".`, 'exito');
    form.reset();
    cargar();
  } catch (error) {
    mostrar(error.message, 'error');
  }
});

// ------------------------- Ventana de inscritos -------------------------

function pintarInscritos() {
  const filtro = buscador.value.trim().toLowerCase();
  const visibles = estado.inscritos.filter((i) =>
    [i.nombre, i.email, i.telefono ?? ''].some((v) => v.toLowerCase().includes(filtro)),
  );
  cuerpoTabla.replaceChildren();
  if (!visibles.length) {
    const fila = elemento('tr');
    const celda = elemento('td', estado.inscritos.length ? 'Nadie coincide con la búsqueda.' : 'Aún no hay inscritos.', 'tabla__vacia');
    celda.colSpan = 6;
    fila.append(celda);
    cuerpoTabla.append(fila);
  }
  for (const i of visibles) {
    const fila = elemento('tr');
    fila.append(
      elemento('td', String(estado.inscritos.indexOf(i) + 1)),
      elemento('td', i.nombre),
      elemento('td', i.email),
      elemento('td', i.telefono ?? '—'),
      elemento('td', i.mensaje ?? '—', 'tabla__motivo'),
      elemento('td', formatoFecha.format(new Date(i.creadaEn))),
    );
    cuerpoTabla.append(fila);
  }
  const c = estado.convocatoria;
  $('#inscritos-meta').textContent = filtro
    ? `${visibles.length} de ${estado.inscritos.length} inscritos coinciden`
    : `${estado.inscritos.length} inscritos de ${c.cupos} cupos · ${c.ciudad}`;
}

async function abrirInscritos(c, boton) {
  boton.disabled = true;
  try {
    estado.convocatoria = c;
    estado.inscritos = await pedir(`/api/convocatorias/${c.id}/inscripciones`);
    $('#inscritos-titulo').textContent = c.titulo;
    buscador.value = '';
    pintarInscritos();
    dialogo.showModal();
  } catch (error) {
    mostrar(`No se pudieron cargar los inscritos: ${error.message}`, 'error');
  } finally {
    boton.disabled = false;
  }
}

buscador.addEventListener('input', pintarInscritos);

$('#descargar-csv').addEventListener('click', () => {
  const celda = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const filas = [
    ['Nombre', 'Correo', 'Teléfono', 'Motivo', 'Fecha de inscripción'],
    ...estado.inscritos.map((i) => [i.nombre, i.email, i.telefono, i.mensaje, new Date(i.creadaEn).toISOString()]),
  ];
  // BOM inicial para que Excel muestre bien las tildes.
  const csv = '﻿' + filas.map((f) => f.map(celda).join(';')).join('\r\n');
  const enlace = document.createElement('a');
  enlace.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const nombre = estado.convocatoria.titulo.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  enlace.download = `inscritos-${nombre}.csv`;
  enlace.click();
  URL.revokeObjectURL(enlace.href);
});

// ------------------------------- Inicio -------------------------------

let guardada = '';
try { guardada = sessionStorage.getItem('adminKey') ?? ''; } catch { /* almacenamiento bloqueado */ }
if (guardada) {
  inputClave.value = guardada;
  entrar(guardada).catch(() => {});
} else {
  inputClave.focus();
}
