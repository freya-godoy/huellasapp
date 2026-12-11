// Rutas admin de publicaciones: alta, edición, borrado e imágenes de las publicaciones de la asociación de la admin.
// El orgId sale siempre de req.usuario (lo carga verificarToken), nunca de la URL ni del body.
// No hay GET: el catálogo y el panel leen las publicaciones directo de Firestore (lectura pública).
import { Router } from 'express';
import { FieldValue } from 'firebase-admin/firestore';
import { recibirImagenes, MAX_IMAGENES } from '../middlewares/recibirImagenes.js';
import { v2 as cloudinary } from 'cloudinary'; // toma la configuración sola de CLOUDINARY_URL
import { db } from '../config/firebase.js';

export const publicacionesRouter = Router();

// Valida que sea texto y no esté vacío (el trim ya se aplicó antes de llamarla)
const esTextoNoVacio = (valor) => typeof valor === 'string' && valor !== '';
// Recibe la lista de opciones y devuelve una función que valida que el valor sea una de ellas
const esUnaDe = (opciones) => (valor) => opciones.includes(valor);
const esBooleano = (valor) => typeof valor === 'boolean';

// Campos que la admin puede cargar, cada uno con su validación y su mensaje de error.
// Las claves son la lista de campos permitidos: orgId, imagenes, recaudado o campos inventados se ignoran.
const VALIDACIONES = {
    nombre: { valido: esTextoNoVacio, error: 'nombre debe ser un texto no vacío' },
    especie: { valido: esUnaDe(['perro', 'gato']), error: 'especie debe ser "perro" o "gato"' },
    sexo: { valido: esUnaDe(['hembra', 'macho']), error: 'sexo debe ser "hembra" o "macho"' },
    edad: { valido: esUnaDe(['cachorro', 'adulto']), error: 'edad debe ser "cachorro" o "adulto"' },
    tamanio: { valido: esUnaDe(['chico', 'mediano', 'grande']), error: 'tamanio debe ser "chico", "mediano" o "grande"' },
    // Puede ir vacía; acá se aclara si está castrado/vacunado
    descripcion: { valido: (valor) => typeof valor === 'string', error: 'descripcion debe ser un texto' },
    estado: {
        valido: esUnaDe(['disponible', 'en_tratamiento', 'en_proceso', 'adoptado']),
        error: 'estado debe ser "disponible", "en_tratamiento", "en_proceso" o "adoptado"',
    },
    enAdopcion: { valido: esBooleano, error: 'enAdopcion debe ser true o false' },
    buscaPadrinos: { valido: esBooleano, error: 'buscaPadrinos debe ser true o false' },
    // null = no es urgente. Si es urgente: { motivo, meta }. recaudado no lo manda la admin, lo maneja el backend.
    urgente: {
        valido: (valor) =>
            valor === null ||
            (typeof valor?.motivo === 'string' && // ?. por si llega un número o texto en vez de un objeto
                valor.motivo.trim() !== '' &&
                typeof valor.meta === 'number' &&
                valor.meta > 0),
        error: 'urgente debe ser null o { motivo, meta } con meta mayor a 0',
    },
};

// Valida el body y devuelve { campos } con los valores limpios, o { error } ante el primer problema.
// esAlta = true: todos los campos son obligatorios. esAlta = false (edición): solo se validan los que vinieron.
function validarCampos(body, esAlta) {
    const campos = {};
    for (const [campo, { valido, error }] of Object.entries(VALIDACIONES)) {
        if (body[campo] === undefined) {
            if (esAlta) return { error: `Falta el campo ${campo}` };
            continue; // en la edición, si no vino no se toca
        }

        // A los textos les sacamos los espacios de los bordes antes de validar y guardar
        const valor = typeof body[campo] === 'string' ? body[campo].trim() : body[campo];

        if (!valido(valor)) return { error };
        campos[campo] = valor;
    }
    return { campos };
}

// Indica si el documento leído existe y pertenece a la asociación de la admin.
// Si no existe o es de otra asociación respondemos 404 igual, para no revelar IDs ajenos.
// La usan el PATCH, el DELETE y las rutas de imágenes.
const esDeLaOrg = (snap, orgId) => snap.exists && snap.data().orgId === orgId;


