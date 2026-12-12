ALTER TABLE tarefas ADD COLUMN recorrencia jsonb,
    ADD COLUMN anterior_id integer UNIQUE REFERENCES tarefas ON DELETE SET NULL;
