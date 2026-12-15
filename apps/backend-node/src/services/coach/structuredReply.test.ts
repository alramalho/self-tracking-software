import { afterEach, describe, expect, it, vi } from "vitest";
import { toJSONSchema } from "zod/v4";
import { structuredCoachReply } from "./structuredReply";
import { coverageSchema } from "./learning/schema";
import { turnSchema } from "./talk/schema";

describe("structured coach replies", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("includes the exact talk and learning schemas for DeepSeek regardless of the plan model", () => {
    vi.stubEnv("COACH_AGENT_MODEL", undefined);
    vi.stubEnv("PLAN_QUICK_MODEL", "test/plan");
    for (const schema of [turnSchema, coverageSchema]) {
      const reply = structuredCoachReply("Coach", schema);
      expect(reply.model).toBe("deepseek/deepseek-v4.1-flash-1214");
      expect(reply.system).toContain(JSON.stringify(toJSONSchema(schema)));
      expect(reply.schema).toBe(schema);
    }
  });

  it("preserves the original prompt for an OpenAI override", () => {
    vi.stubEnv("COACH_AGENT_MODEL", "openai/gpt-6-luna");
    expect(structuredCoachReply("Coach", turnSchema)).toMatchObject({
      model: "openai/gpt-6-luna",
      system: "Coach",
    });
  });
});
