import { readdir, readFile } from 'node:fs/promises';
import dotenv from 'dotenv';
dotenv.config();

import pkg from 'pg';
const { Pool } = pkg;
// Datas de calendário devem atravessar a API sem conversão de fuso.
pkg.types.setTypeParser(1082, value => value);

const url = process.env.NODE_ENV === 'test' 
    ? process.env.TEST_DATABASE_URL 
    : process.env.DATABASE_URL;

export const db = new Pool({
    connectionString: url
});

export async function transaction(work) {
    const client = await db.connect();
    try {
        await client.query('BEGIN');
        const result = await work(client);
        await client.query('COMMIT');
        return result;
    } catch (error) {
        await client.query('ROLLBACK');
        throw error;
    } finally {
        client.release();
    }
}

export async function createTable() {
    const directory = new URL('./migrations/', import.meta.url);
    const files = (await readdir(directory)).filter(name => /^\d+-.*\.sql$/.test(name)).sort();
    await transaction(async client => {
        await client.query('SELECT pg_advisory_xact_lock(758006)');
        await client.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())');
        const applied = await client.query('SELECT name FROM schema_migrations');
        const names = new Set(applied.rows.map(row => row.name));
        for (const name of files) {
            if (names.has(name)) continue;
            await client.query(await readFile(new URL(name, directory), 'utf8'));
            await client.query('INSERT INTO schema_migrations(name) VALUES ($1)', [name]);
        }
    });
}
