import {Body,Controller,GoneException,Injectable,Post,Req,Res} from '@nestjs/common';
import {Request,Response} from 'express';
import {Public,AuthRequest} from './security';
import {ParentPhone,ParentCode} from './parent-dto';
@Injectable()
export class ParentAuthService {
 async ready(_schoolId:string){return false}
 async issue(_phone:string,_admin?:AuthRequest){return false}
 async request(_body:ParentPhone,_req:Request):Promise<never>{throw new GoneException('Telefon yoki login va parol orqali kiring.')}
 async verify(_body:ParentCode,_req:Request,_res:Response):Promise<never>{throw new GoneException('Telefon yoki login va parol orqali kiring.')}
 async resend(_req:AuthRequest,_id:string):Promise<never>{throw new GoneException('Bir martalik shaxsiy taklifdan foydalaning.')}
 async drain(){}
 async onModuleDestroy(){}
}
@Controller('auth/parent')
export class ParentAuthController {
 constructor(private readonly service:ParentAuthService){}
 @Post('request') @Public() request(@Req()r:Request,@Body()b:ParentPhone){return this.service.request(b,r)}
 @Post('verify') @Public() verify(@Req()r:Request,@Res({passthrough:true})res:Response,@Body()b:ParentCode){return this.service.verify(b,r,res)}
}