// Middleware del router: la superadmin (orgId null) no pertenece a ninguna asociación,
// así que no puede crear, editar ni borrar publicaciones. Corre antes de todas las rutas de este archivo.
publicacionesRouter.use((req, res, next) => {
    if (!req.usuario.orgId) {
        return res.status(403).json({ error: 'Esta ruta es solo para admins de una asociación' });
    }
    next();
});

// POST /api/admin/publicaciones
// Alta de una publicación en la asociación de la admin logueada.
publicacionesRouter.post('/', async (req, res) => {
    // Si el request no trae JSON, Express 5 deja req.body en undefined: usamos {} para no romper
    const { campos, error } = validarCampos(req.body || {}, true);
    if (error) {
        return res.status(400).json({ error });
    }

    // Una publicación sin ninguna causa no aparecería en ningún catálogo: la rechazamos
    if (!campos.enAdopcion && !campos.buscaPadrinos && !campos.urgente) {
        return res.status(400).json({ error: 'La publicación tiene que estar en adopción, buscar padrinos o ser urgente' });
    }

    // Limpieza de urgente: solo motivo (sin espacios) y meta; recaudado arranca en 0
    if (campos.urgente) {
        campos.urgente = { motivo: campos.urgente.motivo.trim(), meta: campos.urgente.meta, recaudado: 0 };
    }

    const publicacion = {
        ...campos,
        orgId: req.usuario.orgId, // siempre de la admin logueada, nunca del body
        imagenes: [], // se suben después con POST /:id/imagenes
        creadoEn: FieldValue.serverTimestamp(),
        actualizadoEn: FieldValue.serverTimestamp(),
    };

    // add() crea el documento con un ID automático
    const ref = await db.collection('publicaciones').add(publicacion);

    // 201 = recurso creado. Devolvemos el id para que el frontend pueda subir imágenes o editarla
    res.status(201).json({ ok: true, id: ref.id });
});

// PATCH /api/admin/publicaciones/:id
// Edición parcial (incluye el cambio rápido de estado: basta con mandar { estado }).
// Usa una transacción porque necesita leer el documento actual: para conservar urgente.recaudado
// (que solo cambia el webhook de Mercado Pago) y para chequear que quede al menos una causa.
publicacionesRouter.patch('/:id', async (req, res) => {
    const { orgId } = req.usuario;

    const { campos, error } = validarCampos(req.body || {}, false);
    if (error) {
        return res.status(400).json({ error });
    }
    if (Object.keys(campos).length === 0) {
        return res.status(400).json({ error: 'No se envió ningún campo para actualizar' });
    }

    const ref = db.collection('publicaciones').doc(req.params.id);

    // La función puede ejecutarse más de una vez (Firestore la reintenta si el documento cambió
    // mientras tanto), por eso no responde: devuelve un resultado y respondemos afuera.
    const resultado = await db.runTransaction(async (t) => {
        const snap = await t.get(ref);
        if (!esDeLaOrg(snap, orgId)) {
            return { status: 404, error: 'Publicación no encontrada' };
        }
        const actual = snap.data();

        // Objeto nuevo en cada intento, para no arrastrar valores de un intento anterior
        const cambios = { ...campos };

        // Limpieza de urgente: motivo sin espacios, meta nueva y el recaudado que ya tenía (0 si no era urgente)
        if (cambios.urgente) {
            cambios.urgente = {
                motivo: cambios.urgente.motivo.trim(),
                meta: cambios.urgente.meta,
                recaudado: actual.urgente?.recaudado ?? 0, // ?. y ?? porque actual.urgente puede ser null
            };
        }

        // Cómo quedaría la publicación después del cambio: tiene que conservar al menos una causa
        const final = { ...actual, ...cambios };
        if (!final.enAdopcion && !final.buscaPadrinos && !final.urgente) {
            return { status: 400, error: 'La publicación tiene que estar en adopción, buscar padrinos o ser urgente' };
        }

        // Dentro de la transacción se escribe con t.update, no con ref.update
        t.update(ref, { ...cambios, actualizadoEn: FieldValue.serverTimestamp() });
        return { cambios };
    });

    if (resultado.error) {
        return res.status(resultado.status).json({ error: resultado.error });
    }
    res.json({ ok: true, cambios: resultado.cambios });
});

