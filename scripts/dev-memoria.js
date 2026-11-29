// Modo demo sin instalar MongoDB:  npm run dev:memoria
// Levanta una MongoDB temporal en memoria, carga los datos de ejemplo y arranca el servidor.
// Los datos se pierden al detenerlo (Ctrl+C). Para datos permanentes usa `npm run dev` con MongoDB real.
import { MongoMemoryServer } from 'mongodb-memory-server';

const mongo = await MongoMemoryServer.create();
process.env.MONGODB_URI = mongo.getUri();
process.env.ADMIN_KEY ??= 'dev-admin';

await import('./seed.js');
await import('../src/server.js');
console.log(`Panel admin: http://localhost:${process.env.PORT ?? 3000}/admin.html  (clave: ${process.env.ADMIN_KEY})`);
