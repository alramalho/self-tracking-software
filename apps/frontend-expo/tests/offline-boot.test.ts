import assert from "node:assert/strict";
import test from "node:test";
import { resolveSessionBoot } from "../src/auth/cachedSession";

test("resolveSessionBoot boots into cached signed-in session when Clerk stalls on bad internet", () => {
  const waiting = resolveSessionBoot({
    clerkLoaded: false,
    clerkSignedIn: false,
    clerkUserId: null,
    cachedUserId: "user_123",
    cachedLoaded: true,
    bootTimedOut: false,
    rememberedLoaded: true,
    switchingTo: null,
  });
  assert.equal(waiting.isLoaded, false);

  const offlineBoot = resolveSessionBoot({
    clerkLoaded: false,
    clerkSignedIn: false,
    clerkUserId: null,
    cachedUserId: "user_123",
    cachedLoaded: true,
    bootTimedOut: true,
    rememberedLoaded: false,
    switchingTo: null,
  });
  assert.deepEqual(offlineBoot, {
    isLoaded: true,
    isSignedIn: true,
    userId: "user_123",
    isOfflineAuth: true,
  });
});

test("resolveSessionBoot hands over seamlessly once Clerk loads", () => {
  const signedIn = resolveSessionBoot({
    clerkLoaded: true,
    clerkSignedIn: true,
    clerkUserId: "user_123",
    cachedUserId: "user_123",
    cachedLoaded: true,
    bootTimedOut: true,
    rememberedLoaded: true,
    switchingTo: null,
  });
  assert.deepEqual(signedIn, {
    isLoaded: true,
    isSignedIn: true,
    userId: "user_123",
    isOfflineAuth: false,
  });

  const revoked = resolveSessionBoot({
    clerkLoaded: true,
    clerkSignedIn: false,
    clerkUserId: null,
    cachedUserId: "user_123",
    cachedLoaded: true,
    bootTimedOut: true,
    rememberedLoaded: true,
    switchingTo: null,
  });
  assert.deepEqual(revoked, {
    isLoaded: true,
    isSignedIn: false,
    userId: null,
    isOfflineAuth: false,
  });
});

test("resolveSessionBoot does not fake sign-in when no cached user exists or during account switch", () => {
  const freshDevice = resolveSessionBoot({
    clerkLoaded: false,
    clerkSignedIn: false,
    clerkUserId: null,
    cachedUserId: null,
    cachedLoaded: true,
    bootTimedOut: true,
    rememberedLoaded: true,
    switchingTo: null,
  });
  assert.equal(freshDevice.isLoaded, false);
  assert.equal(freshDevice.isSignedIn, false);

  const switching = resolveSessionBoot({
    clerkLoaded: true,
    clerkSignedIn: true,
    clerkUserId: "user_123",
    cachedUserId: "user_123",
    cachedLoaded: true,
    bootTimedOut: true,
    rememberedLoaded: true,
    switchingTo: "user_456",
  });
  assert.equal(switching.isLoaded, false);
});
