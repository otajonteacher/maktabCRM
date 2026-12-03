import { Controller, Get, Param, ParseUUIDPipe, Post, Req } from '@nestjs/common';
import { Authenticated, AuthRequest } from './security';
import { CashierPayouts } from './cashier-payout';

@Controller('cash-receipts')
@Authenticated()
export class CashReceiptsController {
  constructor(private readonly payouts:CashierPayouts) {}
  @Get() mine(@Req() r:AuthRequest) { return this.payouts.own(r); }
  @Post(':id/acknowledge') acknowledge(@Req() r:AuthRequest,@Param('id',ParseUUIDPipe) id:string) {
    return this.payouts.acknowledge(r,id);
  }
}
