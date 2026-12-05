// Middleware de autenticación para las rutas admin.
// Verifica el ID token de Firebase que manda el frontend y carga en req.usuario
// el uid, el orgId y el rol de la usuaria (leídos de usuarios/{uid}).
import { auth, db } from '../config/firebase.js';

// Corta con 401 si falta el token o no es válido, y con 403 si la usuaria
// no tiene documento en "usuarios". Si todo está bien, sigue con next().
export async function verificarToken(req, res, next) {
  // El header llega como "Bearer <token>"; si no viene, usamos '' para que split no falle
  const [tipo, token] = (req.headers.authorization || '').split(' ');

  if (tipo !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Falta el token de autenticación' });
  }

  // verifyIdToken lanza un error si el token es inválido, está vencido o es de otro proyecto.
  // Lo capturamos para responder 401 en lugar del 500 que daría Express por defecto.
  let tokenDecodificado;
  try {
    tokenDecodificado = await auth.verifyIdToken(token);
  } catch {
    return res.status(401).json({ error: 'Token inválido o vencido' });
  }

  // Firebase Auth confirma quién es; los permisos salen de nuestra colección "usuarios"
  const doc = await db.collection('usuarios').doc(tokenDecodificado.uid).get();

  if (!doc.exists) {
    return res.status(403).json({ error: 'La usuaria no tiene permisos en la app' });
  }

  // Dejamos los datos a mano para las rutas que vienen después
  const { orgId, rol } = doc.data();
  req.usuario = { uid: tokenDecodificado.uid, orgId, rol };

  next();
}