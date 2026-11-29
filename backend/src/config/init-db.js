import 'dotenv/config';
import fs from 'node:fs';
import mysql from 'mysql2/promise';

const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME } = process.env;
if (!DB_NAME) throw new Error('Set DB_NAME in .env first');

const ssl = process.env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined;
const base = { host: DB_HOST, port: Number(DB_PORT || 3306), user: DB_USER, password: DB_PASSWORD, ssl };

// Managed hosts usually pre-create the database and forbid CREATE DATABASE, so this step is best-effort.
try {
  const root = await mysql.createConnection(base);
  await root.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await root.end();
} catch (err) {
  console.warn(`Could not create database (${err.code}); continuing with the existing "${DB_NAME}".`);
}

const conn = await mysql.createConnection({ ...base, database: DB_NAME, multipleStatements: true });
await conn.query(fs.readFileSync(new URL('../../database/schema.sql', import.meta.url), 'utf8'));
await conn.end();
console.log('HomeBite database schema is ready.');
