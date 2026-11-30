import { useCallback, useEffect, useState } from "react";
import { profileApi } from "../lib/api";
import type { UserProfile } from "../types/api";

export function useProfileData(username?: string) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const result = username ? await profileApi.byUsername(username) : await profileApi.mine();
      setProfile(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load profile data.");
    } finally {
      setIsLoading(false);
    }
  }, [username]);

  useEffect(() => {
    void reload();
  }, [reload]);

  return { profile, setProfile, isLoading, error, reload };
}
