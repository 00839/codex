import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller";
import { Database } from "./database";
import { HealthController } from "./health.controller";
import { WorkspaceController } from "./workspace.controller";

@Module({
  controllers: [HealthController, AuthController, WorkspaceController],
  providers: [Database],
})
export class AppModule {}
