import assert from "node:assert/strict";
import test from "node:test";

import {
  allEmojis,
  emojiLabel,
  emojiSections,
  parseRecentEmojis,
  rememberEmoji,
  searchEmojis,
} from "@tsw/prisma/emoji";
import { applyPendingReactions, withReactions } from "../src/features/timeline/reactions/cache";
import { EMOJI_COLUMNS, emojiRows } from "../src/features/timeline/reactions/rows";

test("the full list has every group except skin-tone pieces", () => {
  assert.ok(allEmojis().length > 1800);
  assert.deepEqual(
    emojiSections().map((s) => s.title),
    ["Smileys", "People", "Animals & nature", "Food & drink", "Travel & places", "Activities", "Objects", "Symbols", "Flags"],
  );
  assert.equal(emojiLabel("💪"), "flexed biceps");
});

test("search puts the obvious reaction first", () => {
  assert.equal(searchEmojis("fire")[0], "🔥");
  assert.equal(searchEmojis("muscle")[0], "💪");
  assert.equal(searchEmojis("run")[0], "🏃");
  assert.equal(searchEmojis("party")[0], "🥳");
  assert.equal(searchEmojis("Brazil")[0], "🇧🇷");
  assert.ok(searchEmojis("heart").slice(0, 5).includes("❤️"));
  assert.deepEqual(searchEmojis("thumbs up").slice(0, 1), ["👍"]);
  assert.deepEqual(searchEmojis("zzzqq"), []);
  assert.deepEqual(searchEmojis("   "), []);
});

test("recent emojis keep the newest first, once, up to 16", () => {
  assert.deepEqual(rememberEmoji(["🔥", "💪"], "💪"), ["💪", "🔥"]);
  const many = Array.from({ length: 16 }, (_, i) => String(i));
  assert.equal(rememberEmoji(many, "🎉").length, 16);
  assert.deepEqual(parseRecentEmojis('["🔥", 3, "💪"]'), ["🔥", "💪"]);
  assert.deepEqual(parseRecentEmojis("not json"), []);
  assert.deepEqual(parseRecentEmojis(null), []);
});

test("the sheet lists Recent first and splits rows of eight", () => {
  const rows = emojiRows("", ["💪"]);
  assert.deepEqual(rows[0], { kind: "header", key: "recent-title", title: "Recent" });
  assert.deepEqual(rows[1], { kind: "emojis", key: "recent-0", emojis: ["💪"] });
  assert.equal(rows[2]?.kind === "header" && rows[2].title, "Smileys");
  for (const row of rows) if (row.kind === "emojis") assert.ok(row.emojis.length <= EMOJI_COLUMNS);
  assert.ok(emojiRows("muscle", []).every((row) => row.kind === "emojis"));
});

const me = { id: "me", username: "me" };

test("a tap shows at once: add appends mine, remove takes mine away", () => {
  const server = [{ emoji: "🔥", userId: "friend" }, { emoji: "🚀", userId: "me" }];
  const added = applyPendingReactions(server, [{ key: 1, emoji: "🔥", operation: "add" }], me);
  assert.equal(added.filter((r) => r.emoji === "🔥").length, 2);
  const removed = applyPendingReactions(server, [{ key: 2, emoji: "🚀", operation: "remove" }], me);
  assert.deepEqual(removed, [{ emoji: "🔥", userId: "friend" }]);
  const both = applyPendingReactions(
    server,
    [
      { key: 3, emoji: "💪", operation: "add" },
      { key: 4, emoji: "💪", operation: "remove" },
    ],
    me,
  );
  assert.deepEqual(both, server);
  assert.equal(applyPendingReactions(server, [], me), server);
});

test("a saved reaction is written into every cached copy and nothing else changes", () => {
  const other = { id: "e2", reactions: [] };
  const timeline = {
    pages: [{ entries: [{ id: "e1", reactions: [] }, other] }],
    profile: { activityEntries: [{ id: "e1", reactions: [] }] },
  };
  const fresh = [{ emoji: "💪", userId: "me" }];
  const patched = withReactions(timeline, "e1", fresh);
  assert.notEqual(patched, timeline);
  assert.deepEqual(patched.pages[0]!.entries[0]!.reactions, fresh);
  assert.deepEqual(patched.profile.activityEntries[0]!.reactions, fresh);
  assert.equal(patched.pages[0]!.entries[1], other);
  assert.equal(withReactions(timeline, "missing", fresh), timeline);
});
