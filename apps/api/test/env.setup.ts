import { databaseUrl, newDatabaseName } from './test-database';

export const databaseName = newDatabaseName();
process.env.DATABASE_URL = databaseUrl(databaseName);
process.env.NODE_ENV = 'test';
process.env.DB_SYNCHRONIZE = 'false';
process.env.JWT_SECRET = 'e2e-test-secret';
process.env.SETUP_TOKEN = '';
process.env.BCRYPT_SALT_ROUNDS = '4';
