import { Router } from 'express';
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto';
import { db, transaction } from './database.js';
import { verificarToken } from './middleware.js';

export const agenda = Router();
agenda.use(verificarToken);
const endpoint = 'https://www.googleapis.com/calendar/v3';
const tokenURL = 'https://oauth2.googleapis.com/token';
const config = () => ({
    client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET,
    redirect_uri: process.env.GOOGLE_REDIRECT_URI
});
const enabled = () => Object.values(config()).every(Boolean) && Buffer.from(process.env.CALENDAR_KEY || '', 'base64').length === 32;
const key = () => Buffer.from(process.env.CALENDAR_KEY, 'base64');
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
function seal(value) {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm',key(),iv);
    const data = Buffer.concat([cipher.update(value,'utf8'),cipher.final()]);
    return [iv,cipher.getAuthTag(),data].map(b=>b.toString('base64')).join('.');
}
function open(value) {
    const [iv,tag,data] = value.split('.').map(s=>Buffer.from(s,'base64'));
    const cipher = createDecipheriv('aes-256-gcm',key(),iv);
    cipher.setAuthTag(tag);
    return Buffer.concat([cipher.update(data),cipher.final()]).toString('utf8');
}
async function tokens(params) {
    const response = await fetch(tokenURL,{ method:'POST',body:new URLSearchParams(params),signal:AbortSignal.timeout(15000) });
    if (!response.ok) fail(502,'Google recusou a autorização. Conecte a conta novamente.');
    return response.json();
}
async function connection(user) {
    const {rows} = await db.query('SELECT * FROM agenda_contas WHERE usuario_id=$1',[user]);
    if (!rows.length) fail(409,'Conecte o Google Agenda');
    const account = rows[0];
    const {client_id,client_secret} = config();
    const token = await tokens({client_id,client_secret,refresh_token:open(account.segredo),grant_type:'refresh_token'});
    return {calendar:account.calendario, request:(path,options={}) => fetch(endpoint+path,{
        ...options,signal:AbortSignal.timeout(15000),headers:{Authorization:'Bearer '+token.access_token,
            'Content-Type':'application/json',...options.headers}
    })};
}
const eventPath = block => '/calendars/'+encodeURIComponent(block.calendario)+'/events';
const eventId = block => block.id.replaceAll('-','');
agenda.get('/status',async(req,res)=>{
    const {rows} = await db.query('SELECT calendario FROM agenda_contas WHERE usuario_id=$1',[req.usuarioId]);
    res.json({enabled:enabled(),connected:!!rows.length,calendar:rows[0]?.calendario});
});
agenda.get('/connect',async(req,res)=>{
    if (!enabled()) fail(503,'Configure a integração Google no servidor');
    const state=randomBytes(32).toString('hex');
    await db.query("INSERT INTO agenda_oauth VALUES($1,$2,now()+interval '10 min') ON CONFLICT(usuario_id) DO UPDATE SET nonce=excluded.nonce,expira=excluded.expira",[req.usuarioId,state]);
    const {client_id,redirect_uri}=config();
    res.redirect('https://accounts.google.com/o/oauth2/v2/auth?'+new URLSearchParams({client_id,redirect_uri,state,
        response_type:'code',access_type:'offline',prompt:'consent',scope:'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.calendarlist.readonly'}));
});
agenda.get('/callback',async(req,res)=>{
    const nonce=await db.query('DELETE FROM agenda_oauth WHERE usuario_id=$1 AND nonce=$2 AND expira>now() RETURNING usuario_id',[req.usuarioId,req.query.state]);
    if (!nonce.rowCount || typeof req.query.code !== 'string') fail(400,'Autorização inválida ou cancelada');
    const token=await tokens({...config(),code:req.query.code,grant_type:'authorization_code'});
    if (!token.refresh_token) fail(400,'Google não concedeu acesso offline');
    await db.query('INSERT INTO agenda_contas(usuario_id,segredo) VALUES($1,$2) ON CONFLICT(usuario_id) DO NOTHING',[req.usuarioId,seal(token.refresh_token)]);
    res.redirect('/#semana');
});
agenda.delete('/connection',async(req,res)=>{
    await db.query('DELETE FROM agenda_contas WHERE usuario_id=$1',[req.usuarioId]);
    res.json('Desconectado');
});
async function calendars(conn) {
    const items=[];
    let pageToken='';
    do {
        const query=new URLSearchParams({minAccessRole:'writer'});
        if(pageToken) query.set('pageToken',pageToken);
        const result=await conn.request('/users/me/calendarList?'+query);
        if(!result.ok) fail(502,'Falha ao consultar calendários');
        const page=await result.json();
        items.push(...(page.items || []).map(c=>({id:c.id,nome:c.summary})));
        pageToken=page.nextPageToken;
    } while(pageToken);
    return items;
}
agenda.get('/calendars',async(req,res)=>res.json(await calendars(await connection(req.usuarioId))));
agenda.put('/calendar',async(req,res)=>{
    const items=await calendars(await connection(req.usuarioId));
    if(!items.some(c=>c.id===req.body.calendar)) fail(400,'Calendário indisponível');
    await db.query('UPDATE agenda_contas SET calendario=$1 WHERE usuario_id=$2',[req.body.calendar,req.usuarioId]);
    res.json('Calendário escolhido');
});
function interval(body) {
    const {inicio,fim,fuso}=body;
    if(![inicio,fim].every(s=>typeof s==='string' && /(?:Z|[+-]\d\d:\d\d)$/.test(s) && Number.isFinite(Date.parse(s))) ||
        Date.parse(fim)<=Date.parse(inicio) || typeof fuso!=='string') fail(400,'Intervalo inválido');
    try {new Intl.DateTimeFormat('en',{timeZone:fuso});} catch {fail(400,'Fuso inválido');}
    return [inicio,fim,fuso];
}
async function sendBlock(conn,user,id) {
    return transaction(async client=>{
        const result=await client.query('SELECT b.*, t.titulo FROM agenda_blocos b LEFT JOIN tarefas t ON t.id=b.tarefa_id WHERE b.id=$1 AND b.usuario_id=$2 FOR UPDATE OF b',[id,user]);
        const b=result.rows[0];
        if(!b || (b.tarefa_id && ['ok','conflito'].includes(b.estado))) return b;
        const path=eventPath(b), remoteId=eventId(b);
        const removing=b.estado==='cancelar' || !b.tarefa_id;
        const creating=b.estado==='criar' && !removing;
        const payload={summary:b.titulo,start:{dateTime:b.inicio.toISOString(),timeZone:b.fuso},end:{dateTime:b.fim.toISOString(),timeZone:b.fuso}};
        if(creating) payload.id=remoteId;
        let response=await conn.request(creating?path:path+'/'+remoteId,{
            method:removing?'DELETE':creating?'POST':'PATCH',
            headers:b.etag?{'If-Match':b.etag}:{},body:removing?undefined:JSON.stringify(payload)
        });
        if(creating && response.status===409) {
            response=await conn.request(path+'/'+remoteId);
            if(response.ok) {
                const saved=await response.clone().json();
                if(Date.parse(saved.start?.dateTime)!==b.inicio.getTime() || Date.parse(saved.end?.dateTime)!==b.fim.getTime()) {
                    await client.query("UPDATE agenda_blocos SET estado='conflito',remoto=$2 WHERE id=$1",[id,saved]);
                    return {estado:'conflito'};
                }
            }
        }
        if(removing && (response.ok || [404,410].includes(response.status))) {
            await client.query('DELETE FROM agenda_blocos WHERE id=$1',[id]); return null;
        }
        if(response.status===412) {
            const remote=await conn.request(path+'/'+remoteId);
            if(!remote.ok) fail(502,'Falha ao consultar a alteração remota');
            const event=await remote.json();
            await client.query("UPDATE agenda_blocos SET estado='conflito',remoto=$2 WHERE id=$1",[id,event]);
            return {estado:'conflito'};
        }
        if(!creating && [404,410].includes(response.status)) {
            await client.query('DELETE FROM agenda_blocos WHERE id=$1',[id]); return null;
        }
        if(!response.ok) fail(502,'Reserva pendente. Tente sincronizar novamente.');
        const event=await response.json();
        await client.query("UPDATE agenda_blocos SET estado='ok',etag=$2 WHERE id=$1",[id,event.etag]);
        return {id,estado:'ok'};
    });
}
agenda.put('/blocks/:id',async(req,res)=>{
    const {id}=req.params, user=req.usuarioId;
    if(!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) fail(400,'Identificador inválido');
    const times=interval(req.body);
    const conn=await connection(user);
    if(!conn.calendar) fail(409,'Escolha um calendário');
    const result=await db.query("INSERT INTO agenda_blocos(id,usuario_id,tarefa_id,calendario,inicio,fim,fuso) SELECT $1,$2,id,$4,$5,$6,$7 FROM tarefas WHERE id=$3 AND usuario_id=$2 "+
        "ON CONFLICT(id) DO UPDATE SET inicio=excluded.inicio,fim=excluded.fim,fuso=excluded.fuso,estado=CASE WHEN agenda_blocos.etag IS NULL THEN 'criar' ELSE 'editar' END "+
        "WHERE agenda_blocos.usuario_id=$2 AND agenda_blocos.tarefa_id=$3 AND agenda_blocos.estado <> 'conflito' RETURNING id",
        [id,user,req.body.tarefa_id,conn.calendar,...times]);
    if(!result.rowCount) fail(409,'Reserva indisponível');
    res.json(await sendBlock(conn,user,id) || {estado:'cancelado'});
});
agenda.delete('/blocks/:id',async(req,res)=>{
    const result=await db.query("UPDATE agenda_blocos SET estado='cancelar' WHERE id=$1 AND usuario_id=$2 RETURNING id",[req.params.id,req.usuarioId]);
    if(!result.rowCount) fail(404,'Reserva não encontrada');
    await sendBlock(await connection(req.usuarioId),req.usuarioId,req.params.id);
    res.json('Reserva cancelada');
});
agenda.get('/blocks',async(req,res)=>{
    const {rows}=await db.query('SELECT b.*,t.titulo FROM agenda_blocos b LEFT JOIN tarefas t ON t.id=b.tarefa_id WHERE b.usuario_id=$1 ORDER BY inicio',[req.usuarioId]);
    res.json(rows);
});

