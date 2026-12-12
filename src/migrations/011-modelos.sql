CREATE TABLE modelos(id serial PRIMARY KEY, usuario_id integer NOT NULL REFERENCES usuarios ON DELETE CASCADE,
 nome text NOT NULL, dados jsonb NOT NULL, UNIQUE(usuario_id,nome));
