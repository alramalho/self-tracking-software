import { goBack } from "@/core/navigation";
import {
  Reveal,
  RevealContext,
  useRevealViewport,
} from "@/components/reveal/Reveal";
import { useRefresh } from "@/data/useRefresh";
import { useMemo, useState } from "react";
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  View,
} from "react-native";
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  LinearTransition,
  useReducedMotion,
} from "react-native-reanimated";
import { router } from "expo-router";
import { buildUnifiedProfileSummary } from "@tsw/prisma/profile-pace";
import { Text } from "@/components/typography/Text";
import { ChevronLeft } from "lucide-react-native";
import { ProfileGlow } from "@/components/ProfileGlow";
import { radii } from "@/components/radii";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  IconButton,
  Copy,
  Panel,
  Status,
  s,
  useColors,
} from "@/components/ui";
import {
  useCurrentUser,
  useProfile,
  useEntries,
  usePlans,
  useActivities,
  useTimeline,
} from "@/data/queries";
import { Heatmap } from "../plans/Heatmap";
import { FeedCard } from "../timeline/FeedCard";
import { EntryEditor } from "../activities/EntryEditor";
import { CheckinsCard, HealthCard } from "./PrivateCards";
import { ProfileHeader } from "./ProfileHeader";
import { ProfilePlanCard } from "./ProfilePlanCard";
import type { ActivityEntry, User } from "@/core/types";
import type { ProfileRow, ProfileScreenProps } from "./types";

