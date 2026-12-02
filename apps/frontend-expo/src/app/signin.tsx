import { isClerkAPIResponseError, useSSO } from "@clerk/expo";
import { useSignInWithApple } from "@clerk/expo/apple";
import { useSignIn, useSignUp } from "@clerk/expo/legacy";
import * as AppleAuthentication from "expo-apple-authentication";
import { Image as ExpoImage } from "expo-image";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useColorScheme,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useSession } from "@/auth/provider";
import { trackSSO } from "@/auth/sso";

type SignUpResource = NonNullable<ReturnType<typeof useSignUp>["signUp"]>;

const SITE = "https://tracking.so";
const ACCENT = "#3b82f6";

const STICKERS = [
  { source: require("../../assets/signin/goal.png"), style: { top: 4, left: 18, transform: [{ rotate: "-14deg" }] } },
  { source: require("../../assets/signin/week.png"), style: { top: 0, right: 22, transform: [{ rotate: "12deg" }] } },
  { source: require("../../assets/signin/circle.png"), style: { bottom: 0, left: 0, transform: [{ rotate: "8deg" }] } },
  { source: require("../../assets/signin/start.png"), style: { bottom: 6, right: 0, transform: [{ rotate: "-10deg" }] } },
] as const;

/** What a new account still has to give Clerk before it exists. */
const FINISH_FIELDS = ["username", "first_name", "last_name", "password"] as const;
type FinishField = (typeof FINISH_FIELDS)[number];

type Step =
  | { kind: "start" }
  | { kind: "code"; email: string; flow: "signIn" | "signUp" }
  | { kind: "finish"; signUp: SignUpResource; fields: FinishField[]; hiddenEmail: boolean };

const errorCode = (error: unknown) =>
  isClerkAPIResponseError(error) ? error.errors[0]?.code : (error as { code?: string } | null)?.code;
const errorMessage = (error: unknown) =>
  (isClerkAPIResponseError(error) && (error.errors[0]?.longMessage || error.errors[0]?.message)) ||
  "Couldn't sign you in. Please try again.";
const cancelled = (error: unknown) => /cancel/i.test(`${errorCode(error) ?? ""} ${error instanceof Error ? error.message : ""}`);

/** Apple "Hide My Email" addresses can't be matched to an account that signed up with a real email. */
const isHiddenEmail = (email?: string | null) => !!email && /@privaterelay\.appleid\.com$/i.test(email);

const suggestUsername = (signUp: SignUpResource) =>
  (signUp.firstName || (isHiddenEmail(signUp.emailAddress) ? "" : signUp.emailAddress?.split("@")[0]) || "")
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 20);

