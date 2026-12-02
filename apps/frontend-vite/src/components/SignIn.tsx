import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/contexts/auth";
import { Capacitor } from "@capacitor/core";
import { SignIn as ClerkSignIn } from "@clerk/clerk-react";
import { useState } from "react";

interface SignInProps {
  forceRedirectUrl?: string;
  onSuccess?: () => void;
}

export const SignIn: React.FC<SignInProps> = ({
  forceRedirectUrl = "/",
  onSuccess,
}) => {
  const { signInWithGoogle, signInWithApple } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showEmailSignIn, setShowEmailSignIn] = useState(false);
  const isNative = Capacitor.isNativePlatform();

  const runNativeSignIn = async (provider: "google" | "apple") => {
    setIsLoading(true);
    setError(null);
    try {
      await (provider === "google" ? signInWithGoogle() : signInWithApple());
      onSuccess?.();
    } catch (signInError) {
      console.error(`${provider} sign in failed`, signInError);
      setError("Failed to sign in. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="w-full max-w-md mx-auto space-y-4">
      {isNative && !showEmailSignIn ? (
        <Card>
          <CardHeader className="space-y-1">
            <CardTitle className="text-2xl font-bold">Welcome back</CardTitle>
            <CardDescription>Sign in to your account to continue</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Button
              onClick={() => runNativeSignIn("google")}
              disabled={isLoading}
              className="w-full"
              variant="outline"
              size="lg"
            >
              Continue with Google
            </Button>
            {Capacitor.getPlatform() === "ios" && (
              <Button
                onClick={() => runNativeSignIn("apple")}
                disabled={isLoading}
                className="w-full"
                variant="outline"
                size="lg"
              >
                Continue with Apple
              </Button>
            )}
            {error && <p className="text-sm text-destructive text-center">{error}</p>}
            <Button
              type="button"
              onClick={() => setShowEmailSignIn(true)}
              disabled={isLoading}
              className="w-full"
              variant="ghost"
            >
              Sign in with email
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {isNative && (
            <Button
              type="button"
              onClick={() => setShowEmailSignIn(false)}
              variant="ghost"
              className="w-full"
            >
              Back to sign-in options
            </Button>
          )}
          <ClerkSignIn
            routing="hash"
            fallbackRedirectUrl={forceRedirectUrl}
            appearance={
              isNative
                ? {
                    elements: {
                      rootBox: { width: "100%" },
                      cardBox: { width: "100%", maxWidth: "100%" },
                      socialButtons: { display: "none" },
                      dividerRow: { display: "none" },
                    },
                  }
                : {
                    // Apple sign-in is native-only (no web Services ID).
                    elements: {
                      socialButtonsIconButton__apple: { display: "none" },
                      socialButtonsBlockButton__apple: { display: "none" },
                    },
                  }
            }
          />
        </>
      )}
    </div>
  );
};
