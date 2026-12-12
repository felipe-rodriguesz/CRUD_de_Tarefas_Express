const byId = id => document.getElementById(id);
const planningFields = [
    { key: 'titulo', label: 'Título', required: true },
    { key: 'descricao', label: 'Descrição' },
    { key: 'prioridade', label: 'Prioridade', options: [['','Sem prioridade'],['alta','Alta'],['media','Média'],['baixa','Baixa']] },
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
            input.value = initial[field.key] ?? '';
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
    const labels = [task.prioridade && 'Prioridade ' + task.prioridade, task.prazo && 'Prazo ' + task.prazo];
    container.append(element('p', labels.filter(Boolean).join(' · ')));
}
