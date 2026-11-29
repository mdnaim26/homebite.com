import 'dotenv/config';

// Enable TLS when the managed MySQL provider requires it.
// Keep certificate verification enabled; do not disable it in production.
export const mysqlTls = process.env.DB_SSL === 'true'
  ? { rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false' }
  : undefined;

export function mysqlConnectionOptions() {
  return {
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    ...(mysqlTls ? { ssl: mysqlTls } : {})
  };
}
