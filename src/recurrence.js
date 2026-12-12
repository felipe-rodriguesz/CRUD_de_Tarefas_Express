import { transaction } from './database.js';
import { insertTask } from './task-fields.js';

export function nextDate(rule, due, today) {
    const base = rule.modo === 'conclusao' ? today : due || today;
    const start = new Date(base + 'T12:00:00Z');
    const now = new Date(today + 'T12:00:00Z');
    const result = new Date(start);
    if(rule.unidade === 'mes') {
        const delta = (now.getUTCFullYear()-start.getUTCFullYear())*12 + now.getUTCMonth()-start.getUTCMonth();
        let n = Math.max(1, Math.floor(delta/rule.intervalo));
        do {
            result.setTime(start.getTime());
            result.setUTCDate(1);
            result.setUTCMonth(result.getUTCMonth() + n*rule.intervalo);
            const end = new Date(Date.UTC(result.getUTCFullYear(),result.getUTCMonth()+1,0)).getUTCDate();
            result.setUTCDate(Math.min(end, rule.modo === 'fixa' ? rule.dia || start.getUTCDate() : start.getUTCDate()));
            n++;
        } while(result<=now);
    } else {
        const days = rule.intervalo * (rule.unidade === 'semana' ? 7 : 1);
        const n = Math.max(1, Math.floor((now-start)/(86400000*days))+1);
        result.setUTCDate(start.getUTCDate()+days*n);
    }
    return result.toISOString().slice(0,10);
}

export function copyFields(t) {
    return { titulo:t.titulo, descricao:t.descricao, prioridade:t.prioridade, minutos:t.minutos };
}

export async function completeTask(id,user) {
    return transaction(async client=>{
        const {rows}=await client.query("SELECT t.*, to_char(now() AT TIME ZONE coalesce(u.fuso,'UTC'),'YYYY-MM-DD') AS hoje FROM tarefas t "+
            "JOIN usuarios u ON u.id=t.usuario_id WHERE t.id=$1 AND t.usuario_id=$2 FOR UPDATE OF t",[id,user]);
        const t=rows[0];
        if(!t) return false;
        if(t.status!=='PENDENTE') return true;
        await client.query("UPDATE tarefas SET status='CONCLUÍDO!' WHERE id=$1",[id]);
        if(!t.recorrencia) return true;
        const existing=await client.query('SELECT id FROM tarefas WHERE anterior_id=$1',[id]);
        if(existing.rowCount) return true;
        const rule={...t.recorrencia};
        if(rule.modo==='fixa') rule.dia ||= Number((t.prazo || t.hoje).slice(-2));
        const next=await insertTask(user,{...copyFields(t),pai_id:t.pai_id,posicao:t.posicao,
            prazo:nextDate(rule,t.prazo,t.hoje),recorrencia:rule,anterior_id:t.id},client);
        const children=await client.query('SELECT * FROM tarefas WHERE pai_id=$1 AND usuario_id=$2 ORDER BY posicao,id',[id,user]);
        for(const child of children.rows) await insertTask(user,{...copyFields(child),pai_id:next.id,posicao:child.posicao},client);
        return true;
    });
}
