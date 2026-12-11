// Middleware para recibir imágenes con multer (multipart/form-data, campo "imagenes").
// Deja los archivos en memoria (req.files[i].buffer) para subirlos a Cloudinary
// y responde 400 en español cuando un archivo no es válido.
import multer from 'multer';

// CONFIGURAR: máximo de imágenes por publicación y peso máximo de cada archivo
// MAX_IMAGENES se exporta porque la ruta también lo usa para contar las que ya tiene la publicación
export const MAX_IMAGENES = 5;
const MAX_MB = 2;
// Formatos aceptados (el cliente ya las manda comprimidas)
const TIPOS_IMAGEN = ['image/jpeg', 'image/png', 'image/webp'];

// multer guarda los archivos en memoria (req.files[i].buffer) para mandarlos directo a Cloudinary,
// sin escribir en disco (en Render el disco no es persistente)
const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_MB * 1024 * 1024, files: MAX_IMAGENES }, // fileSize va en bytes
    // Se ejecuta por cada archivo: lo acepta si es una imagen permitida, si no corta con error
    fileFilter: (req, file, cb) => {
        if (TIPOS_IMAGEN.includes(file.mimetype)) return cb(null, true);
        cb(new Error('Solo se aceptan imágenes JPG, PNG o WebP'));
    },
});

// Mensajes en español para los errores de multer (vienen con un código y un mensaje en inglés)
const ERRORES_MULTER = {
    LIMIT_FILE_SIZE: `Cada imagen puede pesar como máximo ${MAX_MB} MB`,
    LIMIT_FILE_COUNT: `Se pueden subir como máximo ${MAX_IMAGENES} imágenes`,
    LIMIT_UNEXPECTED_FILE: 'Las imágenes tienen que venir en el campo "imagenes"',
};

// Corre multer a mano para responder 400 (error del cliente) cuando rechaza un archivo.
// Si usáramos upload.array() directo, el error iría al manejador de Express y respondería 500.
export function recibirImagenes(req, res, next) {
    upload.array('imagenes')(req, res, (err) => {
        if (err) {
            // ?? por si es un error sin traducción (o el de fileFilter, que ya está en español)
            return res.status(400).json({ error: ERRORES_MULTER[err.code] ?? err.message });
        }
        next();
    });
}