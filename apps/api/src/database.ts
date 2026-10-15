import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { config } from './config';
@Injectable()
export class Database extends PrismaClient implements OnModuleDestroy, OnModuleInit {
  // Public errors are already projected by SafeErrors. Do not capture/source-map
  // a JavaScript callsite on every query; retain Prisma error codes and metadata.
  constructor() { super({adapter: new PrismaPg({connectionString: config.database, max: 10}), errorFormat: 'minimal', log: []}); }
  async onModuleInit() {
    await this.$connect();
    const [role] = await this.$queryRaw<{safe: boolean}[]>`SELECT NOT ("rolsuper" OR "rolcreaterole" OR "rolcreatedb" OR "rolbypassrls" OR pg_has_role(current_user, 'maktabcrm_migrator', 'MEMBER') OR has_table_privilege(current_user, 'public."AuditEvent"', 'UPDATE') OR has_table_privilege(current_user, 'public."AuditEvent"', 'DELETE')) AS "safe" FROM pg_roles WHERE rolname = current_user`;
    if (!role?.safe) throw new Error('Runtime database privileges are unsafe.');
  }
  async onModuleDestroy() { await this.$disconnect(); }
}
