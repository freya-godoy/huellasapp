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
|4|Organizaciones|Endpoints admin para editar datos de la asociación (WhatsApp, Alias/CBU, niveles de padrinazgo, insumos)|`feature/organizaciones`|Terminado|
|5|Publicaciones|Alta, edición, borrado y cambio rápido de estado, flags de causa (adopción / padrinos / urgente con meta y recaudado), filtrado por `orgId`|`feature/publicaciones`|Terminado|
|6|Imágenes (Cloudinary)|multer + subida a Cloudinary, URLs asociadas a la publicación; borrado de una imagen y de todas al eliminar la publicación|`feature/imagenes`|Terminado|
|7|Solicitudes de adopción|POST público con validación, honeypot y express-rate-limit; GET admin con datos para el link de WhatsApp; PATCH de estado|`feature/solicitudes`|Terminado|
|8|Deploy en Render|Variables de entorno, CORS para el dominio del frontend, prueba final en producción; URL pública necesaria para los webhooks de Mercado Pago|`feature/deploy`|Siguiente|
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
        ├── index.js        (app Express, express.json(), rutas /api/health, /api/health/db y /api/admin/yo; monta los routers públicos y admin)
        ├── config/
        │   └── firebase.js (initializeApp con cert(...) desde process.env, exporta db y auth)
        ├── middlewares/
        │   ├── recibirImagenes.js (multer en memoria: JPG/PNG/WebP, máx. 2 MB y 5 archivos; errores 400 en español)
        │   ├── soloAdminDeOrg.js  (403 si la usuaria no tiene orgId, o sea la superadmin; va después de verificarToken)
        │   └── verificarToken.js  (verifica el ID token, lee usuarios/{uid} y carga req.usuario)
        └── rutas/
            ├── organizacion.js (PATCH de la organización propia, con validación y limpieza)
            ├── publicaciones.js (POST, PATCH y DELETE de publicaciones; subida y borrado de imágenes en Cloudinary)
            └── solicitudes.js  (POST público con validación, honeypot y rate limit; GET y PATCH de estado para el panel)
