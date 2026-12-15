"use client";

import { getSupabaseBrowserClient } from "@/lib/supabase";

const PREMIUM_ACCESS_TABLE = "user_access";

type UserAccessRow = {
  is_premium: boolean | null;
};

const PREMIUM_STATUS_CACHE_TTL_MS = 30_000;
const premiumStatusCache = new Map<string, { isPremium: boolean; expiresAt: number }>();
const premiumStatusRequests = new Map<string, Promise<boolean>>();

export async function getCurrentUserPremiumStatus(userId: string) {
  const cached = premiumStatusCache.get(userId);
  if (cached && cached.expiresAt > Date.now()) return cached.isPremium;

  const existingRequest = premiumStatusRequests.get(userId);
  if (existingRequest) return existingRequest;

  const supabase = getSupabaseBrowserClient();
  const query = supabase
    .from(PREMIUM_ACCESS_TABLE)
    .select("is_premium")
    .eq("user_id", userId)
    .maybeSingle<UserAccessRow>();
  const request = Promise.resolve(query)
    .then(({ data, error }) => {
      if (error) {
        throw new Error(`Premium access check failed: ${error.message}`);
      }

      const isPremium = Boolean(data?.is_premium);
      premiumStatusCache.set(userId, { isPremium, expiresAt: Date.now() + PREMIUM_STATUS_CACHE_TTL_MS });
      return isPremium;
    })
    .finally(() => {
      premiumStatusRequests.delete(userId);
    });

  premiumStatusRequests.set(userId, request);
  return request;
}

export async function getPremiumAuthorizationHeader() {
  const {
    data: { session },
    error,
  } = await getSupabaseBrowserClient().auth.getSession();

  if (error) throw new Error(`Authentication failed: ${error.message}`);
  if (!session?.access_token) throw new Error("Sign in to use this feature.");

  return { Authorization: `Bearer ${session.access_token}` };
}
