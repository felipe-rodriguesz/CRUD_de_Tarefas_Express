import { transaction } from './database.js';
import { calendarDate, taskFields, insertTask, patchTask } from './task-fields.js';
import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { STATUS, normalizarStatus, listTasks, updateTask, deleteTask, createUser, login } from './funcoes.js';
import { verificarToken } from './middleware.js';

// Rate limiter para rotas de autenticação (anti brute-force)
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutos
    max: 15, // Máximo 15 tentativas por IP
    message: { sucesso: false, mensagem: "Muitas tentativas. Aguarde 15 minutos e tente novamente." },
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req, res) => process.env.NODE_ENV === 'test'
});

export const rotas = Router();
rotas.use('/tasks', verificarToken);
rotas.param('id',(req,res,next,id)=>{
    if(!/^\d+$/.test(id) || Number(id)>2147483647) return res.status(400).json('ID inválido');
    next();
});

/**
 * @swagger
 * /tasks:
 *   post:
 *     summary: Cria uma nova tarefa
 *     tags: [Tarefas]
 *     security:
 *       - cookieAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               titulo:
 *                 type: string
 *               descricao:
 *                 type: string
 *     responses:
 *       201:
 *         description: Tarefa criada com sucesso
 */
rotas.post('/tasks/:id/etapas', async (req, res) => {
    const fields = taskFields(req.body, true);
    const row = await transaction(async client => {
        const parent = await client.query('SELECT id FROM tarefas WHERE id=$1 AND usuario_id=$2 AND pai_id IS NULL FOR UPDATE',
            [req.params.id, req.usuarioId]);
        if (!parent.rowCount) return null;
        const { rows } = await client.query('SELECT coalesce(max(posicao),0)+1 AS next FROM tarefas WHERE pai_id=$1', [req.params.id]);
        return insertTask(req.usuarioId, { ...fields, pai_id: req.params.id, posicao: rows[0].next }, client);
    });
    return row ? res.status(201).json(row) : res.status(404).json('Principal não encontrada');
});

rotas.put('/tasks/:id/etapas', async (req, res) => {
    const ids = req.body?.ids;
    if (!Array.isArray(ids) || !ids.every(Number.isSafeInteger) || new Set(ids).size !== ids.length) {
        return res.status(400).json('Ordem inválida');
    }
    const status = await transaction(async client => {
        const parent = await client.query('SELECT id FROM tarefas WHERE id=$1 AND usuario_id=$2 AND pai_id IS NULL FOR UPDATE',
            [req.params.id, req.usuarioId]);
        if (!parent.rowCount) return 404;
        const children = await client.query('SELECT id FROM tarefas WHERE pai_id=$1 AND usuario_id=$2 AND NOT arquivada FOR UPDATE', [req.params.id, req.usuarioId]);
        if (ids.length !== children.rowCount || children.rows.some(c => !ids.includes(c.id))) return 409;
        await client.query('UPDATE tarefas SET posicao=array_position($1::int[],id) WHERE pai_id=$2 AND usuario_id=$3 AND NOT arquivada',
            [ids, req.params.id, req.usuarioId]);
        return 200;
    });
    res.status(status).json(status === 200 ? 'Ordem salva' : 'Lista de etapas alterada ou indisponível');
});

rotas.post('/tasks', async(req, res) => {
    await insertTask(req.usuarioId, taskFields(req.body, true));
    return res.status(201).json("Tarefa criada!");
});
 
/**
 * @swagger
 * /tasks:
 *   get:
 *     summary: Lista as tarefas do usuário logado
 *     tags: [Tarefas]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         description: Busca por título ou descrição
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *           default: 1
 *         description: Número da página
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *           default: 10
 *         description: Quantidade de itens por página
 *     responses:
 *       200:
 *         description: Lista de tarefas
 */
rotas.get('/tasks', async(req, res) => {
    const { search = '', sort = 'recentes' } = req.query;
    const page = Number(req.query.page ?? 1);
    const limit = Math.min(Number(req.query.limit ?? 10), 100);
    if (typeof search !== 'string' || !['recentes','prazo','prioridade'].includes(sort) ||
        !Number.isSafeInteger(page) || page < 1 || !Number.isInteger(limit) || limit < 1) {
        return res.status(400).json('Consulta inválida');
    }
    const { view = 'todas', today = new Date().toISOString().slice(0,10) } = req.query;
    if (!['todas','entrada','hoje','tempo','aguardando','arquivadas'].includes(view) || !calendarDate(today)) return res.status(400).json('Visão ou dia inválido');
    const minutes = Number(req.query.minutes ?? 20);
    if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 2147483647) return res.status(400).json('Minutos inválidos');
    const tarefas = await listTasks(search, page, limit, req.usuarioId, { sort, view, today, minutes });
    return res.status(200).json(tarefas);
});

/**
 * @swagger
 * /tasks/{id}:
 *   delete:
 *     summary: Exclui uma tarefa específica
 *     tags: [Tarefas]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Tarefa deletada com sucesso
 *       404:
 *         description: Tarefa não encontrada ou não pertence ao usuário
 */
rotas.delete('/tasks/:id', async(req, res) => {
    const id = Number(req.params.id);
    const usuarioId = req.usuarioId
    const sucesso = await deleteTask(id, usuarioId);
        
    if (sucesso) return res.status(200).json("Deletado com sucesso!");
    return res.status(404).json("Não encontrado");
});