```

Dependencias: `express` ^5.3.0, `firebase-admin` ^14.5.1, `multer` ^2.5.0, `cloudinary` ^2.11.0, `express-rate-limit` ^8.7.6.

Endpoints:

- `GET /api/health` → `{ ok: true }`
- `GET /api/health/db` → `{ ok: true, colecciones: [...] }` (usa `db.listCollections()`; confirma credenciales y conexión)
- `GET /api/admin/yo` (requiere `Authorization: Bearer <idToken>`) → `{ uid, orgId, rol }`. 401 sin token o con token inválido; 403 si la usuaria no tiene documento en `usuarios`.
- `PATCH /api/admin/organizacion` (requiere Bearer) → edita la organización de la admin logueada (`orgId` sale de `req.usuario`). Body parcial con cualquiera de: `nombre`, `alias` (texto no vacío), `whatsapp` (10 a 15 dígitos, string), `cbu` (22 dígitos, string), `nivelesPadrinazgo` (`[{ nombre, monto > 0 }]`), `insumos` (`[string]`). Responde `{ ok: true, cambios }`. 400 si un campo es inválido o no vino ningún campo permitido; 401 sin token; 403 si es superadmin (`orgId` null).
- `POST /api/admin/publicaciones` (requiere Bearer) → crea una publicación en la asociación de la admin. Todos los campos son obligatorios: `nombre`, `especie`, `sexo`, `edad`, `tamanio`, `descripcion` (puede ir vacía), `estado`, `enAdopcion`, `buscaPadrinos` (booleanos) y `urgente` (`null` o `{ motivo, meta > 0 }`). Tiene que tener al menos una causa. El backend agrega `orgId`, `imagenes: []`, `urgente.recaudado: 0` y las fechas. Responde 201 `{ ok: true, id }`. 400 si falta o es inválido un campo o no tiene causa; 403 si es superadmin.
- `PATCH /api/admin/publicaciones/:id` (requiere Bearer) → edición parcial con los mismos campos; el cambio rápido de estado es `{ estado }`. Conserva `urgente.recaudado`. Responde `{ ok: true, cambios }`. 400 si un campo es inválido, si no vino ningún campo o si queda sin causa; 404 si no existe o es de otra asociación.
- `DELETE /api/admin/publicaciones/:id` (requiere Bearer) → borra las imágenes de la publicación en Cloudinary y después el documento. Responde `{ ok: true }`. 404 si no existe o es de otra asociación.
- `POST /api/admin/publicaciones/:id/imagenes` (requiere Bearer, `multipart/form-data`, campo `imagenes`) → sube las imágenes a Cloudinary (carpeta `huellasapp/<orgId>`) y agrega `{ url, publicId }` a `imagenes`. Responde 201 `{ ok: true, imagenes }`. 400 si no vino ningún archivo, si un archivo no es JPG/PNG/WebP, pesa más de 2 MB o viene en otro campo, o si la publicación pasaría de 5 imágenes; 404 si no existe o es de otra asociación.
- `DELETE /api/admin/publicaciones/:id/imagenes` (requiere Bearer) → body `{ publicId }`; borra la imagen de Cloudinary y la saca de `imagenes`. Responde `{ ok: true }`. 400 si `publicId` no es un texto no vacío; 404 si la publicación no existe, es de otra asociación o la imagen no es de esa publicación.
- `POST /api/solicitudes` (público, sin token) → body con `publicacionId`, `nombre`, `telefono` (10 a 15 dígitos con código de país, string), `zona`, `vivienda` (`propia` | `alquiler`), `mascotasActuales` y `mensaje` (pueden ir vacíos). El backend agrega `orgId` (de la publicación), `estado: 'nueva'` y `creadoEn`. Responde 201 `{ ok: true }`. 400 si un campo falta o es inválido; 404 si la publicación no existe, no está en adopción o está adoptada; 429 si la IP pasó el límite (5 cada 15 minutos). Si viene el honeypot `sitioWeb` completo responde 201 sin guardar.
- `GET /api/admin/solicitudes` (requiere Bearer) → `{ solicitudes: [...] }` de la asociación, de la más nueva a la más vieja, cada una con `id`, sus campos, `creadoEn` en ISO y `nombrePublicacion` (`null` si la publicación fue borrada). 403 si es superadmin.
- `PATCH /api/admin/solicitudes/:id` (requiere Bearer) → body `{ estado }` (`nueva` | `contactada` | `cerrada`); cualquier otro campo se ignora. Responde `{ ok: true, estado }`. 400 si el estado es inválido; 404 si no existe o es de otra asociación.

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
  `telefono` con código de país y solo dígitos (para `wa.me/<telefono>`); `mascotasActuales` y `mensaje` son texto libre (pueden ir vacíos).
  Índice compuesto creado a mano en la consola: `orgId` ascendente + `creadoEn` descendente (lo usa el GET admin).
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
- `express.json()` global en `index.js` desde el Módulo 4. Con JSON mal formado responde 400 solo (en HTML; el frontend nunca manda JSON roto).
- Pruebas de API con Thunder Client (extensión de VS Code).
- Reglas: todo denegado por defecto. Lectura pública de `organizaciones` y `publicaciones`; `usuarios` solo el propio documento; el resto sin acceso. Ninguna escritura desde el cliente (el Admin SDK ignora las reglas).
- Lo que está en `organizaciones` y `publicaciones` es público entero: nada privado puede ir ahí.
- Sin Firebase CLI: `firestore.rules` del repo es la fuente de verdad y se pega a mano en la consola (Firestore → Reglas → Publicar). Se prueban con el Rules Playground.
- Seed: `npm run seed` (usa `--env-file=.env`, solo local). Usa `create()`, así falla con `ALREADY_EXISTS` en lugar de pisar datos. Cierra la conexión con `db.terminate()`. Sin publicaciones de ejemplo.
- Mercado Pago va integrado por API, no con links pegados: es requisito del proyecto (monto libre, suscripciones y `recaudado` automático).
- Las admins se crean a mano en la consola: usuaria en Authentication + documento `usuarios/{uid}` (ID = uid) con `orgId` y `rol`. Sin endpoint de alta por ahora (YAGNI). Login solo con correo/contraseña y **registro público bloqueado** (Authentication → Configuración → Acciones del usuario).
- Autenticación: el frontend manda `Authorization: Bearer <ID token>`. `verificarToken` lo valida con `auth.verifyIdToken()` y lee `usuarios/{uid}`. Firebase Auth solo confirma la identidad; los permisos (`orgId`, `rol`) salen de `usuarios`, no de custom claims. Deja `req.usuario = { uid, orgId, rol }` para las rutas.
- 401 = no sabemos quién es (falta el token o es inválido/vencido); 403 = sabemos quién es pero no tiene documento en `usuarios`.
- Rutas: las de health y `/api/admin/yo` siguen en `index.js`; cada módulo tiene su `express.Router` en `src/rutas/`. Los routers admin se montan con `app.use('/api/admin/...', verificarToken, soloAdminDeOrg, router)` para proteger todas sus rutas de una vez; los públicos sin middlewares. `/api/admin/yo` no lleva `soloAdminDeOrg` (la superadmin también lo usa).
- Pruebas con token sin frontend: `POST https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=<Web API Key>` (Auth en None) con `{ email, password, returnSecureToken: true }` → usar `idToken` como Bearer. El token dura 1 hora. La Web API Key (`AIza...`) está en Configuración del proyecto → Tus apps → `huellasapp-web`.
- Organización: la admin edita solo la suya. El `orgId` sale siempre de `req.usuario`, nunca de la URL ni del body; por eso la ruta va en singular (`/api/admin/organizacion`).
- Sin GET de organización en el backend: el frontend la lee directo de Firestore (lectura pública).
- La superadmin (`orgId` null) recibe 403 en rutas de una asociación. Si más adelante necesita editar organizaciones, se resuelve en ese momento.
- Validación con un objeto `VALIDACIONES` (campo → `{ valido, error }`): sus claves son la lista de campos editables y cualquier otro campo del body se ignora. Los textos se recortan con `trim()` antes de validar. Ante el primer campo inválido responde 400 y no guarda nada.
- `whatsapp` y `cbu` se validan y guardan como string (un número pasaría el regex y el CBU perdería precisión).
- Limpieza antes de guardar: de cada nivel solo `{ nombre, monto }` (nombre con trim) y los insumos con trim, porque `organizaciones` es pública y no debe guardar campos de más.
- Edición con `update()` (no `set()`): toca solo los campos enviados. Los arrays (`nivelesPadrinazgo`, `insumos`) se reemplazan enteros; el frontend manda la lista completa.
- Si el `orgId` de una admin apunta a una organización inexistente, `update()` falla y responde 500 a propósito: es un dato mal cargado, no un error del cliente.
- Publicaciones: el mismo patrón `VALIDACIONES` que en organización, con `validarCampos(body, esAlta)` compartido. En el alta todos los campos son obligatorios (`urgente: null` si no es urgente); en la edición se validan solo los que vienen.
- La superadmin se bloquea con el middleware compartido `soloAdminDeOrg` (403), montado en `index.js` para organización, publicaciones y solicitudes. Reemplaza los chequeos que estaban repetidos en cada router.
- Toda publicación tiene al menos una causa (`enAdopcion`, `buscaPadrinos` o `urgente`); si no, no aparecería en ningún catálogo. En el PATCH se chequea sobre el resultado final (`{ ...actual, ...cambios }`).
- El cambio rápido de estado usa el mismo PATCH, sin endpoint aparte (YAGNI).
- Pertenencia con `esDeLaOrg(snap, orgId)`. Si la publicación no existe o es de otra asociación responde 404 en los dos casos, para no revelar IDs ajenos.
- El PATCH usa `db.runTransaction` porque lee antes de escribir: conserva `urgente.recaudado` aunque el webhook lo modifique al mismo tiempo. La transacción devuelve un resultado y se responde afuera, porque Firestore puede reintentarla.
- `urgente: null` quita el caso y su recaudado; el historial queda en `pagos`. Si se vuelve a activar, `recaudado` arranca en 0.
- El DELETE no usa transacción: solo chequea pertenencia, y el `orgId` de una publicación no cambia. El borrado es definitivo; para "ocultar" una publicación está `estado: 'adoptado'`.
- No hay GET de publicaciones: el catálogo y el panel leen directo de Firestore (`where('orgId', '==', ...)`).
- Cloudinary se configura solo con la variable `CLOUDINARY_URL` (el SDK la lee de `process.env`), sin archivo de configuración.
- multer con `memoryStorage` (en Render el disco no es persistente), dentro del middleware `recibirImagenes`, que lo corre a mano para responder 400 en lugar de 500 cuando rechaza un archivo. Límites marcados con `// CONFIGURAR:`: 5 imágenes por publicación, 2 MB por archivo, JPG/PNG/WebP.
- Las imágenes se suben como data URI base64 con `cloudinary.uploader.upload` (evita `upload_stream` y sus callbacks), en paralelo, en la carpeta `huellasapp/<orgId>`.
- `imagenes` se modifica con `arrayUnion` / `arrayRemove`, sin transacción. `arrayRemove` recibe el objeto leído de Firestore porque compara `url` y `publicId`.
- El `publicId` del borrado va en el body (lleva `/` por la carpeta). Se verifica que esté en `imagenes` de esa publicación: si no, una admin podría borrar de Cloudinary imágenes de otra asociación.
- Al borrar una imagen o una publicación, primero se borra en Cloudinary y después en Firestore: si algo falla en el medio, reintentar completa el trabajo (`destroy` de una imagen ya borrada no tira error).
- Se usa `uploader.destroy` por imagen y no `api.delete_resources`, porque la Admin API tiene límite de llamadas por hora en el plan gratuito.
- Límites aceptados (YAGNI): si una subida falla a mitad de camino, las imágenes ya subidas quedan huérfanas en Cloudinary; dos subidas simultáneas podrían pasar el máximo; el `mimetype` lo declara el cliente, así que un archivo disfrazado lo rechaza Cloudinary con 500 (no se guarda nada).
- Solicitudes: el `orgId` sale de la publicación, nunca del body (el formulario es público). Solo se aceptan si la publicación existe, tiene `enAdopcion: true` y no está `adoptado` (`en_tratamiento` y `en_proceso` se aceptan).
- `vivienda: 'alquiler'` se acepta en el backend: si una asociación no adopta a inquilinos, lo avisa el frontend (otras asociaciones podrían aceptarlos).
- `publicacionId` se valida como ID automático de Firestore (20 letras y números): un `/` haría que `.doc()` apunte a otra ruta y respondería 500. Los textos del formulario tienen largo máximo porque el endpoint es público.
- Honeypot `sitioWeb`: el frontend lo esconde con CSS. Si llega completo se responde 201 sin guardar, para que el bot no se entere.
- `express-rate-limit` solo en el POST público: 5 intentos cada 15 minutos por IP (`// CONFIGURAR:`), contando también los 400. No más bajo porque muchas IPs móviles son compartidas (CGNAT). Contadores en memoria: se reinician con el servidor (alcanza con una instancia).
- GET admin de solicitudes: `where` + `orderBy` con índice compuesto creado a mano. Los nombres de las publicaciones se leen con un solo `db.getAll` sobre los IDs sin repetir. `creadoEn` se manda con `.toDate()` (si no, el JSON queda `{ _seconds, _nanoseconds }`). El link de WhatsApp lo arma el frontend con `telefono`.
- PATCH de solicitudes: solo cambia `estado`, en cualquier dirección (se puede corregir un error), sin transacción ni `actualizadoEn`.
- Marcadores en el código: `// CONFIGURAR:` para valores que cambian según el entorno o la asociación; `// PENDIENTE (Módulo N):` para tareas que quedan para un módulo futuro.

