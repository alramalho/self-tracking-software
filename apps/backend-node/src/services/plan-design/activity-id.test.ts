import { describe, expect, it } from "vitest";
import { activityIdFor } from "./service";

const chinese = [{ id: "cm-chinese", title: "Chinese practice" }];
const two = [
  { id: "cm-run", title: "Running" },
  { id: "cm-gym", title: "Gym session" },
];

describe("activityIdFor", () => {
  it("keeps a real id", () => expect(activityIdFor("cm-gym", two)).toBe("cm-gym"));
  it("maps a title the model wrote instead of the id", () => {
    expect(activityIdFor("Chinese practice", chinese)).toBe("cm-chinese");
    expect(activityIdFor("gym-session", two)).toBe("cm-gym");
  });
  it("falls back to a single-activity plan's activity", () => expect(activityIdFor("Mandarin", chinese)).toBe("cm-chinese"));
  it("leaves an unknown name alone when there are several activities, so validation rejects it", () =>
    expect(activityIdFor("Swimming", two)).toBe("Swimming"));
});
