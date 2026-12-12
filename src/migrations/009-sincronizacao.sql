CREATE TABLE agenda_sync (
 usuario_id integer REFERENCES agenda_contas ON DELETE CASCADE, calendario text,
 token text, ultima timestamptz, PRIMARY KEY(usuario_id,calendario)
);
