# HuellasApp — Hoja de ruta del backend

## Cómo organizamos las sesiones

- **Una sesión de Claude Code por módulo**, con nombre `Módulo N — <nombre>` (ej. `Módulo 2 — Modelo de datos y reglas`).
- **Un módulo = una rama** `feature/<nombre>` creada desde `develop`, y un Pull Request hacia `develop` al terminar (Squash and merge).
- **Al cerrar un módulo** se actualiza este documento: estado en la tabla, estructura de archivos y decisiones nuevas.
- **Para abrir la sesión siguiente**, pegar el mensaje de arranque (al final de este documento) cambiando el número y el nombre del módulo.

## Estado de los módulos

|#|Módulo|Qué incluye|Rama|Estado|
|---|---|---|---|---|
|1|Setup del backend|Express + firebase-admin + endpoint `/api/health` que confirma la conexión con Firestore|`feature/setup-backend`|Terminado|
|2|Modelo de datos y reglas de Firestore|Estructura de las colecciones; reglas (escritura bloqueada, lectura pública solo de lo que usa el catálogo); script seed con la primera asociación|`feature/modelo-datos`|Terminado|
|3|Autenticación y permisos|Primera admin en Firebase Auth + `usuarios/{uid}`; middleware que verifica el ID token y carga `orgId` y rol|`feature/auth`|Terminado|
|4|Organizaciones|Endpoints admin para editar datos de la asociación (WhatsApp, Alias/CBU, niveles de padrinazgo, insumos)|`feature/organizaciones`|Siguiente|
|5|Publicaciones|Alta, edición y cambio rápido de estado, flags de causa (adopción / padrinos / urgente con meta y recaudado), filtrado por `orgId`|`feature/publicaciones`|Pendiente|
|6|Imágenes (Cloudinary)|multer + subida a Cloudinary, URLs asociadas a la publicación|`feature/imagenes`|Pendiente|
|7|Solicitudes de adopción|POST público con validación, honeypot y express-rate-limit; GET admin con datos para el link de WhatsApp|`feature/solicitudes`|Pendiente|
|8|Deploy en Render|Variables de entorno, CORS para el dominio del frontend, prueba final en producción; URL pública necesaria para los webhooks de Mercado Pago|`feature/deploy`|Pendiente|
|9|Mercado Pago: pagos|Carga del access token de cada asociación en `credenciales`; donaciones (montos rápidos + monto libre) y aportes a casos urgentes con Checkout Pro; webhook que registra el pago en `pagos` y actualiza `recaudado`; pruebas en sandbox|`feature/mp-pagos`|Pendiente|
|10|Mercado Pago: suscripciones|Niveles de padrinazgo como suscripción mensual creada desde la app; registro en `suscripciones`|`feature/mp-suscripciones`|Pendiente|

La lectura del catálogo la hace React directo desde Firestore (protegida por las reglas del módulo 2), así que el backend no expone GET públicos de publicaciones.

## Estructura actual

```
huellasapp/
├── .claude/
│   └── settings.json       (permisos de Claude Code: modo default, sin leer backend/.env)
├── CLAUDE.md               (reglas de trabajo para Claude Code; importa esta hoja de ruta)
├── docs/
│   └── hoja-de-ruta-backend.md
├── firestore.rules         (reglas de Firestore; se publican a mano en la consola)
└── backend/
    ├── .env                (ignorado por Git)
    ├── .env.example
    ├── package.json        ("type": "module", scripts dev/start/seed)
    ├── package-lock.json
    ├── scripts/
    │   └── seed.js         (crea una organización con create(); falla si ya existe)
    └── src/
        ├── index.js        (app Express, rutas /api/health, /api/health/db y /api/admin/yo, listen)
        ├── config/
        │   └── firebase.js (initializeApp con cert(...) desde process.env, exporta db y auth)
        └── middlewares/
            └── verificarToken.js (verifica el ID token, lee usuarios/{uid} y carga req.usuario)
```

Dependencias: `express` ^5.3.0, `firebase-admin` ^14.5.1.

Endpoints:

- `GET /api/health` → `{ ok: true }`
- `GET /api/health/db` → `{ ok: true, colecciones: [...] }` (usa `db.listCollections()`; confirma credenciales y conexión)
- `GET /api/admin/yo` (requiere `Authorization: Bearer <idToken>`) → `{ uid, orgId, rol }`. 401 sin token o con token inválido; 403 si la usuaria no tiene documento en `usuarios`.

## Modelo de datos

Colecciones planas; todo lo de una asociación lleva `orgId`. Fechas con `FieldValue.serverTimestamp()`.

- `organizaciones/{orgId}` — ID = slug legible (ej. `refugio-demo`). Lectura pública.
  `nombre`, `whatsapp` (formato wa.me, sin +), `alias`, `cbu`,
  `nivelesPadrinazgo: [{ nombre, monto }]`, `insumos: [string]`, `creadoEn`
- `usuarios/{uid}` — ID = uid de Firebase Auth. Cada usuario lee solo el suyo.
  `orgId` (null si superadmin), `rol: 'admin' | 'superadmin'`
- `publicaciones/{id}` — ID automático. Lectura pública.
  `orgId`, `nombre`, `especie: 'perro' | 'gato'`, `sexo: 'hembra' | 'macho'`,
  `edad: 'cachorro' | 'adulto'`, `tamanio: 'chico' | 'mediano' | 'grande'`, `descripcion`
  (castrado/vacunado van acá), `imagenes: [{ url, publicId }]`,
  `estado: 'disponible' | 'en_tratamiento' | 'en_proceso' | 'adoptado'`,
  `enAdopcion`, `buscaPadrinos`, `urgente: null | { motivo, meta, recaudado }`,
  `creadoEn`, `actualizadoEn`
