const pendingReservations = new Map();
async function reserve(task, block) {
    const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const localInput = value => {
        if (!value) return '';
        const d = new Date(value);
        return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);
    };
    const values=await editor('Reservar horário · '+browserZone,[
        {key:'inicio',label:'Início',type:'datetime-local',required:true},
        {key:'fim',label:'Fim',type:'datetime-local',required:true}
    ],{inicio:localInput(block?.inicio),fim:localInput(block?.fim)});
    if (!values) return;
    const fingerprint=JSON.stringify([task.id,values.inicio,values.fim,browserZone]);
    const id=block?.id || pendingReservations.get(fingerprint) || crypto.randomUUID();
    if(!block) pendingReservations.set(fingerprint,id);
    const result=await api('/agenda/blocks/'+id,'PUT',{tarefa_id:task.id,fuso:browserZone,
        inicio:new Date(values.inicio).toISOString(),fim:new Date(values.fim).toISOString()});
    pendingReservations.delete(fingerprint);
    mostrarToast(result.estado === 'ok' ? 'Reserva salva' : 'Confira a reserva na Semana', result.estado === 'ok' ? 'sucesso' : 'info');
    await carregarTarefas();
}

async function calendarTools(tools) {
    const status=await api('/agenda/status');
    if(!status.enabled) {tools.append(element('span','Google Agenda ainda não configurado')); return [];}
    if(!status.connected) {
        tools.append(action('Conectar Google Agenda',()=>location.assign('/agenda/connect')));
        return [];
    }
    tools.append(action('Escolher calendário',async()=>{
        const items=await api('/agenda/calendars');
        const values=await editor('Calendário de reservas',[{key:'calendar',label:'Calendário',options:items.map(c=>[c.id,c.nome]),required:true}],{calendar:status.calendar});
        if(values) {await api('/agenda/calendar','PUT',values); await carregarTarefas();}
    }),action('Desconectar',async()=>{
        if(await mostrarConfirmacao('Desconectar Google Agenda','Os eventos existentes ficarão no Google. Os vínculos locais serão removidos.','Desconectar')) {
            await api('/agenda/connection','DELETE'); await carregarTarefas();
        }
    }));
    tools.append(action('Sincronizar agora',()=>carregarTarefas()));
    if(status.calendar) {
        try {
            const sync=await api('/agenda/sync','POST');
            tools.append(element('span','Última sincronização: '+new Date(sync.ultima).toLocaleTimeString('pt-BR')));
        } catch(error) {tools.append(element('span',error.message));}
    }
    const blocks=await api('/agenda/blocks');
    const pending=blocks.filter(b=>b.estado!=='ok');
    if(pending.length) tools.append(element('span',pending.length+' reservas pendentes'));
    return blocks;
}
function showBlocks(day,iso,blocks) {
    const fmt=new Intl.DateTimeFormat('pt-BR',{timeZone,hour:'2-digit',minute:'2-digit'});
    for(const b of blocks) {
        const parts=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(b.inicio));
        if(parts!==iso) continue;
        const row=element('div');
        row.className='planner-actions';
        row.append(element('strong',fmt.format(new Date(b.inicio))+' – '+fmt.format(new Date(b.fim))+' · '+(b.titulo || 'Tarefa excluída')),
            element('span',b.estado),action('Reagendar',()=>reserve({id:b.tarefa_id},b)),
            action('Cancelar reserva',async()=>{await api('/agenda/blocks/'+b.id,'DELETE'); await carregarTarefas();}));
        if(b.estado==='conflito' && b.remoto) {
            row.append(element('span','Google: '+(b.remoto.start?.dateTime || b.remoto.start?.date)+' até '+(b.remoto.end?.dateTime || b.remoto.end?.date)));
            for(const choice of ['local','google']) row.append(action('Usar horário '+choice,async()=>{
                await api('/agenda/blocks/'+b.id+'/resolve','POST',{choice}); await carregarTarefas();
            }));
        }
        day.append(row);
    }
}
