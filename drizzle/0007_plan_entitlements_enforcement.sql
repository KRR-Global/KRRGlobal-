ALTER TABLE "developer_api_plans" ADD COLUMN IF NOT EXISTS "allow_ip_allowlist" integer NOT NULL DEFAULT 0;
ALTER TABLE "developer_api_plans" ADD COLUMN IF NOT EXISTS "allow_openapi_access" integer NOT NULL DEFAULT 0;
ALTER TABLE "developer_api_plans" ADD COLUMN IF NOT EXISTS "allow_multi_school" integer NOT NULL DEFAULT 0;
ALTER TABLE "developer_api_plans" ADD COLUMN IF NOT EXISTS "priority_support" integer NOT NULL DEFAULT 0;

ALTER TABLE "developer_api_subscriptions" ADD COLUMN IF NOT EXISTS "allow_ip_allowlist" integer NOT NULL DEFAULT 0;
ALTER TABLE "developer_api_subscriptions" ADD COLUMN IF NOT EXISTS "allow_openapi_access" integer NOT NULL DEFAULT 0;
ALTER TABLE "developer_api_subscriptions" ADD COLUMN IF NOT EXISTS "allow_multi_school" integer NOT NULL DEFAULT 0;
ALTER TABLE "developer_api_subscriptions" ADD COLUMN IF NOT EXISTS "priority_support" integer NOT NULL DEFAULT 0;

UPDATE "developer_api_plans"
SET "allow_ip_allowlist" = 0, "allow_openapi_access" = 0, "allow_multi_school" = 0, "priority_support" = 0
WHERE "code" = 'DEV_STARTER';

UPDATE "developer_api_plans"
SET "allow_ip_allowlist" = 1, "allow_openapi_access" = 0, "allow_multi_school" = 0, "priority_support" = 0
WHERE "code" = 'DEV_PRO';

UPDATE "developer_api_plans"
SET "allow_ip_allowlist" = 1, "allow_openapi_access" = 1, "allow_multi_school" = 1, "priority_support" = 1
WHERE "code" = 'DEV_ENTERPRISE';

UPDATE "developer_api_subscriptions" s
SET
  "allow_ip_allowlist" = p."allow_ip_allowlist",
  "allow_openapi_access" = p."allow_openapi_access",
  "allow_multi_school" = p."allow_multi_school",
  "priority_support" = p."priority_support"
FROM "developer_api_plans" p
WHERE s."plan_id" = p."id";
