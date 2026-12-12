import request from 'supertest';
import { app } from '../src/app.js';
import { db, createTable } from '../src/database.js';
import { jest } from '@jest/globals';

let cookieBot = [];
let cookieHacker = [];

jest.setTimeout(30000);

describe('CRUD de Tarefas - Testes Automatizados (Postgres)', () => {
    
    beforeAll(async () => {
        const identity = value => {
            const url = new URL(value);
            return [url.hostname, url.port || '5432', decodeURIComponent(url.pathname)].join('/');
        };
        if (!process.env.TEST_DATABASE_URL || (process.env.DATABASE_URL &&
            identity(process.env.TEST_DATABASE_URL) === identity(process.env.DATABASE_URL))) {
            throw new Error('Configure um TEST_DATABASE_URL exclusivo para os testes.');
        }
        await createTable();
        await db.query(`TRUNCATE TABLE tarefas, usuarios RESTART IDENTITY CASCADE`);

        const cadastroBot = await request(app).post('/usuarios/cadastro').send({
            nome: "Bot de Testes",
            email: "robo@robo.com",
            senha: "123456"
        });
        
        const respostaLogin = await request(app).post('/usuarios/login').send({
            email: "robo@robo.com",
            senha: "123456"
        });
        cookieBot = respostaLogin.headers['set-cookie'];

        await request(app).post('/usuarios/cadastro').send({
            nome: "Bot Hacker",
            email: "hacker@robo.com",
            senha: "123456"
        });
        const respostaHacker = await request(app).post('/usuarios/login').send({
            email: "hacker@robo.com",
            senha: "123456"
        });
        cookieHacker = respostaHacker.headers['set-cookie'];
    });

    afterAll(async () => {
        await db.end();
    });

    it('Deve criar uma tarefa nova com sucesso (Usuário A)', async () => {
        const resposta = await request(app)
            .post('/tasks')
            .set("Cookie", cookieBot)
            .send({
                titulo: 'Estudar Testes',
                descricao: 'Aprender Jest e Supertest'
            });

        expect(resposta.status).toBe(201);
        expect(resposta.body).toBe("Tarefa criada!");
    });

    it('Deve listar a tarefa recém-criada (Usuário A)', async () => {
        const resposta = await request(app)
            .get('/tasks')
            .set("Cookie", cookieBot)

        expect(resposta.status).toBe(200);
        expect(resposta.body.data.length).toBe(1);
        expect(resposta.body.data[0].titulo).toBe('Estudar Testes');
    });

    it('ISOLAMENTO: Usuário B não deve ver as tarefas do Usuário A', async () => {
        const resposta = await request(app)
            .get('/tasks')
            .set("Cookie", cookieHacker)

        expect(resposta.status).toBe(200);
        expect(resposta.body.data.length).toBe(0);
    });

    it('Deve atualizar o titulo da tarefa via PUT', async () => {
        const resposta = await request(app)
            .put('/tasks/1')
            .set("Cookie", cookieBot)
            .send({
                titulo: 'Estudar Testes Avançados',
                descricao: 'Aprender Jest'
            });

        expect(resposta.status).toBe(200);
        expect(resposta.body).toBe("Atualizado via PUT!");
    });

    const statusDaTarefa = async () => {
        const resposta = await request(app).get('/tasks').set("Cookie", cookieBot);
        return resposta.body.data.find(tarefa => tarefa.id === 1).status;
    };
    const enviarStatus = (status) => request(app)
        .put('/tasks/1')
        .set("Cookie", cookieBot)
        .send({ status });

    it('Deve concluir a tarefa via PATCH', async () => {
        const resposta = await request(app)
            .patch('/tasks/1/complete')
            .set("Cookie", cookieBot);

        expect(resposta.status).toBe(200);
        expect(await statusDaTarefa()).toBe('CONCLUÍDO!');
    });

    it('Deve reabrir a tarefa via PUT, gravando o status sempre no mesmo formato', async () => {
        const resposta = await enviarStatus('pendente');

        expect(resposta.status).toBe(200);
        expect(await statusDaTarefa()).toBe('PENDENTE');
    });

    it('Deve aceitar o status concluído via PUT', async () => {
        const resposta = await enviarStatus('CONCLUÍDO!');

        expect(resposta.status).toBe(200);
        expect(await statusDaTarefa()).toBe('CONCLUÍDO!');
    });

    it.each([
        ['texto desconhecido', 'EM ANDAMENTO'],
        ['código injetado', "');alert(1);('"],
        ['texto vazio', ''],
        ['nulo', null],
        ['número', 1],
        ['objeto', { valor: 'PENDENTE' }],
        ['lista', ['PENDENTE']]
    ])('Deve recusar status inválido: %s', async (_caso, status) => {
        const resposta = await enviarStatus(status);

        expect(resposta.status).toBe(400);
        expect(await statusDaTarefa()).toBe('CONCLUÍDO!');
    });

    it('Não deve alterar o título quando o status enviado junto é inválido', async () => {
        const resposta = await request(app)
            .put('/tasks/1')
            .set("Cookie", cookieBot)
            .send({ titulo: 'Título trocado', status: 'QUALQUER' });

        expect(resposta.status).toBe(400);
        const lista = await request(app).get('/tasks').set("Cookie", cookieBot);
        expect(lista.body.data[0].titulo).toBe('Estudar Testes Avançados');
    });

    it('ISOLAMENTO: Usuário B não pode mudar o status da tarefa do Usuário A', async () => {
        const resposta = await request(app)
            .put('/tasks/1')
            .set("Cookie", cookieHacker)
            .send({ status: 'PENDENTE' });

        expect(resposta.status).toBe(404);
        expect(await statusDaTarefa()).toBe('CONCLUÍDO!');
    });

    it('ISOLAMENTO: Usuário B não pode deletar a tarefa do Usuário A', async () => {
        const resposta = await request(app)
            .delete('/tasks/1')
            .set("Cookie", cookieHacker)

        expect(resposta.status).toBe(404);
        expect(resposta.body).toBe("Não encontrado");
    });

    it('Deve deletar a tarefa existente (Pelo dono correto)', async () => {
        const resposta = await request(app)
            .delete('/tasks/1')
            .set("Cookie", cookieBot)

        expect(resposta.status).toBe(200);
        expect(resposta.body).toBe("Deletado com sucesso!");
    });
    it('pagina 25 resultados em ordem decrescente e preserva isolamento', async () => {
        for (let n = 1; n <= 25; n++) {
            await request(app).post('/tasks').set('Cookie', cookieBot)
                .send({ titulo: 'Lote ' + n, descricao: 'paginação' }).expect(201);
        }
        const ids = [];
        for (let page = 1; page <= 3; page++) {
            const { body } = await request(app).get('/tasks').query({ search: 'Lote', page })
                .set('Cookie', cookieBot).expect(200);
            expect(body.total).toBe(25);
            ids.push(...body.data.map(task => task.id));
        }
        expect(new Set(ids).size).toBe(25);
        expect(ids).toEqual([...ids].sort((a, b) => b - a));
        const other = await request(app).get('/tasks?search=Lote').set('Cookie', cookieHacker);
        expect(other.body.total).toBe(0);
    });
    it('vincula etapas apenas ao dono e busca a principal', async () => {
        const main = (await request(app).get('/tasks').set('Cookie', cookieBot)).body.data[0];
        const url = '/tasks/' + main.id + '/etapas';
        await request(app).post(url).set('Cookie', cookieHacker).send({titulo:'Etapa'}).expect(404);
        await request(app).post(url).set('Cookie', cookieBot).send({titulo:'Etapa exclusiva'}).expect(201);
        const result = await request(app).get('/tasks?search=exclusiva').set('Cookie', cookieBot);
        expect(result.body.data[0].id).toBe(main.id);
        expect(result.body.data[0].etapas).toHaveLength(1);
    });
    it('planeja uma etapa sem alterar o prazo', async () => {
        const child = (await request(app).get('/tasks?search=exclusiva').set('Cookie',cookieBot)).body.data[0].etapas[0];
        await request(app).patch('/tasks/'+child.id).set('Cookie',cookieBot).send({prazo:'2030-05-10',planejado:'2030-05-08'}).expect(200);
        const { body } = await request(app).get('/tasks?view=hoje&today=2030-05-08').set('Cookie',cookieBot);
        expect(body.data.map(t=>t.id)).toEqual([child.id]);
        expect(body.data[0].prazo).toBe('2030-05-10');
    });
    it('sugere apenas pendências que cabem no tempo', async () => {
        const task = (await request(app).get('/tasks').set('Cookie',cookieBot)).body.data[0];
        await request(app).patch('/tasks/'+task.id).set('Cookie',cookieBot).send({minutos:20,prioridade:'alta'}).expect(200);
        for (const [minutes,count] of [[19,0],[20,1]]) {
            const {body}=await request(app).get('/tasks?view=tempo&minutes='+minutes).set('Cookie',cookieBot);
            expect(body.total).toBe(count);
        }
    });
    it('mantém o dia original nos meses curtos e evita duplicar a próxima ocorrência', async () => {
        const {nextDate}=await import('../src/recurrence.js');
        const rule={modo:'fixa',unidade:'mes',intervalo:1,dia:31};
        expect(nextDate(rule,'2030-01-31','2030-02-01')).toBe('2030-02-28');
        expect(nextDate(rule,'2030-02-28','2030-02-28')).toBe('2030-03-31');
        const task=(await request(app).get('/tasks').set('Cookie',cookieBot)).body.data[0];
        await request(app).patch('/tasks/'+task.id).set('Cookie',cookieBot)
            .send({recorrencia:{modo:'conclusao',unidade:'dia',intervalo:90}}).expect(200);
        await Promise.all([1,2].map(()=>request(app).patch('/tasks/'+task.id+'/complete').set('Cookie',cookieBot).expect(200)));
        expect((await db.query('SELECT id FROM tarefas WHERE anterior_id=$1',[task.id])).rowCount).toBe(1);
    });
    it('modelos pessoais criam cópias independentes', async () => {
        const task=(await request(app).get('/tasks').set('Cookie',cookieBot)).body.data[0];
        const model=await request(app).post('/planning/templates').set('Cookie',cookieBot).send({nome:'Viagem',tarefa_id:task.id}).expect(201);
        const use='/planning/templates/'+model.body.id+'/use';
        await request(app).post(use).set('Cookie',cookieHacker).expect(404);
        const a=await request(app).post(use).set('Cookie',cookieBot).expect(201);
        const b=await request(app).post(use).set('Cookie',cookieBot).expect(201);
        expect(a.body.id).not.toBe(b.body.id);
        expect(a.body.prazo).toBeNull();
    });
    it('aguardar remove sugestões e preserva cobrança e vencimento', async () => {
        const task=(await request(app).get('/tasks').set('Cookie',cookieBot)).body.data[0];
        await request(app).patch('/tasks/'+task.id).set('Cookie',cookieBot)
            .send({aguardando:'Oficina',acompanhar:'2030-05-10',prazo:'2030-05-08',minutos:5}).expect(200);
        for(const [query,visible] of [['view=tempo',false],['view=aguardando',true],['view=hoje&today=2030-05-09',true]]) {
            const result=await request(app).get('/tasks?'+query).set('Cookie',cookieBot);
            expect(result.body.data.some(t=>t.id===task.id)).toBe(visible);
        }
    });
    it('revisão e arquivo respeitam proprietário e restauração', async () => {
        const task=(await request(app).get('/tasks').set('Cookie',cookieBot)).body.data[0];
        const path='/tasks/'+task.id;
        await request(app).patch(path).set('Cookie',cookieHacker).send({arquivada:true}).expect(404);
        await request(app).patch(path).set('Cookie',cookieBot).send({arquivada:true}).expect(200);
        const review=await request(app).get('/planning/review?today=2030-05-11').set('Cookie',cookieBot);
        expect(Object.values(review.body).flat().some(t=>t.id===task.id)).toBe(false);
        const archive=await request(app).get('/tasks?view=arquivadas').set('Cookie',cookieBot);
        expect(archive.body.data[0].id).toBe(task.id);
        await request(app).patch(path).set('Cookie',cookieBot).send({arquivada:false}).expect(200);
    });
    it('integração Google simulada cobre OAuth, reserva, sincronização e cancelamento', async () => {
        const savedFetch=global.fetch;
        const settings={GOOGLE_CLIENT_ID:'teste',GOOGLE_CLIENT_SECRET:'teste',GOOGLE_REDIRECT_URI:'http://localhost/agenda/callback',CALENDAR_KEY:Buffer.alloc(32,1).toString('base64')};
        const original=Object.fromEntries(Object.keys(settings).map(k=>[k,process.env[k]]));
        Object.assign(process.env,settings);
        const events=new Map();
        const json=(body,status=200)=>new Response(JSON.stringify(body),{status});
        let tokenExpired=false, paging=false;
        global.fetch=jest.fn(async(url,options={})=>{
            const u=new URL(url);
            if(u.hostname==='oauth2.googleapis.com') return json({access_token:'at',refresh_token:'refresh'});
            if(u.pathname.endsWith('/calendarList')) return json({items:[{id:'cal',summary:'Teste'}]});
            if(u.pathname.endsWith('/events') && options.method==='POST') {
                const event={...JSON.parse(options.body),etag:'v1'};
                if(events.has(event.id)) return json({},409);
                events.set(event.id,event);return json(event);
            }
            if(u.pathname.endsWith('/events')) {
                if(tokenExpired && u.searchParams.has('syncToken')) {tokenExpired=false;return json({},410);}
                if(paging && !u.searchParams.has('pageToken')) return json({items:[],nextPageToken:'page2'});
                return json({items:[...events.values(),{id:'evento-pessoal'}],nextSyncToken:'next'});
            }
            const id=u.pathname.split('/').pop(),event=events.get(id);
            if(!event) return json({},404);
            if(options.headers?.['If-Match'] && options.headers['If-Match']!==event.etag) return json({},412);
            if(options.method==='DELETE') { events.delete(id);return new Response(null,{status:204}); }
            if(options.method==='PATCH') Object.assign(event,JSON.parse(options.body),{etag:'v2'});
            return json(event);
        });
        const call=(method,url,body)=>request(app)[method]('/agenda/'+url).set('Cookie',cookieBot).send(body);
        try {
            const start=await call('get','connect').expect(302);
            const state=new URL(start.headers.location).searchParams.get('state');
            await call('get','callback?code=teste&state='+state).expect(302);
            await call('get','callback?code=teste&state='+state).expect(400);
            await call('put','calendar',{calendar:'cal'}).expect(200);
            const t=(await request(app).get('/tasks').set('Cookie',cookieBot)).body.data[0];
            const path='blocks/1ca11111-cdef-45ab-a123-123456789abc';
            const data={tarefa_id:t.id,inicio:'2030-01-01T12:00:00Z',fim:'2030-01-01T13:00:00Z',fuso:'UTC'};
            await call('put',path,data).expect(200);
            await call('put',path,data).expect(200);
            expect(events.size).toBe(1);
            const remote=[...events.values()][0];
            remote.start.dateTime='2030-01-01T12:30:00Z';remote.etag='v3';
            paging=true;
            await call('post','sync').expect(200);
            expect((await call('get','blocks')).body[0].inicio).toContain('12:30');
            tokenExpired=true;
            await call('post','sync').expect(200);
            remote.etag='v4';
            await call('put',path,data).expect(200);
            expect((await call('get','blocks')).body[0].estado).toBe('conflito');
            await call('post',path+'/resolve',{choice:'google'}).expect(200);
            await request(app).delete('/agenda/'+path).set('Cookie',cookieHacker).expect(404);
            await call('delete',path).expect(200);
            expect(events.size).toBe(0);
            await call('put',path,data).expect(200);
            [...events.values()][0].status='cancelled';
            [...events.values()][0].etag='cancel';
            await call('post','sync').expect(200);
            expect((await call('get','blocks')).body).toHaveLength(0);
            await call('delete','connection').expect(200);
        } finally {
            global.fetch=savedFetch;
            for(const [k,v] of Object.entries(original)) {if(v===undefined) delete process.env[k];else process.env[k]=v;}
        }
    });
    it('ordena antes de paginar e limpa prioridade e prazo juntos', async () => {
        await request(app).post('/tasks').set('Cookie',cookieHacker).send({titulo:'Primeira urgente',prioridade:'alta',prazo:'2031-02-03'}).expect(201);
        for(let i=0;i<12;i++) await request(app).post('/tasks').set('Cookie',cookieHacker).send({titulo:'Tarefa rápida '+i}).expect(201);
        const sorted=await request(app).get('/tasks?sort=prioridade').set('Cookie',cookieHacker).expect(200);
        expect(sorted.body.data[0].titulo).toBe('Primeira urgente');
        const cleared=await request(app).patch('/tasks/'+sorted.body.data[0].id).set('Cookie',cookieHacker).send({prioridade:null,prazo:null}).expect(200);
        expect(cleared.body.prioridade).toBeNull();
        expect(cleared.body.prazo).toBeNull();
    });
    it('semana preserva datas e separa capacidade de usuários', async () => {
        const pref='/planning/preferences';
        await request(app).patch(pref).set('Cookie',cookieBot).send({capacidade:[120,null,120,null,0,0,0]}).expect(200);
        await request(app).patch(pref).set('Cookie',cookieBot).send({fuso:'America/Sao_Paulo'}).expect(200);
        expect((await request(app).get(pref).set('Cookie',cookieHacker)).body.capacidade).toBeNull();
        await request(app).post('/tasks').set('Cookie',cookieBot).send({titulo:'Planejar',minutos:210,planejado:'2030-05-08',prazo:'2030-05-10'}).expect(201);
        const {body}=await request(app).get('/planning/week?start=2030-05-06').set('Cookie',cookieBot).expect(200);
        const work=body.tarefas.find(t=>t.titulo==='Planejar');
        expect(work.planejado).toBe('2030-05-08');
        expect(work.prazo).toBe('2030-05-10');
        expect(work.minutos).toBe(210);
        expect((await request(app).get(pref).set('Cookie',cookieBot)).body.capacidade[2]).toBe(120);
    });
});