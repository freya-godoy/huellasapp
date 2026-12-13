// Middleware que deja pasar solo a admins de una asociación (usuarios con orgId).
// La superadmin (orgId null) no pertenece a ninguna asociación, así que recibe 403 en estas rutas.
// Va siempre después de verificarToken, que es el que carga req.usuario.
export function soloAdminDeOrg(req, res, next) {
    if (!req.usuario.orgId) {
        return res.status(403).json({ error: 'Esta ruta es solo para admins de una asociación' });
    }
    next();
}