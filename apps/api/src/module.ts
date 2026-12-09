import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { AcceptInvitationController, InvitationController } from './invitations';
import { MerchantPlanController, PlatformController } from './platform';
import { ShopController } from './shops';
import { BrowserController } from './browser';
import { AgentController, DeviceController } from './devices';
import { CreatorController } from './creators';
import { BillingController, BillingWebhookController } from './billing';
import { ReviewController } from './review';
import { AuthController, TenantController } from './auth';
import { Module, Controller, Get } from "@nestjs/common";
@Controller("health") class HealthController { @Get() health(){return {status:"ok",service:"creator-saas-api",messagingEnabled:false};} }
@Module({imports:[ThrottlerModule.forRoot([{ttl:60000,limit:60}])],providers:[{provide:APP_GUARD,useClass:ThrottlerGuard}],controllers:[HealthController,AuthController,TenantController,InvitationController,AcceptInvitationController,PlatformController,MerchantPlanController,ShopController,BrowserController,AgentController,DeviceController,CreatorController,ReviewController,BillingController,BillingWebhookController]}) export class AppModule {}
