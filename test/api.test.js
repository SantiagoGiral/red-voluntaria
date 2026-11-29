import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, test } from 'node:test';
import { MongoClient } from 'mongodb';
import { crearApp } from '../src/app.js';
import { crearIndices } from '../src/db.js';

// En GitHub Actions se usa el contenedor de MongoDB (MONGODB_URI);
// en local se levanta una MongoDB en memoria.
let memoria;
let client;
let db;
let servidor;
let base;
const ADMIN = { 'x-admin-key': 'clave-test', 'content-type': 'application/json' };
const JSON_H = { 'content-type': 'application/json' };

const enDias = (n) => new Date(Date.now() + n * 86_400_000).toISOString();

const convocatoria = (extra = {}) => ({
  titulo: 'Siembra de árboles en el río Otún',
  descripcion: 'Jornada de reforestación con especies nativas en la cuenca del río.',
  organizacion: 'Corporación Verde',
  ciudad: 'Pereira',
  categoria: 'ambiente',
  modalidad: 'presencial',
  fecha: enDias(10),
  cupos: 2,
  habilidades: ['Trabajo de campo'],
  ...extra,
});

async function api(ruta, opciones = {}) {
  const res = await fetch(base + ruta, opciones);
  const cuerpo = res.status === 204 ? null : await res.json();
  return { status: res.status, cuerpo };
}

async function crear(extra) {
  const r = await api('/api/convocatorias', { method: 'POST', headers: ADMIN, body: JSON.stringify(convocatoria(extra)) });
  assert.equal(r.status, 201, JSON.stringify(r.cuerpo));
  return r.cuerpo;
}

const inscribir = (id, datos) =>
  api(`/api/convocatorias/${id}/inscripciones`, { method: 'POST', headers: JSON_H, body: JSON.stringify(datos) });

before(async () => {
  let uri = process.env.MONGODB_URI;
  if (!uri) {
    const { MongoMemoryServer } = await import('mongodb-memory-server');
    memoria = await MongoMemoryServer.create();
    uri = memoria.getUri();
  }
  client = await MongoClient.connect(uri);
  db = client.db('red_voluntaria_test');
  await db.dropDatabase();
  await crearIndices(db);
  servidor = crearApp(db, { adminKey: 'clave-test' }).listen(0);
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(async () => {
  servidor?.close();
  await db?.dropDatabase();
  await client?.close();
  await memoria?.stop();
});

beforeEach(async () => {
  await db.collection('convocatorias').deleteMany({});
  await db.collection('inscripciones').deleteMany({});
});

describe('convocatorias', () => {
  test('crear exige clave de administrador', async () => {
    const r = await api('/api/convocatorias', { method: 'POST', headers: JSON_H, body: JSON.stringify(convocatoria()) });
    assert.equal(r.status, 401);
  });

  test('valida los datos', async () => {
    const r = await api('/api/convocatorias', {
      method: 'POST', headers: ADMIN, body: JSON.stringify(convocatoria({ categoria: 'otra', cupos: 0 })),
    });
    assert.equal(r.status, 400);
    assert.equal(r.cuerpo.errores.length, 2);
  });

  test('lista, filtra y busca por texto', async () => {
    await crear();
    await crear({ titulo: 'Clases de programación web', descripcion: 'Enseña JavaScript a jóvenes de colegios rurales.', categoria: 'educacion', modalidad: 'remota', ciudad: 'Remota' });
    await crear({ titulo: 'Jornada pasada de limpieza', fecha: enDias(-5) });

    const todas = await api('/api/convocatorias');
    assert.equal(todas.cuerpo.total, 2, 'las pasadas no se listan por defecto');
    assert.equal(todas.cuerpo.items[0].cuposDisponibles, 2);

    const educacion = await api('/api/convocatorias?categoria=educacion');
    assert.deepEqual(educacion.cuerpo.items.map((c) => c.ciudad), ['Remota']);

    const busqueda = await api('/api/convocatorias?q=javascript');
    assert.equal(busqueda.cuerpo.total, 1);
    assert.match(busqueda.cuerpo.items[0].titulo, /programación/);
  });

  test('id inválido responde 404', async () => {
    assert.equal((await api('/api/convocatorias/no-es-un-id')).status, 404);
  });
});

describe('inscripciones', () => {
  test('respeta los cupos y no permite correos duplicados', async () => {
    const c = await crear({ cupos: 2 });

    const r1 = await inscribir(c.id, { nombre: 'Ana Gómez', email: 'ana@correo.com' });
    assert.equal(r1.status, 201);
    assert.equal(r1.cuerpo.cuposDisponibles, 1);

    const dup = await inscribir(c.id, { nombre: 'Ana Gómez', email: 'ANA@correo.com' });
    assert.equal(dup.status, 409);

    assert.equal((await inscribir(c.id, { nombre: 'Luis Pérez', email: 'luis@correo.com' })).status, 201);
    const lleno = await inscribir(c.id, { nombre: 'Sara Ruiz', email: 'sara@correo.com' });
    assert.equal(lleno.status, 409);
    assert.match(lleno.cuerpo.error, /cupos/);

    const detalle = await api(`/api/convocatorias/${c.id}`);
    assert.equal(detalle.cuerpo.inscritos, 2, 'el duplicado devolvió su cupo');

    const lista = await api(`/api/convocatorias/${c.id}/inscripciones`, { headers: ADMIN });
    assert.deepEqual(lista.cuerpo.map((i) => i.email), ['ana@correo.com', 'luis@correo.com']);
  });

  test('inscripciones simultáneas nunca superan los cupos', async () => {
    const c = await crear({ cupos: 3 });
    const intentos = await Promise.all(
      Array.from({ length: 10 }, (_, i) => inscribir(c.id, { nombre: `Voluntario ${i}`, email: `v${i}@correo.com` })),
    );
    assert.equal(intentos.filter((r) => r.status === 201).length, 3);
    assert.equal((await db.collection('inscripciones').countDocuments()), 3);
  });

  test('valida el formulario', async () => {
    const c = await crear();
    const r = await inscribir(c.id, { nombre: 'A', email: 'malo' });
    assert.equal(r.status, 400);
    assert.equal(r.cuerpo.errores.length, 2);
  });
});

describe('estadísticas y admin', () => {
  test('agrega por categoría y ciudad', async () => {
    const c = await crear({ cupos: 4 });
    await crear({ categoria: 'salud', ciudad: 'Manizales', cupos: 10 });
    await inscribir(c.id, { nombre: 'Ana Gómez', email: 'ana@correo.com' });

    const { cuerpo } = await api('/api/estadisticas');
    assert.deepEqual(cuerpo.totales, { convocatorias: 2, cupos: 14, inscritos: 1, ocupacion: 7.1 });
    assert.equal(cuerpo.porCategoria[0].categoria, 'ambiente');
    assert.equal(cuerpo.porCategoria[0].ocupacion, 25);
    assert.equal(cuerpo.porCiudad.length, 2);
  });

  test('eliminar borra también las inscripciones', async () => {
    const c = await crear();
    await inscribir(c.id, { nombre: 'Ana Gómez', email: 'ana@correo.com' });
    assert.equal((await api(`/api/convocatorias/${c.id}`, { method: 'DELETE', headers: ADMIN })).status, 204);
    assert.equal(await db.collection('inscripciones').countDocuments(), 0);
  });

  test('sirve el frontend', async () => {
    const res = await fetch(base + '/');
    assert.equal(res.status, 200);
    assert.match(await res.text(), /Red Voluntaria/);
  });
});
