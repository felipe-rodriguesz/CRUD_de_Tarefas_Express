import { Router } from 'express';
import { verificarToken } from './middleware.js';
import { copyFields } from './recurrence.js';
import { insertTask } from './task-fields.js';
import { db, transaction } from './database.js';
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
        'SELECT t.*, EXISTS(SELECT 1 FROM tarefas c WHERE c.pai_id=t.id AND NOT c.arquivada) AS dividida, p.titulo AS principal FROM tarefas t LEFT JOIN tarefas p ON p.id=t.pai_id AND p.usuario_id=t.usuario_id ' +
        'WHERE t.usuario_id=$1 AND NOT t.arquivada AND NOT coalesce(p.arquivada,false) AND (t.planejado BETWEEN $2::date AND $2::date+6 OR t.prazo BETWEEN $2::date AND $2::date+6) ORDER BY t.id',
        [req.usuarioId, start]);
    res.json({ tarefas: rows });
});

planning.get('/templates',async(req,res)=>{
    const result=await db.query('SELECT id,nome FROM modelos WHERE usuario_id=$1 ORDER BY nome',[req.usuarioId]);
    res.json(result.rows);
});
planning.post('/templates',async(req,res)=>{
    const {tarefa_id,nome}=req.body;
    if(typeof nome!=='string' || !nome.trim()) return res.status(400).json('Informe um nome');
    const result=await transaction(async client=>{
        const task=await client.query('SELECT * FROM tarefas WHERE id=$1 AND usuario_id=$2 AND pai_id IS NULL FOR SHARE',[tarefa_id,req.usuarioId]);
        if(!task.rowCount) return null;
        const steps=await client.query('SELECT * FROM tarefas WHERE pai_id=$1 AND usuario_id=$2 ORDER BY posicao,id',[tarefa_id,req.usuarioId]);
        const data={...copyFields(task.rows[0]),etapas:steps.rows.map(copyFields)};
        const saved=await client.query('INSERT INTO modelos(usuario_id,nome,dados) VALUES($1,$2,$3) ON CONFLICT(usuario_id,nome) DO UPDATE SET dados=excluded.dados RETURNING id,nome',
            [req.usuarioId,nome.trim(),data]);
        return saved.rows[0];
    });
    return result ? res.status(201).json(result) : res.status(404).json('Principal não encontrada');
});
planning.post('/templates/:id/use',async(req,res)=>{
    const result=await transaction(async client=>{
        const found=await client.query('SELECT dados FROM modelos WHERE id=$1 AND usuario_id=$2',[req.params.id,req.usuarioId]);
        if(!found.rowCount) return null;
        const {etapas,...data}=found.rows[0].dados;
        const task=await insertTask(req.usuarioId,data,client);
        for(const [i,child] of etapas.entries()) await insertTask(req.usuarioId,{...child,pai_id:task.id,posicao:i+1},client);
        return task;
    });
    return result ? res.status(201).json(result) : res.status(404).json('Modelo não encontrado');
});

planning.get('/review',async(req,res)=>{
    const {today}=req.query;
    if(!calendarDate(today)) return res.status(400).json('Dia inválido');
    const {rows}=await db.query("SELECT t.*, p.titulo AS principal, EXISTS(SELECT 1 FROM tarefas c WHERE c.pai_id=t.id AND NOT c.arquivada) AND "+
        "NOT EXISTS(SELECT 1 FROM tarefas c WHERE c.pai_id=t.id AND NOT c.arquivada AND c.status='PENDENTE') AS etapas_prontas "+
        "FROM tarefas t LEFT JOIN tarefas p ON p.id=t.pai_id WHERE t.usuario_id=$1 AND t.status='PENDENTE' AND NOT t.arquivada AND NOT coalesce(p.arquivada,false) ORDER BY t.prazo NULLS LAST,t.id",
        [req.usuarioId]);
    res.json({
        atrasadas:rows.filter(t=>t.prazo && t.prazo<today),
        entrada:rows.filter(t=>!t.prazo && !t.planejado && !t.aguardando),
        acompanhamentos:rows.filter(t=>t.aguardando && t.acompanhar && t.acompanhar<=today),
        prontas:rows.filter(t=>t.etapas_prontas)
    });
});
