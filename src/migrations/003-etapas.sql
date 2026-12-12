ALTER TABLE tarefas ADD COLUMN pai_id integer REFERENCES tarefas(id) ON DELETE CASCADE,
    ADD COLUMN posicao integer NOT NULL DEFAULT 0;
CREATE INDEX etapas_ordem ON tarefas(pai_id, posicao, id);
