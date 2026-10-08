require('dotenv').config({quiet: true});
const {PrismaClient} = require('@prisma/client');
const {PrismaPg} = require('@prisma/adapter-pg');
const {auditHash} = require('../apps/api/dist/crypto.js');
(async () => {
  const db = new PrismaClient({adapter: new PrismaPg({connectionString: process.env.DATABASE_URL})});
  try {
    const rows = await db.auditEvent.findMany({orderBy: {sequence: 'asc'}}); let previousHash = 'GENESIS';
    for (const {sequence, hash, createdAt, ...row} of rows) {
      if (row.previousHash !== previousHash || auditHash({...row, createdAt: createdAt.toISOString()}) !== hash) throw new Error();
      previousHash = hash;
    }
    console.log(`Audit zanjiri tekshirildi: ${rows.length} yozuv.`);
  } finally {await db.$disconnect();}
})().catch(() => {console.error('Audit zanjiri tekshiruvi muvaffaqiyatsiz.'); process.exitCode = 1;});
