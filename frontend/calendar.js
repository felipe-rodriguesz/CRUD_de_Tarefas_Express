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
    const id=block?.id || crypto.randomUUID();
    await api('/agenda/blocks/'+id,'PUT',{tarefa_id:task.id,fuso:browserZone,
        inicio:new Date(values.inicio).toISOString(),fim:new Date(values.fim).toISOString()});
    mostrarToast('Reserva salva','sucesso');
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
    return api('/agenda/blocks');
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
        day.append(row);
    }
}
