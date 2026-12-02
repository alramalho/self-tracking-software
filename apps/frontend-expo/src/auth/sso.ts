/**
 * The Google sign-in started on the sign-in screen, while it's running in this JS process. The sso-callback
 * route uses it to tell "the sign-in screen is finishing this" from "the app was restarted mid-flow".
 */
let current: Promise<boolean> | null = null;

export function trackSSO(flow: Promise<boolean>) {
  current = flow;
  void flow.catch(() => false).finally(() => {
    if (current === flow) current = null;
  });
  return flow;
}

export const ssoInFlight = () => current !== null;

/** true when the running flow ended with a session. */
export const waitForSSO = () => (current ?? Promise.resolve(false)).catch(() => false);
