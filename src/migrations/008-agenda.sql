CREATE TABLE agenda_oauth (usuario_id integer PRIMARY KEY REFERENCES usuarios ON DELETE CASCADE, nonce text NOT NULL, expira timestamptz NOT NULL);
CREATE TABLE agenda_contas (usuario_id integer PRIMARY KEY REFERENCES usuarios ON DELETE CASCADE, segredo text NOT NULL, calendario text);
CREATE TABLE agenda_blocos (
    id uuid PRIMARY KEY, usuario_id integer NOT NULL REFERENCES agenda_contas ON DELETE CASCADE,
    tarefa_id integer REFERENCES tarefas ON DELETE SET NULL, calendario text NOT NULL,
    inicio timestamptz NOT NULL, fim timestamptz NOT NULL CHECK(fim > inicio), fuso text NOT NULL,
    etag text, estado text NOT NULL DEFAULT 'criar', remoto jsonb
);
CREATE INDEX agenda_dono ON agenda_blocos(usuario_id,calendario);
