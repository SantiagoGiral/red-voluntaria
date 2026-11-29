# Red Voluntaria

Plataforma web donde fundaciones y colectivos del Eje Cafetero publican convocatorias de voluntariado y las personas se inscriben en minutos.

![CI](https://github.com/SantiagoGiral/red-voluntaria/actions/workflows/ci.yml/badge.svg)

## Tecnologías

| Capa | Tecnología | Uso |
|---|---|---|
| Backend | **Node.js** (Express) | API REST, validación, archivos estáticos |
| Base de datos | **MongoDB** | Colecciones, índice de texto en español, índice único, agregaciones `$facet` y actualizaciones atómicas |
| Frontend | **HTML**, **CSS**, **JavaScript** | Sitio público y panel, sin frameworks; diseño responsive y modo oscuro |
| DevOps | **GitHub** | GitHub Actions (CI con MongoDB real), Dependabot, plantillas de issues y PR, CODEOWNERS |

## Funcionalidades

- Búsqueda de texto completo con relevancia (título > organización > habilidades > descripción).
- Filtros por ciudad, causa y modalidad, con paginación.
- Inscripción con **control de cupos atómico**: `findOneAndUpdate` con `$expr` impide sobrecupo incluso con inscripciones simultáneas (hay una prueba que lanza 10 a la vez sobre 3 cupos).
- Un correo no puede inscribirse dos veces (índice único); si pasa, el cupo se devuelve.
- Estadísticas en vivo con el *aggregation framework* (ocupación por causa y por ciudad).
- Panel de organizaciones protegido con clave (comparación en tiempo constante).
- El frontend pinta los datos con `textContent` para evitar XSS.

## Cómo ejecutarlo

Requisitos: Node.js 22+ y MongoDB (local o [Atlas](https://www.mongodb.com/atlas)).

```bash
npm install
cp .env.example .env      # ajusta MONGODB_URI y ADMIN_KEY
npm run seed              # carga convocatorias de ejemplo
npm run dev               # http://localhost:3000
```

Panel de organizaciones: http://localhost:3000/admin.html (usa la `ADMIN_KEY` del `.env`).

## Pruebas

```bash
npm test
```

Sin `MONGODB_URI`, las pruebas levantan una MongoDB en memoria (`mongodb-memory-server`). En GitHub Actions usan un contenedor `mongo:7` real, con Node 22 y 24.

## API

| Método | Ruta | Descripción |
|---|---|---|
| GET | `/api/convocatorias?q=&ciudad=&categoria=&modalidad=&pagina=` | Lista y busca convocatorias próximas |
| GET | `/api/convocatorias/:id` | Detalle |
| POST | `/api/convocatorias/:id/inscripciones` | Inscribirse `{nombre, email, telefono?, mensaje?}` |
| GET | `/api/estadisticas` | Totales y ocupación por causa y por ciudad |
| GET | `/api/opciones` | Categorías, modalidades y ciudades para los filtros |
| POST | `/api/convocatorias` | Crear (header `X-Admin-Key`) |
| DELETE | `/api/convocatorias/:id` | Eliminar con sus inscripciones (admin) |
| GET | `/api/convocatorias/:id/inscripciones` | Ver inscritos (admin) |

## Flujo de trabajo en GitHub

1. Crea un issue con la plantilla correspondiente (error o mejora).
2. Trabaja en una rama `feat/...` o `fix/...` y abre un pull request: la plantilla pide cómo se probó.
3. GitHub Actions corre la revisión de sintaxis y las pruebas en Node 22 y 24; CODEOWNERS asigna la revisión.
4. Dependabot abre PRs semanales para mantener las dependencias al día.
