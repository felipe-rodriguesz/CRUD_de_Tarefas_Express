import { Router } from 'express';
import { verificarToken } from './middleware.js';
import { db } from './database.js';
import { calendarDate } from './task-fields.js';

export const planning = Router();
planning.use(verificarToken);

planning.get('/preferences', async (req, res) => {
    const { rows } = await db.query('SELECT fuso FROM usuarios WHERE id=$1', [req.usuarioId]);
    res.json(rows[0]);
});

planning.patch('/preferences', async (req,res) => {
    const { fuso } = req.body;
    if (typeof fuso !== 'string' || !fuso) return res.status(400).json('Fuso inválido');
    try { new Intl.DateTimeFormat('en', {timeZone: fuso}); }
    catch { return res.status(400).json('Fuso inválido'); }
    await db.query('UPDATE usuarios SET fuso=$1 WHERE id=$2', [fuso, req.usuarioId]);
    res.json({ fuso });
});

planning.get('/week', async (req,res) => {
    const { start } = req.query;
    if (!calendarDate(start) || new Date(start).getUTCDay() !== 1) return res.status(400).json('Informe uma segunda-feira');
    const { rows } = await db.query(
        'SELECT t.*, p.titulo AS principal FROM tarefas t LEFT JOIN tarefas p ON p.id=t.pai_id AND p.usuario_id=t.usuario_id ' +
        'WHERE t.usuario_id=$1 AND (t.planejado BETWEEN $2::date AND $2::date+6 OR t.prazo BETWEEN $2::date AND $2::date+6) ORDER BY t.id',
        [req.usuarioId, start]);
    res.json({ tarefas: rows });
});
