# CafeterIA · Tier list de preguntas (versión local + Atlas)

Aplicación web para que un grupo ordene en una **tier list** (S, A, B, C, D) las preguntas de debate sobre IA y educación y vea un **ranking agregado**.

- `/admin`: crear rankings con sus propias preguntas (desde la plantilla, copiando otro ranking o importando un JSON), editar sus preguntas, bloques y relaciones, pegar nombres y obtener un enlace personal por persona, ver quién ha votado, descargar CSV, cerrar la ronda.
- `/t/<token>`: tier list del participante (arrastrar y soltar, autoguardado).
- `/o/<ronda>`: enlace abierto opcional, cada persona escribe su nombre.
- `/r/<ronda>`: ranking ("Más interesantes", "Más polarizadoras", modo proyector).

## Una sola base de código, dos bases de datos

Todo el código habla la **API de MongoDB** (`collection.find().sort().toArray()`, `findOne`, `insertOne`, `insertMany`, `updateOne` con `$set`, `deleteMany`, `createIndex`...). Lo único que cambia es el **controlador**, y se elige con una variable de entorno:

| `DB_DRIVER` | Qué usa | Para qué |
| --- | --- | --- |
| `local` | [NeDB](https://github.com/seald/nedb) embebida, con un adaptador que imita el driver oficial de MongoDB | Desarrollo y pruebas en tu ordenador, sin instalar nada |
| `atlas` | Driver oficial `mongodb` contra MongoDB Atlas | Producción (Render) o pruebas contra la nube |

Si no defines `DB_DRIVER`, se usa `atlas` cuando existe `MONGODB_URI` y `local` en caso contrario.

Con `local`, los datos viven **en memoria** y se borran al parar. Si defines `DB_PATH=./data`, NeDB los guarda en disco (`data/<base>/<colección>.db`) y sobreviven a los reinicios.

## Ejecutar en local

Requiere **Node.js 20.12 o superior** (`node -v`).

```bash
npm install
cp .env.example .env        # en Windows: copy .env.example .env
npm run start:local
```

Abre http://localhost:3000/admin y entra con la clave que pusiste en `ADMIN_KEY` (por defecto en el ejemplo: `pon-aqui-una-clave-larga`).

Sin fichero `.env` también funciona:

```bash
ADMIN_KEY=prueba npm run start:local
# Windows PowerShell:  $env:ADMIN_KEY="prueba"; npm run start:local
```

Comprobación rápida: http://localhost:3000/healthz responde `{"ok":true,"store":"local (memoria)"}`.

## Ejecutar contra MongoDB Atlas

1. En Atlas crea un cluster **Free**, un usuario de base de datos y permite el acceso desde tu IP (o `0.0.0.0/0`). Copia la cadena `mongodb+srv://…`.
2. En `.env` pon `DB_DRIVER=atlas` y `MONGODB_URI=...` (o usa directamente `npm run start:atlas`).
3. `npm start`. `/healthz` responderá `"store":"atlas"`.

## Desplegar en Render

1. Sube esta carpeta a un repositorio de GitHub.
2. En Render: **New > Blueprint**, elige el repositorio (usa `render.yaml`, que ya fija `DB_DRIVER=atlas`) y rellena `MONGODB_URI` y `ADMIN_KEY`.
3. Abre `https://<tu-servicio>.onrender.com/admin`.

## Scripts

| Comando | Qué hace |
| --- | --- |
| `npm start` | Arranca con el controlador que diga `.env` / el entorno |
| `npm run start:local` | Fuerza NeDB local |
| `npm run start:atlas` | Fuerza Atlas (necesita `MONGODB_URI`) |
| `npm run dev` | Igual que `start`, reiniciando al guardar cambios |
| `npm test` | Tests (ranking, controlador local, persistencia en disco) |

## Variables de entorno

| Variable | Obligatoria | Para qué |
| --- | --- | --- |
| `ADMIN_KEY` | Sí | Clave del panel de administración |
| `DB_DRIVER` | No | `local` o `atlas` (ver arriba) |
| `DB_PATH` | No | Solo `local`: carpeta para guardar los datos en disco |
| `MONGODB_URI` | Con `atlas` | Cadena de conexión de Atlas |
| `MONGODB_DB` | No | Nombre de la base de datos (por defecto `cafeteria`) |
| `PORT` | No | Puerto (por defecto 3000) |
| `BASE_URL` | No | URL pública para construir enlaces; en Render se detecta sola |

## Estructura

```
server.js               servidor Express y API
src/store.js            operaciones de la app (rondas, papeletas) con API MongoDB
src/db/index.js         elige el controlador (local/atlas) según la configuración
src/db/nedb-driver.js   adaptador NeDB con la interfaz del driver de MongoDB
src/ranking.js          cálculo del ranking
src/round-config.js     preguntas de cada ranking: validación, importación y exportación en JSON
questions.json          plantilla de ejemplo para crear rankings nuevos
public/                 páginas: admin, tier list, ranking, enlace abierto
render.yaml             blueprint de Render
test/                   tests (node --test)
```

### Añadir una colección o una consulta nueva

Escríbela una vez en `src/store.js` usando la API de MongoDB y funcionará con los dos controladores. El adaptador local cubre: `find` (con `sort`, `skip`, `limit`, `project`), `findOne`, `insertOne`, `insertMany`, `updateOne`, `updateMany`, `replaceOne`, `findOneAndUpdate`, `deleteOne`, `deleteMany`, `countDocuments`, `createIndex` y `db.command({ ping: 1 })`. Los operadores de consulta y actualización (`$gt`, `$in`, `$regex`, `$set`, `$inc`, `$push`...) son los de NeDB, que siguen la sintaxis de MongoDB. Las agregaciones (`aggregate`) y las transacciones no están en el adaptador local.
