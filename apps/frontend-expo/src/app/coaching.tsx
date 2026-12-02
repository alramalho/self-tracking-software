import { useMutation, useQuery } from "@tanstack/react-query";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { X } from "lucide-react-native";
import { useState } from "react";
import { Pressable, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { InterviewFacts } from "@tsw/prisma/follow-through";
import { Text } from "@/components/typography/Text";
import { Status, useColors } from "@/components/ui";
import { useCurrentUser, usePlans } from "@/data/queries";
import { buyApplePlan, loadApplePlans, restoreApplePurchases } from "@/features/billing/apple";
import { OnboardingButton } from "@/features/onboarding/interview/OnboardingButton";
import { Paywall, paywallCta, renewalLine } from "@/features/onboarding/Paywall";
import type { CoachingPlan } from "@/features/onboarding/types";

/**
 * Coaching for people who said "free for now" in onboarding: the same App Store plans, any time,
 * from the Coach tab. (iOS only; the web sells coaching through its own checkout.)
 */
export default function CoachingPaywall() {
  const c = useColors();
  const user = useCurrentUser();
  const plans = usePlans();
  const offer = useQuery({ queryKey: ["coaching-offer", "app-store"], queryFn: loadApplePlans });
  const [planId, setPlanId] = useState<CoachingPlan["id"]>();
  const [note, setNote] = useState<string | null>(null);
  const options = offer.data ?? [];
  const selected = options.find((plan) => plan.id === planId) ?? options[0];
  const paid = !!user.data?.planType && user.data.planType !== "FREE";

  // The paywall leads with the person's own goal: their newest active plan.
  const plan = plans.data?.find((item) => !item.archivedAt && !item.deletedAt);
  const facts = {
    goal: plan?.goal ?? "Your plans, kept",
    emoji: plan?.emoji ?? "🎯",
    goalReason: plan?.goalReason ?? "",
  } as InterviewFacts;

  const done = async () => {
    await user.refetch();
    router.back();
  };
  const buy = useMutation({
    mutationFn: async () => {
      setNote(null);
      const result = await buyApplePlan(selected!.productId!);
      if (result === "purchased") return done();
      if (result === "pending") setNote("Your purchase is waiting for approval. Coaching turns on once the App Store confirms it.");
    },
  });
  const restore = useMutation({
    mutationFn: async () => {
      setNote(null);
      if (await restoreApplePurchases()) return done();
      setNote("No coaching subscription found for this Apple ID.");
    },
  });

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: 16, paddingTop: 4 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={12} onPress={() => router.back()}>
          <X size={24} color={c.muted} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: 8, gap: 18, maxWidth: 520, width: "100%", alignSelf: "center" }}>
        {paid ? (
          <Text style={{ color: c.text, fontSize: 17, textAlign: "center" }}>Coaching is on. Turn it on per plan in the Coach tab.</Text>
        ) : selected ? (
          <Paywall facts={facts} plans={options} selected={selected.id} onSelect={setPlanId} />
        ) : null}
        <Status loading={offer.isLoading} error={offer.error ?? buy.error ?? restore.error} />
        {note ? <Text style={{ color: c.muted, fontSize: 13, textAlign: "center" }}>{note}</Text> : null}
      </ScrollView>
      {!paid && selected ? (
        <View style={{ paddingHorizontal: 20, paddingBottom: 8, gap: 10, maxWidth: 520, width: "100%", alignSelf: "center" }}>
          <Text testID="paywall-renewal" style={{ color: c.muted, fontSize: 12, lineHeight: 16, textAlign: "center" }}>
            {renewalLine(selected)}
          </Text>
          <OnboardingButton
            label={paywallCta(selected)}
            busy={buy.isPending}
            disabled={restore.isPending}
            onPress={() => buy.mutate()}
          />
          <View style={{ flexDirection: "row", justifyContent: "center", gap: 24 }}>
            {(
              [
                ["Terms", () => void WebBrowser.openBrowserAsync("https://tracking.so/terms")],
                ["Restore", () => restore.mutate()],
                ["Privacy", () => void WebBrowser.openBrowserAsync("https://tracking.so/privacy")],
              ] as const
            ).map(([label, onPress]) => (
              <Pressable key={label} accessibilityRole="link" disabled={buy.isPending || restore.isPending} onPress={onPress}>
                <Text style={{ color: c.muted, fontSize: 12 }}>{label}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={{ color: c.muted, fontSize: 11, lineHeight: 16, textAlign: "center" }}>
            Payment is charged to your Apple ID. The subscription renews automatically unless you cancel it at least 24
            hours before the period ends, in your App Store subscriptions.
          </Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}
