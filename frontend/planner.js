const byId = id => document.getElementById(id);
const planningFields = [
    { key: 'titulo', label: 'Título', required: true },
    { key: 'descricao', label: 'Descrição' },
    { key: 'prioridade', label: 'Prioridade', options: [['','Sem prioridade'],['alta','Alta'],['media','Média'],['baixa','Baixa']] },
    { key: 'minutos', label: 'Estimativa (minutos)', type:'number', min:1 },
    { key: 'planejado', label: 'Dia planejado', type: 'date' },
    { key: 'prazo', label: 'Prazo', type: 'date' }
];

async function api(url, method = 'GET', data) {
    const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' },
        body: data === undefined ? undefined : JSON.stringify(data) });
    const value = await response.json();
    if (!response.ok) throw new Error(value?.mensagem || (typeof value === 'string' ? value : 'Falha na operação'));
    return value;
}

function element(tag, text) {
    const el = document.createElement(tag);
    if (text !== undefined) el.textContent = text;
    return el;
}

function action(label, run) {
    const button = element('button', label);
    button.type = 'button';
    button.onclick = async () => {
        button.disabled = true;
        try { await run(); } catch (error) { mostrarToast(error.message, 'erro'); }
        finally { button.disabled = false; }
    };
    return button;
}

function editor(title, fields, initial = {}) {
    return new Promise(resolve => {
        const dialog = element('dialog');
        const form = element('form');
        form.method = 'dialog';
        form.append(element('h2', title));
        for (const field of fields) {
            const label = element('label', field.label);
            const input = element(field.options ? 'select' : 'input');
            if (field.options) {
                for (const [value, text] of field.options) input.add(new Option(text, value));
            } else input.type = field.type || 'text';
            input.name = field.key;
            input.required = !!field.required;
            if (field.min !== undefined) input.min = field.min;
            input.value = initial[field.key] ?? (field.options?.[0]?.[0] || '');
            label.append(input);
            form.append(label);
        }
        let result = null;
        const save = element('button', 'Salvar');
        save.type = 'submit';
        form.append(save, action('Cancelar', () => dialog.close()));
        form.onsubmit = e => {
            e.preventDefault();
            result = Object.fromEntries(new FormData(form));
            dialog.close();
        };
        dialog.onclose = () => { dialog.remove(); resolve(result); };
        dialog.append(form);
        document.body.append(dialog);
        dialog.showModal();
    });
}

async function editPlanning(task) {
    const values = await editor('Editar tarefa', planningFields, task);
    if (!values) return;
    for (const field of planningFields) {
        if (!values[field.key] && !['titulo','descricao'].includes(field.key)) values[field.key] = null;
        if (values[field.key] && field.type === 'number') values[field.key] = Number(values[field.key]);
    }
    await api('/tasks/' + task.id, 'PATCH', values);
    await carregarTarefas();
}

function taskExtras(container, task) {
    const labels = [task.minutos && task.minutos + " min", task.principal, task.planejado && "Planejada para " + task.planejado, task.prioridade && 'Prioridade ' + task.prioridade, task.prazo && 'Prazo ' + task.prazo];
    container.append(element('p', labels.filter(Boolean).join(' · ')));
    const more = element('details');
    more.className='task-menu';
    more.append(element('summary','Ações da tarefa'));
    container.append(more);
    const card=container;
    container=more;
    container.append(action(task.arquivada?'Restaurar':'Arquivar',()=>archiveTask(task)));
    if(task.arquivada) return;
    waitingActions(container,task);
    container.append(action(task.recorrencia ? "Editar repetição" : "Repetir",()=>repeatTask(task)));
    container.append(action("Reservar horário", () => reserve(task)));
    if (!task.pai_id) container.append(action('Salvar modelo',async()=>{
        const values=await editor('Salvar modelo · nomes iguais atualizam o modelo',[{key:'nome',label:'Nome',required:true}],{nome:task.titulo});
        if(values) { await api('/planning/templates','POST',{...values,tarefa_id:task.id}); mostrarToast('Modelo salvo','sucesso'); }
    }));
    if (activeView === "todas") steps(card, task);
}

async function addStep(task) {
    const values = await editor('Nova etapa', [planningFields[0]]);
    if (!values) return;
    await api('/tasks/' + task.id + '/etapas', 'POST', values);
    expanded.add(task.id);
    await carregarTarefas();
}

