import { HttpException, Injectable } from "@nestjs/common";
import { AuthRequest } from "./security";
import { Database } from "./database";
import { digest } from "./crypto";
// Shared across all import types: two parsers at most, and one per actor.
@Injectable()
export class ImportUploadSlots {
  private readonly active = new Set<string>();
  constructor(private readonly db: Database) {}
  async reserve(req: AuthRequest, kind: "finance" | "teacher" | "student" | "group" | "schedule" | "catalog") {
    if (this.active.has(req.actor.id) || this.active.size >= 2)
      throw new HttpException("Busy", 429);
    this.active.add(req.actor.id);
    try {
      const key = digest("limit:" + kind + "-import:" + req.actor.id);
      const [row] = await this.db.$queryRaw<
        { hits: number }[]
      >`INSERT INTO "RateLimit" ("key","hits","expiresAt") VALUES (${key},1,NOW()+INTERVAL '15 minutes') ON CONFLICT ("key") DO UPDATE SET "hits"=CASE WHEN "RateLimit"."expiresAt"<=NOW() THEN 1 ELSE "RateLimit"."hits"+1 END,"expiresAt"=CASE WHEN "RateLimit"."expiresAt"<=NOW() THEN NOW()+INTERVAL '15 minutes' ELSE "RateLimit"."expiresAt" END RETURNING "hits"`;
      if (row.hits > 5) throw new HttpException("Limited", 429);
    } catch (error) {
      this.active.delete(req.actor.id);
      throw error;
    }
  }
  release(req: AuthRequest) {
    this.active.delete(req.actor.id);
  }
}
