# Gerenciador de tarefas

Aplicação web de gerenciamento de tarefas com contas de usuário. Cada pessoa pode criar uma conta, entrar e administrar as próprias tarefas pela interface ou pela API.

## Interface

Painel de tarefas em desktop, com exemplos criados em um banco local de demonstração:

![Painel do gerenciador de tarefas no desktop](docs/screenshots/dashboard-desktop.png)

Visualização em dispositivo móvel:

<img src="docs/screenshots/dashboard-mobile.png" alt="Painel do gerenciador de tarefas no celular" width="320">

## Funcionalidades

- Cadastro e login com e-mail e senha.
- Criação, edição, conclusão e exclusão de tarefas.
- Busca por título ou descrição, com ordenação por mais recentes e botão Carregar mais.
- Interface responsiva com tema claro e escuro.
- Documentação interativa da API em `/api-docs`.

## Tecnologias

- **Servidor e API:** Node.js, Express 5 (ES Modules).
- **Interface:** HTML, CSS e JavaScript sem framework; Tailwind CSS e Lucide carregados por CDN.
- **Persistência:** PostgreSQL acessado pelo pacote `pg`.
- **Autenticação:** bcryptjs para hash de senha e JWT em cookie `HttpOnly`.
- **Segurança HTTP e limites:** Helmet, CORS configurável e express-rate-limit.
- **Documentação da API:** Swagger JSDoc e Swagger UI.
- **Testes:** Jest e Supertest.

## Organização

```text
src/
  app.js          Configuração do Express, middlewares, arquivos estáticos e Swagger
  server.js       Inicialização do servidor HTTP
  routes.js       Rotas da API e validações de entrada
  middleware.js   Verificação do JWT nas rotas de tarefas
  funcoes.js      Operações de usuários e tarefas no banco
  database.js     Pool PostgreSQL e criação das tabelas
frontend/
  index.html      Estrutura da interface
  style.css       Estilos complementares
  script.js       Interações e comunicação com a API
tests/
  tasks.test.js   Testes de integração das rotas de tarefas
```

O Express serve os arquivos de `frontend/` e a API no mesmo processo. As rotas `/tasks` exigem autenticação. As consultas de tarefas filtram pelo identificador do usuário autenticado. Na inicialização, o servidor aplica em transação os arquivos numerados de src/migrations e registra cada versão em schema_migrations. A migração inicial cria as tabelas `usuarios` e `tarefas` se ainda não existirem.

## Autenticação e segurança implementadas

- As senhas são armazenadas como hash usando bcryptjs.
- No login, a API cria um JWT com validade de uma hora e o envia em um cookie `HttpOnly`; o token não é incluído no JSON de resposta.
- O cookie usa `Secure` quando `NODE_ENV=production` e `SameSite=Lax`.
- As rotas de tarefas verificam o token e filtram operações pelo usuário autenticado.
- Consultas SQL usam parâmetros do `pg`.
- Helmet aplica cabeçalhos HTTP, com a Content Security Policy desativada na configuração atual.
- CORS aceita a origem configurada em `FRONTEND_URL` e o endereço publicado definido no código; requisições sem `Origin` também são aceitas.
- Há limites de requisições global e mais estrito para cadastro e login.
- O schema ativa Row Level Security (RLS), mas não declara políticas RLS. O isolamento documentado neste projeto é feito pelas verificações da API.

O frontend guarda apenas a preferência de tema e o nome exibido na saudação em `localStorage`; o JWT fica no cookie `HttpOnly`.

## Banco de dados

É necessário um banco PostgreSQL acessível pela variável `DATABASE_URL`. Para executar os testes, configure também `TEST_DATABASE_URL` apontando para um banco de testes separado. A suíte esvazia as tabelas `tarefas` e `usuarios` antes de executar; não use a URL do banco de dados de desenvolvimento ou produção nos testes.

## Executar localmente

Requisitos: Node.js e npm, além de um banco PostgreSQL.

1. Instale as dependências:

   ```bash
   npm install
   ```

2. Crie o arquivo de configuração e informe as URLs do banco e um segredo próprio para `JWT_SECRET`:

   ```bash
   cp .env.example .env
   ```

3. Inicie a aplicação:

   ```bash
   npm start
   ```