async function applyRemote(client, block, event) {
    if(event.status === 'cancelled') {
        await client.query('DELETE FROM agenda_blocos WHERE id=$1',[block.id]);
        return;
    }
    const start=event.start?.dateTime || event.start?.date;
    const end=event.end?.dateTime || event.end?.date;
    if(!start || !end) fail(502,'Horário remoto incompleto');
    const zone=event.start.timeZone || block.fuso;
    // Eventos de dia inteiro usam meia-noite no calendário local.
    await client.query("UPDATE agenda_blocos SET inicio=CASE WHEN length($2::text)=10 THEN $2::date::timestamp AT TIME ZONE $4 ELSE $2::timestamptz END,"+
        "fim=CASE WHEN length($3::text)=10 THEN $3::date::timestamp AT TIME ZONE $4 ELSE $3::timestamptz END,"+
        "fuso=$4,etag=$5,estado='ok',remoto=NULL WHERE id=$1",[block.id,start,end,zone,event.etag]);
}

async function pullCalendar(conn,user,calendar) {
    await transaction(async client=>{
        await client.query('INSERT INTO agenda_sync(usuario_id,calendario) VALUES($1,$2) ON CONFLICT DO NOTHING',[user,calendar]);
        const state=await client.query('SELECT token FROM agenda_sync WHERE usuario_id=$1 AND calendario=$2 FOR UPDATE',[user,calendar]);
        let token=state.rows[0].token;
        const {rows}=await client.query('SELECT * FROM agenda_blocos WHERE usuario_id=$1 AND calendario=$2 FOR UPDATE',[user,calendar]);
        const byEvent=new Map(rows.map(b=>[eventId(b),b]));
        let pageToken, next;
        const seen=new Set();
        do {
            const query=new URLSearchParams({showDeleted:'true',maxResults:'2500'});
            if(token) query.set('syncToken',token);
            if(pageToken) query.set('pageToken',pageToken);
            const response=await conn.request('/calendars/'+encodeURIComponent(calendar)+'/events?'+query);
            if(response.status===410 && token) {token=null; pageToken=null; seen.clear(); continue;}
            if(!response.ok) fail(502,'Falha ao sincronizar calendário');
            const page=await response.json();
            for(const event of page.items || []) {
                const b=byEvent.get(event.id);
                if(!b) continue;
                seen.add(event.id);
                if((event.status !== 'cancelled' && b.etag===event.etag) || b.estado==='criar') continue;
                if(b.estado==='ok' || event.status==='cancelled') await applyRemote(client,b,event);
                else await client.query("UPDATE agenda_blocos SET estado='conflito',remoto=$2 WHERE id=$1",[b.id,event]);
            }
            pageToken=page.nextPageToken;
            next=page.nextSyncToken;
            if(!pageToken) break;
        } while(true);
        if(!next) fail(502,'Google não retornou o token de sincronização');
        if(!token) {
            for(const b of rows) if(b.estado==='ok' && !seen.has(eventId(b))) await client.query('DELETE FROM agenda_blocos WHERE id=$1',[b.id]);
        }
        await client.query('UPDATE agenda_sync SET token=$3, ultima=now() WHERE usuario_id=$1 AND calendario=$2',[user,calendar,next]);
    });
}
agenda.post('/sync',async(req,res)=>{
    const user=req.usuarioId, conn=await connection(user);
    const result=await db.query('SELECT DISTINCT calendario FROM agenda_blocos WHERE usuario_id=$1',[user]);
    const calendars=new Set(result.rows.map(c=>c.calendario));
    if(conn.calendar) calendars.add(conn.calendar);
    for(const calendar of calendars) await pullCalendar(conn,user,calendar);
    const pending=await db.query("SELECT id FROM agenda_blocos WHERE usuario_id=$1 AND (estado NOT IN ('conflito','ok') OR tarefa_id IS NULL)",[user]);
    for(const row of pending.rows) await sendBlock(conn,user,row.id);
    res.json({ultima:new Date().toISOString()});
});
agenda.post('/blocks/:id/resolve',async(req,res)=>{
    const {choice}=req.body;
    if(!['local','google'].includes(choice)) fail(400,'Escolha um horário');
    await transaction(async client=>{
        const found=await client.query("SELECT * FROM agenda_blocos WHERE id=$1 AND usuario_id=$2 AND estado='conflito' FOR UPDATE",[req.params.id,req.usuarioId]);
        if(!found.rowCount) fail(404,'Conflito não encontrado');
        const b=found.rows[0];
        if(choice==='google') await applyRemote(client,b,b.remoto);
        else await client.query("UPDATE agenda_blocos SET etag=$2,estado='editar',remoto=NULL WHERE id=$1",[b.id,b.remoto.etag]);
    });
    if(choice==='local') await sendBlock(await connection(req.usuarioId),req.usuarioId,req.params.id);
    res.json('Escolha registrada');
});
