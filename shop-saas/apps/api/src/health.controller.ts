import { Controller, Get } from "@nestjs/common";
@Controller("health")
export class HealthController {
  @Get()
  getHealth() {
    return { status: "ok", service: "shop-saas-api", mode: "foundation", shopPlatformConnected: false };
  }
}
