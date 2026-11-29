export const CATEGORIAS = ['educacion', 'ambiente', 'salud', 'animales', 'comunidad', 'cultura'];
export const MODALIDADES = ['presencial', 'remota'];

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function texto(valor, campo, min, max, errores) {
  if (typeof valor !== 'string' || valor.trim().length < min || valor.trim().length > max) {
    errores.push(`${campo} debe tener entre ${min} y ${max} caracteres`);
    return undefined;
  }
  return valor.trim();
}

/** Valida el cuerpo de una convocatoria nueva. Devuelve { datos } o { errores }. */
export function validarConvocatoria(body = {}) {
  const errores = [];
  const datos = {
    titulo: texto(body.titulo, 'titulo', 5, 120, errores),
    descripcion: texto(body.descripcion, 'descripcion', 20, 2000, errores),
    organizacion: texto(body.organizacion, 'organizacion', 2, 120, errores),
    ciudad: texto(body.ciudad, 'ciudad', 2, 80, errores),
  };

  if (!CATEGORIAS.includes(body.categoria)) errores.push(`categoria debe ser una de: ${CATEGORIAS.join(', ')}`);
  else datos.categoria = body.categoria;

  if (!MODALIDADES.includes(body.modalidad)) errores.push(`modalidad debe ser una de: ${MODALIDADES.join(', ')}`);
  else datos.modalidad = body.modalidad;

  const fecha = new Date(body.fecha);
  if (Number.isNaN(fecha.getTime())) errores.push('fecha no es válida');
  else datos.fecha = fecha;

  const cupos = Number(body.cupos);
  if (!Number.isInteger(cupos) || cupos < 1 || cupos > 1000) errores.push('cupos debe ser un entero entre 1 y 1000');
  else datos.cupos = cupos;

  const habilidades = Array.isArray(body.habilidades) ? body.habilidades : [];
  datos.habilidades = habilidades
    .filter((h) => typeof h === 'string' && h.trim())
    .map((h) => h.trim().toLowerCase())
    .slice(0, 10);

  return errores.length ? { errores } : { datos };
}

/** Valida el formulario de inscripción de un voluntario. */
export function validarInscripcion(body = {}) {
  const errores = [];
  const datos = {
    nombre: texto(body.nombre, 'nombre', 3, 100, errores),
  };
  if (typeof body.email !== 'string' || !EMAIL.test(body.email.trim())) errores.push('email no es válido');
  else datos.email = body.email.trim().toLowerCase();

  if (body.telefono !== undefined && body.telefono !== '') {
    if (typeof body.telefono !== 'string' || !/^[0-9+\s-]{7,20}$/.test(body.telefono)) errores.push('telefono no es válido');
    else datos.telefono = body.telefono.trim();
  }
  if (body.mensaje) {
    datos.mensaje = String(body.mensaje).trim().slice(0, 500);
  }
  return errores.length ? { errores } : { datos };
}
