import { crearApp } from './app.js';
import { conectar } from './db.js';

try {
  process.loadEnvFile(); // lee .env si existe (Node 20.12+)
} catch {
  /* sin archivo .env: se usan variables del sistema o valores por defecto */
}

const {
  MONGODB_URI = 'mongodb://localhost:27017',
  MONGODB_DB = 'red_voluntaria',
  PORT = '3000',
  ADMIN_KEY = 'dev-admin',
} = process.env;

const { client, db } = await conectar(MONGODB_URI, MONGODB_DB);
const servidor = crearApp(db, { adminKey: ADMIN_KEY }).listen(Number(PORT), () => {
  console.log(`Red Voluntaria en http://localhost:${PORT}`);
});

async function apagar() {
  servidor.close();
  await client.close();
  process.exit(0);
}
process.on('SIGINT', apagar);
process.on('SIGTERM', apagar);
