# HuellasApp — Hoja de ruta del backend

## Cómo organizamos los chats

- **Un chat por módulo**, con nombre `Módulo N — <nombre>` (ej. `Módulo 2 — Modelo de datos y reglas`).
- **Un módulo = una rama** `feature/<nombre>` creada desde `develop`, y un Pull Request hacia `develop` al terminar (Squash and merge).
- **Al cerrar un módulo** se actualiza este documento: estado en la tabla, estructura de archivos y decisiones nuevas.
- **Para abrir el chat siguiente**, pegar el mensaje de arranque (al final de este documento) cambiando el número y el nombre del módulo.

## Estado de los módulos

|#|Módulo|Qué incluye|Rama|Estado|
|---|---|---|---|---|
|1|Setup del backend|Express + firebase-admin + endpoint `/api/health` que confirma la conexión con Firestore|`feature/setup-backend`|Terminado|
|2|Modelo de datos y reglas de Firestore|Estructura de `organizaciones`, `usuarios`, `publicaciones`, `solicitudes`; reglas (escritura bloqueada, lectura pública solo de lo que usa el catálogo); script seed con la primera asociación|`feature/modelo-datos`|Siguiente|
|3|Autenticación y permisos|Primera admin en Firebase Auth + `usuarios/{uid}`; middleware que verifica el ID token y carga `orgId` y rol|`feature/auth`|Pendiente|
|4|Organizaciones|Endpoints admin para editar datos de la asociación (WhatsApp, Alias/CBU, links de Mercado Pago, niveles de padrinazgo, insumos)|`feature/organizaciones`|Pendiente|
|5|Publicaciones|Alta, edición y cambio rápido de estado, flags de causa (adopción / padrinos / urgente con meta y recaudado), filtrado por `orgId`|`feature/publicaciones`|Pendiente|
|6|Imágenes (Cloudinary)|multer + subida a Cloudinary, URLs asociadas a la publicación|`feature/imagenes`|Pendiente|
|7|Solicitudes de adopción|POST público con validación, honeypot y express-rate-limit; GET admin con datos para el link de WhatsApp|`feature/solicitudes`|Pendiente|
|8|Deploy en Render|Variables de entorno, CORS para el dominio del frontend, prueba final en producción|`feature/deploy`|Pendiente|

La lectura del catálogo la hace React directo desde Firestore (protegida por las reglas del módulo 2), así que el backend no expone GET públicos de publicaciones.

## Estructura actual del backend

```
backend/
├── .env                    (ignorado por Git)
├── .env.example
├── package.json            ("type": "module", scripts dev/start)
├── package-lock.json
└── src/
    ├── index.js            (app Express, rutas /api/health y /api/health/db, listen)
    └── config/
        └── firebase.js     (initializeApp con cert(...) desde process.env, exporta db)
```

Dependencias: `express` ^5.3.0, `firebase-admin` ^14.5.1.

Endpoints:

- `GET /api/health` → `{ ok: true }`
- `GET /api/health/db` → `{ ok: true, colecciones: [...] }` (usa `db.listCollections()`; confirma credenciales y conexión)

## Decisiones tomadas

- `package.json` con `"type": "module"`: en imports propios la extensión `.js` es obligatoria.
- Sin nodemon ni dotenv: se usan `node --watch` y `--env-file-if-exists=.env` (nativos de Node 24). Al cambiar el `.env` hay que reiniciar a mano.
- Express 5: los errores en rutas `async` se capturan solos (sin try/catch).
- `FIREBASE_PRIVATE_KEY` se lee sin `.replace(/\\n/g, '\n')` (YAGNI): en local, Node expande los `\n` del `.env` entre comillas dobles. Confirmado funcionando.
- Puerto: `process.env.PORT || 3000` (Render asigna el puerto).
- `express.json()` se agrega recién cuando haya rutas POST/PUT.
- Pruebas de API con Thunder Client (extensión de VS Code).

## Pendientes para el módulo 8 (deploy)

- **Clave privada en Render:** pegar `FIREBASE_PRIVATE_KEY` en el panel con saltos de línea reales (multilínea), o agregar el `.replace(/\\n/g, '\n')` en `src/config/firebase.js`. Si se pega con `\n` literales, el servidor falla al arrancar con `Failed to parse private key`.

## Mensaje de arranque para cada sesión nueva

Abrir una sesión nueva de Claude Code por módulo y pegar:

```
Empezamos el Módulo N — <nombre>.
Ya estoy en develop actualizado y creé la rama feature/<nombre>.
```