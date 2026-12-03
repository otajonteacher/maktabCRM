import {StudentPortalController,StudentPortalService} from "./student-portal";
import {StudentLoginsController,StudentLogins} from "./student-logins";
import {SecurityDelegations,SecurityDelegationsController} from "./security-delegations";
import {DirectorApprovals,DirectorApprovalsController} from "./director-approvals";
import {StaffLogins,StaffLoginsController} from './staff-logins';
import {DeputyDocuments,DeputyDocumentsController} from "./deputy-documents";
import {DeputyActions,DeputyActionsController,JournalCorrectionController} from "./deputy-actions";
import {DeputyPortalService,DeputyPortalController} from "./deputy-portal";
import {ParentAccessService,ParentAccessController} from "./parent-access";
import {ParentPortalController,ParentPortalService} from "./parent-portal";
import {HomeroomService,HomeroomController} from './homeroom';
import {TeacherWorkspaceController,TeacherWorkspaceService} from './teacher-workspace';
import {UserCreationError} from './user-creation-errors';
import {SecurityWorker} from './security-worker';
import {securityExportReason} from './security-enforcement';
import {SecurityApprovalNeeded} from './security-export-control';
import {SecurityImports} from './security-import';
import {SecurityCore} from './security-core';
import {SecurityAccounts} from './security-accounts';
import {SecurityRights} from './security-rights';
import {SecuritySessions} from './security-sessions';
import {SecurityAudit} from './security-audit';
import {SecurityController} from './security-controller';
import {BulletinLegacy} from './bulletin-legacy';
import {SecurityError} from './security-policy';
import {securityContext,securityRequest} from './security-context';
import {SecurityPrivacy} from './security-privacy';
import {BulletinWorker} from './bulletin-worker';
import {BulletinActions} from './bulletin-actions';
import {BulletinExport} from './bulletin-export';
import {BulletinDelivery} from './bulletin-delivery';
import {BulletinController} from "./bulletin-controller";
import {BulletinCore} from "./bulletin-core";
import {BulletinConfig} from "./bulletin-config";
import {BulletinPosts} from "./bulletin-posts";
import {BulletinRead} from "./bulletin-read";
import {BulletinInbox} from "./bulletin-inbox";
import {BulletinFiles} from "./bulletin-files";
import {FinanceImports} from './finance-import';
import {FinanceImportController,FinanceImportUpload} from './finance-import-controller';
import {FinanceDesk} from './finance-desk';
import {FinanceDeskRead} from './finance-desk-read';
import {CashierDesk} from './cashier-desk';
import {CashierPayouts} from './cashier-payout';
import {CashReceiptsController} from './cash-receipts-controller';
import {FinanceDeskController} from './finance-desk-controller';
import {KpiStudioCore} from "./kpi-studio-core";
import {KpiStudioSources} from "./kpi-studio-sources";
import {KpiStudioCompute} from "./kpi-studio-compute";
import {KpiStudioTemplates} from "./kpi-studio-templates";
import {KpiStudioCycles} from "./kpi-studio-cycles";
import {KpiStudioResults} from "./kpi-studio-results";
import {KpiStudioWorker} from "./kpi-studio-worker";
import {KpiStudioController} from "./kpi-studio-controller";
import {StaffOfficeCore} from './staff-office-core';
import {StaffAccountsService} from './staff-accounts';
import {StaffBirthdaysService} from './staff-birthdays';
import {StaffNotificationWorker} from './staff-notifications';
import {StaffTelegramProvider} from './staff-telegram';
import {StaffOfficeController} from './staff-office-controller';
import {StaffHubService} from './staff-hub';
import {StaffHubController,StaffUploadLimit} from './staff-hub-controller';
import {examStorageError} from "./exam-storage-error";
import {ExamBankImport} from './exam-bank-import';
import {ExamStudio} from './exam-studio';
import {ExamStudioController} from './exam-studio-controller';
import {StudentExcuseController,StudentExcuseService} from './student-excuses';
import {JournalWorkspaceController,JournalWorkspaceService} from './journal-workspace';
import {AttendanceWorker} from './attendance-worker';
import {AttendanceController,AttendanceService} from './attendance';
import {TeachingAssignmentController,TeachingAssignmentService} from './teaching-assignments';
import {SubstitutionWorker} from './substitution-worker';
import {SubstitutionController,SubstitutionService,SubstitutionGuard,SubstitutionDocumentLimit} from './substitutions';
import {TimetableImportController,TimetableImportService,TimetableUploadLimit} from './timetable-import';
import {TimetableService,TimetableController,TimetablePersonalController,TimetableManagementGuard} from './timetable';
import {ParentDirectoryController,ParentDirectoryService} from './parent-directory';
import {ParentAuthController,ParentAuthService} from './parent-auth';
import {LevelClassJournalController,LevelClassJournalService} from './level-class-journal';
import {scheduleDbError} from './schedule-rules';
import {LevelGroupController,LevelGroupService} from './level-groups';
import {groupDeletionError} from './group-deletion-error';
import {GroupDeletionController,GroupDeletionService} from './group-deletion';
import {GroupDirectoryController,GroupDirectoryService} from './group-directory';
import {ClassGroupController,ClassGroupService} from './class-groups';
import {StudentPhotoController} from './student-photo';
import {PupilImportController,PupilImportService} from './pupil-import';
import {StudentDirectoryController,StudentDirectoryService} from './student-directory';
import {StaffDirectoryController,StaffDirectoryService} from './staff-directory';
import {StaffImportController,StaffImportService} from './staff-import';
import {ClassManagementController,ClassManagementService} from './class-management';
import {CatalogImportController,CatalogImportService} from './catalog-import';
import {BrandController,PublicBrandController,SchoolIdentityController} from './branding';
import {SchoolSettingsController} from './school-settings';
import {SettingsError} from './settings-rules';
import {ExamCore,ExamRoleGuard,ExamStaffGuard} from './exam-core';
import {ExamsService} from './exams';
import {ExamAttempts} from './exam-attempts';
import {ExamExports} from './exam-export';
import {ExamsController} from './exam-controller';
import {ExamError} from './exam-rules';
import {DirectorHomeController,DirectorHomeService} from './director-home';
import {CommunityCore,CommunityError} from './community-core';
import {CommunicationsController,CommunicationsService} from './communications';
import {StudentPointsController,StudentPointsService} from './student-points';
import {DisciplineSms} from './discipline-sms';
import {DisciplineRetention} from './discipline-retention';
import {DisciplineController} from './discipline-controller';
import {DisciplineService} from './discipline';
import {DisciplineExchange} from './discipline-exchange';
import {DisciplineSuggestions} from './discipline-suggestions';
import {KpiController,KpiService} from './kpi';
import {SmsDispatcher} from './sms-dispatcher';
import {SmsProvider} from './sms-provider';
import { ArgumentsHost, Catch, Controller, ExceptionFilter, Get, HttpException, Module, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { Request, Response, NextFunction, json } from 'express';
import {AcademicController, AcademicError, AcademicService} from './academic';
import {TeacherImportController, TeacherImportService, ImportError} from './teacher-import';
import {StaffController, StaffService, StaffError} from './staff';
import {StudentController, GuardianController, StudentService, StudentError} from './students';
import {ImportUploadSlots} from './import-upload';
import {StudentImportController,StudentImportService,StudentImportError} from './student-import';
import { Database } from './database';
import { StudentExportService, StudentExportError } from './student-export';
import {GroupController,GroupService} from './groups';
import {GroupExportController,GroupExportService} from './group-export';
import {GroupError} from './group-rules';
import {GroupImportController,GroupImportService,GroupImportError} from './group-import';
import { AuthController, AuthService } from './auth';
import { AuditController, SchoolController } from './school';
import { Public, SecurityGuard } from './security';
import {ScheduleController,ScheduleService} from './schedule';
import {ScheduleError} from './schedule-rules';
import {ScheduleImportController, ScheduleImportService, ScheduleImportError} from './schedule-import';
import {JournalController,JournalService} from './journal';
import {JournalError} from './journal-rules';
import {FinanceController,FinanceService} from './finance';
import {FinanceError} from './finance-rules';
import {ReportError, ReportsController, ReportsService} from './reports';
import {ReportStudio} from './report-studio';
import {ReportStudioController} from './report-studio-controller';
import {UserError} from './user-rules';
import {UsersController,UsersService,PasswordController} from './users';
import {StaffAccessController,StaffAccessService} from './staff-access';
@Controller('health')
class HealthController { @Get() @Public() get() {return {status: 'ok'};} }
@Catch()
class SafeErrors implements ExceptionFilter {
  constructor(readonly core:SecurityCore){}
  async catch(error: unknown, host: ArgumentsHost) {
    if(error instanceof SecurityApprovalNeeded){const r=host.switchToHttp().getRequest<any>();try{const result=await this.core.run(r,async(tx)=>{const existing=await tx.securityChange.findFirst({where:{schoolId:r.actor.schoolId,ownerId:r.actor.id,ownerVersion:r.actor.securityVersion,kind:'LEGACY_EXPORT',state:'PENDING',expiresAt:{gt:new Date()}},orderBy:{createdAt:'desc'}});if((existing?.payload as any)?.requestHash===error.requestHash)return {id:existing!.id};const path=String(r.path).replace(/^\/api/,"");
      const accountReport=error.accountantFinanceReport&&r.method==="GET"&&/^\/finance\/desk\/(?:export\/[a-z-]+|statements\/[0-9a-f-]{36})$/.test(path);
      const query=Object.entries(r.query??{}).filter((entry):entry is [string,string]=>typeof entry[1]==="string");
      const format=path.includes("/statements/")?"PDF":r.query?.format==="PDF"?"PDF":"XLSX";
      return this.core.change(tx,r,'LEGACY_EXPORT',error.label,{requestHash:error.requestHash,rows:error.rows,label:error.label,accountantFinanceReport:error.accountantFinanceReport,
        ...(accountReport?{download:path+(query.length?"?"+new URLSearchParams(query):""),format}:{})},String(securityExportReason(r)))},'personal');host.switchToHttp().getResponse<Response>().status(403).json({code:'SECURITY_APPROVAL_REQUIRED',message:'Eksport uchun ikkinchi shaxs tasdig‘i kerak. Huquqlar → Ruxsat so‘rovlari.',requestId:result.id});}catch{host.switchToHttp().getResponse<Response>().status(403).json({message:'Eksport tasdiqlanmadi. Vakolat va sessiyani tekshiring.'});}return;}
    const storage=examStorageError(error,host.switchToHttp().getRequest<{url:string}>().url);if(storage){host.switchToHttp().getResponse<Response>().status(storage.getStatus()).json(storage.getResponse());return;}
    const schedule=scheduleDbError(error);if(schedule){host.switchToHttp().getResponse<Response>().status(schedule.getStatus()).json(schedule.getResponse());return;}
    const deletion=groupDeletionError(error);if(deletion){host.switchToHttp().getResponse<Response>().status(deletion.getStatus()).json(deletion.getResponse());return;}
    if(error instanceof SecurityError || error instanceof SettingsError || error instanceof ExamError || error instanceof CommunityError){host.switchToHttp().getResponse<Response>().status(error.getStatus()).json(error.getResponse());return;}
    if (error instanceof UserError || error instanceof ReportError || error instanceof FinanceError || error instanceof JournalError || error instanceof ScheduleImportError || error instanceof ScheduleError || error instanceof AcademicError || error instanceof StaffError || error instanceof ImportError || error instanceof StudentError || error instanceof StudentImportError || error instanceof StudentExportError || error instanceof GroupError || error instanceof GroupImportError) {host.switchToHttp().getResponse<Response>().status(error.getStatus()).json(error.getResponse()); return;}
    if(error instanceof HttpException&&typeof error.getResponse()==='object'&&(error.getResponse() as {code?:string}).code==='TEMP_PASSWORD_EXPIRED'){host.switchToHttp().getResponse<Response>().status(error.getStatus()).json(error.getResponse());return;}
    const status = error instanceof HttpException ? error.getStatus() : 500;
    if(status===500)console.error('API_INTERNAL_FAILURE',new UserCreationError('SAVE',error).diagnostic.replace('UCR-SAVE','API'));
    const messages: Record<number, string> = {400: 'Noto‘g‘ri so‘rov.', 401: 'Kirish ma’lumotlarini tekshiring yoki qayta kiring.', 403: 'Bu amal uchun ruxsat yo‘q.', 404: 'Topilmadi.', 409: 'Ma’lumot yangilangan. Qayta oching.', 413: 'Fayl hajmi 5 MiBdan oshmasin.', 410: 'Ma’lumot muddati tugagan.', 503: 'Xizmat vaqtincha mavjud emas.', 429: 'Biroz kutib qayta urinib ko‘ring.'};
    const logoLimit=status===413&&/^\/api\/school\/(?:brand|logo\/preview)(?:\?|$)/.test(host.switchToHttp().getRequest<{url:string}>().url);
    host.switchToHttp().getResponse<Response>().status(status).json({message:logoLimit?'Har bir logo hajmi 1 MiBdan oshmasin.':messages[status] || 'Amal bajarilmadi.'});
  }
}
@Module({controllers: [StudentPortalController,StudentLoginsController,SecurityDelegationsController,DirectorApprovalsController,StaffLoginsController,DeputyDocumentsController,DeputyActionsController,JournalCorrectionController,DeputyPortalController,ParentAccessController,ParentPortalController,HomeroomController,TeacherWorkspaceController,SecurityController,BulletinController,ReportStudioController,FinanceImportController,FinanceDeskController,CashReceiptsController,DisciplineController,KpiStudioController,StaffOfficeController,StaffHubController,ExamStudioController,StudentExcuseController,JournalWorkspaceController,AttendanceController,TeachingAssignmentController,SubstitutionController,TimetableImportController,TimetableController,TimetablePersonalController,ParentDirectoryController,ParentAuthController,LevelClassJournalController,LevelGroupController,GroupDeletionController,GroupDirectoryController,ClassGroupController,StudentPhotoController,PupilImportController,StudentDirectoryController,StaffDirectoryController,StaffImportController,ClassManagementController,CatalogImportController,BrandController,PublicBrandController,SchoolIdentityController,SchoolSettingsController,ExamsController,CommunicationsController,StudentPointsController,KpiController,DirectorHomeController,StaffAccessController,UsersController, PasswordController, ReportsController, FinanceController, JournalController, ScheduleImportController, ScheduleController, HealthController, AuthController, SchoolController, AuditController, AcademicController, StaffController, TeacherImportController, StudentController, GuardianController,StudentImportController,GroupController,GroupImportController,GroupExportController], providers: [StudentPortalService,StudentLogins,SecurityDelegations,DirectorApprovals,StaffLogins,DeputyDocuments,DeputyActions,DeputyPortalService,ParentAccessService,ParentPortalService,HomeroomService,TeacherWorkspaceService,SecurityWorker,SecurityImports,SecurityCore,SecurityAccounts,SecurityRights,SecuritySessions,SecurityAudit,BulletinLegacy,BulletinWorker,BulletinActions,BulletinExport,BulletinDelivery,BulletinCore,BulletinConfig,BulletinPosts,BulletinRead,BulletinInbox,BulletinFiles,ReportStudio,FinanceImports,FinanceImportUpload,FinanceDesk,FinanceDeskRead,CashierDesk,CashierPayouts,DisciplineSms,DisciplineRetention,DisciplineService,DisciplineExchange,DisciplineSuggestions,KpiStudioCore,KpiStudioSources,KpiStudioCompute,KpiStudioTemplates,KpiStudioCycles,KpiStudioResults,KpiStudioWorker,StaffOfficeCore,StaffAccountsService,StaffBirthdaysService,StaffNotificationWorker,StaffTelegramProvider,StaffHubService,StaffUploadLimit,ExamBankImport,ExamStudio,StudentExcuseService,JournalWorkspaceService,AttendanceWorker,AttendanceService,TeachingAssignmentService,SubstitutionWorker,SubstitutionDocumentLimit,SubstitutionService,SubstitutionGuard,TimetableImportService,TimetableUploadLimit,TimetableService,TimetableManagementGuard,ParentDirectoryService,ParentAuthService,LevelClassJournalService,LevelGroupService,GroupDeletionService,GroupDirectoryService,ClassGroupService,PupilImportService,StudentDirectoryService,StaffDirectoryService,StaffImportService,ClassManagementService,CatalogImportService,ExamStaffGuard,ExamRoleGuard,ExamCore,ExamsService,ExamAttempts,ExamExports,SmsDispatcher,CommunityCore,CommunicationsService,StudentPointsService,KpiService,SmsProvider,DirectorHomeService,StaffAccessService,UsersService, ReportsService, FinanceService, JournalService, ScheduleImportService, ScheduleService, Database, AuthService, AcademicService, StaffService, TeacherImportService, StudentService, ImportUploadSlots,StudentImportService, StudentExportService,GroupService,GroupImportService,GroupExportService, {provide: APP_GUARD, useClass: SecurityGuard}]})
export class AppModule {}
export async function createApp() {
  const app = await NestFactory.create(AppModule, {logger: false});
  app.getHttpAdapter().getInstance().disable('x-powered-by');
  app.setGlobalPrefix('api');
  // Bound the multi-question editor separately; other JSON routes retain their limits.
  const batchJson=json({limit:'3mb'});
  // Wrap the route parser so Nest still registers its ordinary JSON parser.
  app.use('/api/exam-studio/questions/batch',(req:Request,res:Response,next:NextFunction)=>batchJson(req,res,(error?:{type?:string})=>{
    next(error ? new ExamError(error.type==='entity.too.large'?'Savollar va rasmlar jami 3 MiBdan oshmasin.':'Savollar so‘rovi noto‘g‘ri.',error.type==='entity.too.large'?413:400) : undefined);
  }));
  app.use(helmet()); app.use(cookieParser());
  app.use((req:Request,_res:Response,next:NextFunction)=>securityContext.run(securityRequest(req),next));
  app.use((_req: unknown, res: Response, next: () => void) => {res.setHeader('Cache-Control', 'no-store'); next();});
  app.useGlobalPipes(new ValidationPipe({whitelist: true, forbidNonWhitelisted: true, transform: true, validationError: {target: false, value: false}, disableErrorMessages: true}));
  app.useGlobalFilters(new SafeErrors(app.get(SecurityCore)));
  app.useGlobalInterceptors(new SecurityPrivacy(app.get(Database)));
  app.enableShutdownHooks();
  return app;
}
