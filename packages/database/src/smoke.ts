import { createPrismaClient } from './index.js';

async function main() {
  const databaseUrl = process.env.DATABASE_URL;

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is missing');
  }

  const prisma = createPrismaClient(databaseUrl);

  try {
    await prisma.$connect();

    const userCount = await prisma.user.count();

    console.log('Database connected successfully');
    console.log('Total users:', userCount);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(
    'Database smoke test failed:',
    error instanceof Error ? error.name : 'Unknown error',
  );

  process.exitCode = 1;
});