import 'dotenv/config';
import fs from 'node:fs';
import mysql from 'mysql2/promise';
import { mysqlConnectionOptions } from './mysql-options.js';

const { DB_NAME } = process.env;
if (!DB_NAME) throw new Error('Set DB_NAME in environment first');

const base = mysqlConnectionOptions();

// Managed hosts usually pre-create the database and forbid CREATE DATABASE.
try {
  const root = await mysql.createConnection(base);
  await root.query(`CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await root.end();
} catch (err) {
  console.warn(`Could not create database (${err.code}); continuing with the existing "${DB_NAME}".`);
}

const conn = await mysql.createConnection({ ...base, database: DB_NAME, multipleStatements: true });
try {
  await conn.query(fs.readFileSync(new URL('../../database/schema.sql', import.meta.url), 'utf8'));
} finally {
  await conn.end();
}
console.log('HomeBite database schema is ready.');
