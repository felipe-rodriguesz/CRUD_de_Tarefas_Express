ALTER TABLE tarefas ADD COLUMN aguardando text, ADD COLUMN acompanhar date, ADD CHECK(acompanhar IS NULL OR aguardando IS NOT NULL);