const expanded = new Set();
function steps(container, task) {
    if (task.pai_id) return;
    const children = task.etapas || [];
    const details = element('details');
    details.open = expanded.has(task.id) || Boolean(buscaAtual && children.length);
    details.ontoggle = () => details.open ? expanded.add(task.id) : expanded.delete(task.id);
    details.append(element('summary', children.length ? children.filter(c => c.status !== 'PENDENTE').length +
        ' de ' + children.length + ' etapas concluídas' : 'Etapas'));
    for (const [i, child] of children.entries()) {
        const row = element('div');
        row.className = 'planner-actions';
        row.append(element('strong', child.titulo), element('span',[child.prioridade,child.prazo].filter(Boolean).join(' · ')), action(child.status === 'PENDENTE' ? 'Concluir' : 'Reabrir', async () => {
            const finishing = child.status === 'PENDENTE' && task.status === 'PENDENTE' &&
                children.every(c => c.id === child.id || c.status !== 'PENDENTE');
            if (child.status === 'PENDENTE') await api('/tasks/' + child.id + '/complete', 'PATCH');
            else await api('/tasks/' + child.id, 'PUT', { status: 'PENDENTE' });
            if (finishing && await mostrarConfirmacao('Etapas concluídas', 'Concluir a tarefa principal?', 'Concluir')) {
                await api('/tasks/' + task.id + '/complete', 'PATCH');
            }
            await carregarTarefas();
        }), action('Editar', () => editPlanning(child)), action('Reservar horário',()=>reserve(child)), action('Excluir', () => excluirTarefa(child.id)));
        if (i > 0) row.append(action('Subir', async () => {
            const ids = children.map(c => c.id);
            [ids[i], ids[i-1]] = [ids[i-1], ids[i]];
            await api('/tasks/' + task.id + '/etapas', 'PUT', { ids });
            await carregarTarefas();
        }));
        details.append(row);
    }
    details.append(action('Adicionar etapa', () => addStep(task)));
    container.append(details);
}

let activeView = 'todas';
const viewNames = { entrada: 'Entrada', hoje: 'Hoje', todas: 'Todas', semana: 'Semana', tempo: 'Tempo disponível', aguardando: 'Aguardando', revisao:'Revisão semanal', arquivadas:'Arquivadas' };
let timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
function todayISO() {
    const parts = new Intl.DateTimeFormat('en', { timeZone, year:'numeric', month:'2-digit', day:'2-digit' })
        .formatToParts(new Date());
    const values = Object.fromEntries(parts.map(p => [p.type,p.value]));
    return [values.year,values.month,values.day].join('-');
}
function viewNav() {
    byId('views').replaceChildren();
    for (const [key, label] of Object.entries(viewNames)) {
        const btn = action(label, async () => {
            activeView = key;
            paginas = 1;
            byId('view-title').textContent = label;
            viewNav();
            await carregarTarefas();
        });
        btn.setAttribute('aria-pressed', activeView === key);
        byId('views').append(btn);
    }
}
viewNav();

