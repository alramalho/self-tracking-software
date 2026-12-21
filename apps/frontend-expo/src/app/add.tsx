import { Redirect, useLocalSearchParams } from "expo-router";

export default function LegacyAddRedirect() {
  const { activityId, date } = useLocalSearchParams<{
    activityId?: string;
    date?: string;
  }>();
  return (
    <Redirect
      href={{
        pathname: "/(tabs)/plans",
        params: {
          ...(activityId ? { activityId } : {}),
          ...(date ? { date } : {}),
        },
      }}
    />
  );
}