/** Apple, Google or an emailed code. New accounts then pick a username. */
export default function SignIn() {
  const dark = useColorScheme() === "dark";
  const colors = {
    bg: dark ? "#000000" : "#F2F2F7",
    text: dark ? "#FFFFFF" : "#000000",
    secondary: dark ? "#98989F" : "#6C6C70",
    field: dark ? "#1C1C1E" : "#FFFFFF",
    border: dark ? "#38383A" : "#D1D1D6",
  };
  const session = useSession();
  // After "Add account", there is an account to go back to.
  const [previous] = session.accounts;

  const { signIn, setActive, isLoaded } = useSignIn();
  const { signUp } = useSignUp();
  const { startAppleAuthenticationFlow } = useSignInWithApple();
  const { startSSOFlow } = useSSO();

  const [step, setStep] = useState<Step>({ kind: "start" });
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [usePassword, setUsePassword] = useState(false);
  const [answers, setAnswers] = useState<Partial<Record<FinishField, string>>>({});
  const [busy, setBusy] = useState<"apple" | "google" | "email" | "finish" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (kind: NonNullable<typeof busy>, action: () => Promise<void>) => {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (failure) {
      console.warn(`sign-in ${kind} failed`, failure);
      if (!cancelled(failure)) setError(errorMessage(failure));
    } finally {
      setBusy(null);
    }
  };

  /** Signs in when Clerk made a session; otherwise asks for what the new account is missing. */
  const finishOrAsk = async (createdSessionId: string | null | undefined, pending?: SignUpResource | null) => {
    if (createdSessionId) return void (await setActive!({ session: createdSessionId }));
    // Only a verified sign-up that just needs details; a cancelled Apple sheet returns whatever was there before.
    if (pending?.status === "missing_requirements" && pending.unverifiedFields.length === 0) {
      const fields = FINISH_FIELDS.filter((field) => pending.missingFields.includes(field));
      setAnswers({ username: suggestUsername(pending) });
      setStep({ kind: "finish", signUp: pending, fields, hiddenEmail: isHiddenEmail(pending.emailAddress) });
      return;
    }
  };

  const withApple = () =>
    run("apple", async () => {
      const result = await startAppleAuthenticationFlow();
      await finishOrAsk(result.createdSessionId, result.signUp);
    });

  const withGoogle = () =>
    run("google", async () => {
      await trackSSO(
        (async () => {
          const result = await startSSOFlow({ strategy: "oauth_google" });
          if (result.authSessionResult?.type !== "success" && !result.createdSessionId) return false;
          await finishOrAsk(result.createdSessionId, result.signUp);
          return true;
        })(),
      );
    });

  // Known email → sign-in code; new email → sign-up code. Same screen either way.
  const sendCode = async (address: string): Promise<"signIn" | "signUp"> => {
    try {
      const attempt = await signIn!.create({ identifier: address });
      const factor = attempt.supportedFirstFactors?.find((f) => f.strategy === "email_code");
      if (!factor || factor.strategy !== "email_code") throw new Error("Email codes aren't available for this account.");
      await attempt.prepareFirstFactor({ strategy: "email_code", emailAddressId: factor.emailAddressId });
      return "signIn";
    } catch (failure) {
      if (errorCode(failure) !== "form_identifier_not_found") throw failure;
      await signUp!.create({ emailAddress: address });
      await signUp!.prepareEmailAddressVerification({ strategy: "email_code" });
      return "signUp";
    }
  };

  const submitEmail = () =>
    run("email", async () => {
      const address = email.trim();
      const flow = await sendCode(address);
      setCode("");
      setStep({ kind: "code", email: address, flow });
    });

  // Accounts with a password (e.g. the App Review demo account) can skip the emailed code.
  const submitPassword = () =>
    run("email", async () => {
      const attempt = await signIn!.create({ identifier: email.trim(), password });
      if (attempt.status !== "complete") throw new Error("Use the emailed code for this account.");
      setPassword("");
      await setActive!({ session: attempt.createdSessionId });
    });

  const submitCode = (value: string) =>
    step.kind === "code" &&
    run("email", async () => {
      if (step.flow === "signIn") {
        const attempt = await signIn!.attemptFirstFactor({ strategy: "email_code", code: value });
        if (attempt.status !== "complete") throw new Error("Couldn't sign you in. Please try again.");
        await setActive!({ session: attempt.createdSessionId });
      } else {
        const attempt = await signUp!.attemptEmailAddressVerification({ code: value });
        await finishOrAsk(attempt.createdSessionId, attempt);
        if (!attempt.createdSessionId && attempt.status !== "missing_requirements") throw new Error("Couldn't sign you in. Please try again.");
      }
    });

  const resend = () =>
    step.kind === "code" &&
    run("email", async () => {
      const flow = await sendCode(step.email);
      setStep({ ...step, flow });
      setCode("");
    });

  const submitFinish = () =>
    step.kind === "finish" &&
    run("finish", async () => {
      const updated = await step.signUp.update({
        username: answers.username?.trim() || undefined,
        firstName: answers.first_name?.trim() || undefined,
        lastName: answers.last_name?.trim() || undefined,
        password: answers.password || undefined,
      });
      if (updated.createdSessionId) return void (await setActive!({ session: updated.createdSessionId }));
      const fields = FINISH_FIELDS.filter((field) => updated.missingFields.includes(field));
      setStep({ ...step, signUp: updated, fields });
      throw new Error("Almost there. Fill in what's left.");
    });

  const onCodeChange = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 6);
    setCode(digits);
    if (digits.length === 6 && !busy) void submitCode(digits);
  };

  const backToStart = () => {
    setError(null);
    setStep({ kind: "start" });
  };

  const validEmail = /^\S+@\S+\.\S+$/.test(email.trim());
  const input = [styles.input, { backgroundColor: colors.field, borderColor: colors.border, color: colors.text }];

  return (
    <SafeAreaView style={[styles.screen, { backgroundColor: colors.bg }]}>
      <KeyboardAvoidingView behavior="padding" style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" bounces={false}>
          {previous && step.kind === "start" ? (
            <Pressable
              hitSlop={8}
              style={styles.cancel}
              disabled={busy !== null}
              onPress={() => void session.switchAccount(previous.userId).catch((failure) => setError(errorMessage(failure)))}
            >
              <Text style={styles.link}>Cancel</Text>
            </Pressable>
          ) : null}

          <View style={styles.hero}>
            <View style={styles.stickers}>
              {STICKERS.map((sticker, index) => (
                <Image key={index} source={sticker.source} style={[styles.sticker, sticker.style]} />
              ))}
              <Image
                source={require("../../assets/icon.png")}
                style={styles.icon}
                accessibilityLabel="tracking.so"
                accessibilityIgnoresInvertColors
              />
            </View>
            <Text style={[styles.title, { color: colors.text }]}>tracking.so</Text>
            <Text style={[styles.tagline, { color: colors.secondary }]}>
              {step.kind === "finish" ? "One last thing: pick how friends find you." : "Plans you keep, with friends who notice."}
            </Text>
          </View>

          {step.kind === "start" ? (
            <View style={styles.actions}>
              {Platform.OS === "ios" ? (
                <AppleAuthentication.AppleAuthenticationButton
                  buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
                  buttonStyle={
                    dark ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
                  }
                  cornerRadius={14}
                  style={[styles.button, busy !== null && styles.disabled]}
                  onPress={() => !busy && isLoaded && void withApple()}
                />
              ) : null}
              <Pressable
                style={({ pressed }) => [
                  styles.button,
                  styles.outlined,
                  { backgroundColor: colors.field, borderColor: colors.border },
                  (pressed || busy !== null) && styles.disabled,
                ]}
                disabled={busy !== null || !isLoaded}
                onPress={() => void withGoogle()}
              >
                {busy === "google" ? (
                  <ActivityIndicator />
                ) : (
                  <>
                    <ExpoImage source={require("../../assets/google-g.svg")} style={styles.googleIcon} />
                    <Text style={[styles.buttonLabel, { color: colors.text }]}>Continue with Google</Text>
                  </>
                )}
              </Pressable>

              <View style={styles.divider}>
                <View style={[styles.rule, { backgroundColor: colors.border }]} />
                <Text style={[styles.dividerLabel, { color: colors.secondary }]}>or</Text>
                <View style={[styles.rule, { backgroundColor: colors.border }]} />
              </View>

              <TextInput
                key="email"
                value={email}
                onChangeText={setEmail}
                placeholder="you@email.com"
                placeholderTextColor={colors.secondary}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="email"
                textContentType="emailAddress"
                keyboardType="email-address"
                returnKeyType={usePassword ? "next" : "go"}
                onSubmitEditing={() => !usePassword && validEmail && !busy && void submitEmail()}
                editable={busy === null}
                style={input}
                testID="signin-email"
              />
              {usePassword ? (
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Password"
                  placeholderTextColor={colors.secondary}
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="current-password"
                  textContentType="password"
                  returnKeyType="go"
                  editable={busy === null}
                  onSubmitEditing={() => validEmail && password && !busy && void submitPassword()}
                  style={input}
                  testID="signin-password"
                />
              ) : null}
              <PrimaryButton
                label="Continue"
                loading={busy === "email"}
                disabled={!validEmail || (usePassword && !password) || busy !== null || !isLoaded}
                onPress={() => void (usePassword ? submitPassword() : submitEmail())}
              />
              <Pressable
                hitSlop={8}
                disabled={busy !== null}
                onPress={() => {
                  setUsePassword(!usePassword);
                  setPassword("");
                  setError(null);
                }}
              >
                <Text style={[styles.link, { textAlign: "center" }]}>{usePassword ? "Use email code" : "Use password"}</Text>
              </Pressable>
            </View>
          ) : step.kind === "code" ? (
            <View style={styles.actions}>
              <Text style={[styles.hint, { color: colors.secondary }]}>Enter the code we sent to {step.email}</Text>
              <TextInput
                key="code"
                value={code}
                onChangeText={onCodeChange}
                placeholder="000000"
                placeholderTextColor={colors.border}
                keyboardType="number-pad"
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                maxLength={6}
                autoFocus
                style={[input, styles.codeInput]}
              />
              <PrimaryButton
                label="Verify"
                loading={busy === "email"}
                disabled={code.length !== 6 || busy !== null}
                onPress={() => void submitCode(code)}
              />
              <View style={styles.links}>
                <Pressable hitSlop={8} disabled={busy !== null} onPress={backToStart}>
                  <Text style={styles.link}>Use a different email</Text>
                </Pressable>
                <Pressable hitSlop={8} disabled={busy !== null} onPress={() => void resend()}>
                  <Text style={styles.link}>Resend code</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.actions}>
              {step.hiddenEmail ? (
                <View style={[styles.notice, { backgroundColor: colors.field, borderColor: colors.border }]}>
                  <Text style={[styles.noticeText, { color: colors.text }]}>
                    Apple is hiding your email, so this is a new account. Used tracking.so before?
                  </Text>
                  <Pressable hitSlop={8} onPress={backToStart}>
                    <Text style={styles.link}>Sign in the way you did then</Text>
                  </Pressable>
                </View>
              ) : null}
              {step.fields.includes("username") ? (
                <TextInput
                  value={answers.username ?? ""}
                  onChangeText={(value) => setAnswers({ ...answers, username: value.toLowerCase().replace(/\s/g, "") })}
                  placeholder="username"
                  placeholderTextColor={colors.secondary}
                  autoCapitalize="none"
                  autoCorrect={false}
                  textContentType="username"
                  autoFocus
                  style={input}
                  testID="signin-username"
                />
              ) : null}
              {step.fields.includes("first_name") ? (
                <TextInput
                  value={answers.first_name ?? ""}
                  onChangeText={(value) => setAnswers({ ...answers, first_name: value })}
                  placeholder="First name"
                  placeholderTextColor={colors.secondary}
                  textContentType="givenName"
                  style={input}
                />
              ) : null}
              {step.fields.includes("last_name") ? (
                <TextInput
                  value={answers.last_name ?? ""}
                  onChangeText={(value) => setAnswers({ ...answers, last_name: value })}
                  placeholder="Last name"
                  placeholderTextColor={colors.secondary}
                  textContentType="familyName"
                  style={input}
                />
              ) : null}
              {step.fields.includes("password") ? (
                <TextInput
                  value={answers.password ?? ""}
                  onChangeText={(value) => setAnswers({ ...answers, password: value })}
                  placeholder="Password"
                  placeholderTextColor={colors.secondary}
                  secureTextEntry
                  textContentType="newPassword"
                  autoComplete="new-password"
                  style={input}
                />
              ) : null}
              <PrimaryButton
                label="Create account"
                loading={busy === "finish"}
                disabled={busy !== null || step.fields.some((field) => !answers[field]?.trim())}
                onPress={() => void submitFinish()}
              />
            </View>
          )}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          <Text style={[styles.legal, { color: colors.secondary }]}>
            By continuing you agree to our{" "}
            <Text style={styles.legalLink} onPress={() => void WebBrowser.openBrowserAsync(`${SITE}/terms`)}>
              Terms
            </Text>{" "}
            and{" "}
            <Text style={styles.legalLink} onPress={() => void WebBrowser.openBrowserAsync(`${SITE}/privacy`)}>
              Privacy Policy
            </Text>
            .
          </Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function PrimaryButton({ label, loading, disabled, onPress }: { label: string; loading: boolean; disabled: boolean; onPress: () => void }) {
  return (
    <Pressable
      style={({ pressed }) => [styles.button, { backgroundColor: ACCENT }, (pressed || disabled) && styles.disabled]}
      disabled={disabled}
      onPress={onPress}
    >
      {loading ? <ActivityIndicator color="#FFFFFF" /> : <Text style={[styles.buttonLabel, { color: "#FFFFFF" }]}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { flexGrow: 1, width: "100%", maxWidth: 440, alignSelf: "center", paddingHorizontal: 24, paddingBottom: 16 },
  cancel: { alignSelf: "flex-end", paddingTop: 8 },
  hero: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 32, gap: 8 },
  stickers: { width: 240, height: 170, alignItems: "center", justifyContent: "center", marginBottom: 8 },
  sticker: { position: "absolute", width: 64, height: 64 },
  icon: { width: 96, height: 96, borderRadius: 22 },
  title: { fontSize: 32, fontWeight: "800", letterSpacing: -0.5 },
  tagline: { fontSize: 16, lineHeight: 22, textAlign: "center", maxWidth: 300 },
  actions: { gap: 12 },
  button: { height: 52, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
  outlined: { borderWidth: StyleSheet.hairlineWidth },
  disabled: { opacity: 0.5 },
  buttonLabel: { fontSize: 17, fontWeight: "600" },
  googleIcon: { width: 18, height: 18 },
  divider: { flexDirection: "row", alignItems: "center", gap: 12, marginVertical: 4 },
  rule: { flex: 1, height: StyleSheet.hairlineWidth },
  dividerLabel: { fontSize: 14 },
  input: { height: 52, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 16, fontSize: 17 },
  codeInput: { fontSize: 28, fontWeight: "600", letterSpacing: 12, textAlign: "center", fontVariant: ["tabular-nums"] },
  hint: { fontSize: 15, lineHeight: 21, textAlign: "center" },
  notice: { borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, padding: 14, gap: 8 },
  noticeText: { fontSize: 15, lineHeight: 21 },
  links: { flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 4, paddingTop: 4 },
  link: { color: ACCENT, fontSize: 15, fontWeight: "500" },
  error: { color: "#FF453A", fontSize: 14, textAlign: "center", marginTop: 12 },
  legal: { fontSize: 12, lineHeight: 17, textAlign: "center", marginTop: 20 },
  legalLink: { textDecorationLine: "underline" },
});
