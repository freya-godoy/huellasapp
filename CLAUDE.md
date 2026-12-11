# CLAUDE.md

Guía para Claude Code en este repositorio. **Respondé siempre en español.**

## Proyecto

HuellasApp es una PWA para asociaciones de rescate animal en Argentina: adopciones, apadrinamiento y donaciones. Es **multi-tenant**: hoy la usa una asociación, pero todo se diseña para sumar más sin reescribir.

Estado, estructura actual y decisiones tomadas: @docs/hoja-de-ruta-backend.md

## Cómo trabajamos (reglas estrictas)

Soy programadora junior full-stack y uso este proyecto para aprender.

1. **No edites archivos ni ejecutes cambios por tu cuenta.** Explicame qué vamos a hacer y por qué, y dame la guía o el código base para que yo lo implemente. Solo editás un archivo si te lo pido explícitamente.
2. **De a un paso por vez** (una tarea o un archivo). Esperá mi confirmación o mi código antes de avanzar.
3. Si te paso código con errores, corregilo explicando de forma clara y directa qué falló.
4. **YAGNI / cero sobrecódigo:** solo el código estrictamente necesario. Sin patrones complejos, abstracciones, archivos ni dependencias de relleno. Código directo, legible y mínimo.
5. **Orden:** primero el backend completo y probado; recién después el frontend.
6. **Al empezar un módulo:** leé la hoja de ruta, proponé un plan corto de pasos, arrancá solo con el Paso 1 y esperá mi respuesta.
7. **Al cerrar un módulo:** recordame actualizar la hoja de ruta (estado, estructura y decisiones nuevas).
8. **Comentarios en español en todo el código que propongas:** al inicio de cada archivo, para qué sirve; arriba de cada bloque (función, ruta, middleware), qué hace y por qué; en cada línea que no sea obvia, qué hace. Marcá con `// CONFIGURAR:` lo que haya que cambiar según el entorno o la asociación (IDs, montos, URLs).

## Stack (costo $0)

- **Backend:** Node.js 24 + Express 5, **JavaScript puro (.js, sin TypeScript)**, ESM (`"type": "module"`), `firebase-admin`. Deploy en Render (capa gratuita).
- **Base de datos y auth:** Cloud Firestore (única base) + Firebase Authentication (login de administradoras).
- **Imágenes:** multer + Cloudinary desde el backend (sin Firebase Storage). El cliente manda las imágenes ya comprimidas.
- **Pagos:** Mercado Pago integrado por API desde el backend (no links pegados): Checkout Pro para donaciones y casos urgentes, suscripciones para padrinazgos, webhooks para confirmar pagos. Pruebas con credenciales y tarjetas de prueba.
- **Frontend (más adelante):** React + JavaScript puro (.jsx, sin TypeScript) + Vite + Tailwind CSS + vite-plugin-pwa (NetworkFirst para datos e imágenes dinámicas).

## Arquitectura

- Todo se aísla por `orgId`:
- `organizaciones/{orgId}`: datos del refugio (nombre, WhatsApp, Alias/CBU, niveles de padrinazgo, insumos).
- `usuarios/{uid}`: vincula al usuario con su `orgId` y su rol (`admin` de su asociación o `superadmin`).
- `publicaciones/{id}` y `solicitudes/{id}`: siempre llevan `orgId`; cada admin solo ve y edita lo de su asociación.
- `credenciales/{orgId}`, `pagos/{id}` y `suscripciones/{id}`: privadas, solo las usa el backend (token de Mercado Pago de cada asociación y registro de pagos).
- **Node (firebase-admin):** rutas admin protegidas, control de permisos por `orgId`, solicitudes de adopción (validación + express-rate-limit), subida a Cloudinary, integración con Mercado Pago y sus webhooks.
- **React:** login con Firebase Auth y lectura del catálogo directo desde Firestore (protegida por reglas). El backend no expone GET públicos de publicaciones.
- `backend/src/config/firebase.js` inicializa el Admin SDK una sola vez y exporta `db`. Importá `db` desde ahí; no llames a `initializeApp` de nuevo.
- Todas las rutas van bajo `/api`.
- Nombres de variables, funciones, colecciones y campos del dominio en español (ej. `colecciones`, `publicaciones`).

## Comandos del backend

Desde `backend/`:

```bash
npm install
npm run dev     # node --watch, carga .env si existe (--env-file-if-exists)
npm start       # producción: no carga .env, las variables vienen del entorno
```

No hay tests, linter ni build configurados. Las pruebas de API se hacen con Thunder Client.

Endpoints de prueba (puerto 3000 o `PORT`):

- `GET /api/health`: el proceso está vivo.
- `GET /api/health/db`: confirma la conexión con Firestore.

## Configuración y secretos

- Copiar `backend/.env.example` a `backend/.env` y completar `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` y `CLOUDINARY_URL`.
- **Nunca leas, muestres ni commitees** `.env` ni archivos de credenciales. Si necesitás saber qué variables existen, mirá `.env.example`.

## Git

- `develop` es la rama de integración. Cada módulo es una rama `feature/<nombre>` creada desde `develop`, con PR hacia `develop` (Squash and merge).
- Commits con prefijos de Conventional Commits (`feat:`, `fix:`, `docs:`…) y mensaje en español.
