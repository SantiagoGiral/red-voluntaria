// Frontend público: lista, filtra y permite inscribirse (JavaScript sin frameworks).

const NOMBRES_CATEGORIA = {
  educacion: 'Educación', ambiente: 'Ambiente', salud: 'Salud',
  animales: 'Animales', comunidad: 'Comunidad', cultura: 'Cultura',
};
const formatoFecha = new Intl.DateTimeFormat('es-CO', { weekday: 'short', day: 'numeric', month: 'long' });
const formatoNumero = new Intl.NumberFormat('es-CO');

const $ = (selector) => document.querySelector(selector);
const filtros = $('#filtros');
const grilla = $('#grilla');
const dialogo = $('#dialogo');
const formInscripcion = $('#form-inscripcion');
const alerta = $('#alerta');

const estado = { pagina: 1, seleccionada: null };

async function pedir(url, opciones) {
  const res = await fetch(url, opciones);
  const cuerpo = res.status === 204 ? null : await res.json();
  if (!res.ok) {
    const error = new Error(cuerpo?.error ?? cuerpo?.errores?.join('. ') ?? 'Error inesperado');
    error.status = res.status;
    throw error;
  }
  return cuerpo;
}

function rebote(fn, ms = 300) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}

// ---------------------------- Carga de datos ----------------------------

async function cargarOpciones() {
  const { categorias, ciudades } = await pedir('/api/opciones');
  const selCategoria = filtros.elements.categoria;
  for (const c of categorias) selCategoria.add(new Option(NOMBRES_CATEGORIA[c] ?? c, c));
  const selCiudad = filtros.elements.ciudad;
  for (const c of ciudades) selCiudad.add(new Option(c, c));
}

async function cargarEstadisticas() {
  const { totales } = await pedir('/api/estadisticas');
  $('[data-cifra="convocatorias"]').textContent = formatoNumero.format(totales.convocatorias);
  $('[data-cifra="inscritos"]').textContent = formatoNumero.format(totales.inscritos);
  $('[data-cifra="ocupacion"]').textContent = `${totales.ocupacion}%`;
}

async function cargarConvocatorias() {
  const params = new URLSearchParams({ pagina: estado.pagina, porPagina: 9 });
  for (const [clave, valor] of new FormData(filtros)) if (valor) params.set(clave, valor);

  grilla.setAttribute('aria-busy', 'true');
  try {
    const datos = await pedir(`/api/convocatorias?${params}`);
    pintarConvocatorias(datos);
  } catch (error) {
    grilla.replaceChildren(mensajeVacio(`No pudimos cargar las convocatorias: ${error.message}`));
  } finally {
    grilla.removeAttribute('aria-busy');
  }
}

// ------------------------------- Pintado -------------------------------

function mensajeVacio(texto) {
  const p = document.createElement('p');
  p.className = 'vacio';
  p.textContent = texto;
  return p;
}

function crearTarjeta(c) {
  const nodo = $('#tpl-tarjeta').content.firstElementChild.cloneNode(true);
  const campo = (nombre) => nodo.querySelector(`[data-campo="${nombre}"]`);
  // textContent evita inyectar HTML (XSS) con datos que vienen de la base.
  campo('categoria').textContent = NOMBRES_CATEGORIA[c.categoria] ?? c.categoria;
  campo('modalidad').textContent = c.modalidad === 'remota' ? '🌐 Remota' : '📍 Presencial';
  campo('titulo').textContent = c.titulo;
  campo('organizacion').textContent = c.organizacion;
  campo('ciudad').textContent = c.ciudad;
  const fecha = campo('fecha');
  fecha.dateTime = c.fecha;
  fecha.textContent = formatoFecha.format(new Date(c.fecha));
  campo('cupos').textContent = c.cuposDisponibles > 0
    ? `${c.cuposDisponibles} de ${c.cupos} cupos disponibles`
    : 'Cupos agotados';
  nodo.querySelector('.barra-cupos span').style.width = `${Math.min(100, (c.inscritos / c.cupos) * 100)}%`;
  nodo.classList.toggle('tarjeta--llena', c.cuposDisponibles <= 0);
  nodo.querySelector('button').addEventListener('click', () => abrirDialogo(c));
  return nodo;
}

function pintarConvocatorias({ items, total, pagina, paginas }) {
  $('#resumen').textContent = total === 1 ? '1 convocatoria encontrada' : `${total} convocatorias encontradas`;
  grilla.replaceChildren(
    ...(items.length ? items.map(crearTarjeta) : [mensajeVacio('No hay convocatorias con esos filtros. Prueba con otra búsqueda.')]),
  );

  const nav = $('#paginacion');
  nav.replaceChildren();
  if (paginas <= 1) return;
  for (let n = 1; n <= paginas; n += 1) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = n;
    if (n === pagina) b.setAttribute('aria-current', 'page');
    b.addEventListener('click', () => {
      estado.pagina = n;
      cargarConvocatorias();
      window.scrollTo({ top: filtros.offsetTop, behavior: 'smooth' });
    });
    nav.append(b);
  }
}

// ----------------------------- Inscripción -----------------------------

function mostrarAlerta(texto, tipo) {
  alerta.textContent = texto;
  alerta.className = `alerta alerta--${tipo}`;
  alerta.hidden = false;
}

function abrirDialogo(c) {
  estado.seleccionada = c;
  $('#dialogo-titulo').textContent = c.titulo;
  $('#dialogo-meta').textContent = `${c.organizacion} · ${c.ciudad} · ${formatoFecha.format(new Date(c.fecha))}`;
  $('#dialogo-descripcion').textContent = c.descripcion;
  formInscripcion.reset();
  alerta.hidden = true;
  const sinCupos = c.cuposDisponibles <= 0;
  formInscripcion.querySelector('button[type="submit"]').disabled = sinCupos;
  if (sinCupos) mostrarAlerta('Esta convocatoria ya no tiene cupos.', 'error');
  dialogo.showModal();
}

formInscripcion.addEventListener('submit', async (evento) => {
  evento.preventDefault();
  if (!formInscripcion.checkValidity()) {
    mostrarAlerta('Revisa los campos: nombre (mínimo 3 letras) y un correo válido.', 'error');
    return;
  }
  const boton = formInscripcion.querySelector('button[type="submit"]');
  boton.disabled = true;
  try {
    const datos = Object.fromEntries(new FormData(formInscripcion));
    const r = await pedir(`/api/convocatorias/${estado.seleccionada.id}/inscripciones`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(datos),
    });
    mostrarAlerta(r.mensaje, 'exito');
    formInscripcion.reset();
    cargarConvocatorias();
    cargarEstadisticas();
  } catch (error) {
    mostrarAlerta(error.message, 'error');
    boton.disabled = false;
  }
});

// ------------------------------- Eventos -------------------------------

const alFiltrar = () => { estado.pagina = 1; cargarConvocatorias(); };
filtros.addEventListener('input', rebote(alFiltrar));
filtros.addEventListener('submit', (e) => { e.preventDefault(); alFiltrar(); });

await Promise.allSettled([cargarOpciones(), cargarEstadisticas()]);
cargarConvocatorias();
