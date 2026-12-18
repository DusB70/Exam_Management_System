BEGIN;
CREATE TABLE IF NOT EXISTS "email_templates" (
  "id" TEXT PRIMARY KEY,
  "content" JSONB NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1
);
-- Only the backend database role manages templates. Public Supabase clients have no policies.
ALTER TABLE "email_templates" ENABLE ROW LEVEL SECURITY;
COMMIT;
