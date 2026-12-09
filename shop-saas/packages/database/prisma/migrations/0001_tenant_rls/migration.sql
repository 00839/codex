BEGIN;

CREATE TYPE "MemberRole" AS ENUM ('OWNER', 'ADMIN', 'OPERATOR', 'CUSTOMER_SERVICE', 'ANALYST');
CREATE TYPE "ShopConnectionStatus" AS ENUM ('PENDING', 'CONNECTED', 'EXPIRED', 'REVOKED', 'ERROR');
CREATE TYPE "SyncSource" AS ENUM ('BROWSER', 'OFFICIAL_API', 'WEBHOOK', 'MANUAL');
CREATE TYPE "SyncStatus" AS ENUM ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'PAUSED');
CREATE TYPE "TokenPurpose" AS ENUM ('VERIFY_EMAIL', 'SESSION');

CREATE TABLE "User" (
  id text PRIMARY KEY,
  email text NOT NULL,
  "passwordHash" text NOT NULL,
  "displayName" text,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "verifiedAt" timestamp(3)
);
CREATE UNIQUE INDEX "User_email_key" ON "User" (email);

CREATE TABLE "Tenant" (
  id text PRIMARY KEY,
  name text NOT NULL,
  slug text NOT NULL,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "Tenant_slug_key" ON "Tenant" (slug);

CREATE TABLE "TenantMember" (
  id text PRIMARY KEY,
  "tenantId" text NOT NULL CONSTRAINT "TenantMember_tenantId_fkey" REFERENCES "Tenant" (id) ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" text NOT NULL CONSTRAINT "TenantMember_userId_fkey" REFERENCES "User" (id) ON DELETE CASCADE ON UPDATE CASCADE,
  role "MemberRole" NOT NULL DEFAULT 'OPERATOR',
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "TenantMember_tenantId_userId_key" ON "TenantMember" ("tenantId", "userId");
CREATE INDEX "TenantMember_userId_idx" ON "TenantMember" ("userId");

CREATE TABLE "Shop" (
  id text PRIMARY KEY,
  "tenantId" text NOT NULL CONSTRAINT "Shop_tenantId_fkey" REFERENCES "Tenant" (id) ON DELETE CASCADE ON UPDATE CASCADE,
  "externalId" text,
  name text NOT NULL,
  status "ShopConnectionStatus" NOT NULL DEFAULT 'PENDING',
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamp(3) NOT NULL
);
CREATE INDEX "Shop_tenantId_idx" ON "Shop" ("tenantId");
CREATE UNIQUE INDEX "Shop_tenantId_externalId_key" ON "Shop" ("tenantId", "externalId");
CREATE UNIQUE INDEX "Shop_tenantId_id_key" ON "Shop" ("tenantId", id);

CREATE TABLE "BrowserSession" (
  id text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "shopId" text NOT NULL,
  status "ShopConnectionStatus" NOT NULL DEFAULT 'PENDING',
  "lastSeenAt" timestamp(3),
  "expiresAt" timestamp(3),
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BrowserSession_tenantId_shopId_fkey" FOREIGN KEY ("tenantId", "shopId") REFERENCES "Shop" ("tenantId", id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "BrowserSession_tenantId_shopId_idx" ON "BrowserSession" ("tenantId", "shopId");

CREATE TABLE "SyncTask" (
  id text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "shopId" text NOT NULL,
  source "SyncSource" NOT NULL,
  status "SyncStatus" NOT NULL DEFAULT 'QUEUED',
  "entityType" text NOT NULL,
  cursor text,
  error text,
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamp(3) NOT NULL,
  CONSTRAINT "SyncTask_tenantId_shopId_fkey" FOREIGN KEY ("tenantId", "shopId") REFERENCES "Shop" ("tenantId", id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "SyncTask_tenantId_status_createdAt_idx" ON "SyncTask" ("tenantId", status, "createdAt");

CREATE TABLE "Product" (
  id text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "shopId" text NOT NULL,
  "externalId" text NOT NULL,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'UNKNOWN',
  "updatedAt" timestamp(3) NOT NULL,
  CONSTRAINT "Product_tenantId_shopId_fkey" FOREIGN KEY ("tenantId", "shopId") REFERENCES "Shop" ("tenantId", id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Product_shopId_externalId_key" ON "Product" ("shopId", "externalId");
CREATE INDEX "Product_tenantId_shopId_idx" ON "Product" ("tenantId", "shopId");

CREATE TABLE "Order" (
  id text PRIMARY KEY,
  "tenantId" text NOT NULL,
  "shopId" text NOT NULL,
  "externalId" text NOT NULL,
  status text NOT NULL,
  "paidAmount" decimal(12,2),
  "createdAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" timestamp(3) NOT NULL,
  CONSTRAINT "Order_tenantId_shopId_fkey" FOREIGN KEY ("tenantId", "shopId") REFERENCES "Shop" ("tenantId", id) ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "Order_shopId_externalId_key" ON "Order" ("shopId", "externalId");
CREATE INDEX "Order_tenantId_shopId_status_idx" ON "Order" ("tenantId", "shopId", status);

CREATE TABLE "AccountToken" (
  digest text PRIMARY KEY,
  "userId" text NOT NULL CONSTRAINT "AccountToken_userId_fkey" REFERENCES "User" (id) ON DELETE CASCADE ON UPDATE CASCADE,
  purpose "TokenPurpose" NOT NULL,
  "expiresAt" timestamp(3) NOT NULL
);
CREATE INDEX "AccountToken_userId_purpose_idx" ON "AccountToken" ("userId", purpose);

CREATE TABLE "Invitation" (
  digest text PRIMARY KEY,
  "tenantId" text NOT NULL CONSTRAINT "Invitation_tenantId_fkey" REFERENCES "Tenant" (id) ON DELETE CASCADE ON UPDATE CASCADE,
  email text NOT NULL,
  role "MemberRole" NOT NULL,
  "expiresAt" timestamp(3) NOT NULL
);
CREATE INDEX "Invitation_tenantId_idx" ON "Invitation" ("tenantId");

COMMIT;
