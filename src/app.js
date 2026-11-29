import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { ObjectId } from 'mongodb';
import { CATEGORIAS, MODALIDADES, validarConvocatoria, validarInscripcion } from './validacion.js';

const carpetaPublica = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

/** Express 4 no captura errores de funciones async: este envoltorio los pasa al manejador. */
const asincrono = (fn) => (req, res, next) => fn(req, res, next).catch(next);

const idValido = (id) => ObjectId.isValid(id) && String(new ObjectId(id)) === id;

function aJson({ _id, score, ...resto }) {
  return { id: _id.toString(), ...resto, cuposDisponibles: resto.cupos - resto.inscritos };
}

/**
 * Crea la aplicación Express. Recibe la base de datos ya conectada para poder
 * probarla con una MongoDB en memoria.
 */
export function crearApp(db, { adminKey }) {
  const convocatorias = db.collection('convocatorias');
  const inscripciones = db.collection('inscripciones');
  const app = express();

  app.disable('x-powered-by');
  app.use(express.json({ limit: '20kb' }));
  app.use(express.static(carpetaPublica));

  function soloAdmin(req, res, next) {
    const enviada = Buffer.from(req.get('x-admin-key') ?? '');
    const esperada = Buffer.from(adminKey);
    if (enviada.length === esperada.length && crypto.timingSafeEqual(enviada, esperada)) return next();
    res.status(401).json({ error: 'Clave de administrador inválida' });
  }

  function validarId(req, res, next) {
    if (!idValido(req.params.id)) return res.status(404).json({ error: 'Convocatoria no encontrada' });
    req.oid = new ObjectId(req.params.id);
    next();
  }

  // ----------------------------- Consultas -----------------------------

  app.get('/api/opciones', asincrono(async (_req, res) => {
    const ciudades = (await convocatorias.distinct('ciudad')).sort((a, b) => a.localeCompare(b, 'es'));
    res.json({ categorias: CATEGORIAS, modalidades: MODALIDADES, ciudades });
  }));

  app.get('/api/convocatorias', asincrono(async (req, res) => {
    const { q, ciudad, categoria, modalidad } = req.query;
    const pagina = Math.max(1, Number.parseInt(req.query.pagina, 10) || 1);
    const porPagina = Math.min(50, Math.max(1, Number.parseInt(req.query.porPagina, 10) || 12));

    const filtro = {};
    if (req.query.todas !== '1') {
      const hoy = new Date();
      hoy.setHours(0, 0, 0, 0);
      filtro.fecha = { $gte: hoy };
    }
    if (typeof ciudad === 'string' && ciudad) filtro.ciudad = ciudad;
    if (CATEGORIAS.includes(categoria)) filtro.categoria = categoria;
    if (MODALIDADES.includes(modalidad)) filtro.modalidad = modalidad;

    let cursor;
    if (typeof q === 'string' && q.trim()) {
      filtro.$text = { $search: q.trim().slice(0, 100) };
      cursor = convocatorias
        .find(filtro, { projection: { score: { $meta: 'textScore' } } })
        .sort({ score: { $meta: 'textScore' } });
    } else {
      cursor = convocatorias.find(filtro).sort({ fecha: 1 });
    }

    const [items, total] = await Promise.all([
      cursor.skip((pagina - 1) * porPagina).limit(porPagina).toArray(),
      convocatorias.countDocuments(filtro),
    ]);
    res.json({ items: items.map(aJson), total, pagina, paginas: Math.max(1, Math.ceil(total / porPagina)) });
  }));

  app.get('/api/convocatorias/:id', validarId, asincrono(async (req, res) => {
    const doc = await convocatorias.findOne({ _id: req.oid });
    if (!doc) return res.status(404).json({ error: 'Convocatoria no encontrada' });
    res.json(aJson(doc));
  }));

  // Estadísticas con el framework de agregación de MongoDB ($facet, $group, $project).
  app.get('/api/estadisticas', asincrono(async (_req, res) => {
    const ocupacion = { $cond: [{ $eq: ['$cupos', 0] }, 0, { $round: [{ $multiply: [100, { $divide: ['$inscritos', '$cupos'] }] }, 1] }] };
    const [resultado] = await convocatorias.aggregate([
      {
        $facet: {
          totales: [
            { $group: { _id: null, convocatorias: { $sum: 1 }, cupos: { $sum: '$cupos' }, inscritos: { $sum: '$inscritos' } } },
            { $project: { _id: 0, convocatorias: 1, cupos: 1, inscritos: 1, ocupacion } },
          ],
          porCategoria: [
            { $group: { _id: '$categoria', convocatorias: { $sum: 1 }, cupos: { $sum: '$cupos' }, inscritos: { $sum: '$inscritos' } } },
            { $project: { _id: 0, categoria: '$_id', convocatorias: 1, cupos: 1, inscritos: 1, ocupacion } },
            { $sort: { inscritos: -1, categoria: 1 } },
          ],
          porCiudad: [
            { $group: { _id: '$ciudad', convocatorias: { $sum: 1 } } },
            { $project: { _id: 0, ciudad: '$_id', convocatorias: 1 } },
            { $sort: { convocatorias: -1, ciudad: 1 } },
            { $limit: 5 },
          ],
        },
      },
    ]).toArray();
    res.json({
      totales: resultado.totales[0] ?? { convocatorias: 0, cupos: 0, inscritos: 0, ocupacion: 0 },
      porCategoria: resultado.porCategoria,
      porCiudad: resultado.porCiudad,
    });
  }));

  // ---------------------------- Inscripciones ----------------------------

  app.post('/api/convocatorias/:id/inscripciones', validarId, asincrono(async (req, res) => {
    const { datos, errores } = validarInscripcion(req.body);
    if (errores) return res.status(400).json({ errores });

    // Reserva un cupo de forma atómica: solo incrementa si todavía hay cupos.
    const reservada = await convocatorias.findOneAndUpdate(
      { _id: req.oid, $expr: { $lt: ['$inscritos', '$cupos'] } },
      { $inc: { inscritos: 1 } },
      { returnDocument: 'after' },
    );
    if (!reservada) {
      const existe = await convocatorias.countDocuments({ _id: req.oid }, { limit: 1 });
      return existe
        ? res.status(409).json({ error: 'Ya no quedan cupos en esta convocatoria' })
        : res.status(404).json({ error: 'Convocatoria no encontrada' });
    }

    try {
      await inscripciones.insertOne({ convocatoriaId: req.oid, ...datos, creadaEn: new Date() });
    } catch (err) {
      await convocatorias.updateOne({ _id: req.oid }, { $inc: { inscritos: -1 } }); // devolver el cupo
      if (err.code === 11000) return res.status(409).json({ error: 'Este correo ya está inscrito en la convocatoria' });
      throw err;
    }
    res.status(201).json({
      mensaje: `¡Listo, ${datos.nombre}! Quedaste inscrito en "${reservada.titulo}".`,
      cuposDisponibles: reservada.cupos - reservada.inscritos,
    });
  }));

  // ------------------------------ Admin ------------------------------

  app.post('/api/convocatorias', soloAdmin, asincrono(async (req, res) => {
    const { datos, errores } = validarConvocatoria(req.body);
    if (errores) return res.status(400).json({ errores });
    const doc = { ...datos, inscritos: 0, creadaEn: new Date() };
    const { insertedId } = await convocatorias.insertOne(doc);
    res.status(201).json(aJson({ _id: insertedId, ...doc }));
  }));

  app.delete('/api/convocatorias/:id', soloAdmin, validarId, asincrono(async (req, res) => {
    const { deletedCount } = await convocatorias.deleteOne({ _id: req.oid });
    if (!deletedCount) return res.status(404).json({ error: 'Convocatoria no encontrada' });
    await inscripciones.deleteMany({ convocatoriaId: req.oid });
    res.status(204).end();
  }));

  app.get('/api/convocatorias/:id/inscripciones', soloAdmin, validarId, asincrono(async (req, res) => {
    const lista = await inscripciones
      .find({ convocatoriaId: req.oid }, { projection: { convocatoriaId: 0 } })
      .sort({ creadaEn: 1 })
      .toArray();
    res.json(lista.map(({ _id, ...resto }) => ({ id: _id.toString(), ...resto })));
  }));

  // ------------------------------ Errores ------------------------------

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Cuerpo demasiado grande' });
    console.error(err);
    res.status(500).json({ error: 'Error interno del servidor' });
  });

  return app;
}
