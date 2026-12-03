export interface Account {
  userId: string;
  name: string;
  email: string | null;
  imageUrl: string | null;
}
/** An account this device can sign back into without asking for credentials. */
export interface RememberedAccount extends Account {
  switchToken: string;
}
export interface Session {
  userId: string | null;
  isLoaded: boolean;
  isSignedIn: boolean;
  /** True when the app opened from a cached session because Clerk was offline or slow. */
  isOfflineAuth?: boolean;
  /** True when boot has waited several seconds without Clerk or a cached session. */
  bootStalled?: boolean;
  /** The active account first, then the others remembered on this device. */
  accounts: Account[];
  switchAccount: (userId: string) => Promise<void>;
  /** Keeps the active account on this device and opens sign-in for another one. */
  addAccount: () => Promise<void>;
  /** Logs out the active account; another remembered account takes over. */
  signOut: () => Promise<void>;
}

export interface SessionBootInput {
  clerkLoaded: boolean;
  clerkSignedIn: boolean;
  clerkUserId: string | null;
  cachedUserId: string | null;
  cachedLoaded: boolean;
  bootTimedOut: boolean;
  rememberedLoaded: boolean;
  switchingTo: string | null;
}

export interface SessionBootState {
  isLoaded: boolean;
  isSignedIn: boolean;
  userId: string | null;
  isOfflineAuth: boolean;
}
/** The parts of a Clerk user that an account row needs. */
export interface UserLike {
  id: string;
  fullName: string | null;
  username: string | null;
  imageUrl: string;
  primaryEmailAddress: { emailAddress: string } | null;
}