4. Abra [http://localhost:3000](http://localhost:3000). A documentação da API fica em [http://localhost:3000/api-docs](http://localhost:3000/api-docs).

O servidor usa a porta 3000 por padrão; para escolher outra, defina `PORT` e também `FRONTEND_URL` com o novo endereço (por exemplo, `http://localhost:4000`), senão o CORS bloqueia o login. O arquivo `.env` não deve ser versionado.

## Testes

```bash
npm test
```

Os testes existentes são testes de integração com Jest e Supertest e precisam de um PostgreSQL configurado em `TEST_DATABASE_URL`. Eles cobrem criação, listagem, atualização, mudança e validação de status, exclusão e isolamento de tarefas entre dois usuários.

## Rotas principais

| Método | Caminho | Acesso | Descrição |
| --- | --- | --- | --- |
| `POST` | `/usuarios/cadastro` | Público | Cadastra um usuário |
| `POST` | `/usuarios/login` | Público | Autentica e define o cookie de sessão |
| `POST` | `/usuarios/logout` | Público | Limpa o cookie de sessão |
| `GET` | `/tasks` | Autenticado | Lista tarefas; aceita `search`, `page` e `limit` |
| `POST` | `/tasks` | Autenticado | Cria uma tarefa |
| `PUT` | `/tasks/:id` | Autenticado | Atualiza dados ou status da tarefa; `status` aceita `PENDENTE` ou `CONCLUÍDO!` |
| `PATCH` | `/tasks/:id/complete` | Autenticado | Marca a tarefa como concluída |
| `DELETE` | `/tasks/:id` | Autenticado | Exclui uma tarefa |

Consulte `/api-docs` para a documentação interativa. A especificação Swagger atual pode não descrever perfeitamente o esquema de autenticação por cookie em todas as rotas.

Crie tarefas só com o título. Em Editar, escolha prioridade e prazo. A lista oferece três ordenações. Use PATCH /tasks/:id para editar campos individualmente.

Em Etapas, adicione, reordene e conclua partes de uma tarefa. A busca encontra também títulos e descrições das etapas.

Entrada reúne tarefas sem datas. Hoje considera prazos e dias planejados até hoje. Todas mantém o histórico. O dia planejado é independente do prazo.

Semana agrupa os sete dias a partir de segunda. Ajuste o fuso e use Mover para outro dia para mudar o planejamento.

Preencha a estimativa em minutos e use Tempo disponível para encontrar tarefas pendentes que caibam no seu intervalo.

Na Semana, configure a capacidade de cada dia em minutos. A soma conta as etapas pendentes planejadas e indica itens sem estimativa.

Google Agenda é opcional. Ative Calendar API no Google Cloud, configure um cliente OAuth Web com a URL GOOGLE_REDIRECT_URI exata e as variáveis de .env.example. Gere CALENDAR_KEY com node -e "console.log(require('node:crypto').randomBytes(32).toString('base64'))". Em Semana conecte a conta e escolha um calendário com escrita. Reserve horários nos cartões e reagende ou cancele na Semana. Use uma conta e calendário de testes para validar o callback em cada ambiente.

Ao abrir a Semana ou acionar Sincronizar agora, o app busca mudanças nos calendários vinculados. Mudanças concorrentes oferecem escolha entre o horário local e o do Google. Remover o evento preserva a tarefa.

Em Repetir escolha dias, semanas ou meses e contagem pelo vencimento ou conclusão. A conclusão registra o histórico e cria uma próxima ocorrência, com etapas pendentes.

Salve uma tarefa principal como modelo pessoal. Criar a partir de modelo copia texto, prioridade, estimativa e etapas. Salvar com o mesmo nome atualiza o modelo.

Aguardar resposta registra a dependência e a data para cobrar. Aguardando permite adiar ou retomar. Hoje mostra cobranças e prazos vencidos.

Abra Revisão semanal para resolver atrasadas, Entrada, acompanhamentos e principais prontas. As decisões são salvas a cada ação. Consulte Arquivadas para restaurar tarefas.

Requer Node.js 22.12+ e PostgreSQL. A documentação de filtros, modelos e Agenda está em /api-docs. Para validar uma publicação, acompanhe erros HTTP das rotas de lista e de sincronização, o log de inicialização das migrações e as reservas pendentes exibidas na Semana.
