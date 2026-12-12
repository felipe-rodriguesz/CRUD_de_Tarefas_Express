import { completeTask } from './recurrence.js';
import { db } from './database.js';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
dotenv.config();

export const STATUS = { PENDENTE: "PENDENTE", CONCLUIDO: "CONCLUÍDO!" };

// Devolve o status no formato gravado no banco, ou null se não for um dos aceitos.
// Ignora maiúsculas e espaços, porque versões anteriores da interface enviam "pendente".
export function normalizarStatus(status) {
    if (typeof status !== "string") return null;
    const texto = status.trim().toUpperCase();
    return Object.values(STATUS).includes(texto) ? texto : null;
}

export async function listTasks(pesquisa = "", page = 1, limit = 10, usuarioId, options = {}) {
    const values = [usuarioId];
    const filters = ['t.usuario_id = $1'];
    function bind(value) { values.push(value); return '$' + values.length; }
    const view = options.view || 'todas';
    if (view === 'arquivadas') filters.push('t.arquivada');
    else filters.push('NOT t.arquivada AND NOT EXISTS(SELECT 1 FROM tarefas a WHERE a.id=t.pai_id AND a.arquivada)');
    if (view === 'todas') filters.push('t.pai_id IS NULL');
    if (view === 'aguardando') filters.push("t.aguardando IS NOT NULL AND t.status='PENDENTE'");
    if (view === 'tempo') filters.push("t.status='PENDENTE' AND t.aguardando IS NULL AND t.minutos <= " + bind(options.minutes));
    if (view === 'entrada') filters.push("t.status='PENDENTE' AND t.aguardando IS NULL AND t.prazo IS NULL AND t.planejado IS NULL");
    if (view === 'hoje') {
        const today = bind(options.today);
        filters.push("t.status='PENDENTE' AND (t.prazo <= " + today + " OR (t.aguardando IS NULL AND t.planejado <= " + today + ") OR t.acompanhar <= " + today + ")");
    }
    if (pesquisa) {
        const term = bind('%' + pesquisa + '%');
        filters.push('(t.titulo ILIKE ' + term + ' OR t.descricao ILIKE ' + term + ' OR EXISTS (SELECT 1 FROM tarefas c WHERE NOT c.arquivada AND c.pai_id=t.id AND c.usuario_id=t.usuario_id AND (c.titulo ILIKE ' + term + ' OR c.descricao ILIKE ' + term + ')))');
    }
    const priority = "CASE t.prioridade WHEN 'alta' THEN 1 WHEN 'media' THEN 2 WHEN 'baixa' THEN 3 ELSE 4 END";
    const orders = {
        recentes: 't.id DESC',
        prazo: "(t.status = 'PENDENTE') DESC, t.prazo ASC NULLS LAST, t.id DESC",
        prioridade: "(t.status = 'PENDENTE') DESC, " + priority + ', t.prazo ASC NULLS LAST, t.id DESC'
    };
    const from = ' FROM tarefas t WHERE ' + filters.join(' AND ');
    const count = await db.query('SELECT count(*)' + from, values);
    const rows = await db.query("SELECT t.*, (SELECT count(*)::int FROM tarefas c WHERE c.pai_id=t.id AND c.usuario_id=t.usuario_id) AS total_etapas, (SELECT count(*)::int FROM tarefas c WHERE c.pai_id=t.pai_id AND c.usuario_id=t.usuario_id AND NOT c.arquivada AND c.status='PENDENTE') AS etapas_pendentes, (SELECT p.status FROM tarefas p WHERE p.id=t.pai_id AND p.usuario_id=t.usuario_id) AS status_principal, (SELECT p.titulo FROM tarefas p WHERE p.id=t.pai_id AND p.usuario_id=t.usuario_id) AS principal" + from + ' ORDER BY ' + orders[view === 'tempo' ? 'prioridade' : options.sort || 'recentes']
        + ' LIMIT ' + bind(limit) + ' OFFSET ' + bind((page - 1) * limit), values);
    const children = await db.query('SELECT * FROM tarefas WHERE usuario_id=$1 AND NOT arquivada AND pai_id=ANY($2::int[]) ORDER BY posicao,id',
        [usuarioId, rows.rows.map(t => t.id)]);
    const byParent = new Map();
    for (const child of children.rows) {
        if (!byParent.has(child.pai_id)) byParent.set(child.pai_id, []);
        byParent.get(child.pai_id).push(child);
    }
    for (const row of rows.rows) row.etapas = byParent.get(row.id) || [];
    return { data: rows.rows, page, limit, total: Number(count.rows[0].count) };
}

export async function updateTask(id, novosDados, usuarioId) {
    if (novosDados.status === STATUS.CONCLUIDO) return completeTask(id,usuarioId);
    const res = await db.query(`SELECT * FROM tarefas WHERE id = $1 AND usuario_id = $2`, [id, usuarioId]);
    const tarefa = res.rows[0];
    if (!tarefa) return false;

    if (novosDados.status) {
        await db.query(`UPDATE tarefas SET status = $1 WHERE id = $2 AND usuario_id = $3`, [novosDados.status, id, usuarioId]);
        return true;
    }
    
    await db.query(
        `UPDATE tarefas SET titulo = $1, descricao = $2 WHERE id = $3 AND usuario_id = $4`, 
        [novosDados.titulo || tarefa.titulo, novosDados.descricao || tarefa.descricao, id, usuarioId]
    );
    return true;
}

export async function deleteTask(id, usuarioId) {
    const result = await db.query(`DELETE FROM tarefas WHERE id = $1 AND usuario_id = $2`, [id, usuarioId]);
    if (result.rowCount === 0) return false;
    return true;
}

export async function createUser(nome, email, senha) {
    try {
        const senhaCriptografada = await bcrypt.hash(senha, 10);
        await db.query(`INSERT INTO usuarios (nome, email, senha) VALUES ($1, $2, $3)`, [nome, email, senhaCriptografada]);
        return { sucesso: true};
    } catch (error) {
        if(error.code === '23505'){
            return { sucesso: false, message: 'Email já cadastrado!'};
        }
        return { sucesso: false, message: "Erro interno no servidor"};
    }
}

export async function login(email, senha){
    const res = await db.query(`SELECT * FROM usuarios WHERE email = $1`, [email]);
    const usuario = res.rows[0];
    if(!usuario) return { sucesso: false, message: "Usuario não encontrado"};

    const senhaValida = await bcrypt.compare(senha, usuario.senha);
    if (!senhaValida) {
        return { sucesso: false, mensagem: "Senha incorreta." };
    }
    
    const token = jwt.sign(
        { id: usuario.id, nome: usuario.nome }, 
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
    );
    return { sucesso: true, token: token, nome: usuario.nome };
}