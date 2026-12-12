import { app } from "./app.js";
import { createTable } from "./database.js";

const port = Number(process.env.PORT) || 3000;

// Sem as tabelas nenhuma rota funciona: se o banco não responder, é melhor parar com um erro claro
try {
    await createTable();
} catch (erro) {
    console.error("Não foi possível preparar o banco. Confira a DATABASE_URL.", erro.message || erro.code);
    process.exit(1);
}

app.listen(port, () => {
    console.log(`Servidor rodando! Acesse: http://localhost:${port} no seu navegador.`);
});
