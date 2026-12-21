import { AchievementBadge } from "./AchievementBadge";
import { useState } from "react";
import { Image, Pressable, View } from "react-native";
import { Text } from "@/components/typography/Text";
import Svg, { Path } from "react-native-svg";
import { EllipsisVertical } from "lucide-react-native";
import { router } from "expo-router";
import { useMutation } from "@tanstack/react-query";
import {
  Button,
  Copy,
  Sheet,
  Status,
  useColors,
  s,
} from "@/components/ui";
import { goBack, openProfile } from "@/core/navigation";
import { useAction } from "@/data/queries";
import { api } from "@/data/api";
import { formatWeeklyPace, weeklyPace } from "@/features/activities/recency";
import { friendsOf, profileStats } from "./model";
import type { ProfileDetail, ProfileHeaderProps } from "./types";
import { useRankings } from "./rankings";
import { ProgressSheet } from "./ProgressSheet";
import {
  ReportSheet,
  personLabel,
  showActions,
  useBlockUser,
} from "@/features/safety/Safety";
import type { ReportTarget } from "@/features/safety/types";

export function ProfileHeader({ user, own, current }: ProfileHeaderProps) {
  const c = useColors();
  const stats = profileStats(user);
  const rankings = useRankings();
  const pointsRank = rankings.data?.pointsRanking.find(
    (person) => person.username === user.username,
  )?.rank;
  const streaksRank = rankings.data?.streaksRanking.find(
    (person) => person.username === user.username,
  )?.rank;
  const friends = friendsOf(user);
  const [detail, setDetail] = useState<ProfileDetail>();
  const [report, setReport] = useState<ReportTarget>();
  const blockUser = useBlockUser();
  const color = c.dark ? stats.level.dark : stats.level.light;
  const levelBadgeColors: Record<string, [string, string]> = {
    New: ["#99a1af", "#6a7282"],
    Bronze: ["#d97706", "#fe9a00"],
    Silver: ["#64748b", "#cbd5e1"],
    Gold: ["#ca8a04", "#facc15"],
    Platinum: ["#475569", "#94a3b8"],
    Diamond: ["#0891b2", "#22d3ee"],
  };
  const verifiedColor =
    levelBadgeColors[stats.level.name]?.[c.dark ? 1 : 0] ?? color;
  const allActivityIds = (user.activities ?? [])
    .filter((a) => !a.deletedAt)
    .map((a) => a.id);
  const paceLabel =
    formatWeeklyPace(
      weeklyPace(user.gridEntries ?? user.activityEntries ?? [], allActivityIds),
      true,
    )?.replace("/w", "") ?? "—";
  const connection = useAction((operation: string) =>
    api.post(`/users/${operation}-connection-request/${user.id}`),
  );
  const chat = useMutation({
    mutationFn: async () =>
      (
        await api.post<{ chat: { id: string } }>("/chats/direct", {
          userId: user.id,
        })
      ).data.chat,
    onSuccess: (result) => router.push(`/chat/${result.id}`),
  });
  const received = current?.connectionsTo?.some(
    (r) => r.fromId === user.id && r.status === "PENDING",
  );
  const sent = current?.connectionsFrom?.some(
    (r) => r.toId === user.id && r.status === "PENDING",
  );
  const friend = !!current && friendsOf(current).some((p) => p.id === user.id);
  return (
    <View
      testID="profile-header"
      style={{ gap: 12, paddingTop: own ? 40 : 28 }}
    >
      <View
        style={[
          s.row,
          {
            position: "absolute",
            top: own ? 4 : -4,
            left: -8,
            right: -8,
            zIndex: 1,
            justifyContent: own ? "flex-end" : "space-between",
          },
        ]}
      >
        {own && (
          <Pressable
            testID="profile-settings"
            accessibilityRole="button"
            accessibilityLabel="Settings"
            onPress={() => router.push("/settings")}
            style={{
              width: 50,
              height: 44,
              paddingLeft: 8,
              paddingRight: 16,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <EllipsisVertical size={26} color={c.text} strokeWidth={2} />
          </Pressable>
        )}
        {!own && (
          <Pressable
            testID="profile-safety"
            accessibilityRole="button"
            accessibilityLabel="More options"
            onPress={() =>
              showActions(personLabel(user), [
                {
                  label: `Report ${personLabel(user)}`,
                  onPress: () =>
                    setReport({ kind: "USER", id: user.id, label: personLabel(user) }),
                },
                {
                  label: `Block ${personLabel(user)}`,
                  destructive: true,
                  onPress: () => blockUser(user, goBack),
                },
              ])
            }
            style={{
              marginLeft: "auto",
              width: 50,
              height: 44,
              paddingLeft: 8,
              paddingRight: 16,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <EllipsisVertical size={26} color={c.text} strokeWidth={2} />
          </Pressable>
        )}
      </View>
      <View style={[s.row, { gap: 18 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Account progress"
          onPress={() => setDetail("points")}
          style={{
            width: 76,
            height: 76,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {user.picture ? (
            <Image
              source={{ uri: user.picture }}
              style={{ width: 76, height: 76, borderRadius: 38 }}
            />
          ) : (
            <View
              style={{
                width: 76,
                height: 76,
                borderRadius: 38,
                backgroundColor: c.soft,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Text style={{ fontSize: 22, fontWeight: "700", color: c.text }}>
                {user.name?.[0] ?? "U"}
              </Text>
            </View>
          )}
        </Pressable>
        <View testID="profile-stats" style={[s.row, { flex: 1, gap: 8 }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${stats.activities} Logs`}
            onPress={() => setDetail("points")}
            style={{
              flex: 1,
              minWidth: 0,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 18, fontWeight: "700", color: c.text }}>
              {stats.activities}
            </Text>
            <Text style={{ fontSize: 12, color: c.muted }}>Logs</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${paceLabel} logs per week`}
            onPress={() => setDetail("points")}
            style={{
              flex: 1,
              minWidth: 0,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 18, fontWeight: "700", color: c.text }}>
              {paceLabel}
            </Text>
            <Text style={{ fontSize: 12, color: c.muted }}>Per week</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${friends.length} Friends`}
            onPress={() => setDetail("friends")}
            style={{
              flex: 1,
              minWidth: 0,
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 18, fontWeight: "700", color: c.text }}>
              {friends.length}
            </Text>
            <Text style={{ fontSize: 12, color: c.muted }}>Friends</Text>
          </Pressable>
        </View>
      </View>
      <View
        style={[
          s.row,
          { justifyContent: "space-between", alignItems: "flex-end" },
        ]}
      >
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Text
              numberOfLines={1}
              style={{
                fontSize: 19,
                fontWeight: "700",
                color: c.text,
                flexShrink: 1,
              }}
            >
              {user.name}
            </Text>
            {stats.level.name !== "New" && (
              <Pressable
                testID="profile-level-badge"
                accessibilityRole="button"
                accessibilityLabel={`${stats.level.name} level`}
                onPress={() => setDetail("points")}
                hitSlop={8}
              >
                <Svg width={19} height={19} viewBox="0 0 24 24" fill="none">
                  <Path
                    d="M12 2.2l2.1 1.6 2.6-.3 1.1 2.4 2.4 1.1-.3 2.6L21.5 12l-1.6 2.1.3 2.6-2.4 1.1-1.1 2.4-2.6-.3L12 21.8l-2.1-1.6-2.6.3-1.1-2.4-2.4-1.1.3-2.6L2.5 12l1.6-2.1-.3-2.6 2.4-1.1 1.1-2.4 2.6.3L12 2.2z"
                    fill={verifiedColor}
                  />
                  <Path
                    d="M8.6 12.2l2.2 2.2 4.7-4.8"
                    stroke="#ffffff"
                    strokeWidth={2.3}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </Svg>
              </Pressable>
            )}
          </View>
          <Text style={{ fontSize: 14, color: c.muted }}>@{user.username}</Text>
          <View style={[s.row, { gap: 12, marginTop: 4, flexWrap: "wrap" }]}>
            {[
              { rank: streaksRank, tab: "streaks" },
              { rank: pointsRank, tab: "points" },
            ]
              .filter((item) => item.rank)
              .map(({ rank, tab }) => (
                <Pressable
                  key={tab}
                  accessibilityRole="button"
                  accessibilityLabel={`Rank ${rank} ${tab}`}
                  onPress={() =>
                    router.push({ pathname: "/rankings", params: { tab } })
                  }
                >
                  <Text style={{ color: c.muted, fontSize: 12 }}>
                    {rank! <= 3 ? ["🥇", "🥈", "🥉"][rank! - 1] + " " : ""}#
                    {rank} {tab}
                  </Text>
                </Pressable>
              ))}
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 6 }}>
          {(["streaks", "habits", "lifestyles"] as const).map((kind) => (
            <AchievementBadge
              key={kind}
              kind={kind}
              count={stats[kind]}
              onPress={() =>
                router.push({
                  pathname: "/badges",
                  params: { kind, userId: user.id },
                })
              }
            />
          ))}
        </View>
      </View>
      {!own && (
        <View style={[s.row, { gap: 10 }]}>
          <View style={{ flex: 1 }}>
            <Button secondary busy={chat.isPending} onPress={() => chat.mutate()}>
              Message
            </Button>
          </View>
          {!friend &&
            (received ? (
              <>
                <View style={{ flex: 1 }}>
                  <Button
                    busy={connection.isPending}
                    onPress={() => connection.mutate("accept")}
                  >
                    Accept
                  </Button>
                </View>
                <View style={{ flex: 1 }}>
                  <Button
                    secondary
                    busy={connection.isPending}
                    onPress={() => connection.mutate("reject")}
                  >
                    Decline
                  </Button>
                </View>
              </>
            ) : (
              <View style={{ flex: 1 }}>
                <Button
                  disabled={sent}
                  busy={connection.isPending}
                  onPress={() => connection.mutate("send")}
                >
                  {sent ? "Request Sent" : "Add Friend"}
                </Button>
              </View>
            ))}
        </View>
      )}
      <Status error={connection.error ?? chat.error} />
      <ReportSheet target={report} onClose={() => setReport(undefined)} />
      {detail === "points" && (
        <ProgressSheet
          user={user}
          stats={stats}
          onClose={() => setDetail(undefined)}
        />
      )}
      <Sheet
        visible={detail === "friends"}
        title="Friends"
        onClose={() => setDetail(undefined)}
      >
        {friends.length ? (
          friends.map((person) => {
            return (
              <Pressable
                key={person.id}
                accessibilityRole="button"
                accessibilityLabel={`View ${person.name ?? person.username ?? "friend"}`}
                onPress={() => {
                  setDetail(undefined);
                  openProfile(person.username);
                }}
                style={({ pressed }) => ({
                  minHeight: 52,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 12,
                  paddingHorizontal: 14,
                  paddingVertical: 12,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: c.border,
                  backgroundColor: c.card,
                  opacity: pressed ? 0.65 : 1,
                })}
              >
                {person.picture ? (
                  <Image
                    source={{ uri: person.picture }}
                    accessibilityLabel={`${person.name ?? person.username ?? "Friend"} profile photo`}
                    style={{ width: 42, height: 42, borderRadius: 21 }}
                  />
                ) : (
                  <View
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 21,
                      alignItems: "center",
                      justifyContent: "center",
                      backgroundColor: c.soft,
                    }}
                  >
                    <Text style={{ color: c.text, fontWeight: "700" }}>
                      {(person.name ?? person.username ?? "F")[0]}
                    </Text>
                  </View>
                )}
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: c.text, fontWeight: "600" }}>
                    {person.name ?? person.username ?? "Friend"}
                  </Text>
                  {person.username ? (
                    <Text style={{ color: c.muted, fontSize: 12 }}>
                      @{person.username}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            );
          })
        ) : (
          <Copy muted>No friends yet.</Copy>
        )}
      </Sheet>
    </View>
  );
}
