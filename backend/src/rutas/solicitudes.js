// Rutas de solicitudes de adopción.
// - solicitudesPublicasRouter: POST público (sin login) que usa el formulario del catálogo.
// - solicitudesAdminRouter: rutas del panel (listar y cambiar estado), protegidas en index.js.
// El orgId de la solicitud sale siempre de la publicación, nunca del body.
import { Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { rateLimit } from 'express-rate-limit';
import { db } from '../config/firebase.js';

export const solicitudesPublicasRouter = Router();

// Devuelve una función que valida un texto de hasta "max" caracteres.
// Si puedeVacio es false (por defecto), además exige que no esté vacío.
const esTexto = (max, puedeVacio = false) => (valor) =>
    typeof valor === 'string' && valor.length <= max && (puedeVacio || valor !== '');

// Campos del formulario, con su validación y su mensaje de error. Todos son obligatorios
// (mascotasActuales y mensaje pueden ir vacíos). Cualquier otro campo del body se ignora.
const VALIDACIONES = {
    // Los IDs automáticos de Firestore son 20 letras y números. Validarlo evita que un "/"
    // en el ID haga que .doc() apunte a otra ruta y responda 500.
    publicacionId: { valido: (v) => typeof v === 'string' && /^[A-Za-z0-9]{20}$/.test(v), error: 'publicacionId no es válido' },
    nombre: { valido: esTexto(100), error: 'nombre es obligatorio (hasta 100 caracteres)' },
    // Con código de país y sin "+", espacios ni guiones: la admin lo usa para abrir wa.me/<telefono>
    telefono: { valido: (v) => typeof v === 'string' && /^\d{10,15}$/.test(v), error: 'telefono debe tener entre 10 y 15 dígitos, sin espacios ni símbolos' },
    zona: { valido: esTexto(100), error: 'zona es obligatoria (hasta 100 caracteres)' },
    vivienda: { valido: (v) => ['propia', 'alquiler'].includes(v), error: 'vivienda debe ser "propia" o "alquiler"' },
    mascotasActuales: { valido: esTexto(300, true), error: 'mascotasActuales debe ser un texto de hasta 300 caracteres' },
    mensaje: { valido: esTexto(1000, true), error: 'mensaje debe ser un texto de hasta 1000 caracteres' },
};

// Limita cuántas solicitudes puede mandar una misma IP, para frenar spam y bots.
// Los contadores viven en memoria: se reinician si se reinicia el servidor (alcanza con una sola instancia).
// PENDIENTE (Módulo 8): en Render hay un proxy delante; sin app.set('trust proxy', 1) en index.js,
// req.ip sería la del proxy y todas las personas compartirían el mismo límite.
const limitarSolicitudes = rateLimit({
    // CONFIGURAR: ventana de tiempo y cantidad de intentos por IP (no muy bajo: muchas IPs móviles son compartidas)
    windowMs: 15 * 60 * 1000, // 15 minutos, en milisegundos
    limit: 5,
    standardHeaders: 'draft-8', // informa el límite en el header RateLimit (estándar actual)
    legacyHeaders: false, // sin los headers viejos X-RateLimit-*
    message: { error: 'Demasiadas solicitudes. Probá de nuevo en unos minutos' }, // se responde como JSON con 429
});

// POST /api/solicitudes
// Público: guarda una solicitud de adopción para una publicación en adopción.
// Protegido contra spam con un límite de pedidos por IP (limitarSolicitudes) y un campo trampa (honeypot).
solicitudesPublicasRouter.post('/', limitarSolicitudes, async (req, res) => {
    const body = req.body || {}; // || {} por si el request no trae JSON

    // Honeypot: "sitioWeb" es un campo oculto en el formulario; una persona lo deja vacío.
    // Si viene completo es un bot: respondemos 201 igual para que no se dé cuenta, pero no guardamos nada.
    if (body.sitioWeb) {
        return res.status(201).json({ ok: true });
    }

    // Valida todos los campos; si falta uno llega undefined y no pasa la validación
    const solicitud = {};
    for (const [campo, { valido, error }] of Object.entries(VALIDACIONES)) {
        // A los textos les sacamos los espacios de los bordes antes de validar y guardar
        const valor = typeof body[campo] === 'string' ? body[campo].trim() : body[campo];
        if (!valido(valor)) {
            return res.status(400).json({ error });
        }
        solicitud[campo] = valor;
    }

    // La publicación tiene que existir, estar en adopción y no estar adoptada
    const snap = await db.collection('publicaciones').doc(solicitud.publicacionId).get();
    if (!snap.exists || !snap.data().enAdopcion || snap.data().estado === 'adoptado') {
        return res.status(404).json({ error: 'La publicación no existe o no está en adopción' });
    }

    await db.collection('solicitudes').add({
        ...solicitud,
        orgId: snap.data().orgId, // de la publicación, nunca del body
        estado: 'nueva',
        creadoEn: FieldValue.serverTimestamp(),
    });

    // No devolvemos el id: quien completa el formulario no lo necesita
    res.status(201).json({ ok: true });
});

export const solicitudesAdminRouter = Router();

// GET /api/admin/solicitudes
// Lista las solicitudes de la asociación de la admin, de la más nueva a la más vieja,
// con el nombre de la publicación (null si la publicación fue borrada).
// Requiere un índice compuesto en Firestore (orgId + creadoEn desc): se crea con el link del primer error.
solicitudesAdminRouter.get('/', async (req, res) => {
    const snap = await db
        .collection('solicitudes')
        .where('orgId', '==', req.usuario.orgId)
        .orderBy('creadoEn', 'desc')
        .get();

    // Sin solicitudes devolvemos la lista vacía (getAll necesita al menos una referencia)
    if (snap.empty) {
        return res.json({ solicitudes: [] });
    }

    // IDs de publicación sin repetir (new Set descarta duplicados) y una sola lectura para todas
    const ids = [...new Set(snap.docs.map((doc) => doc.data().publicacionId))];
    const publicaciones = await db.getAll(...ids.map((id) => db.collection('publicaciones').doc(id)));

    // publicacionId → nombre, o null si la publicación ya no existe
    const nombres = {};
    for (const pub of publicaciones) {
        nombres[pub.id] = pub.exists ? pub.data().nombre : null;
    }

    const solicitudes = snap.docs.map((doc) => {
        const datos = doc.data();
        return {
            id: doc.id, // lo necesita el panel para cambiar el estado (Paso 4)
            ...datos,
            creadoEn: datos.creadoEn.toDate(), // Timestamp → fecha (en el JSON sale como texto ISO)
            nombrePublicacion: nombres[datos.publicacionId],
        };
    });

    res.json({ solicitudes });
});

// PATCH /api/admin/solicitudes/:id
// Cambia el estado de una solicitud de la asociación (nueva → contactada → cerrada, o volver atrás si fue un error).
// Solo se puede cambiar el estado: los datos de la persona interesada no se editan desde el panel.
// Sin transacción: solo chequeamos de quién es, y el orgId de una solicitud nunca cambia.
solicitudesAdminRouter.patch('/:id', async (req, res) => {
    const { estado } = req.body || {}; // || {} por si el request no trae JSON

    if (!['nueva', 'contactada', 'cerrada'].includes(estado)) {
        return res.status(400).json({ error: 'estado debe ser "nueva", "contactada" o "cerrada"' });
    }

    const ref = db.collection('solicitudes').doc(req.params.id);
    const snap = await ref.get();

    // Si no existe o es de otra asociación respondemos 404 igual, para no revelar IDs ajenos
    if (!snap.exists || snap.data().orgId !== req.usuario.orgId) {
        return res.status(404).json({ error: 'Solicitud no encontrada' });
    }

    await ref.update({ estado });
    res.json({ ok: true, estado });
});