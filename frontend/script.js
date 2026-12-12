// ==========================================
// 1. CAPTURANDO ELEMENTOS DA TELA (DOM)
// ==========================================

// Seções da tela
const authSection = document.getElementById("auth-section");
const tasksSection = document.getElementById("tasks-section");

// Nós iniciamos escondendo a área de tarefas por padrão via classe 'hidden' no HTML!

// Formulários
const formLogin = document.getElementById("form-login");
const loginEmail = document.getElementById("login-email");
const loginSenha = document.getElementById("login-senha");

const listaTarefasHTML = document.getElementById("lista-tarefas");

const formTarefa = document.getElementById("form-tarefa");
const tarefaTitulo = document.getElementById("tarefa-titulo");
const tarefaDescricao = document.getElementById("tarefa-descricao");

// Novos elementos capturados (Fase 4)
const formCadastro = document.getElementById("form-cadastro");
const cadastroNome = document.getElementById("cadastro-nome");
const cadastroEmail = document.getElementById("cadastro-email");
const cadastroSenha = document.getElementById("cadastro-senha");
const btnSair = document.getElementById("btn-sair");

const inputPesquisa = document.getElementById("input-pesquisa");
const btnPesquisar = document.getElementById("btn-pesquisar");


// ==========================================
// 1.2 DARK MODE
// ==========================================

function isDarkMode() {
    return document.documentElement.classList.contains("dark");
}

function atualizarIconesDarkMode() {
    const escuro = isDarkMode();
    document.querySelectorAll(".dark-icon-moon").forEach(el => {
        el.classList.toggle("hidden", escuro);
    });
    document.querySelectorAll(".dark-icon-sun").forEach(el => {
        el.classList.toggle("hidden", !escuro);
    });
}

function alternarDarkMode() {
    document.documentElement.classList.toggle("dark");
    const escuro = isDarkMode();
    localStorage.setItem("darkMode", escuro ? "ativo" : "inativo");
    atualizarIconesDarkMode();
}

// Inicializa dark mode ao carregar a página
function inicializarDarkMode() {
    const preferencia = localStorage.getItem("darkMode");
    if (preferencia === "ativo") {
        document.documentElement.classList.add("dark");
    } else {
        document.documentElement.classList.remove("dark");
    }
    atualizarIconesDarkMode();
}

// Conecta TODOS os botões de dark mode (login, tasks mobile, tasks desktop)
document.querySelectorAll("#btn-darkmode-login, #btn-darkmode-tasks, #btn-darkmode-tasks-desktop").forEach(btn => {
    if (btn) btn.addEventListener("click", alternarDarkMode);
});

inicializarDarkMode();


// ==========================================
// 1.3 SISTEMA DE TOAST NOTIFICATIONS
// ==========================================

// Cria o container de toasts uma única vez
const toastContainer = document.createElement("div");
toastContainer.id = "toast-container";
toastContainer.className = "fixed top-6 right-6 z-[9999] flex flex-col gap-3 pointer-events-none";
document.body.appendChild(toastContainer);

/**
 * Exibe uma notificação toast estilizada.
 * @param {string} mensagem - Texto da notificação.
 * @param {"sucesso"|"erro"|"info"} tipo - Tipo visual do toast.
 * @param {number} duracaoMs - Quanto tempo o toast fica visível (ms).
 */
