/**
 * User.clerkId and User.email are optional but unique. Prisma can only create a
 * plain unique index for that, and MongoDB counts every document without the
 * field as the same value, so only ONE account could exist without an email and
 * every further Steam sign-up failed. This swaps both for partial unique
 * indexes (unique only when a string is set). Safe to run repeatedly; touches
 * indexes only, never documents. Runs after `npm run db:push`.
 */
import 'dotenv/config';
import { PrismaClient } from '../src/generated/prisma/index.js';

const db = new PrismaClient();

async function main() {
  const listed = await db.$runCommandRaw({ listIndexes: 'User' });
  const indexes = listed.cursor.firstBatch;
  for (const field of ['clerkId', 'email']) {
    const name = `User_${field}_key`;
    const current = indexes.find((i) => i.name === name);
    if (current?.partialFilterExpression) {
      console.log(`${name}: already correct`);
      continue;
    }
    if (current) await db.$runCommandRaw({ dropIndexes: 'User', index: name });
    await db.$runCommandRaw({
      createIndexes: 'User',
      indexes: [
        {
          key: { [field]: 1 },
          name,
          unique: true,
          // Not $type: Prisma misreads that key when the index list is read back.
          partialFilterExpression: { [field]: { $gt: '' } },
        },
      ],
    });
    console.log(`${name}: fixed`);
  }
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
