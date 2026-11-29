// Carga convocatorias de ejemplo:  npm run seed
import { readFile } from 'node:fs/promises';
import { conectar } from '../src/db.js';

try { process.loadEnvFile(); } catch { /* sin .env */ }

const { MONGODB_URI = 'mongodb://localhost:27017', MONGODB_DB = 'red_voluntaria' } = process.env;

const enDias = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  d.setHours(8, 0, 0, 0);
  return d;
};

const ejemplos = [
  {
    titulo: 'Refuerzo escolar de matemáticas para niños',
    descripcion: 'Acompaña a niños de primaria de la comuna Villasantana con tareas de matemáticas los sábados en la mañana.',
    organizacion: 'Fundación Colombia Próspera', ciudad: 'Pereira', categoria: 'educacion', modalidad: 'presencial',
    fecha: enDias(7), cupos: 15, habilidades: ['pedagogía', 'paciencia', 'matemáticas'],
  },
  {
    titulo: 'Siembra de árboles nativos en el río Otún',
    descripcion: 'Jornada de reforestación con guaduas y árboles nativos en la cuenca del río Otún. Incluye transporte y refrigerio.',
    organizacion: 'Corporación Verde Otún', ciudad: 'Pereira', categoria: 'ambiente', modalidad: 'presencial',
    fecha: enDias(12), cupos: 40, habilidades: ['trabajo de campo'],
  },
  {
    titulo: 'Jornada de adopción y cuidado de mascotas',
    descripcion: 'Ayuda a bañar, pasear y presentar perros y gatos rescatados durante la feria de adopción del parque.',
    organizacion: 'Huellitas Dosquebradas', ciudad: 'Dosquebradas', categoria: 'animales', modalidad: 'presencial',
    fecha: enDias(5), cupos: 20, habilidades: ['amor por los animales'],
  },
  {
    titulo: 'Mentoría virtual en programación para jóvenes',
    descripcion: 'Sesiones semanales por videollamada para enseñar HTML, CSS y JavaScript a jóvenes de colegios rurales.',
    organizacion: 'Código Rural', ciudad: 'Remota', categoria: 'educacion', modalidad: 'remota',
    fecha: enDias(3), cupos: 10, habilidades: ['javascript', 'html', 'css'],
  },
  {
    titulo: 'Brigada de salud en veredas de Santa Rosa',
    descripcion: 'Apoyo logístico en una brigada de salud: registro de pacientes, organización de filas y entrega de kits de higiene.',
    organizacion: 'Red de Salud Risaralda', ciudad: 'Santa Rosa de Cabal', categoria: 'salud', modalidad: 'presencial',
    fecha: enDias(20), cupos: 25, habilidades: ['atención al público', 'primeros auxilios'],
  },
  {
    titulo: 'Festival de lectura en la biblioteca pública',
    descripcion: 'Lee cuentos en voz alta, organiza juegos y ayuda con talleres de escritura creativa para niños y adultos mayores.',
    organizacion: 'Biblioteca Ramón Correa', ciudad: 'Manizales', categoria: 'cultura', modalidad: 'presencial',
    fecha: enDias(15), cupos: 12, habilidades: ['lectura', 'creatividad'],
  },
  {
    titulo: 'Olla comunitaria del barrio Cuba',
    descripcion: 'Prepara y sirve almuerzos para familias del barrio. Se necesitan manos en cocina, logística y limpieza.',
    organizacion: 'Junta de Acción Comunal Cuba', ciudad: 'Pereira', categoria: 'comunidad', modalidad: 'presencial',
    fecha: enDias(2), cupos: 18, habilidades: ['cocina', 'trabajo en equipo'],
  },
  {
    titulo: 'Limpieza de quebradas en Armenia',
    descripcion: 'Recolección de residuos sólidos en la quebrada La Florida y charla de separación en la fuente para vecinos.',
    organizacion: 'Quindío Limpio', ciudad: 'Armenia', categoria: 'ambiente', modalidad: 'presencial',
    fecha: enDias(9), cupos: 30, habilidades: ['trabajo de campo'],
  },
];

// 100 voluntarios ficticios (datos sintéticos: correos @example.com y teléfonos 000...).
const voluntarios = JSON.parse(await readFile(new URL('./datos/voluntarios-demo.json', import.meta.url), 'utf8'));

const { client, db } = await conectar(MONGODB_URI, MONGODB_DB);
const convocatorias = db.collection('convocatorias');
const inscripciones = db.collection('inscripciones');
await convocatorias.deleteMany({});
await inscripciones.deleteMany({});

const { insertedIds } = await convocatorias.insertMany(
  ejemplos.map((e) => ({ ...e, inscritos: 0, creadaEn: new Date() })),
);
const ids = Object.values(insertedIds);

// Reparte los voluntarios por turnos entre las convocatorias que aún tienen cupo,
// así algunas quedan llenas (para ver "Cupos agotados") y otras a medias.
const ocupados = ejemplos.map(() => 0);
const docs = [];
let turno = 0;
for (const [n, v] of voluntarios.entries()) {
  let intentos = 0;
  while (ocupados[turno % ids.length] >= ejemplos[turno % ids.length].cupos && intentos < ids.length) {
    turno += 1;
    intentos += 1;
  }
  const i = turno % ids.length;
  if (ocupados[i] >= ejemplos[i].cupos) break; // no quedan cupos en ninguna
  ocupados[i] += 1;
  turno += 1;
  docs.push({
    convocatoriaId: ids[i],
    nombre: v.nombre_completo,
    email: v.correo_electronico.toLowerCase(),
    telefono: v.telefono,
    mensaje: v.motivo,
    creadaEn: new Date(Date.now() - (voluntarios.length - n) * 3_600_000), // una por hora, en orden
  });
}
if (docs.length) await inscripciones.insertMany(docs);
await Promise.all(ids.map((id, i) => convocatorias.updateOne({ _id: id }, { $set: { inscritos: ocupados[i] } })));

console.log(`Se cargaron ${ejemplos.length} convocatorias y ${docs.length} inscripciones en ${MONGODB_DB}.`);
await client.close();
