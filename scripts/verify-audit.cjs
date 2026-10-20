class AuditVerificationError extends Error {
  constructor(code) { super(code); this.code = code; }
}

async function verifyAudit(db, auditHash) {
  const access = await db.$queryRaw`SELECT has_schema_privilege(current_user, 'public', 'USAGE') AS allowed`;
  if (access[0]?.allowed !== true) throw new AuditVerificationError('AUDIT_SCHEMA_USAGE');
  const rows = await db.auditEvent.findMany({orderBy: {sequence: 'asc'}});
  let previousHash = 'GENESIS';
  for (const {sequence, hash, createdAt, ...row} of rows) {
    if (row.previousHash !== previousHash) throw new AuditVerificationError('AUDIT_CHAIN_MISMATCH');
    if (auditHash({...row, createdAt: createdAt.toISOString()}) !== hash) throw new AuditVerificationError('AUDIT_HASH_MISMATCH');
    previousHash = hash;
  }
  return rows.length;
}

function failureMessage(error) {
  if (error instanceof AuditVerificationError) {
    if (error.code === 'AUDIT_SCHEMA_USAGE') return 'Audit o‘qilmadi: ilova akkauntida public sxemaga USAGE ruxsati yo‘q. npm run db:migrate bajaring. Texnik kod: AUDIT_SCHEMA_USAGE.';
    if (error.code === 'AUDIT_CHAIN_MISMATCH') return 'Audit zanjiri mos kelmadi. Yozuvlar ketma-ketligini tekshiring. Texnik kod: AUDIT_CHAIN_MISMATCH.';
    if (error.code === 'AUDIT_HASH_MISMATCH') return 'Audit imzosi mos kelmadi. Audit kaliti va yozuvlar yaxlitligini tekshiring. Texnik kod: AUDIT_HASH_MISMATCH.';
  }
  // Never echo driver messages, connection URLs, audit contents or key values.
  return 'Audit tekshiruvi bajarilmadi. Baza ulanishi, migratsiyalar va konfiguratsiyani tekshiring. Texnik kod: AUDIT_VERIFY_FAILED.';
}

async function main() {
  require('dotenv').config({quiet: true});
  const {PrismaClient} = require('@prisma/client');
  const {PrismaPg} = require('@prisma/adapter-pg');
  const {auditHash} = require('../apps/api/dist/crypto.js');
  const db = new PrismaClient({adapter: new PrismaPg({connectionString: process.env.DATABASE_URL}), errorFormat: 'minimal'});
  try { console.log(`Audit zanjiri tekshirildi: ${await verifyAudit(db, auditHash)} yozuv.`); }
  finally { await db.$disconnect(); }
}

module.exports = {AuditVerificationError, verifyAudit, failureMessage};
if (require.main === module) main().catch(error => {console.error(failureMessage(error)); process.exitCode = 1;});