export default function ProfileScreen({ username }: ProfileScreenProps) {
  const current = useCurrentUser();
  const own = !username || username === current.data?.username;
  const profile = useProfile(!own && current.data ? username : undefined);
  const myEntries = useEntries(own);
  const myActivities = useActivities(own);
  const myPlans = usePlans(own);
  const timeline = useTimeline();
  const [tab, setTab] = useState<"plans" | "history">("plans");
  const [selectedPlanId, setSelectedPlanId] = useState<string>();
  const [editing, setEditing] = useState<ActivityEntry>();
  const c = useColors();
  const reducedMotion = useReducedMotion();
  const reveal = useRevealViewport();
  const user = useMemo<User | undefined>(
    () =>
      own && current.data
        ? {
            ...current.data,
            plans: myPlans.data ?? [],
            activities: myActivities.data ?? [],
            activityEntries: myEntries.data ?? [],
            achievementPosts: [
              ...new Map(
                (
                  timeline.data?.pages.flatMap(
                    (p) => p.achievementPosts ?? [],
                  ) ?? []
                )
                  .filter((p) => p.user.id === current.data.id)
                  .map((p) => [p.id, p]),
              ).values(),
            ],
          }
        : profile.data,
    [
      own,
      current.data,
      myPlans.data,
      myActivities.data,
      myEntries.data,
      timeline.data,
      profile.data,
    ],
  );
  const entries = useMemo(
    () => (user?.activityEntries ?? []).filter((e) => !e.deletedAt),
    [user?.activityEntries],
  );
  // Someone else's profile sends 40 detailed entries (history) plus a light full history,
  // so their plan grids and weekly pace can look back as far as yours do.
  const gridEntries = useMemo(
    () => [
      ...new Map(
        [...(user?.gridEntries ?? []), ...entries].map((e) => [e.id, e]),
      ).values(),
    ],
    [user?.gridEntries, entries],
  );
  const activePlans = useMemo(
    () =>
      (user?.plans ?? [])
        .filter(
          (p) =>
            !p.deletedAt &&
            !p.archivedAt &&
            (!p.finishingDate || new Date(p.finishingDate) > new Date()),
        )
        .sort(
          (a, b) =>
            (a.sortOrder ?? 999) - (b.sortOrder ?? 999) ||
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        ),
    [user?.plans],
  );
  const selectedPlan = useMemo(
    () => activePlans.find((plan) => plan.id === selectedPlanId),
    [activePlans, selectedPlanId],
  );
  const unified = useMemo(
    () => buildUnifiedProfileSummary(user?.activities ?? [], gridEntries),
    [user?.activities, gridEntries],
  );
  const rows = useMemo<ProfileRow[]>(() => {
    if (!user) return [];
    if (tab === "history") {
      const history = [
        ...[...new Map(entries.map((e) => [e.id, e])).values()].map(
          (entry) => ({
            id: `activity-${entry.id}`,
            date: new Date(entry.datetime).getTime(),
            entry,
            activity:
              user.activities?.find((a) => a.id === entry.activityId) ??
              entry.activity,
            user,
          }),
        ),
        ...(user.achievementPosts ?? []).map((achievement) => ({
          id: `achievement-${achievement.id}`,
          date: new Date(achievement.createdAt).getTime(),
          achievement,
        })),
      ].sort((a, b) => b.date - a.date);
      return history.map((item) => ({ type: "history", id: item.id, item }));
    }
    const items: ProfileRow[] = [];
    if (activePlans.length) {
      items.push({ id: "profile-plans", type: "plans", plans: activePlans });
    }
    if (unified.activities.length || activePlans.length) {
      items.push({
        id: "profile-activity-grid",
        type: "activity-grid",
        activities: unified.activities,
        activeDaysLast4Weeks: unified.activeDaysLast4Weeks,
      });
    }
    return items;
  }, [user, entries, tab, activePlans, unified]);
  const { refresh, refreshing } = useRefresh(
    ...(own
      ? [
          "current-user",
          "activity-entries",
          "plans",
          "activities",
          "timeline",
          "rankings",
        ]
      : ["current-user", "profile", "rankings"]),
  );
  return (
    <RevealContext.Provider value={reveal}>
      <SafeAreaView
        testID="profile-screen"
        collapsable={false}
        edges={
          own && Platform.OS === "ios"
            ? ["left", "right"]
            : ["top", "left", "right"]
        }
        style={{ flex: 1, backgroundColor: c.bg }}
      >
        <ProfileGlow />
        {!own && (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: 16,
              paddingVertical: 8,
            }}
          >
            <IconButton label="Back" icon={ChevronLeft} onPress={goBack} />
            <Text
              style={{
                fontSize: 18,
                fontWeight: "600",
                color: c.text,
                marginLeft: 8,
              }}
            >
              Profile
            </Text>
          </View>
        )}
        <FlatList<ProfileRow>
          onScroll={reveal.check}
          onContentSizeChange={reveal.check}
          scrollEventThrottle={100}
          alwaysBounceVertical
          contentInsetAdjustmentBehavior="automatic"
          data={rows}
          keyExtractor={(row) => row.id}
          contentContainerStyle={s.screen}
          initialNumToRender={4}
          maxToRenderPerBatch={4}
          windowSize={7}
          ItemSeparatorComponent={() => <View style={{ height: 14 }} />}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={refresh}
              tintColor={c.accent}
            />
          }
          ListHeaderComponent={
            <View style={{ gap: 14, marginBottom: 14 }}>
              <Status
                loading={!user && (current.isPending || profile.isPending)}
                error={
                  own
                    ? (current.error ?? myPlans.error ?? myEntries.error)
                    : profile.error
                }
                retry={refresh}
              />
              {user && (
                <>
                  <Reveal id={`profile-header-${user.id}`}>
                    <ProfileHeader
                      user={user}
                      own={own}
                      current={current.data}
                    />
                  </Reveal>
                  {own && (
                    // Only on your own profile: compact 2-up private tiles so plans + activity stay above the fold.
                    <Reveal
                      id="profile-private"
                      delay={40}
                      style={{ flexDirection: "row", gap: 10 }}
                    >
                      <CheckinsCard />
                      <HealthCard />
                    </Reveal>
                  )}
                  <View
                    accessibilityRole="tablist"
                    style={{
                      flexDirection: "row",
                      backgroundColor: c.soft,
                      borderRadius: 24,
                      padding: 4,
                      gap: 4,
                      marginTop: 4,
                    }}
                  >
                    {(["plans", "history"] as const).map((value) => {
                      const active = tab === value;
                      const label = value === "plans" ? "Overview" : "History";
                      return (
                        <Pressable
                          key={value}
                          accessibilityRole="tab"
                          testID={`profile-tab-${value}`}
                          accessibilityLabel={label}
                          accessibilityState={{ selected: active }}
                          onPress={() => setTab(value)}
                          style={{
                            flex: 1,
                            minHeight: 40,
                            alignItems: "center",
                            justifyContent: "center",
                            borderRadius: 20,
                            backgroundColor: active ? c.card : "transparent",
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 14,
                              fontWeight: "600",
                              color: active ? c.text : c.muted,
                            }}
                          >
                            {label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </>
              )}
            </View>
          }
          renderItem={({ item, index }) => {
            const itemEntering = reducedMotion
              ? undefined
              : FadeInDown.delay(
                  item.type === "history"
                    ? Math.min(index, 6) * 45
                    : item.type === "activity-grid"
                      ? 80
                      : 0,
                )
                  .duration(240)
                  .withInitialValues({ opacity: 0, transform: [{ translateY: 10 }] });
            const itemExiting = reducedMotion ? undefined : FadeOut.duration(140);
            const gridKey = selectedPlan?.id ?? "all";
            return (
              <Animated.View
                entering={itemEntering}
                exiting={itemExiting}
                layout={reducedMotion ? undefined : LinearTransition.duration(220)}
              >
                {item.type === "plans" ? (
                  <View style={{ gap: 10 }}>
                    {item.plans.map((plan, planIndex) => (
                      <Animated.View
                        key={plan.id}
                        entering={
                          reducedMotion
                            ? undefined
                            : FadeInDown.delay(Math.min(planIndex, 5) * 40)
                                .duration(240)
                                .withInitialValues({
                                  opacity: 0,
                                  transform: [{ translateY: 8 }],
                                })
                        }
                      >
                        <ProfilePlanCard
                          plan={plan}
                          entries={gridEntries}
                          own={own}
                          selected={selectedPlan?.id === plan.id}
                          onPress={() =>
                            setSelectedPlanId((currentId) =>
                              currentId === plan.id ? undefined : plan.id,
                            )
                          }
                        />
                      </Animated.View>
                    ))}
                  </View>
                ) : item.type === "activity-grid" ? (
                  <Panel
                    testID="profile-activity-grid"
                    style={{
                      borderRadius: radii.card,
                      padding: 16,
                      gap: 12,
                    }}
                  >
                    <Animated.View
                      key={`header-${gridKey}`}
                      entering={reducedMotion ? undefined : FadeIn.duration(200)}
                      exiting={reducedMotion ? undefined : FadeOut.duration(120)}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 8,
                      }}
                    >
                      <Text
                        numberOfLines={1}
                        style={{
                          flex: 1,
                          fontSize: 16,
                          fontWeight: "600",
                          color: c.text,
                        }}
                      >
                        {selectedPlan
                          ? `${selectedPlan.emoji || "🎯"} ${selectedPlan.goal}`
                          : "Activity"}
                      </Text>
                      {selectedPlan ? (
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 12,
                          }}
                        >
                          {own && (
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel={`Open ${selectedPlan.goal}`}
                              onPress={() =>
                                router.push({
                                  pathname: "/(tabs)/plans",
                                  params: { selectedPlan: selectedPlan.id },
                                })
                              }
                            >
                              <Text
                                style={{
                                  fontSize: 13,
                                  fontWeight: "600",
                                  color: c.accent,
                                }}
                              >
                                Open
                              </Text>
                            </Pressable>
                          )}
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Show all activities"
                            onPress={() => setSelectedPlanId(undefined)}
                          >
                            <Text
                              style={{
                                fontSize: 13,
                                fontWeight: "600",
                                color: c.muted,
                              }}
                            >
                              All
                            </Text>
                          </Pressable>
                        </View>
                      ) : (
                        <Text
                          style={{
                            fontSize: 13,
                            color: c.muted,
                            fontVariant: ["tabular-nums"],
                          }}
                        >
                          {item.activeDaysLast4Weeks}{" "}
                          {item.activeDaysLast4Weeks === 1
                            ? "active day"
                            : "active days"}{" "}
                          · 4 wks
                        </Text>
                      )}
                    </Animated.View>
                    <Animated.View
                      key={`grid-${gridKey}`}
                      entering={reducedMotion ? undefined : FadeIn.duration(220)}
                      exiting={reducedMotion ? undefined : FadeOut.duration(130)}
                    >
                      <Heatmap
                        activities={
                          selectedPlan
                            ? (selectedPlan.activities ?? [])
                            : item.activities
                        }
                        entries={gridEntries}
                        plan={selectedPlan}
                        compact
                        unified
                        onEntryPress={own ? setEditing : undefined}
                        premium={current.data?.planType === "PLUS"}
                      />
                    </Animated.View>
                  </Panel>
                ) : (
                  <FeedCard item={item.item} />
                )}
              </Animated.View>
            );
          }}
          ListEmptyComponent={
            user ? (
              <Copy muted>
                {tab === "plans"
                  ? own
                    ? "You haven't created any plans yet."
                    : `${user.name} hasn't got any public plans available.`
                  : own
                    ? "You haven't posted any activity or achievement yet."
                    : `${user.name} hasn't posted anything yet.`}
              </Copy>
            ) : null
          }
        />
        {editing && (
          <EntryEditor entry={editing} onClose={() => setEditing(undefined)} />
        )}
      </SafeAreaView>
    </RevealContext.Provider>
  );
}
