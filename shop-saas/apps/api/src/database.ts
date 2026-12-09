import { Injectable, OnApplicationShutdown, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

@Injectable()
export class Database extends PrismaClient implements OnModuleInit, OnApplicationShutdown {
  async onModuleInit() {
    const [role] = await this.$queryRaw<{ unsafe: boolean }[]>`
      SELECT rolsuper OR rolbypassrls OR EXISTS (
        SELECT 1 FROM pg_class
        WHERE oid = 'public."Shop"'::regclass AND pg_has_role(relowner, 'MEMBER')
      ) AS unsafe FROM pg_roles WHERE rolname = current_user
    `;
    if (!role || role.unsafe) throw new Error("Use the restricted shop_app database role");
  }

  async onApplicationShutdown() {
    await this.$disconnect();
  }
}