## Pendientes con datos reales

- Hoy existe solo `organizaciones/refugio-demo` (datos ficticios, WhatsApp falso). Cuando estén los datos reales: cambiar `orgId` y datos en `seed.js`, correr `npm run seed` y **borrar `refugio-demo`** desde la consola.
- Cada asociación necesita su cuenta de Mercado Pago con credenciales de producción (access token). Para la demo se usan credenciales de prueba.

## Pendientes para el módulo 8 (deploy)

- **Clave privada en Render:** pegar `FIREBASE_PRIVATE_KEY` en el panel con saltos de línea reales (multilínea), o agregar el `.replace(/\\n/g, '\n')` en `src/config/firebase.js`. Si se pega con `\n` literales, el servidor falla al arrancar con `Failed to parse private key`.
- **Cloudinary en Render:** cargar `CLOUDINARY_URL` en las variables de entorno del panel.
- **Rate limit detrás del proxy de Render:** agregar `app.set('trust proxy', 1)` en `index.js` (marcado con `// PENDIENTE (Módulo 8):` en `solicitudes.js`); sin eso todas las personas comparten el mismo límite.

## Pendientes para el módulo 9 (pagos)

- Si llega un pago para una publicación urgente ya borrada, el webhook tiene que registrar igual el pago en `pagos` sin romperse.

## Pendientes para el módulo 10 (suscripciones)

- Cambiar el monto de un nivel de padrinazgo desde el panel no modifica las suscripciones ya creadas en Mercado Pago: siguen cobrando el monto viejo. Definir con la asociación si se respeta el monto anterior o se actualizan.

## Mensaje de arranque para cada sesión nueva

Abrir una sesión nueva de Claude Code (o usar `/clear`) por módulo y pegar:

```
Empezamos el Módulo N — <nombre>.
Ya estoy en develop actualizado y creé la rama feature/<nombre>.
```