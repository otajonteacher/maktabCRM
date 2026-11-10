import {staffCredentialAllowed} from './staff-security';
import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import { Database } from './database';
import { config, cookieName } from './config';
import { digest, equal } from './crypto';
import { audit } from './audit';
import {UserError} from './user-rules';
import {enforceSecurity,sessionIdleMs,claimSecurityExport,securityFinancialRequest} from './security-enforcement';
export const Public = () => SetMetadata('access', 'public');
export const Director = () => SetMetadata('access', 'director');
export const PasswordSetup = () => SetMetadata('passwordSetup',true);
export const Authenticated = () => SetMetadata('access', 'session');
export type Actor = {id: string; name: string; login: string; role: string; schoolId: string; securityVersion: number};
export type AuthRequest = Request & {actor: Actor; sessionId: string};
@Injectable()
export class SecurityGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly db: Database) {}
  async canActivate(context: ExecutionContext) {
    const req = context.switchToHttp().getRequest<AuthRequest>();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      const cookie = req.cookies?.[cookieName('csrf')];
      const header = req.get('x-csrf-token');
      if (req.get('origin') !== config.origin || typeof cookie !== 'string' || !header || !equal(cookie, header)) throw new ForbiddenException();
      const [nonce, signature] = cookie.split('.');
      if (!nonce || !signature || !equal(digest('csrf:' + nonce), signature)) throw new ForbiddenException();
    }
    const access = this.reflector.getAllAndOverride<string>('access', [context.getHandler(), context.getClass()]);
    if (access === 'public') return true;
    const raw = req.cookies?.[cookieName('session')];
    if (typeof raw !== 'string' || !/^[a-f0-9]{64}$/.test(raw)) throw new UnauthorizedException();
    const session = await this.db.session.findUnique({where: {tokenHash: digest(raw)}, include: {user: {select: {id: true, name: true, login: true, role: true, schoolId: true, active: true, securityVersion: true, mustChangePassword:true}}}});
    const now = new Date();
    if (!session || !session.user.active || session.securityVersion !== session.user.securityVersion || session.expiresAt <= now) throw new UnauthorizedException();
    const idleMs=await sessionIdleMs(this.db,session.user,securityFinancialRequest(req,session.user.role));
    if(now.getTime()-session.lastSeenAt.getTime()>=idleMs)throw new UnauthorizedException();
    if(!await staffCredentialAllowed(this.db,session.user))throw new UnauthorizedException();
    if (!['director', 'session'].includes(access || '') || (access === 'director' && session.user.role !== 'DIRECTOR')) {
      await this.db.$transaction(tx => audit(tx, {actorId: session.user.id, actorName: session.user.name, actorRole: session.user.role, action: 'ACCESS_DENIED', entityId: 'authorization'}));
      throw new ForbiddenException();
    }
    claimSecurityExport(session.user.id,req);
    // Role authorization still runs first. A withdrawn pupil cannot use any
    // authenticated endpoint even if a stale or newly issued cookie exists.
    if(session.user.role==='PARENT'){const [parent]=await this.db.$queryRaw<{id:string}[]>`SELECT g.id FROM "Guardian" g WHERE g."schoolId"=${session.user.schoolId} AND g."userId"=${session.user.id}::uuid AND g.active AND NOT g."cabinetBlocked" AND g."deletedAt" IS NULL AND g."mergedIntoId" IS NULL AND parent_has_current_child(g.id,g."schoolId",${now}::timestamp)`;if(!parent)throw new UnauthorizedException();}
    if(session.user.role==='STUDENT'&&await this.db.student.count({where:{schoolId:session.user.schoolId,userId:session.user.id,status:{in:['WITHDRAWN','GRADUATED']}}}))throw new UnauthorizedException();
    if(session.user.role!=='PARENT'&&session.user.mustChangePassword&&!this.reflector.getAllAndOverride<boolean>('passwordSetup',[context.getHandler(),context.getClass()]))throw new UserError('PASSWORD_CHANGE_REQUIRED',403);
    // Update only if the same session remains valid; revocation/deletion cannot be bypassed.
    if (req.get('x-background-refresh') !== '1') {
      const touched = await this.db.session.updateMany({where: {id: session.id, expiresAt: {gt: now}, lastSeenAt: {gt: new Date(now.getTime() - idleMs)}}, data: {lastSeenAt: now}});
      if (touched.count !== 1) throw new UnauthorizedException();
    }
    req.actor = {id: session.user.id, name: session.user.name, login: session.user.login, role: session.user.role, schoolId: session.user.schoolId, securityVersion: session.user.securityVersion};
    req.sessionId = session.id;
    await enforceSecurity(this.db,req);
    return true;
  }
}