function mostrarToast(mensagem, tipo = "info", duracaoMs = 3500) {
    const cores = {
        sucesso: { bg: "bg-figma-accent", text: "text-figma-dark", icon: "check-circle" },
        erro:    { bg: "bg-figma-red",    text: "text-white",      icon: "alert-circle" },
        info:    { bg: "bg-figma-dark dark:bg-dm-surface", text: "text-white", icon: "info" }
    };
    const estilo = cores[tipo] || cores.info;

    const toast = document.createElement("div");
    toast.className = `${estilo.bg} ${estilo.text} px-6 py-4 rounded-2xl shadow-2xl flex items-center gap-3 pointer-events-auto
                        font-semibold text-[15px] min-w-[280px] max-w-[420px]
                        transform translate-x-[120%] transition-transform duration-300 ease-out`;
    toast.innerHTML = `
        <i data-lucide="${estilo.icon}" class="w-5 h-5 shrink-0"></i>
        <span class="flex-1"></span>
        <button onclick="this.parentElement.remove()" class="opacity-60 hover:opacity-100 transition-opacity shrink-0">
            <i data-lucide="x" class="w-4 h-4"></i>
        </button>
    `;
    toast.querySelector("span").textContent = mensagem; // texto puro, nunca HTML
    toastContainer.appendChild(toast);
    lucide.createIcons({ nodes: [toast] });

    // Anima a entrada
    requestAnimationFrame(() => {
        toast.classList.remove("translate-x-[120%]");
        toast.classList.add("translate-x-0");
    });

    // Remove após a duração
    setTimeout(() => {
        toast.classList.remove("translate-x-0");
        toast.classList.add("translate-x-[120%]");
        setTimeout(() => toast.remove(), 300);
    }, duracaoMs);
}


// ==========================================
// 1.4 SISTEMA DE MODAIS CUSTOMIZADOS
// ==========================================

/**
 * Exibe um modal de confirmação estilizado (substitui confirm()).
 */
