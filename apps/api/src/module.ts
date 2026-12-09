import { Module, Controller, Get } from "@nestjs/common";
@Controller("health") class HealthController { @Get() health(){return {status:"ok",service:"creator-saas-api",messagingEnabled:false};} }
@Module({controllers:[HealthController]}) export class AppModule {}