let availableMinutes = 20;
let weekOffset = 0;
function shiftDate(iso, days) {
    const date = new Date(iso + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0,10);
}
async function showWeek(version) {
    const prefs = await api('/planning/preferences');
    if (version !== ultimaConsulta) return;
    timeZone = prefs.fuso || Intl.DateTimeFormat().resolvedOptions().timeZone;
    const today = todayISO();
    const start = shiftDate(today, weekOffset * 7 - (new Date(today).getUTCDay() + 6) % 7);
    const week = await api('/planning/week?start=' + start);
    if (version !== ultimaConsulta) return;
    const tools = byId('view-tools');
    tools.className = 'planner-actions';
    for (const [label,delta] of [['Semana anterior',-1],['Próxima semana',1]]) {
        tools.append(action(label, () => { weekOffset += delta; return carregarTarefas(); }));
    }
    tools.append(action('Fuso · ' + timeZone, async () => {
        const values = await editor('Fuso horário', [{key:'fuso',label:'Fuso IANA',required:true}], {fuso:timeZone});
        if (values) { await api('/planning/preferences','PATCH',values); await carregarTarefas(); }
    }));
    tools.append(action('Capacidade diária', async () => {
        const fields = ['Segunda','Terça','Quarta','Quinta','Sexta','Sábado','Domingo'].map((label,i) =>
            ({key:String(i),label:label + ' (minutos)',type:'number',min:0}));
        const result = await editor('Disponibilidade semanal', fields, prefs.capacidade || []);
        if (!result) return;
        await api('/planning/preferences','PATCH',{capacidade:fields.map(f=>result[f.key] === '' ? null : Number(result[f.key]))});
        await carregarTarefas();
    }));
    const agendaControls = element("div");
    agendaControls.className = "planner-actions";
    tools.append(agendaControls);
    const blocks = await calendarTools(agendaControls);
    if (version !== ultimaConsulta) return;
    const list = byId('lista-tarefas');
    list.replaceChildren();
    for (let i=0; i<7; i++) {
        const iso = shiftDate(start,i);
        const day = element('li');
        day.className = 'week-day';
        const label = new Intl.DateTimeFormat('pt-BR',{weekday:'long', day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(iso));
        day.append(element('h3', label));
        const tasks = week.tarefas.filter(t => t.planejado === iso || t.prazo === iso);
        const work = tasks.filter(t => t.planejado === iso && !t.dividida && t.status === 'PENDENTE');
        const total = work.reduce((sum,t)=>sum+(t.minutos || 0),0);
        const capacity = prefs.capacidade?.[i];
        const unknown = work.filter(t=>!t.minutos).length;
        const duration = n => n < 60 ? n + 'min' : Math.floor(n/60) + 'h' + (n%60 || '');
        day.append(element('p', duration(total) + ' planejados' + (capacity == null ? '' : ' de ' + duration(capacity) + ' disponíveis') +
            (total > capacity && capacity != null ? ' · Acima da capacidade' : '') + (unknown ? ' · Sem estimativa: ' + unknown : '')));
        for (const task of tasks) {
            const row = element('div');
            row.className = 'planner-actions';
            row.append(element('strong',task.titulo), element('span', [task.principal,
                task.planejado === iso && 'Planejada', task.prazo === iso && 'Vencimento'].filter(Boolean).join(' · ')),
                action('Mover para outro dia', async () => {
                    const date = await editor('Mover tarefa', [planningFields.find(f => f.key === 'planejado')], task);
                    if (date) { await api('/tasks/'+task.id,'PATCH',{planejado:date.planejado || null}); await carregarTarefas(); }
                }));
            day.append(row);
        }
        showBlocks(day,iso,blocks);
        list.append(day);
    }
}

async function repeatTask(task) {
    const values=await editor('Repetição',[
        {key:'unidade',label:'Repetir',options:[['','Encerrar repetição'],['dia','Dias'],['semana','Semanas'],['mes','Meses']]},
        {key:'intervalo',label:'A cada',type:'number',min:1,required:true},
        {key:'modo',label:'Contar a partir de',options:[['fixa','Data prevista'],['conclusao','Conclusão']]}
    ],{intervalo:1,modo:'fixa',...task.recorrencia});
    if(!values) return;
    await api('/tasks/'+task.id,'PATCH',{recorrencia:values.unidade ? {...values,intervalo:Number(values.intervalo)} : null});
    await carregarTarefas();
}

byId('use-template').onclick=async()=>{
    try {
        const items=await api('/planning/templates');
        if(!items.length) { mostrarToast('Salve uma tarefa como modelo primeiro','info'); return; }
        const values=await editor('Criar a partir de modelo',[{key:'id',label:'Modelo',options:items.map(m=>[m.id,m.nome]),required:true}],{id:items[0].id});
        if(values) { await api('/planning/templates/'+values.id+'/use','POST'); await carregarTarefas(); }
    } catch(error) { mostrarToast(error.message,'erro'); }
};

function waitingActions(container,task) {
    if(task.status!=='PENDENTE') return;
    if(task.aguardando) container.append(element('p','Aguardando '+task.aguardando+(task.acompanhar?' · '+task.acompanhar:'')),
        action('Retomar',async()=>{await api('/tasks/'+task.id,'PATCH',{aguardando:null,acompanhar:null}); await carregarTarefas();}));
    const due = task.acompanhar && task.acompanhar<=todayISO();
    container.append(action(task.aguardando ? (due?'Cobrar retorno':'Adiar acompanhamento') : 'Aguardar resposta',async()=>{
        const values=await editor('Acompanhamento',[
            {key:'aguardando',label:'Aguardando quem ou o quê?',required:true},
            {key:'acompanhar',label:'Data para acompanhar',type:'date'}
        ],task);
        if(values) {await api('/tasks/'+task.id,'PATCH',{...values,acompanhar:values.acompanhar || null}); await carregarTarefas();}
    }));
}

async function archiveTask(task) {
    await api('/tasks/'+task.id,'PATCH',{arquivada:!task.arquivada});
    await carregarTarefas();
}

async function showReview(version) {
    const review=await api('/planning/review?today='+todayISO());
    if(version!==ultimaConsulta) return;
    const list=byId('lista-tarefas');
    list.replaceChildren();
    const labels={atrasadas:'Atrasadas',entrada:'Entrada',acompanhamentos:'Acompanhamentos vencidos',prontas:'Etapas concluídas'};
    for(const [key,tasks] of Object.entries(review)) {
        const group=element('li');
        group.className='week-day';
        group.append(element('h3',labels[key]+' · '+tasks.length));
        for(const task of tasks) {
            const row=element('div');
            row.className='planner-actions';
            row.append(element('strong',[task.principal,task.titulo].filter(Boolean).join(' / ')),
                action('Agendar',()=>editPlanning(task)),action('Concluir',()=>toggleTarefa(task.id,task.status)),
                action('Arquivar',()=>archiveTask(task)));
            if(!task.pai_id) row.append(action('Dividir',()=>addStep(task)));
            if(task.aguardando) waitingActions(row,task);
            group.append(row);
        }
        list.append(group);
    }
}

async function initializePreferences() {
    const prefs=await api('/planning/preferences');
    timeZone=prefs.fuso || Intl.DateTimeFormat().resolvedOptions().timeZone;
    if(!prefs.fuso) await api('/planning/preferences','PATCH',{fuso:timeZone});
    if(location.hash==='#semana') {
        activeView='semana'; byId('view-title').textContent='Semana'; viewNav();
        history.replaceState(null,'',location.pathname);
        await carregarTarefas();
    } else if(activeView==='hoje') await carregarTarefas();
}
