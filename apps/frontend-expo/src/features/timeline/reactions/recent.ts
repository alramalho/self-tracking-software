import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  RECENT_REACTION_EMOJIS_KEY,
  parseRecentEmojis,
  rememberEmoji,
} from "@tsw/prisma/emoji";

let loaded: string[] | undefined;

/** Emojis picked from the full sheet on this device, newest first. */
export function useRecentEmojis() {
  const [recent, setRecent] = useState<string[]>(loaded ?? []);
  useEffect(() => {
    if (loaded) return;
    AsyncStorage.getItem(RECENT_REACTION_EMOJIS_KEY)
      .then((value) => {
        loaded ??= parseRecentEmojis(value);
        setRecent(loaded);
      })
      .catch(() => {});
  }, []);
  const remember = (emoji: string) => {
    loaded = rememberEmoji(loaded ?? recent, emoji);
    setRecent(loaded);
    void AsyncStorage.setItem(
      RECENT_REACTION_EMOJIS_KEY,
      JSON.stringify(loaded),
    ).catch(() => {});
  };
  return { recent, remember };
}
