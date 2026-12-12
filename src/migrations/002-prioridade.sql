ALTER TABLE tarefas ALTER COLUMN descricao SET DEFAULT '',
    ADD COLUMN prioridade text CHECK (prioridade IN ('alta','media','baixa')),
    ADD COLUMN prazo date;
CREATE INDEX tarefas_usuario_ordem ON tarefas(usuario_id, id DESC);
