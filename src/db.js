import { MongoClient } from 'mongodb';

/**
 * Conecta a MongoDB y crea los índices que usa la aplicación.
 * @returns {Promise<{client: MongoClient, db: import('mongodb').Db}>}
 */
export async function conectar(uri, nombreDb) {
  const client = new MongoClient(uri);
  await client.connect();
  const db = client.db(nombreDb);
  await crearIndices(db);
  return { client, db };
}

export async function crearIndices(db) {
  const convocatorias = db.collection('convocatorias');
  // Índice de texto con pesos: el título importa más que la descripción.
  await convocatorias.createIndex(
    { titulo: 'text', descripcion: 'text', organizacion: 'text', habilidades: 'text' },
    { name: 'busqueda_texto', weights: { titulo: 5, organizacion: 3, habilidades: 2, descripcion: 1 }, default_language: 'spanish' },
  );
  await convocatorias.createIndex({ ciudad: 1, categoria: 1, fecha: 1 });

  // Un correo solo puede inscribirse una vez a cada convocatoria.
  await db.collection('inscripciones').createIndex({ convocatoriaId: 1, email: 1 }, { unique: true });
}