// POST /api/admin/publicaciones/:id/imagenes
// Sube una o más imágenes (multipart/form-data, campo "imagenes") a Cloudinary
// y agrega { url, publicId } al array imagenes de la publicación.
publicacionesRouter.post('/:id/imagenes', recibirImagenes, async (req, res) => {
    const { orgId } = req.usuario;

    // ?. porque si el request no es multipart, multer no crea req.files
    if (!req.files?.length) {
        return res.status(400).json({ error: 'No se envió ninguna imagen' });
    }

    const ref = db.collection('publicaciones').doc(req.params.id);
    const snap = await ref.get();
    if (!esDeLaOrg(snap, orgId)) {
        return res.status(404).json({ error: 'Publicación no encontrada' });
    }

    // Contamos las que ya tiene más las nuevas, antes de subir nada a Cloudinary
    const cantidadActual = snap.data().imagenes.length;
    if (cantidadActual + req.files.length > MAX_IMAGENES) {
        return res.status(400).json({
            error: `La publicación puede tener como máximo ${MAX_IMAGENES} imágenes (ya tiene ${cantidadActual})`,
        });
    }

    // Sube todas en paralelo; cada una devuelve { url, publicId }
    const nuevas = await Promise.all(
        req.files.map(async (archivo) => {
            // Data URI: Cloudinary acepta el archivo como texto base64 con su tipo
            const dataUri = `data:${archivo.mimetype};base64,${archivo.buffer.toString('base64')}`;
            // CONFIGURAR: carpeta en Cloudinary, separada por asociación
            const resultado = await cloudinary.uploader.upload(dataUri, { folder: `huellasapp/${orgId}` });
            // secure_url = URL https para mostrarla; public_id = lo que se usa para borrarla
            return { url: resultado.secure_url, publicId: resultado.public_id };
        })
    );

    // arrayUnion agrega al array de forma atómica (no pisa imágenes subidas al mismo tiempo)
    await ref.update({
        imagenes: FieldValue.arrayUnion(...nuevas),
        actualizadoEn: FieldValue.serverTimestamp(),
    });

    res.status(201).json({ ok: true, imagenes: nuevas });
});
// DELETE /api/admin/publicaciones/:id/imagenes
// Borra una imagen de la publicación: primero de Cloudinary y después del array imagenes.
// Body: { publicId }. Va en el body y no en la URL porque el publicId lleva "/" (la carpeta).
publicacionesRouter.delete('/:id/imagenes', async (req, res) => {
    const { publicId } = req.body || {}; // || {} por si el request no trae JSON

    if (typeof publicId !== 'string' || publicId === '') {
        return res.status(400).json({ error: 'publicId debe ser un texto no vacío' });
    }

    const ref = db.collection('publicaciones').doc(req.params.id);
    const snap = await ref.get();
    if (!esDeLaOrg(snap, req.usuario.orgId)) {
        return res.status(404).json({ error: 'Publicación no encontrada' });
    }

    // La imagen tiene que ser de esta publicación: así nadie puede borrar
    // de Cloudinary una imagen ajena mandando su publicId
    const imagen = snap.data().imagenes.find((img) => img.publicId === publicId);
    if (!imagen) {
        return res.status(404).json({ error: 'Imagen no encontrada en esta publicación' });
    }

    // Primero Cloudinary: si después falla Firestore, se puede reintentar
    // (destroy de una imagen ya borrada responde { result: 'not found' } sin tirar error)
    await cloudinary.uploader.destroy(publicId);

    // arrayRemove saca el elemento idéntico (url y publicId), por eso le pasamos el objeto encontrado
    await ref.update({
        imagenes: FieldValue.arrayRemove(imagen),
        actualizadoEn: FieldValue.serverTimestamp(),
    });

    res.json({ ok: true });
});
// DELETE /api/admin/publicaciones/:id
// Borra una publicación de la asociación de la admin, junto con sus imágenes de Cloudinary.
// Sin transacción: solo chequeamos de quién es, y el orgId de una publicación nunca cambia.
publicacionesRouter.delete('/:id', async (req, res) => {
    const ref = db.collection('publicaciones').doc(req.params.id);

    const snap = await ref.get();
    if (!esDeLaOrg(snap, req.usuario.orgId)) {
        return res.status(404).json({ error: 'Publicación no encontrada' });
    }

    // Primero las imágenes de Cloudinary (en paralelo) y después el documento:
    // si algo falla en el medio, reintentar el DELETE termina el trabajo sin dejar imágenes huérfanas
    const { imagenes } = snap.data();
    await Promise.all(imagenes.map((img) => cloudinary.uploader.destroy(img.publicId)));

    await ref.delete();
    res.json({ ok: true });
});