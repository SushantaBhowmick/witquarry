import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TEST_DATABASE = 'witquarry_test';

export function testDatabaseUrl(): string {
  const source = readDatabaseUrl();
  let url: URL;
  try {
    url = new URL(source);
  } catch {
    throw new Error('DATABASE_URL could not be parsed for the test database');
  }

  const name = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (name === TEST_DATABASE) {
    throw new Error(
      'Refusing to use a development URL that already points at the test database',
    );
  }

  url.pathname = `/${TEST_DATABASE}`;
  if (decodeURIComponent(url.pathname.replace(/^\//, '')) !== TEST_DATABASE) {
    throw new Error('The isolated test database must be named witquarry_test');
  }

  return url.toString();
}

function readDatabaseUrl(): string {
  const envPath = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    '../../../.env',
  );
  const text = readFileSync(envPath, 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) {
      continue;
    }

    const separator = trimmed.indexOf('=');
    if (separator === -1 || trimmed.slice(0, separator).trim() !== 'DATABASE_URL') {
      continue;
    }

    let value = trimmed.slice(separator + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (!value.startsWith('postgres')) {
      throw new Error('DATABASE_URL must be a PostgreSQL URL');
    }

    return value;
  }

  throw new Error('DATABASE_URL is not set in the root environment file');
}
