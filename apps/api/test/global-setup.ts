import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { testDatabaseUrl } from './test-database.js';

export default async function setup(): Promise<void> {
  const databaseUrl = testDatabaseUrl();
  const admin = new URL(databaseUrl);
  admin.pathname = '/postgres';
  const client = new pg.Client({ connectionString: admin.toString() });

  try {
    await client.connect();
    const existing = await client.query(
      'SELECT 1 FROM pg_database WHERE datname = $1',
      ['witquarry_test'],
    );
    if (existing.rowCount === 0) {
      await client.query('CREATE DATABASE witquarry_test');
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    if (!/already exists/i.test(message)) {
      throw new Error('Could not prepare the isolated witquarry_test database');
    }
  } finally {
    await client.end().catch(() => undefined);
  }

  const repoRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../..',
  );

  try {
    execFileSync(
      'pnpm',
      [
        '--filter',
        '@witquarry/database',
        'exec',
        'prisma',
        'migrate',
        'deploy',
        '--config',
        'prisma.config.ts',
      ],
      {
        cwd: repoRoot,
        env: { ...process.env, DATABASE_URL: databaseUrl },
        encoding: 'utf8',
        shell: true,
        stdio: 'pipe',
      },
    );
  } catch (error) {
    const output = error instanceof Error ? error.message : '';
    throw new Error(
      `Could not migrate witquarry_test. ${output.replace(/postgres(?:ql)?:\/\/\S+/gi, 'postgresql://[redacted]')}`,
    );
  }
}
