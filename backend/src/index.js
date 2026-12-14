// Punto de entrada del backend: crea la app Express, registra las rutas bajo /api
// y levanta el servidor.
import express from 'express';
import cors from 'cors';
import { db } from './config/firebase.js';
import { verificarToken } from './middlewares/verificarToken.js';
import { soloAdminDeOrg } from './middlewares/soloAdminDeOrg.js';
import { organizacionRouter } from './rutas/organizacion.js';
import { publicacionesRouter } from './rutas/publicaciones.js';
import { solicitudesPublicasRouter, solicitudesAdminRouter } from './rutas/solicitudes.js';

const app = express();

// En Render hay un proxy delante del servidor: esto hace que req.ip sea la IP real de la persona
// (leída de X-Forwarded-For) y no la del proxy. Sin esto, el rate limit de solicitudes
// trataría a todas las personas como una sola.
// CONFIGURAR: 1 = confiar en un solo salto de proxy (el de Render)
app.set('trust proxy', 1);

// CORS: solo los dominios de ORIGENES_PERMITIDOS pueden llamar a la API desde el navegador.
// También responde solo los OPTIONS (preflight) que el navegador manda antes de los PATCH/DELETE
// y de los pedidos con header Authorization.
// Los pedidos sin header Origin (Thunder Client, webhooks de Mercado Pago) no se ven afectados.
// CONFIGURAR: ORIGENES_PERMITIDOS en el .env y en Render, separados por coma y sin espacios
app.use(cors({ origin: process.env.ORIGENES_PERMITIDOS.split(',') }));

// Convierte el body JSON de los requests en req.body (necesario para PATCH/POST)
app.use(express.json());

// Health check simple: confirma que el proceso está vivo (no toca la base)
app.get('/api/health', (req, res) => { res.json({ ok: true }) });

// TEMPORAL (Módulo 8, Paso 4): muestra qué IP ve Express detrás del proxy de Render,
// para confirmar que trust proxy está bien configurado. Borrar después de probar.
app.get('/api/ip', (req, res) => {
    // req.ip: la IP que usa el rate limit; x-forwarded-for: la cadena completa que armó el proxy
    res.json({ ip: req.ip, xForwardedFor: req.get('x-forwarded-for') });
});

// Health check de la base: lista las colecciones para confirmar credenciales y conexión con Firestore
app.get('/api/health/db', async (req, res) => {
    const colecciones = await db.listCollections();
    res.json({ ok: true, colecciones: colecciones.map((c) => c.id) });
});

// Devuelve los datos de la usuaria logueada (uid, orgId, rol).
// No lleva soloAdminDeOrg: la superadmin también tiene que poder consultar quién es.
app.get('/api/admin/yo', verificarToken, (req, res) => {
    res.json(req.usuario);
});

// Rutas admin: verificarToken identifica a la usuaria y soloAdminDeOrg deja pasar solo a admins
// de una asociación (la superadmin recibe 403). Corren antes de cualquier ruta del router.
app.use('/api/admin/organizacion', verificarToken, soloAdminDeOrg, organizacionRouter);
app.use('/api/admin/publicaciones', verificarToken, soloAdminDeOrg, publicacionesRouter);
app.use('/api/admin/solicitudes', verificarToken, soloAdminDeOrg, solicitudesAdminRouter);

// Formulario público de solicitudes de adopción (sin login)
app.use('/api/solicitudes', solicitudesPublicasRouter);

// CONFIGURAR: en Render el puerto lo asigna la plataforma por la variable PORT
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});