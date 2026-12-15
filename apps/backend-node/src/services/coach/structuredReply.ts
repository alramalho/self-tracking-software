import { toJSONSchema, type z } from "zod/v4";
import { effortFor } from "../aiModelIds";
import { resolveCoachAgentModelConfig } from "../coachAgentModelConfig";

export function structuredCoachReply<T extends z.ZodType>(system: string, schema: T) {
  const { model } = resolveCoachAgentModelConfig();
  // Some DeepSeek routes drop the response format. Keep the schema visible to the model too.
  if (model.startsWith("deepseek/")) {
    system += `\nReturn only a JSON object matching this schema, including every required field:\n${JSON.stringify(toJSONSchema(schema))}`;
  }
  return { model, effort: effortFor(model), system, schema };
}
