import { db } from './database.js';

function bad(message) { throw Object.assign(new Error(message), { status: 400 }); }
export function calendarDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value + 'T12:00:00Z');
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

const rules = {
    arquivada: v => typeof v === 'boolean',
    aguardando: v => v === null || (typeof v === 'string' && v.trim().length > 0),
    acompanhar: v => v === null || calendarDate(v),
    recorrencia: v => v === null || (typeof v === 'object' && ['dia','semana','mes'].includes(v.unidade) &&
        ['fixa','conclusao'].includes(v.modo) && Number.isInteger(v.intervalo) && v.intervalo >= 1 && v.intervalo <= 365 &&
        Object.keys(v).every(k=>['unidade','modo','intervalo'].includes(k))),
    titulo: v => typeof v === 'string' && v.trim().length > 0,
    descricao: v => typeof v === 'string',
    prioridade: v => v === null || ['alta', 'media', 'baixa'].includes(v),
    minutos: v => v === null || (Number.isSafeInteger(v) && v > 0 && v <= 2147483647),
    planejado: v => v === null || calendarDate(v),
    prazo: v => v === null || calendarDate(v)
};

export function taskFields(body, creating = false) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) bad('Informe os campos da tarefa');
    if (creating && !rules.titulo(body.titulo)) bad('Informe o título');
    const fields = {};
    for (const [key, value] of Object.entries(body)) {
        if (!Object.hasOwn(rules, key) || !rules[key](value)) bad('Campo inválido: ' + key);
        fields[key] = typeof value === 'string' ? value.trim() : value;
    }
    if (!Object.keys(fields).length) bad('Nenhum campo informado');
    return fields;
}

export async function insertTask(user, fields, client = db) {
    const data = { ...fields, usuario_id: user };
    const params = Object.keys(data).map((_, index) => '$' + (index + 1));
    const result = await client.query('INSERT INTO tarefas (' + Object.keys(data).join(',') +
        ') VALUES (' + params.join(',') + ') RETURNING *', Object.values(data));
    return result.rows[0];
}

export async function patchTask(user, id, fields, client = db) {
    const assignments = Object.keys(fields).map((name, i) => name + ' = $' + (i + 3));
    const result = await client.query('UPDATE tarefas SET ' + assignments.join(',') +
        ' WHERE usuario_id=$1 AND id=$2 RETURNING *', [user, id, ...Object.values(fields)]);
    return result.rows[0];
}
