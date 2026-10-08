require('dotenv').config({quiet: true});
const {PrismaClient} = require('@prisma/client');
const {PrismaPg} = require('@prisma/adapter-pg');
const argon2 = require('argon2');
const {audit} = require('../apps/api/dist/audit.js');
(async () => {
  const db = new PrismaClient({adapter: new PrismaPg({connectionString: process.env.MIGRATION_DATABASE_URL})});
  const p = require('./prompts.cjs')();
  try {
    if (await db.user.count({where: {role: 'DIRECTOR', active: true}})) {console.log('Direktor mavjud. Yangi direktor yaratilmaydi.'); return;}
    const login = (await p.ask('Direktor logini: ')).trim().toLowerCase();
    const name = (await p.ask('Ko‘rinadigan ism [Direktor]: ')).trim() || 'Direktor';
    const password = await p.ask('Direktor paroli (kamida 12 belgi): ', true);
    const confirmation = await p.ask('Parolni takrorlang: ', true);
    const common = ['123456789012', 'password1234', 'qwertyuiop12', 'maktabcrm1234'];
    if (!/^[a-z0-9_.-]{3,64}$/.test(login) || name.length > 200 || password.length < 12 || password.length > 128 || password !== confirmation || common.includes(password.toLowerCase())) throw new Error();
    const passwordHash = await argon2.hash(password, {type: argon2.argon2id, memoryCost: 65536, timeCost: 3});
    await db.$transaction(async tx => {
      await tx.school.upsert({where: {id: 'school'}, create: {id: 'school'}, update: {}});
      const user = await tx.user.create({data: {login, name, role: 'DIRECTOR', passwordHash}});
      await audit(tx, {actorId: user.id, actorName: user.name, actorRole: 'DIRECTOR', action: 'DIRECTOR_CREATED', entityId: user.id});
    });
    console.log('Direktor yaratildi. Birinchi kirishda autentifikator ulanadi.');
  } finally {p.close(); await db.$disconnect();}
})().catch(() => {console.error('Direktor yaratilmadi. Baza migratsiyasi, login va parol talablarini tekshiring.'); process.exitCode = 1;});
