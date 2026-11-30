import express from 'express';
import { db } from './config/firebase.js';

const app = express();

app.get('/api/health', (req, res) => { res.json({ ok: true }) });

app.get('/api/health/db', async (req, res) => {
    const colecciones = await db.listCollections();
    res.json({ ok: true, colecciones: colecciones.map((c) => c.id) });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
});

