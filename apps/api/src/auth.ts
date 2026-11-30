import {confirmInitialFinanceRead} from './security-login-proof';
import {loginSecurityPolicy} from './security-policy';
import {securityContext} from './security-context';
import {staffCredentialAllowed,expiredCredential} from './staff-security';
import { Body, Controller, Get, Injectable, Post, Req, Res, UnauthorizedException, HttpException } from '@nestjs/common';
import { IsBoolean,IsOptional,IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { Request, Response } from 'express';
import { Role } from '@prisma/client';
import * as argon2 from 'argon2';
import * as OTPAuth from 'otpauth';
import * as QRCode from 'qrcode';
import { randomBytes } from 'node:crypto';
import { Database } from './database';
import { config, cookieName } from './config';
import { decrypt, digest, encrypt, equal, token } from './crypto';
import { audit } from './audit';
import { AuthRequest, Authenticated, Public, PasswordSetup } from './security';
import { loginAddress } from './login-address';
export class LoginBody {
 @IsOptional() @IsBoolean() remember=false;
  @IsString() @MinLength(3) @MaxLength(64) @Matches(/^[a-zA-Z0-9_.+ ()-]+$/) login!: string;
  @IsString() @MinLength(1) @MaxLength(128) password!: string;
}
export class MfaBody { @IsString() @Matches(/^(\d{6}|[a-fA-F0-9]{32})$/) code!: string; }
function cookie(res: Response, kind: string, value: string, maxAge: number, httpOnly = true) {
  res.cookie(cookieName(kind), value, {httpOnly, secure: config.production, sameSite: 'strict', path: '/', maxAge});
}
export function totp(secret: string) { return new OTPAuth.TOTP({issuer: 'MaktabCRM', label: 'Direktor', algorithm: 'SHA1', digits: 6, period: 30, secret: OTPAuth.Secret.fromBase32(secret)}); }
const sessionDevice=(req:Request)=>{const ua=req.get('user-agent')||'',browser=/Edg\//.test(ua)?'Edge':/Chrome\//.test(ua)?'Chrome':/Firefox\//.test(ua)?'Firefox':/Safari\//.test(ua)?'Safari':'Noma’lum brauzer',os=/iPhone|iPad/.test(ua)?'iOS':/Android/.test(ua)?'Android':/Windows/.test(ua)?'Windows':/Macintosh/.test(ua)?'macOS':/Linux/.test(ua)?'Linux':'Noma’lum qurilma';return browser+' · '+os};
@Injectable()
export class AuthService {
  constructor(private readonly db: Database) {}
  private dummy = argon2.hash(randomBytes(32), {type: argon2.argon2id, memoryCost: 65536, timeCost: 3});
  async limit(key: string, max: number) {
    const hashed = digest('limit:' + key);
    const rows = await this.db.$queryRaw<{hits: number}[]>`INSERT INTO "RateLimit" ("key", "hits", "expiresAt") VALUES (${hashed}, 1, NOW() + INTERVAL '15 minutes') ON CONFLICT ("key") DO UPDATE SET "hits" = CASE WHEN "RateLimit"."expiresAt" <= NOW() THEN 1 ELSE "RateLimit"."hits" + 1 END, "expiresAt" = CASE WHEN "RateLimit"."expiresAt" <= NOW() THEN NOW() + INTERVAL '15 minutes' ELSE "RateLimit"."expiresAt" END RETURNING "hits"`;
    if (rows[0].hits > max) throw new HttpException('Biroz kutib qayta urinib ko‘ring.', 429);
  }
  async denied(userId: string | null, name = 'Noma’lum foydalanuvchi', role = 'ANONYMOUS') {
    await this.db.$transaction(async tx=>{if(userId)await tx.$executeRaw`SELECT staff_login_result(${userId}::uuid,false)`;await audit(tx, {actorId: userId, actorName: name, actorRole: role, action: 'LOGIN_DENIED', entityId: userId || 'authentication'});});
  }
  async login(body: LoginBody, req: Request, res: Response) {
    const supplied=body.login.trim(),login=/^\+?998[\d ()-]+$/.test(supplied)?supplied.replace(/\D/g,''):supplied.toLowerCase();
    await this.limit('ip:' + loginAddress(req, config.loginProxyMode), 30);
    await this.limit('account:' + login, 5);
    let user=await this.db.user.findUnique({where:{login}});
    if(/^998\d{9}$/.test(login)&&user?.role!==Role.STUDENT){const ids=await this.db.$queryRaw<{id:string}[]>`SELECT DISTINCT u.id FROM "User" u LEFT JOIN "StaffProfile" p ON p."userId"=u.id LEFT JOIN "Guardian" g ON g."userId"=u.id WHERE u.login=${login} OR regexp_replace(COALESCE(p.phone,g.phone,''),'[^0-9]','','g')=${login} LIMIT 2`;user=ids.length===1?await this.db.user.findUnique({where:{id:ids[0].id}}):null;}
    const loginPolicy=user?await loginSecurityPolicy(this.db,user.id):null;
    const valid = await argon2.verify(user?.passwordHash || await this.dummy, body.password);
    const linked = valid && user && (user.role === Role.TEACHER
      ? await this.db.staffProfile.count({where:{schoolId:user.schoolId,userId:user.id,active:true,kind:'TEACHER'}})
      : user.role === Role.PARENT ? (await this.db.$queryRaw<{allowed:boolean}[]>`SELECT EXISTS(SELECT 1 FROM "Guardian" g WHERE g."userId"=${user.id}::uuid AND g.active AND NOT g."cabinetBlocked" AND g."deletedAt" IS NULL AND parent_has_current_child(g.id,g."schoolId",${new Date()}::timestamp)) AS allowed`)[0].allowed
      : user.role === Role.STUDENT ? await this.db.student.count({where:{schoolId:user.schoolId,userId:user.id,status:{notIn:['WITHDRAWN','GRADUATED']}}})
      : user.role === Role.ASSISTANT ? (['ADMIN','AUDITOR','RECEPTION'].includes(loginPolicy?.role??'') || await this.db.journalPermission.count({where:{schoolId:user.schoolId,userId:user.id,canRead:true}}) || await this.db.financePermission.count({where:{schoolId:user.schoolId,userId:user.id,canRead:true}}) || await this.db.staffAccessPermission.count({where:{schoolId:user.schoolId,userId:user.id,canRead:true}}) || (await this.db.$queryRaw<{allowed:boolean}[]>`SELECT EXISTS(SELECT 1 FROM "StaffProfile" p JOIN "StaffProfileDetails" d ON d."staffId"=p.id AND d."schoolId"=p."schoolId" WHERE p."schoolId"=${user.schoolId} AND p."userId"=${user.id}::uuid AND p.active AND p."employmentStatus"<>'LEFT' AND d."cabinetRole" IN('LIMITED','CASHIER')) AS allowed`)[0].allowed)
      : (new Set<Role>([Role.DIRECTOR, Role.ACCOUNTANT])).has(user.role));
    if (!valid || !user?.active || !linked || loginPolicy?.emergency&&user.role!==Role.DIRECTOR) {
      await this.denied(user?.id || null, user?.name, user?.role); throw new UnauthorizedException();
    }
    if(!await staffCredentialAllowed(this.db,user))throw expiredCredential();
    const mfaRequired=!!loginPolicy?.mfa||['DIRECTOR','DEPUTY','ACCOUNTANT','CASHIER','ADMIN','AUDITOR'].includes(loginPolicy?.role??'')||!!loginPolicy?.teacherMfa&&user.role===Role.TEACHER;
    if(!mfaRequired&&!user.totpEncrypted){
      const raw=token();
      let next:'password-change'|'dashboard';
      try{next=await this.db.$transaction(async tx=>{
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${user.id}::uuid FOR UPDATE`;
        const current=await tx.user.findUnique({where:{id:user.id}});
        if(!current?.active||current.role!==user.role||current.securityVersion!==user.securityVersion||current.passwordHash!==user.passwordHash)throw new UnauthorizedException();
        if(!await staffCredentialAllowed(tx,current))throw expiredCredential();
        if(current.role===Role.STUDENT&&!await tx.student.count({where:{schoolId:current.schoolId,userId:current.id,status:{notIn:['WITHDRAWN','GRADUATED']}}}))throw new UnauthorizedException();
        if(current.role===Role.PARENT&&!(await tx.$queryRaw<{allowed:boolean}[]>`SELECT EXISTS(SELECT 1 FROM "Guardian" g WHERE g."schoolId"=${current.schoolId} AND g."userId"=${current.id}::uuid AND g.active AND NOT g."cabinetBlocked" AND g."deletedAt" IS NULL AND parent_has_current_child(g.id,g."schoolId",${new Date()}::timestamp)) AS allowed`)[0]?.allowed)throw new UnauthorizedException();
        if(current.role===Role.STUDENT&&current.mustChangePassword&&!(await tx.$queryRaw<{ok:boolean}[]>`SELECT public.student_claim_credential(${current.id}::uuid,${current.securityVersion},${current.passwordHash}) AS ok`)[0]?.ok)throw new UnauthorizedException();
        await tx.$executeRaw`SELECT staff_login_result(${user.id}::uuid,true)`;
        const issued=await tx.session.create({data:{userId:user.id,tokenHash:digest(raw),securityVersion:current.securityVersion,expiresAt:new Date(Date.now()+(loginPolicy?.hours??20)*60*60_000),device:sessionDevice(req),ipHash:securityContext.getStore()?.ipHash,ipMasked:securityContext.getStore()?.ipMasked}});
        await confirmInitialFinanceRead(tx,current,issued.id);
        if(body.remember){await tx.$queryRaw`SELECT set_config('app.security_actor',${user.id},true),set_config('app.security_school',${user.schoolId},true),set_config('app.security_session',${issued.id},true)`;const oldToken=req.cookies?.[cookieName('device')],old=typeof oldToken==='string'&&/^[a-f0-9]{64}$/.test(oldToken)?await tx.securityDevice.findFirst({where:{schoolId:user.schoolId,userId:user.id,tokenHash:digest('security-device:'+oldToken),revokedAt:null,expiresAt:{gt:new Date()}}}):null;const deviceRaw=old?oldToken:token(),device=old?await tx.securityDevice.update({where:{id:old.id},data:{lastUsedAt:new Date(),expiresAt:new Date(Date.now()+30*86400000),label:sessionDevice(req)}}):await tx.securityDevice.create({data:{schoolId:user.schoolId,userId:user.id,tokenHash:digest('security-device:'+deviceRaw),lastUsedAt:new Date(),label:sessionDevice(req),expiresAt:new Date(Date.now()+30*86400000)}});await audit(tx,{actorId:user.id,actorName:current.name,actorRole:current.role,action:'SECURITY_DEVICE_REMEMBERED',entityId:device.id,after:{expiresAt:device.expiresAt.toISOString()}});cookie(res,'device',deviceRaw,30*86400000);}
        await tx.challenge.deleteMany({where:{userId:user.id}});
        await tx.rateLimit.deleteMany({where:{key:digest('limit:account:'+user.login)}});
        await audit(tx,{actorId:user.id,actorName:current.name,actorRole:current.role,action:'LOGIN',entityId:user.id,after:{method:'PASSWORD',device:sessionDevice(req)}});
        return current.mustChangePassword?'password-change' as const:'dashboard' as const;
      });}catch(error){if(error instanceof UnauthorizedException)await this.denied(user.id,user.name,user.role);throw error}
      cookie(res,'session',raw,(loginPolicy?.hours??20)*60*60_000);cookie(res,'challenge','',0);
      return {next};
    }
    const raw = token();
    const secret = user.totpEncrypted ? null : encrypt(new OTPAuth.Secret({size: 20}).base32);
    const challengeData = {tokenHash: digest(raw), userId: user.id, securityVersion: user.securityVersion, pendingEncrypted: secret, expiresAt: new Date(Date.now() + 5 * 60_000)};
    if(user.role===Role.STUDENT){
      // Serialize issuance with withdrawal's revocation, then recheck the
      // pupil after password verification instead of trusting the earlier read.
      try{await this.db.$transaction(async tx=>{
        await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id"=${user.id}::uuid FOR UPDATE`;
        const current=await tx.user.findUnique({where:{id:user.id}});
        if(!current?.active||current.role!==Role.STUDENT||current.securityVersion!==user.securityVersion||current.passwordHash!==user.passwordHash||!await tx.student.count({where:{schoolId:user.schoolId,userId:user.id,status:{notIn:['WITHDRAWN','GRADUATED']}}}))throw new UnauthorizedException();
        await tx.challenge.create({data:challengeData});
      });}catch(error){
        if(error instanceof UnauthorizedException)await this.denied(user.id,user.name,user.role);
        throw error;
      }
    }else await this.db.challenge.create({data:challengeData});
    cookie(res, 'challenge', raw, 5 * 60_000);
    // No authenticated session exists until a valid TOTP or one-use recovery code is consumed.
    return {next: secret ? 'enroll' : 'verify'};
  }
  async challenge(req: Request) {
    const raw = req.cookies?.[cookieName('challenge')];
    if (typeof raw !== 'string' || !/^[a-f0-9]{64}$/.test(raw)) throw new UnauthorizedException();
    const value = await this.db.challenge.findUnique({where: {tokenHash: digest(raw)}, include: {user: true}});
    if(value&&!await staffCredentialAllowed(this.db,value.user))throw expiredCredential();
    if (!value || value.expiresAt <= new Date() || value.attempts >= 5 || !value.user.active || value.securityVersion !== value.user.securityVersion) throw new UnauthorizedException();
    return value;
  }
  async setup(req: Request) {
    const challenge = await this.challenge(req);
    if (!challenge.pendingEncrypted || challenge.user.totpEncrypted) throw new UnauthorizedException();
    const secret = decrypt(challenge.pendingEncrypted);
    const otp = totp(secret); otp.label = challenge.user.login;
    return {secret, qr: await QRCode.toDataURL(otp.toString(), {width: 220, margin: 1})};
  }
  async mfa(body: MfaBody, req: Request, res: Response) {
    const challenge = await this.challenge(req), user = challenge.user,loginPolicy=await loginSecurityPolicy(this.db,user.id);
    if(loginPolicy.emergency&&user.role!==Role.DIRECTOR)throw new UnauthorizedException();
    const attempts = await this.db.challenge.updateMany({where: {id: challenge.id, attempts: {lt: 5}, expiresAt: {gt: new Date()}}, data: {attempts: {increment: 1}}});
    if (!attempts.count) throw new UnauthorizedException();
    const encrypted = user.totpEncrypted || challenge.pendingEncrypted;
    if (!encrypted) throw new UnauthorizedException();
    const timestamp = Date.now();
    const delta = /^\d{6}$/.test(body.code) ? totp(decrypt(encrypted)).validate({token: body.code, window: 1, timestamp}) : null;
    const counter = delta === null ? null : BigInt(Math.floor(timestamp / 30_000) + delta);
    const isRecovery = /^[a-fA-F0-9]{32}$/.test(body.code) && !!user.totpEncrypted;
    if (counter === null && !isRecovery) {await this.denied(user.id, user.name, user.role); throw new UnauthorizedException();}
    const enrolling = !user.totpEncrypted;
    const codes = enrolling ? Array.from({length: 8}, () => randomBytes(16).toString('hex')) : [];
    const raw = token();
    try {await this.db.$transaction(async tx => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${user.id}::uuid FOR UPDATE`;
      const current = await tx.user.findUnique({where: {id: user.id}});
      if (!current?.active || current.securityVersion !== user.securityVersion || current.totpEncrypted !== user.totpEncrypted) throw new UnauthorizedException();
      if(current.role===Role.STUDENT&&!await tx.student.count({where:{schoolId:current.schoolId,userId:current.id,status:{notIn:['WITHDRAWN','GRADUATED']}}}))throw new UnauthorizedException();
      if(!await staffCredentialAllowed(tx,current))throw expiredCredential();
      if(current.role===Role.PARENT&&!(await tx.$queryRaw<{allowed:boolean}[]>`SELECT EXISTS(SELECT 1 FROM "Guardian" g WHERE g."schoolId"=${current.schoolId} AND g."userId"=${current.id}::uuid AND g.active AND NOT g."cabinetBlocked" AND g."deletedAt" IS NULL AND parent_has_current_child(g.id,g."schoolId",${new Date()}::timestamp)) AS allowed`)[0]?.allowed)throw new UnauthorizedException();
      const consumed = await tx.challenge.deleteMany({where: {id: challenge.id, expiresAt: {gt: new Date()}, securityVersion: user.securityVersion}});
      if (consumed.count !== 1) throw new UnauthorizedException();
      if (isRecovery) {
        const redeemed = await tx.recoveryCode.updateMany({where: {userId: user.id, hash: digest('recovery:' + body.code.toLowerCase()), usedAt: null}, data: {usedAt: new Date()}});
        if (redeemed.count !== 1) throw new UnauthorizedException();
      } else {
        const updated = await tx.user.updateMany({where: {id: user.id, active: true, securityVersion: user.securityVersion, totpEncrypted: user.totpEncrypted, OR: [{totpCounter: null}, {totpCounter: {lt: counter!}}]}, data: {totpEncrypted: encrypted, totpCounter: counter!}});
        if (updated.count !== 1) throw new UnauthorizedException();
      }
      if (enrolling) await tx.recoveryCode.createMany({data: codes.map(code => ({userId: user.id, hash: digest('recovery:' + code)}))});
      if(current.role===Role.STUDENT&&current.mustChangePassword&&!(await tx.$queryRaw<{ok:boolean}[]>`SELECT public.student_claim_credential(${current.id}::uuid,${current.securityVersion},${current.passwordHash}) AS ok`)[0]?.ok)throw new UnauthorizedException();
      await tx.$executeRaw`SELECT staff_login_result(${user.id}::uuid,true)`;
      const issued=await tx.session.create({data: {userId: user.id, tokenHash: digest(raw), securityVersion: user.securityVersion, expiresAt: new Date(Date.now() + loginPolicy.hours * 60 * 60_000),device:sessionDevice(req),ipHash:securityContext.getStore()?.ipHash,ipMasked:securityContext.getStore()?.ipMasked}});
      await confirmInitialFinanceRead(tx, current, issued.id,
        loginPolicy.role === 'DEPUTY' ? issued.expiresAt : undefined);
      await tx.rateLimit.deleteMany({where: {key: digest('limit:account:' + user.login)}});
      await audit(tx, {actorId: user.id, actorName: user.name, actorRole: user.role, action: enrolling ? 'MFA_ENABLED' : isRecovery ? 'RECOVERY_LOGIN' : 'LOGIN', entityId: user.id,after:{device:sessionDevice(req)}});
    });} catch (error) {
      if (error instanceof UnauthorizedException) await this.denied(user.id, user.name, user.role);
      throw error;
    }
    cookie(res, 'session', raw, loginPolicy.hours * 60 * 60_000); cookie(res, 'challenge', '', 0);
    return {ok: true, recoveryCodes: codes};
  }
}
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService, private readonly db: Database) {}
  @Get('csrf') @Public()
  csrf(@Req() req: Request, @Res({passthrough: true}) res: Response) {
    const old = req.cookies?.[cookieName('csrf')];
    if (typeof old === 'string') {const [nonce, signature] = old.split('.'); if (nonce && signature && equal(digest('csrf:' + nonce), signature)) return {token: old};}
    const nonce = token(); const value = `${nonce}.${digest('csrf:' + nonce)}`; cookie(res, 'csrf', value, 12 * 60 * 60_000, false); return {token: value};
  }
  @Post('login') @Public()
  login(@Body() body: LoginBody, @Req() req: Request, @Res({passthrough: true}) res: Response) {return this.auth.login(body, req, res);}
  @Get('setup') @Public()
  setup(@Req() req: Request) {return this.auth.setup(req);}
  @Post('mfa') @Public()
  mfa(@Body() body: MfaBody, @Req() req: Request, @Res({passthrough: true}) res: Response) {return this.auth.mfa(body, req, res);}
  @Get('me') @Authenticated() @PasswordSetup()
  async me(@Req() req: AuthRequest) {
    const u = await this.db.user.findUniqueOrThrow({
      where: { id: req.actor.id },
      select: { mustChangePassword: true, totpEncrypted: true, staff: { select: {staffType:true} } },
    });
    const policy = await loginSecurityPolicy(this.db, req.actor.id);
    return {
      securityRole: policy.role,
      ...(req.actor.role === "ASSISTANT" ? {staffType:u.staff?.staffType??null} : {}),
      id: req.actor.id,
      name: req.actor.name,
      login: req.actor.login,
      role: req.actor.role,
      mustChangePassword: u.mustChangePassword,
      passwordMfaRequired: policy.mfa || !!u.totpEncrypted,
    };
  }
  @Post('logout') @Authenticated() @PasswordSetup()
  async logout(@Req() req: AuthRequest, @Res({passthrough: true}) res: Response) {
    await this.db.$transaction(async tx => {await tx.session.deleteMany({where: {id: req.sessionId, userId: req.actor.id}}); await audit(tx, {actorId: req.actor.id, actorName: req.actor.name, actorRole: req.actor.role, action: 'LOGOUT', entityId: req.actor.id});});
    cookie(res, 'session', '', 0); return {ok: true};
  }
}