- `solicitudes/{id}` — ID automático. Sin acceso desde el cliente.
  `orgId`, `publicacionId`, `nombre`, `telefono`, `zona`, `vivienda: 'propia' | 'alquiler'`,
  `mascotasActuales`, `mensaje`, `estado: 'nueva' | 'contactada' | 'cerrada'`, `creadoEn`
- `credenciales/{orgId}` — Sin acceso desde el cliente. `mpAccessToken`.
- `pagos/{id}` — ID = id del pago en Mercado Pago (evita duplicados con `create()`). Sin acceso desde el cliente.
  `orgId`, `tipo: 'donacion' | 'urgente'`, `publicacionId` (null si es donación general), `monto`, `creadoEn`
- `suscripciones/{id}` — ID = id de la suscripción en Mercado Pago. Sin acceso desde el cliente.
  `orgId`, `nivel`, `monto`, `estado`, `creadoEn`
- `urgente.recaudado` lo actualiza solo el webhook de Mercado Pago, nunca el panel admin.

## Decisiones tomadas

- `package.json` con `"type": "module"`: en imports propios la extensión `.js` es obligatoria.
- Sin nodemon ni dotenv: se usan `node --watch` y `--env-file-if-exists=.env` (nativos de Node 24). Al cambiar el `.env` hay que reiniciar a mano.
- Express 5: los errores en rutas `async` se capturan solos (sin try/catch) y responden 500. Excepción: en `verificarToken` se usa try/catch solo en `verifyIdToken`, para responder 401 (error del cliente) en vez de 500.
- `FIREBASE_PRIVATE_KEY` se lee sin `.replace(/\\n/g, '\n')` (YAGNI): en local, Node expande los `\n` del `.env` entre comillas dobles. Confirmado funcionando.
- Puerto: `process.env.PORT || 3000` (Render asigna el puerto).
- `express.json()` se agrega recién cuando haya rutas POST/PUT.
- Pruebas de API con Thunder Client (extensión de VS Code).
- Reglas: todo denegado por defecto. Lectura pública de `organizaciones` y `publicaciones`; `usuarios` solo el propio documento; el resto sin acceso. Ninguna escritura desde el cliente (el Admin SDK ignora las reglas).
- Lo que está en `organizaciones` y `publicaciones` es público entero: nada privado puede ir ahí.
- Sin Firebase CLI: `firestore.rules` del repo es la fuente de verdad y se pega a mano en la consola (Firestore → Reglas → Publicar). Se prueban con el Rules Playground.
- Seed: `npm run seed` (usa `--env-file=.env`, solo local). Usa `create()`, así falla con `ALREADY_EXISTS` en lugar de pisar datos. Cierra la conexión con `db.terminate()`. Sin publicaciones de ejemplo.
- Mercado Pago va integrado por API, no con links pegados: es requisito del proyecto (monto libre, suscripciones y `recaudado` automático).
- Las admins se crean a mano en la consola: usuaria en Authentication + documento `usuarios/{uid}` (ID = uid) con `orgId` y `rol`. Sin endpoint de alta por ahora (YAGNI). Login solo con correo/contraseña y **registro público bloqueado** (Authentication → Configuración → Acciones del usuario).
- Autenticación: el frontend manda `Authorization: Bearer <ID token>`. `verificarToken` lo valida con `auth.verifyIdToken()` y lee `usuarios/{uid}`. Firebase Auth solo confirma la identidad; los permisos (`orgId`, `rol`) salen de `usuarios`, no de custom claims. Deja `req.usuario = { uid, orgId, rol }` para las rutas.
- 401 = no sabemos quién es (falta el token o es inválido/vencido); 403 = sabemos quién es pero no tiene documento en `usuarios`.
- Las rutas van directo en `index.js` mientras sean pocas; el `express.Router` por módulo arranca en el Módulo 4.
- Pruebas con token sin frontend: `POST https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=<Web API Key>` (Auth en None) con `{ email, password, returnSecureToken: true }` → usar `idToken` como Bearer. El token dura 1 hora. La Web API Key (`AIza...`) está en Configuración del proyecto → Tus apps → `huellasapp-web`.

## Pendientes con datos reales

- Hoy existe solo `organizaciones/refugio-demo` (datos ficticios, WhatsApp falso). Cuando estén los datos reales: cambiar `orgId` y datos en `seed.js`, correr `npm run seed` y **borrar `refugio-demo`** desde la consola.
- Cada asociación necesita su cuenta de Mercado Pago con credenciales de producción (access token). Para la demo se usan credenciales de prueba.

## Pendientes para el módulo 8 (deploy)

- **Clave privada en Render:** pegar `FIREBASE_PRIVATE_KEY` en el panel con saltos de línea reales (multilínea), o agregar el `.replace(/\\n/g, '\n')` en `src/config/firebase.js`. Si se pega con `\n` literales, el servidor falla al arrancar con `Failed to parse private key`.

## Mensaje de arranque para cada sesión nueva

Abrir una sesión nueva de Claude Code (o usar `/clear`) por módulo y pegar:

```
Empezamos el Módulo N — <nombre>.
Ya estoy en develop actualizado y creé la rama feature/<nombre>.
```