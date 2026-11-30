-- Onboarding / plan-creation step history: one row per saved step, never updated.
CREATE TABLE IF NOT EXISTS "public"."onboarding_steps" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "draftId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "stage" TEXT,
    "fromStep" TEXT,
    "fromStage" TEXT,
    "changes" JSONB NOT NULL,
    "planId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "onboarding_steps_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "onboarding_steps_userId_createdAt_idx" ON "public"."onboarding_steps"("userId", "createdAt");
CREATE INDEX IF NOT EXISTS "onboarding_steps_draftId_createdAt_idx" ON "public"."onboarding_steps"("draftId", "createdAt");
ALTER TABLE "public"."onboarding_steps" DROP CONSTRAINT IF EXISTS "onboarding_steps_userId_fkey";
ALTER TABLE "public"."onboarding_steps" ADD CONSTRAINT "onboarding_steps_userId_fkey" FOREIGN KEY ("userId") REFERENCES "public"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