/**
 * @swagger
 * /tasks/{id}:
 *   put:
 *     summary: Atualiza o título e/ou descrição de uma tarefa, ou o status
 *     tags: [Tarefas]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               titulo:
 *                 type: string
 *               descricao:
 *                 type: string
 *               status:
 *                 type: string
 *                 enum: [PENDENTE, "CONCLUÍDO!"]
 *                 description: Quando enviado, só o status é alterado
 *     responses:
 *       200:
 *         description: Atualizado com sucesso
 *       400:
 *         description: Status inválido
 *       404:
 *         description: Tarefa não encontrada
 */
/**
 * @swagger
 * /tasks/{id}:
 *   patch:
 *     summary: Atualiza campos de planejamento, incluindo a remoção de prazo e prioridade com null
 *     responses:
 *       200:
 *         description: Tarefa atualizada
 */
rotas.patch('/tasks/:id', async (req, res) => {
    const row = await patchTask(req.usuarioId, req.params.id, taskFields(req.body));
    return row ? res.json(row) : res.status(404).json('Não encontrado');
});

rotas.put('/tasks/:id', async(req, res) => {
    const id = Number(req.params.id);
    const usuarioId = req.usuarioId
    const dados = { ...req.body };

    if (dados.status !== undefined) {
        dados.status = normalizarStatus(dados.status);
        if (!dados.status) {
            return res.status(400).json(`Status inválido. Use ${Object.values(STATUS).join(" ou ")}`);
        }
    }

    const sucesso = await updateTask(id, dados, usuarioId);
    
    if (sucesso) return res.status(200).json("Atualizado via PUT!");
    return res.status(404).json("Não encontrado");
});

/**
 * @swagger
 * /tasks/{id}/complete:
 *   patch:
 *     summary: Marca uma tarefa como concluída
 *     tags: [Tarefas]
 *     security:
 *       - cookieAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: integer
 *     responses:
 *       200:
 *         description: Tarefa concluída
 *       404:
 *         description: Tarefa não encontrada
 */
rotas.patch('/tasks/:id/complete', async(req, res) => {
    const id = Number(req.params.id);
    const usuarioId = req.usuarioId
    const sucesso = await updateTask(id, { status: STATUS.CONCLUIDO }, usuarioId);
    
    if (sucesso) return res.status(200).json("Concluído via PATCH!");
    return res.status(404).json("Não encontrado");
});

// ==========================================
// ROTAS DE AUTENTICAÇÃO (Públicas)
// ==========================================

/**
 * @swagger
 * /usuarios/cadastro:
 *   post:
 *     summary: Cadastra um novo usuário
 *     tags: [Usuários]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               nome:
 *                 type: string
 *               email:
 *                 type: string
 *               senha:
 *                 type: string
 *     responses:
 *       201:
 *         description: Usuário cadastrado com sucesso
 *       400:
 *         description: Erro de validação ou email já existe
 */
rotas.post('/usuarios/cadastro', authLimiter, async (req, res) => {
    const { nome, email, senha } = req.body;
    
    if (!nome || !email || !senha) {
        return res.status(400).json({ sucesso: false, mensagem: "Preencha nome, email e senha." });
    }

    // Validação de formato de email
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
        return res.status(400).json({ sucesso: false, mensagem: "Formato de email inválido." });
    }

    // Validação de tamanho do nome
    if (nome.trim().length < 2 || nome.trim().length > 100) {
        return res.status(400).json({ sucesso: false, mensagem: "Nome deve ter entre 2 e 100 caracteres." });
    }

    // Validação de senha forte
    if (senha.length < 6) {
        return res.status(400).json({ sucesso: false, mensagem: "Senha deve ter no mínimo 6 caracteres." });
    }

    const resultado = await createUser(nome.trim(), email.trim().toLowerCase(), senha);
    
    if (resultado.sucesso) {
        return res.status(201).json(resultado);
    } else {
        return res.status(400).json(resultado);
    }
});

/**
 * @swagger
 * /usuarios/login:
 *   post:
 *     summary: Faz login e retorna o Token JWT
 *     tags: [Usuários]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             properties:
 *               email:
 *                 type: string
 *               senha:
 *                 type: string
 *     responses:
 *       200:
 *         description: Login bem-sucedido
 *       401:
 *         description: Senha incorreta ou usuário não encontrado
 */
rotas.post('/usuarios/login', authLimiter, async (req, res) => {
    const { email, senha } = req.body;

    if (!email || !senha) {
        return res.status(400).json({ sucesso: false, mensagem: "Preencha email e senha." });
    }

    const resultado = await login(email.trim().toLowerCase(), senha);

    if (resultado.sucesso) {
        // Envia o token como cookie HttpOnly
        res.cookie('auth_token', resultado.token, {
            httpOnly: true, // Javascript do browser não consegue ler
            secure: process.env.NODE_ENV === 'production', // true em produção (HTTPS)
            sameSite: 'Lax', // Proteção contra CSRF
            maxAge: 60 * 60 * 1000 // 1 hora
        });
        
        // Retorna apenas nome e sucesso, não o token
        return res.status(200).json({ sucesso: true, nome: resultado.nome }); 
    } else {
        return res.status(401).json(resultado);
    }
});

/**
 * @swagger
 * /usuarios/logout:
 *   post:
 *     summary: Faz logout limpando o cookie
 *     tags: [Usuários]
 *     responses:
 *       200:
 *         description: Logout bem-sucedido
 */
rotas.post('/usuarios/logout', (req, res) => {
    res.clearCookie('auth_token', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'Lax'
    });
    return res.status(200).json({ sucesso: true, mensagem: 'Logout realizado.' });
});