function mostrarConfirmacao(titulo, mensagem, textoBotao = "Confirmar") {
    return new Promise((resolve) => {
        const escuro = isDarkMode();
        const cardBg = escuro ? "bg-[#2B2533]" : "bg-white";
        const textPrimary = escuro ? "text-[#E8E4ED]" : "text-figma-dark";
        const textSecondary = escuro ? "text-[#9B95A5]" : "text-gray-500";
        const borderColor = escuro ? "border-[#3A3545]" : "border-figma-border";

        const overlay = document.createElement("div");
        overlay.className = "fixed inset-0 bg-black/60 backdrop-blur-sm z-[9998] flex items-center justify-center p-6 opacity-0 transition-opacity duration-200";

        overlay.innerHTML = `
            <div class="${cardBg} rounded-[24px] shadow-2xl w-full max-w-sm p-8 flex flex-col gap-5 transform scale-95 transition-transform duration-200">
                <div class="flex items-center gap-3">
                    <div class="w-12 h-12 rounded-full bg-figma-red/10 flex items-center justify-center shrink-0">
                        <i data-lucide="alert-triangle" class="w-6 h-6 text-figma-red"></i>
                    </div>
                    <div>
                        <h3 class="text-lg font-bold ${textPrimary}">${titulo}</h3>
                        <p class="text-sm ${textSecondary} font-medium mt-1">${mensagem}</p>
                    </div>
                </div>
                <div class="flex gap-3 mt-2">
                    <button id="modal-cancelar" class="flex-1 py-3 rounded-xl border-2 ${borderColor} ${textPrimary} font-bold hover:bg-gray-50 dark:hover:bg-white/5 transition-all text-[15px]">
                        Cancelar
                    </button>
                    <button id="modal-confirmar" class="flex-1 py-3 rounded-xl bg-figma-red text-white font-bold hover:bg-red-500 transition-all text-[15px]">
                        ${textoBotao}
                    </button>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);
        lucide.createIcons({ nodes: [overlay] });

        // Anima a entrada
        requestAnimationFrame(() => {
            overlay.classList.remove("opacity-0");
            overlay.classList.add("opacity-100");
            const card = overlay.querySelector(`.${cardBg.split(" ")[0]}`);
            if (card) { card.classList.remove("scale-95"); card.classList.add("scale-100"); }
        });

        function fechar(resultado) {
            overlay.classList.remove("opacity-100");
            overlay.classList.add("opacity-0");
            setTimeout(() => { overlay.remove(); resolve(resultado); }, 200);
        }

        overlay.querySelector("#modal-cancelar").addEventListener("click", () => fechar(false));
        overlay.querySelector("#modal-confirmar").addEventListener("click", () => fechar(true));
        overlay.addEventListener("click", (e) => { if (e.target === overlay) fechar(false); });
    });
}

function escapeHTML(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
}


// ==========================================
// 1.6 TOGGLE DE VISIBILIDADE DE SENHA
// ==========================================

function toggleSenha(inputId) {
    const input = document.getElementById(inputId);
    if (input.type === "password") {
        input.type = "text";
    } else {
        input.type = "password";
    }
}


// ==========================================
// 1.7 SKELETON LOADING
// ==========================================

function mostrarSkeleton() {
    const skeletonBg = isDarkMode() ? "bg-[#2B2533]" : "bg-gray-300";
    const skeletonPulse = isDarkMode() ? "bg-[#3A3545]" : "bg-gray-400";
    let html = "";
    for (let i = 0; i < 3; i++) {
        html += `
            <li class="${skeletonBg} rounded-figma-card p-6 h-48 animate-pulse relative overflow-hidden">
                <div class="w-2/3 h-6 ${skeletonPulse} rounded-md mb-4"></div>
                <div class="w-full h-4 ${skeletonPulse} rounded-md mb-2"></div>
                <div class="w-4/5 h-4 ${skeletonPulse} rounded-md mb-8"></div>
                <div class="flex gap-3">
                    <div class="w-24 h-10 ${skeletonPulse} rounded-full"></div>
                    <div class="w-10 h-10 ${skeletonPulse} rounded-full"></div>
                </div>
            </li>
        `;
    }
    listaTarefasHTML.innerHTML = html;
}


// ==========================================
// 2. FUNÇÃO DE TROCA DE TELAS (O EFEITO SPA)
// ==========================================

// Essa função será chamada sempre que precisarmos mostrar ou esconder as tarefas
function alternarTelas(usuarioLogado) {
    if (!usuarioLogado) { activeView = "todas"; expanded.clear(); pendingReservations.clear(); weekOffset = 0; byId("view-title").textContent = "Todas"; viewNav(); ultimaConsulta++; paginas = 1; buscaAtual = ""; inputPesquisa.value = ""; listaTarefasHTML.replaceChildren(); }
    if (usuarioLogado) {
        initializePreferences().catch(error => mostrarToast(error.message,'erro'));
        authSection.classList.add("hidden");
        tasksSection.classList.remove("hidden");
    } else {
        authSection.classList.remove("hidden");
        tasksSection.classList.add("hidden");
    }
}

// ==========================================
// 3. INTEGRAÇÃO COM A API: LOGIN
// ==========================================

// Quando o usuário apertar o botão "Entrar" no formulário de Login
formLogin.addEventListener("submit", async function (evento) {
    // 1. O padrão do HTML é recarregar a página ao enviar um formulário. Nós proibimos isso!
    evento.preventDefault(); 
    
    // 2. Pegamos os valores exatos que o usuário digitou nas caixas
    const emailDigitado = loginEmail.value;
    const senhaDigitada = loginSenha.value;

    try {
        // 3. Fazemos a ponte HTTP (O Carteiro) para o nosso Backend Node.js
        const resposta = await fetch("/usuarios/login", {
            method: "POST", // Vamos enviar dados fechados
            headers: {
                "Content-Type": "application/json" // Avisamos que estamos enviando um JSON
            },
            // Empacotamos o email e senha no formato JSON antes de enviar
            body: JSON.stringify({ email: emailDigitado, senha: senhaDigitada }) 
        });

        // 4. Recebemos a resposta do servidor
        if (resposta.ok) {
            // O Node.js agora enviou o Token JWT como um cookie HttpOnly!
            const dados = await resposta.json();
            
            // Salvamos o nome do usuário para exibir na tela!
            if (dados.nome) {
                localStorage.setItem("nomeUsuario", dados.nome);
            }
            
            // Sucesso visual: Limpamos os inputs e trocamos a tela!
            loginSenha.value = ""; 
            alternarTelas(true);
            
            // AGORA SIM: Mandamos o JS ir buscar as tarefas no banco!
            carregarTarefas();

        } else {
            // A senha estava errada ou o usuário não existe
            mostrarToast("E-mail ou senha incorretos!", "erro");
        }

    } catch (erro) {
        console.error("Erro na comunicação com a API:", erro);
        mostrarToast("Não foi possível conectar com o servidor.", "erro");
    }
});

// ==========================================
// 3.5 INTEGRAÇÃO COM A API: CADASTRO E LOGOUT
// ==========================================

// Quando o usuário apertar o botão "Cadastrar"
formCadastro.addEventListener("submit", async function (evento) {
    evento.preventDefault(); 

    const nome = cadastroNome.value;
    const email = cadastroEmail.value;
    const senha = cadastroSenha.value;

    try {
        const resposta = await fetch("/usuarios/cadastro", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ nome: nome, email: email, senha: senha }) 
        });

        const resultado = await resposta.json();

        if (resposta.ok) {
            mostrarToast("Cadastro realizado com sucesso! Agora faça login.", "sucesso");
            // Limpa as caixas de texto de cadastro
            cadastroNome.value = "";
            cadastroEmail.value = "";
            cadastroSenha.value = "";
        } else {
            mostrarToast("Erro ao cadastrar: " + (resultado.mensagem || resultado.message || "Verifique os dados."), "erro");
        }

    } catch (erro) {
        console.error("Erro no cadastro:", erro);
        mostrarToast("Falha na comunicação com o servidor.", "erro");
    }
});

// Quando o usuário apertar "Sair da Conta"
btnSair.addEventListener("click", async function() {
    try {
        await fetch("/usuarios/logout", { method: "POST" });
    } catch (e) {
        console.error("Erro ao fazer logout:", e);
    }
    
    // Apaga apenas o nome do usuário
    localStorage.removeItem("nomeUsuario");
    
    // Mostra o formulário de login novamente
    alternarTelas(false);
    
    mostrarToast("Você saiu da conta!", "info");
});

// ==========================================
// 4. INTEGRAÇÃO COM A API: BUSCAR TAREFAS
// ==========================================

let buscaAtual = "";
let paginas = 1;
let ultimaConsulta = 0;
const ordem = byId('ordem');
ordem.onchange = () => { paginas = 1; carregarTarefas(); };
const mais = document.getElementById("mais");
mais.onclick = () => { paginas++; carregarTarefas(); };

async function carregarTarefas(textoBusca = buscaAtual) {
    if (textoBusca !== buscaAtual) paginas = 1;
    buscaAtual = textoBusca;
    const consulta = ++ultimaConsulta;
    mais.disabled = true;
    if (!listaTarefasHTML.childElementCount) mostrarSkeleton();
    byId('view-tools').replaceChildren();
    const special = ['semana','revisao'].includes(activeView);
    ordem.parentElement.hidden = special || activeView === 'tempo';
    inputPesquisa.closest('.search-row').hidden = special;
    if (activeView === 'tempo') byId('view-tools').append(action('Tenho ' + availableMinutes + ' minutos', async () => {
        const values = await editor('Tempo disponível', [{key:'minutes',label:'Minutos',type:'number',min:1,required:true}], {minutes:availableMinutes});
        if (values) { availableMinutes = Number(values.minutes); paginas = 1; await carregarTarefas(); }
    }));
    if (['semana','revisao'].includes(activeView)) {
        mais.hidden = true;
        try { await (activeView === "semana" ? showWeek(consulta) : showReview(consulta)); } catch (error) { if (consulta === ultimaConsulta) mostrarToast(error.message, 'erro'); }
        return;
    }
    // Atualiza o nome do usuário na tela
    const userGreeting = document.getElementById("user-greeting");
    if (userGreeting) {
        userGreeting.innerText = localStorage.getItem("nomeUsuario") || "User";
    }

    try {
        const tarefasArray = [];
        let total = 0;
        const scrollYBefore = window.scrollY;
        for (let page = 1; page <= paginas; page++) {
            const params = new URLSearchParams({ search: textoBusca, page, minutes: availableMinutes, view: activeView, today: todayISO(), sort: ordem.value, limit: 10 });
            const resposta = await fetch('/tasks?' + params);
            if (consulta !== ultimaConsulta) return;
            if (resposta.status === 401) { alternarTelas(false); return; }
            if (!resposta.ok) throw new Error('Falha ao carregar tarefas');
            const lote = await resposta.json();
            if (consulta !== ultimaConsulta) return;
            tarefasArray.push(...lote.data);
            total = lote.total;
            if (tarefasArray.length >= total) break;
        }
        mais.hidden = tarefasArray.length >= total;
        paginas = Math.max(1, Math.ceil(tarefasArray.length / 10));
        {
            // 3. Limpamos a lista antiga na tela
            listaTarefasHTML.innerHTML = "";

            // 4. Se o usuário não tiver tarefas (ou a busca não encontrar nada)...
            if (tarefasArray.length === 0) {
                listaTarefasHTML.innerHTML = `
                    <li class="col-span-full flex flex-col items-center justify-center text-center px-6 py-16 bg-white dark:bg-dm-surface rounded-figma-card border border-figma-border dark:border-dm-border shadow-sm text-figma-dark dark:text-dm-text">
                        <i data-lucide="inbox" class="w-16 h-16 mb-4 opacity-40"></i>
                        <p class="text-lg font-semibold">Nenhuma tarefa encontrada</p>
                        <p class="text-sm mt-1 text-gray-600 dark:text-dm-muted">Crie uma nova tarefa para começar!</p>
                    </li>
                `;
                lucide.createIcons();
                return;
            }

            // 5. Para CADA tarefa que veio do banco de dados...
            const escuro = isDarkMode();
            tarefasArray.forEach(tarefa => {
                const li = document.createElement("li");
                
                const isConcluido = tarefa.status === "CONCLUÍDO!";
                
                // No dark mode, cards concluídos ficam mais sutis
                let bgClass, textColor;
                if (isConcluido) {
                    bgClass = escuro ? "bg-dm-surface opacity-60" : "bg-gray-300 opacity-60";
                    textColor = escuro ? "text-dm-muted" : "text-gray-500";
                } else {
                    bgClass = "bg-figma-accent";
                    textColor = "text-figma-dark";
                }
                
                li.className = `${bgClass} rounded-figma-card p-6 relative overflow-hidden group shadow-sm transition-transform hover:-translate-y-1`;

                // Sanitizamos os dados para prevenir XSS
                const tituloSeguro = escapeHTML(tarefa.titulo);
                const descricaoSegura = escapeHTML(tarefa.descricao);

                // Botão de ação (Pendente/Concluída) muda de cor no dark mode
                const btnActionClass = escuro && !isConcluido
                    ? "bg-figma-dark text-figma-accent"
                    : "bg-figma-dark text-white";

                li.innerHTML = `
                    <div class="relative z-10">
                        <h4 class="text-[22px] font-bold ${textColor} leading-tight mb-2 ${isConcluido ? 'line-through' : ''}">${tituloSeguro}</h4>
                        <details class="mb-3" ${descricaoSegura ? '' : 'hidden'}><summary>Descrição</summary><p>${descricaoSegura}</p></details>
                        
                        <div class="flex items-center gap-3">
                            <button data-acao="alternar" class="${btnActionClass} px-5 py-2.5 rounded-full font-medium text-[14px] flex items-center gap-2 hover:bg-opacity-90 transition-colors shadow-sm">
                                <i data-lucide="${isConcluido ? 'check-circle' : 'circle'}" class="w-4 h-4"></i>
                                ${isConcluido ? 'Concluída' : 'Pendente'}
                            </button>
                            <button data-acao="editar" class="p-2.5 bg-black/5 text-figma-dark rounded-full hover:bg-black/10 transition-colors shadow-sm" title="Editar">
                                <i data-lucide="pencil" class="w-4 h-4"></i>
                            </button>
                            <button data-acao="excluir" class="p-2.5 bg-figma-red text-white rounded-full hover:bg-red-500 transition-colors shadow-sm" title="Excluir">
                                <i data-lucide="trash-2" class="w-4 h-4"></i>
                            </button>
                        </div>
                    </div>
                    
                    <!-- Abstract shapes background -->
                    <div class="absolute -right-10 -bottom-10 w-40 h-40 bg-white/20 rounded-full blur-2xl z-0 pointer-events-none"></div>
                    <div class="absolute -right-4 -top-10 w-24 h-24 bg-white/30 rounded-full blur-xl z-0 pointer-events-none"></div>
                `;

                // Os dados da tarefa vão para as funções por aqui, nunca por um onclick escrito no HTML
                li.querySelector('[data-acao="alternar"]').addEventListener("click", () => toggleTarefa(tarefa.id, tarefa.status, tarefa));
                li.querySelector('[data-acao="editar"]').addEventListener("click", () => editPlanning(tarefa).catch(error => mostrarToast(error.message, "erro")));
                li.querySelector('[data-acao="excluir"]').addEventListener("click", () => excluirTarefa(tarefa.id, tarefa.total_etapas));

                taskExtras(li, tarefa);
                listaTarefasHTML.appendChild(li);
            });

            window.scrollTo(0,scrollYBefore);
            // Renderiza os ícones Lucide nos elementos recém-criados
            lucide.createIcons();

        }
    } catch (erro) {
        if (consulta !== ultimaConsulta) return;
        // Mostra mensagem de erro dentro da lista caso o servidor não responda
        listaTarefasHTML.innerHTML = `
            <li class="col-span-full flex flex-col items-center justify-center text-center px-6 py-16 bg-white dark:bg-dm-surface rounded-figma-card border border-figma-border dark:border-dm-border shadow-sm text-figma-dark dark:text-dm-text">
                <i data-lucide="wifi-off" class="w-16 h-16 mb-4 text-figma-red"></i>
                <p class="text-lg font-semibold">Falha ao carregar</p>
                <p class="text-sm mt-1 text-gray-600 dark:text-dm-muted">O servidor está rodando?</p>
            </li>
        `;
        lucide.createIcons();
        console.error("Erro ao carregar tarefas:", erro);
    } finally {
        if (consulta === ultimaConsulta) mais.disabled = false;
    }
}

// ==========================================
// 5. INTEGRAÇÃO COM A API: CRIAR TAREFA
// ==========================================

formTarefa.addEventListener("submit", async function (evento) {
    evento.preventDefault(); // Evita recarregar a página!

    const titulo = tarefaTitulo.value;
    const descricao = tarefaDescricao.value;

    try {
        const resposta = await fetch("/tasks", {
            method: "POST", // POST significa "Criar/Salvar"
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({ titulo: titulo, descricao: descricao })
        });

        if (resposta.ok) {
            // Sucesso! Limpamos as caixas de texto
            tarefaTitulo.value = "";
            tarefaDescricao.value = "";
            
            mostrarToast("Tarefa criada com sucesso!", "sucesso");
            
            // O GRANDE TRUQUE: Mandamos o JS buscar a lista de tarefas atualizada!
            carregarTarefas(); 
            
        } else {
            mostrarToast("Erro ao criar a tarefa.", "erro");
        }

    } catch (erro) {
        console.error("Erro ao criar tarefa:", erro);
        mostrarToast("Falha na comunicação com o servidor.", "erro");
    }
});

// ==========================================
// 6. INTEGRAÇÃO COM A API: DELETAR E CONCLUIR
// ==========================================

// Função para excluir a tarefa
async function excluirTarefa(id, quantidade = 0) {
    const confirmar = await mostrarConfirmacao(
        "Excluir tarefa",
        quantidade ? "Excluir a tarefa e suas " + quantidade + " etapas?" : "Excluir esta tarefa?",
        "Excluir"
    );
    if (!confirmar) return;

    try {
        const resposta = await fetch(`/tasks/${id}`, {
            method: "DELETE" // Comando de Destruição
        });

        if (resposta.ok) {
            mostrarToast("Tarefa excluída com sucesso!", "sucesso");
            // Se o Node.js confirmar a exclusão, recarregamos a lista!
            carregarTarefas(); 
        } else {
            mostrarToast("Erro ao excluir a tarefa.", "erro");
        }
    } catch (erro) {
        console.error("Erro ao excluir:", erro);
    }
}

// Função para ALTERNAR o status da tarefa (concluir ou desmarcar)
async function toggleTarefa(id, statusAtual, tarefa) {
    try {
        let resposta;

        if (statusAtual === "CONCLUÍDO!") {
            // Tarefa já está concluída: vamos DESMARCAR via PUT, voltando ao status pendente
            resposta = await fetch(`/tasks/${id}`, {
                method: "PUT",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({ status: "PENDENTE" })
            });
        } else {
            // Tarefa está pendente: vamos CONCLUIR via PATCH
            resposta = await fetch(`/tasks/${id}/complete`, {
                method: "PATCH"
            });
        }

        if (resposta.ok) {
            if (statusAtual === 'PENDENTE' && tarefa?.pai_id && tarefa.etapas_pendentes === 1 &&
                tarefa.status_principal === 'PENDENTE' && await mostrarConfirmacao('Etapas concluídas','Concluir a tarefa principal?','Concluir')) {
                await api('/tasks/'+tarefa.pai_id+'/complete','PATCH');
            }
            await carregarTarefas();
        } else mostrarToast('Falha ao alterar o estado da tarefa','erro');
    } catch (erro) {
        console.error("Erro ao alternar status:", erro);
    }
}

// ==========================================
// 7. PESQUISA DE TAREFAS
// ==========================================

// Quando o usuário clicar no botão "Buscar"
btnPesquisar.addEventListener("click", function() {
    const texto = inputPesquisa.value.trim();
    // Chamamos carregarTarefas passando o texto de busca!
    carregarTarefas(texto);
});

// Permite buscar também ao apertar Enter dentro do input de pesquisa
inputPesquisa.addEventListener("keypress", function(evento) {
    if (evento.key === "Enter") {
        const texto = inputPesquisa.value.trim();
        carregarTarefas(texto);
    }
});

// ==========================================
// 8. INTEGRAÇÃO COM A API: EDITAR TAREFA
// ==========================================

// Função para editar a tarefa usando modal customizado
// Inicializa os ícones do Lucide que já estão estáticos no HTML
lucide.createIcons();

// ==========================================
// 9. VERIFICAÇÃO DE SESSÃO AUTOMÁTICA
// ==========================================
// Tenta carregar as tarefas ao abrir a página para ver se o cookie ainda é válido
window.addEventListener("DOMContentLoaded", async () => {
    try {
        const resposta = await fetch("/tasks");
        if (resposta.ok) {
            // Se o servidor aceitou, o cookie é válido!
            alternarTelas(true);
            carregarTarefas();
        } else {
            // Se falhou (401), não tem cookie ou expirou. Mostra o login.
            alternarTelas(false);
        }
    } catch (e) {
        console.error("Erro ao verificar sessão:", e);
    }
});
