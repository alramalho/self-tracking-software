import { useAuth } from "@clerk/expo";
import { useSignIn, useSignUp } from "@clerk/expo/legacy";
import { Redirect, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, View, useColorScheme } from "react-native";
import { ssoInFlight, waitForSSO } from "@/auth/sso";

/**
 * Where Google sends people back (trackingso://sso-callback). On iOS the auth session swallows that URL,
 * but on Android it also arrives as a deep link and Expo Router opens this route ("Unmatched Route" before
 * it existed). Normally the sign-in screen's startSSOFlow finishes the job and we just wait for the session.
 * If Android killed the app while the browser was open, nothing is waiting any more: finish the sign-in here
 * from the URL's rotating_token_nonce, the same way startSSOFlow would have.
 */
export default function SSOCallback() {
  const dark = useColorScheme() === "dark";
  const { isLoaded, isSignedIn } = useAuth();
  const { signIn, setActive, isLoaded: signInLoaded } = useSignIn();
  const { signUp, isLoaded: signUpLoaded } = useSignUp();
  const params = useLocalSearchParams<{ rotating_token_nonce?: string; created_session_id?: string }>();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isLoaded || isSignedIn || !signInLoaded || !signUpLoaded) return;
    let cancelled = false;
    void (async () => {
      try {
        if (ssoInFlight()) {
          // The sign-in screen is finishing it (and reports its own errors); go back there if it ends without a session.
          const signedIn = await waitForSSO();
          if (!signedIn && !cancelled) setFailed(true);
          return;
        }
        if (!params.rotating_token_nonce) throw new Error("no rotating_token_nonce in callback");
        await signIn.reload({ rotatingTokenNonce: params.rotating_token_nonce });
        if (signIn.firstFactorVerification.status === "transferable") await signUp.create({ transfer: true });
        const session = signUp.createdSessionId ?? signIn.createdSessionId ?? params.created_session_id;
        if (!session) throw new Error(`no session after callback (sign-in ${signIn.status}, sign-up ${signUp.status})`);
        await setActive({ session });
      } catch (error) {
        if (cancelled) return;
        setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoaded, isSignedIn, signInLoaded, signUpLoaded]);

  // Not signed in after it all → back to the sign-in screen (the guard there handles the rest).
  if (isSignedIn) return <Redirect href="/" />;
  if (failed) return <Redirect href="/signin" />;
  return (
    <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: dark ? "#000000" : "#F2F2F7" }}>
      <ActivityIndicator />
    </View>
  );
}
