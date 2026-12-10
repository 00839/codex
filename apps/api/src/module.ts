import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { AuthController, TenantController } from './auth';
import { InvitationController, AcceptInvitationController } from './invitations';
import { PlatformController } from './platform';
import { ShopsController } from './shops';
import { KeywordsController } from './keywords';
import { CreatorsController } from './creators';
import { ScriptsController } from './scripts';
import { ReviewTasksController } from './review-tasks';
import { DevicesController } from './devices';
import { EmployeesController, EmployeeWorkersController } from './employees';
import { Module, Controller, Get } from '@nestjs/common';
@Controller('health')
class HealthController { @Get() health() { return { status: 'ok', service: 'creator-saas-api', messagingEnabled: false }; } }
@Module({ imports: [ThrottlerModule.forRoot([{ ttl: 60000, limit: 60 }])], providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }], controllers: [HealthController, AuthController, TenantController, InvitationController, AcceptInvitationController, PlatformController, ShopsController, KeywordsController, CreatorsController, ScriptsController, ReviewTasksController, DevicesController, EmployeesController, EmployeeWorkersController] })
export class AppModule {}
