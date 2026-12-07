// Punto de entrada del backend: crea la app Express, registra las rutas bajo /api
// y levanta el servidor.
import express from 'express';
import { db } from './config/firebase.js';
import { verificarToken } from './middlewares/verificarToken.js';
import { organizacionRouter } from './rutas/organizacion.js';
import { publicacionesRouter } from './rutas/publicaciones.js';

const app = express();

// Convierte el body JSON de los requests en req.body (necesario para PATCH/POST)
app.use(express.json());

// Health check simple: confirma que el proceso está vivo (no toca la base)
app.get('/api/health', (req, res) => { res.json({ ok: true }) });

// Health check de la base: lista las colecciones para confirmar credenciales y conexión con Firestore
app.get('/api/health/db', async (req, res) => {
    const colecciones = await db.listCollections();
    res.json({ ok: true, colecciones: colecciones.map((c) => c.id) });
});

// Devuelve los datos de la admin logueada (uid, orgId, rol).
// verificarToken corre antes: si el token falta, es inválido o la usuaria no está en "usuarios", corta ahí.
app.get('/api/admin/yo', verificarToken, (req, res) => {
    res.json(req.usuario);
});

// Rutas admin de la organización. verificarToken corre antes de cualquier ruta del router,
// así todas quedan protegidas sin repetirlo en cada una.
app.use('/api/admin/organizacion', verificarToken, organizacionRouter);

// Rutas admin de publicaciones (alta, edición y borrado), protegidas con verificarToken
app.use('/api/admin/publicaciones', verificarToken, publicacionesRouter);

// CONFIGURAR: en Render el puerto lo asigna la plataforma por la variable PORT
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});