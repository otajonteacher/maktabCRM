import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  Query,
  Param,
  ParseUUIDPipe,
  Res,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Response } from "express";
import { Authenticated, AuthRequest } from "./security";
import { FinanceDesk } from "./finance-desk";
import { FinanceDeskRead } from "./finance-desk-read";
import { CashierDesk } from "./cashier-desk";
import { CashierPayouts } from "./cashier-payout";
import * as C from "./cashier-dto";
import { FinanceCommand } from "./finance-dto";
import * as D from "./finance-desk-dto";
import { XLSX_MIME } from "./xlsx-workbook";
@Controller("finance/desk")
@Authenticated()
export class FinanceDeskController {
  constructor(
    readonly s: FinanceDesk,
    readonly read: FinanceDeskRead,
    private readonly cashier: CashierDesk,
    private readonly payouts: CashierPayouts,
  ) {}
  @Get("cashier") cashierWorkspace(@Req() r:AuthRequest, @Query() q:C.CashQuery) { return this.cashier.workspace(r,q); }
  @Get("cashier/students") cashierPupils(@Req() r:AuthRequest, @Query() q:C.CashQuery) { return this.cashier.students(r,q); }
  @Get("cashier/payouts") cashPayouts(@Req() r:AuthRequest, @Query() q:C.PayoutQuery) { return this.payouts.list(r,q); }
  @Get("cashier/payout-options") payoutOptions(@Req() r:AuthRequest, @Query() q:C.PayoutQuery) { return this.payouts.options(r,q); }
  @Post("cashier/payouts/assign") assignPayout(@Req() r:AuthRequest, @Body() b:C.PayoutAssign) { return this.payouts.assign(r,b); }
  @Post("cashier/payouts/:id/resolve") resolvePayout(@Req() r:AuthRequest, @Param("id",ParseUUIDPipe) id:string, @Body() b:C.PayoutDecision) {
    return this.payouts.decide(r,id,b);
  }
  @Post("cashier/payouts/:id/pay") payCash(@Req() r:AuthRequest, @Param("id",ParseUUIDPipe) id:string, @Body() b:FinanceCommand) {
    return this.payouts.pay(r,id,b);
  }
  @Post("cashier/payouts/:id/settle") cashierAdvanceReport(@Req() r:AuthRequest, @Param("id",ParseUUIDPipe) id:string, @Body() b:C.AdvanceSettlement) {
    return this.payouts.settle(r,id,b);
  }
  @Get("cashier/payouts/:id/document")
  async payoutDocument(@Req() r:AuthRequest, @Param("id",ParseUUIDPipe) id:string, @Res() res:Response) {
    const bytes=await this.payouts.document(r,id);
    res.set({"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="chiqim-orderi.pdf"',
      "Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}).send(bytes);
  }
  @Post("cashier/shifts/open") openShift(@Req() r:AuthRequest, @Body() b:C.CashShift) { return this.cashier.open(r,b); }
  @Post("cashier/shifts/close") closeShift(@Req() r:AuthRequest, @Body() b:C.CashShift) { return this.cashier.close(r,b); }
  @Post("cashier/wallet-policy") cashWalletPolicy(@Req() r:AuthRequest, @Body() b:C.CashWalletPolicy) { return this.cashier.configure(r,b); }
  @Post("cashier/orders") cashOrder(@Req() r:AuthRequest, @Body() b:C.CashOrder) { return this.cashier.order(r,b); }
  @Post("cashier/attachments")
  @UseInterceptors(FileInterceptor("file", { limits:{fileSize:2097152,files:1,fields:0,parts:1} }))
  cashierFile(@Req() r:AuthRequest, @UploadedFile() file:{buffer:Buffer;size:number;originalname:string}) {
    return this.s.upload(r,file,true);
  }
  @Get("cashier/incoming") cashIncoming(@Req() r:AuthRequest) { return this.cashier.incoming(r); }
  @Get("cashier/alerts") cashAlerts(@Req() r:AuthRequest) { return this.cashier.alerts(r); }
  @Get("cashier/statement")
  async cashierStatement(@Req() r:AuthRequest,@Query() q:C.CashQuery,@Res() res:Response) {
    const bytes=await this.cashier.statement(r,q);
    res.set({"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="kassa-hisoboti.pdf"',
      "Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}).send(bytes);
  }
  @Post("cashier/orders/:id/resolve") resolveCash(@Req() r:AuthRequest, @Param("id",ParseUUIDPipe) id:string, @Body() b:C.CashDecision) {
    return this.cashier.resolve(r,id,b);
  }
  @Get("cashier/orders/:id/document")
  async cashDocument(@Req() r:AuthRequest, @Param("id",ParseUUIDPipe) id:string, @Res() res:Response) {
    res.set({
      "Content-Type":"application/pdf", "Content-Disposition":'attachment; filename="kassa-orderi.pdf"',
      "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff",
    }).send(await this.cashier.document(r,id));
  }
  @Get("cashier/orders/:id/receipt")
  async cashReceipt(@Req() r:AuthRequest, @Param("id",ParseUUIDPipe) id:string, @Res() res:Response) {
    const bytes=await this.cashier.document(r,id,true);
    res.set({"Content-Type":"application/pdf","Content-Disposition":'attachment; filename="kvitansiya.pdf"',
      "Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}).send(bytes);
  }
  @Get("access") access(@Req() r: AuthRequest) {
    return this.s.meta(r);
  }
  @Get("accountant-exports") accountantExports(@Req() r: AuthRequest) {
    return this.read.accountantExports(r);
  }
  @Get("cashier-reviews") cashierReviews(@Req() r: AuthRequest) {
    return this.s.cashierReviews(r);
  }
  @Post("cashier-reviews") cashierRequest(@Req() r: AuthRequest, @Body() b: D.DeskCashierRequest) {
    return this.s.cashierRequest(r, b);
  }
  @Post("cashier-reviews/:id/resolve") cashierDecision(@Req() r: AuthRequest, @Param("id", ParseUUIDPipe) id: string, @Body() b: D.DeskCashierDecision) {
    return this.s.cashierDecision(r, id, b);
  }
  @Get("payment-plans/:id") paymentPlan(@Req() r: AuthRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.read.paymentPlan(r, id);
  }
  @Post("payment-plans") savePaymentPlan(@Req() r: AuthRequest, @Body() b: D.DeskPaymentPlan) {
    return this.read.savePaymentPlan(r, b);
  }
  @Get("reminder-history") reminderHistory(@Req() r: AuthRequest, @Query() q: D.DeskQuery) {
    return this.read.reminderHistory(r, q);
  }
  @Get("reminders") reminders(@Req() r: AuthRequest, @Query() q: D.DeskQuery) {
    return this.read.prepareReminder(r, q);
  }
  @Post("reminders/send") sendReminders(
    @Req() r: AuthRequest,
    @Body() b: D.DeskReminder,
  ) {
    return this.read.sendReminder(r, b);
  }
  @Get("overview") overview(@Req() r: AuthRequest, @Query() q: D.DeskQuery) {
    return this.read.overview(r, q);
  }
  @Get("list/:section") list(
    @Req() r: AuthRequest,
    @Param("section") section: string,
    @Query() q: D.DeskQuery,
  ) {
    return this.read.list(r, section, q);
  }
  @Get("students") students(@Req() r: AuthRequest, @Query() q: D.DeskQuery) {
    return this.read.students(r, q);
  }
  @Get("students/:id") student(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Query() q: D.DeskQuery,
  ) {
    return this.read.student(r, id, q);
  }
  @Get("payments/:id") payment(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.read.payment(r, id);
  }
  @Get("expenses/:id") expense(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
  ) {
    return this.read.expense(r, id);
  }
  @Get("statements/:id") async statement(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const bytes = await this.read.statement(r, id);
    res
      .set({
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="moliyaviy-karta.pdf"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      })
      .send(bytes);
  }
  @Get("receipts/:id") async receipt(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const bytes = await this.read.receipt(r, id);
    res
      .set({
        "Content-Type": "application/pdf",
        "Content-Disposition": 'attachment; filename="kvitansiya.pdf"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      })
      .send(bytes);
  }
  @Get("export/:section") async download(
    @Req() r: AuthRequest,
    @Param("section") section: string,
    @Query() q: D.DeskQuery,
    @Res() res: Response,
  ) {
    const bytes = await this.read.export(r, section, q);
    res
      .set({
        "Content-Type": q.format === "PDF" ? "application/pdf" : XLSX_MIME,
        "Content-Disposition":
          'attachment; filename="moliya.' +
          (q.format === "PDF" ? "pdf" : "xlsx") +
          '"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      })
      .send(bytes);
  }
  @Post("wallets") wallet(@Req() r: AuthRequest, @Body() b: D.DeskWallet) {
    return this.s.createWallet(r, b);
  }
  @Post("grants") grant(@Req() r: AuthRequest, @Body() b: D.DeskGrant) {
    return this.s.grant(r, b);
  }
  @Post("budgets") budget(@Req() r: AuthRequest, @Body() b: D.DeskBudget) {
    return this.s.budget(r, b);
  }
  @Post("expenses") saveExpense(
    @Req() r: AuthRequest,
    @Body() b: D.DeskExpense,
  ) {
    return this.s.expense(r, b);
  }
  @Post("expenses/:id/decision") decideExpense(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.DeskDecision,
  ) {
    return this.s.decideExpense(r, id, b);
  }
  @Post("salary-rates") rate(@Req()r:AuthRequest,@Body()b:D.DeskSalaryRate){return this.s.rate(r,b)}
  @Post("salaries") salary(@Req() r: AuthRequest, @Body() b: D.DeskSalary) {
    return this.s.salary(r, b);
  }
  @Post("payroll/calculate") calculate(
    @Req() r: AuthRequest,
    @Body() b: D.DeskCalculate,
  ) {
    return this.s.calculate(r, b);
  }
  @Post("payroll/:id/decision") decidePayroll(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() b: D.DeskDecision,
  ) {
    return this.s.decidePayroll(r, id, b);
  }
  @Post("transfers") transfer(
    @Req() r: AuthRequest,
    @Body() b: D.DeskTransfer,
  ) {
    return this.s.transfer(r, b);
  }
  @Post("payments") receive(@Req() r: AuthRequest, @Body() b: D.DeskPayment) {
    return this.s.receive(r, b);
  }
  @Post("attachments")
  @UseInterceptors(
    FileInterceptor("file", {
      limits: { fileSize: 2097152, files: 1, fields: 0, parts: 1 },
    }),
  )
  upload(
    @Req() r: AuthRequest,
    @UploadedFile()
    file: { buffer: Buffer; size: number; originalname: string },
  ) {
    return this.s.upload(r, file);
  }
  @Get("attachments/:id") async attachment(
    @Req() r: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const doc = await this.s.document(r, id);
    res
      .set({
        "Content-Type": doc.mime,
        "Content-Disposition": 'attachment; filename="' + doc.name + '"',
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      })
      .send(doc.bytes);
  }
}
