// Rutas admin de la organización: la admin edita los datos de SU asociación.
// El orgId sale siempre de req.usuario (lo carga verificarToken), nunca de la URL ni del body,
// así una admin no puede modificar otra asociación.
import { Router } from 'express';
import { db } from '../config/firebase.js';

export const organizacionRouter = Router();

// Valida que sea texto y no esté vacío (el trim ya se aplicó antes de llamarla)
const esTextoNoVacio = (valor) => typeof valor === 'string' && valor !== '';

// Campos que la admin puede editar, cada uno con su validación y su mensaje de error.
// Las claves de este objeto son la lista de campos permitidos: cualquier otro que llegue
// en el body (orgId, creadoEn, campos inventados) se ignora.
const VALIDACIONES = {
  nombre: {
    valido: esTextoNoVacio,
    error: 'nombre debe ser un texto no vacío',
  },
  alias: {
    valido: esTextoNoVacio,
    error: 'alias debe ser un texto no vacío',
  },
  // Formato wa.me: código de país + número, solo dígitos y sin "+" (ej. 5491112345678).
  // Chequeamos que sea string porque un regex sobre un número lo convierte a texto y pasaría igual.
  whatsapp: {
    valido: (valor) => typeof valor === 'string' && /^\d{10,15}$/.test(valor),
    error: 'whatsapp debe tener entre 10 y 15 dígitos, sin "+" ni espacios',
  },
  // El CBU argentino tiene exactamente 22 dígitos. Va como string: como número perdería precisión.
  cbu: {
    valido: (valor) => typeof valor === 'string' && /^\d{22}$/.test(valor),
    error: 'cbu debe tener exactamente 22 dígitos',
  },
  // Array (puede estar vacío) de { nombre, monto } con nombre no vacío y monto mayor a 0
  nivelesPadrinazgo: {
    valido: (valor) =>
      Array.isArray(valor) &&
      valor.every(
        (nivel) =>
          typeof nivel?.nombre === 'string' && // ?. por si llega null en vez de un objeto
          nivel.nombre.trim() !== '' &&
          typeof nivel.monto === 'number' &&
          nivel.monto > 0
      ),
    error: 'nivelesPadrinazgo debe ser una lista de { nombre, monto } con monto mayor a 0',
  },
  // Array (puede estar vacío) de textos no vacíos
  insumos: {
    valido: (valor) =>
      Array.isArray(valor) && valor.every((insumo) => typeof insumo === 'string' && insumo.trim() !== ''),
    error: 'insumos debe ser una lista de textos no vacíos',
  },
};

// PATCH /api/admin/organizacion
// Edición parcial: valida y actualiza solo los campos permitidos que vengan en el body.
organizacionRouter.patch('/', async (req, res) => {
  const { orgId } = req.usuario;

  // La superadmin no pertenece a ninguna asociación (orgId null): esta ruta no es para ella
  if (!orgId) {
    return res.status(403).json({ error: 'Esta ruta es solo para admins de una asociación' });
  }

  // Si el request no trae JSON, Express 5 deja req.body en undefined: usamos {} para no romper
  const body = req.body || {};

  // Armamos el objeto de cambios solo con los campos permitidos que vinieron, ya validados
  const cambios = {};
  for (const [campo, { valido, error }] of Object.entries(VALIDACIONES)) {
    if (body[campo] === undefined) continue; // no vino: no se toca

    // A los textos les sacamos los espacios de los bordes antes de validar y guardar
    const valor = typeof body[campo] === 'string' ? body[campo].trim() : body[campo];

    // Si un campo es inválido cortamos con 400 y no se guarda nada
    if (!valido(valor)) {
      return res.status(400).json({ error });
    }

    cambios[campo] = valor;
  }

  // Limpieza: de cada nivel guardamos solo nombre (sin espacios) y monto; se descarta cualquier campo de más
  if (cambios.nivelesPadrinazgo) {
    cambios.nivelesPadrinazgo = cambios.nivelesPadrinazgo.map(({ nombre, monto }) => ({ nombre: nombre.trim(), monto }));
  }
  // Limpieza: los insumos se guardan sin espacios en los bordes
  if (cambios.insumos) {
    cambios.insumos = cambios.insumos.map((insumo) => insumo.trim());
  }

  if (Object.keys(cambios).length === 0) {
    return res.status(400).json({ error: 'No se envió ningún campo para actualizar' });
  }

  // update() modifica solo esos campos y deja el resto del documento como está
  await db.collection('organizaciones').doc(orgId).update(cambios);

  res.json({ ok: true, cambios });
});