import { Router } from 'express';
import { verificarToken } from './middleware.js';
import { db } from './database.js';
import { calendarDate } from './task-fields.js';

export const planning = Router();
planning.use(verificarToken);

planning.get('/preferences', async (req, res) => {
    const { rows } = await db.query('SELECT fuso, capacidade FROM usuarios WHERE id=$1', [req.usuarioId]);
    res.json(rows[0]);
});

planning.patch('/preferences', async (req,res) => {
    if (Object.hasOwn(req.body,'capacidade')) {
        const { capacidade } = req.body;
        if (!Array.isArray(capacidade) || capacidade.length !== 7 ||
            !capacidade.every(n => n === null || (Number.isInteger(n) && n >= 0 && n <= 1440))) {
            return res.status(400).json('Informe minutos de 0 a 1440 para cada dia');
        }
        await db.query('UPDATE usuarios SET capacidade=$1 WHERE id=$2',[capacidade,req.usuarioId]);
        return res.json({ capacidade });
    }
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
        'SELECT t.*, EXISTS(SELECT 1 FROM tarefas c WHERE c.pai_id=t.id) AS dividida, p.titulo AS principal FROM tarefas t LEFT JOIN tarefas p ON p.id=t.pai_id AND p.usuario_id=t.usuario_id ' +
        'WHERE t.usuario_id=$1 AND (t.planejado BETWEEN $2::date AND $2::date+6 OR t.prazo BETWEEN $2::date AND $2::date+6) ORDER BY t.id',
        [req.usuarioId, start]);
    res.json({ tarefas: rows });
});
