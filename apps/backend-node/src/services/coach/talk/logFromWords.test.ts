import { describe, expect, it } from "vitest";
import { keepSure, plainSubset } from "./logFromWords";

const session = (over: object = {}) => ({
  activityId: "chinese",
  title: "Chinese",
  measure: "minutes",
  quantity: 60,
  date: "2026-11-27",
  confidence: 0.95,
  ...over,
});

describe("keepSure", () => {
  it("shows the card when the extractor and Jev are both sure", () => {
    expect(keepSure([session(), session({ date: "2026-11-26" })], 0.97)).toHaveLength(2);
  });

  it("all or nothing: one doubtful session hides the whole card", () => {
    expect(keepSure([session(), session({ date: "2026-11-26", confidence: 0.6 })], 0.97)).toEqual([]);
    expect(keepSure([session(), session({ date: "2026-11-25", estimatedFrom: "30 minutes" })], 0.97)).toEqual([]);
  });

  it("Jev doubting the list, or not answering, hides it", () => {
    expect(keepSure([session()], 0.4)).toEqual([]);
    expect(keepSure([session()], 0)).toEqual([]);
  });

  it("plainly said sessions need less from Jev, the others the full bar", () => {
    expect(keepSure([session({ confidence: 0.95 })], 0.65)).toHaveLength(1);
    expect(keepSure([session({ confidence: 0.85 })], 0.65)).toEqual([]);
  });
});

describe("plainSubset", () => {
  it("keeps the plainly said sessions when a guessed one sank the list (owner, 1 Dec 2026)", () => {
    const monday = session({ activityId: "gym", date: "2026-11-30", quantity: 1, confidence: 0.95 });
    const thursday = session({ activityId: "gym", date: "2026-11-26", quantity: 1, confidence: 0.85 });
    expect(plainSubset([monday, thursday])).toEqual([monday]);
  });

  it("no second check when every session is plain, or none is", () => {
    expect(plainSubset([session(), session({ date: "2026-11-26" })])).toEqual([]);
    expect(plainSubset([session({ confidence: 0.85 })])).toEqual([]);
    expect(plainSubset([session({ estimatedFrom: "30 minutes" }), session({ confidence: 0.8 })])).toEqual([]);
  });
});
