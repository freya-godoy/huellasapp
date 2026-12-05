// Inicializa el Admin SDK de Firebase una sola vez y exporta los servicios
// que usa el backend: Firestore (db) y Authentication (auth).
// El resto del código importa desde acá; no se vuelve a llamar a initializeApp.
import { initializeApp, cert } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { getAuth } from 'firebase-admin/auth';

// Inicializa la app con la cuenta de servicio.
// Las credenciales vienen de variables de entorno (.env en local, panel de Render en producción).
initializeApp({
  credential: cert({
    projectId: process.env.FIREBASE_PROJECT_ID,
    clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    privateKey: process.env.FIREBASE_PRIVATE_KEY,
  }),
});

// Cliente de Firestore: lectura y escritura de colecciones (ignora las reglas de seguridad).
export const db = getFirestore();

// Cliente de Authentication: lo usa el middleware para verificar los ID tokens.
export const auth = getAuth();