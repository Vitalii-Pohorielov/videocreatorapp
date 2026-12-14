import { createClient } from "@supabase/supabase-js";

type PremiumAccessResult =
  | { allowed: true }
  | { allowed: false; status: 401 | 403 | 503; error: string };

export async function requireAuthenticatedApiAccess(request: Request): Promise<PremiumAccessResult> {
  const authorization = request.headers.get("authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];

  if (!token) {
    return { allowed: false, status: 401, error: "Sign in to use this feature." };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return { allowed: false, status: 503, error: "Your account could not be verified." };
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) {
      return { allowed: false, status: 401, error: "Sign in to use this feature." };
    }
    return { allowed: true };
  } catch {
    return { allowed: false, status: 503, error: "Your account could not be verified." };
  }
}

export async function requirePremiumApiAccess(request: Request): Promise<PremiumAccessResult> {
  const authorization = request.headers.get("authorization");
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];

  if (!token) {
    return { allowed: false, status: 401, error: "Sign in to use Express Render." };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !supabaseAnonKey) {
    return { allowed: false, status: 503, error: "Premium access could not be verified." };
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: userData, error: userError } = await supabase.auth.getUser(token);

    if (userError || !userData.user) {
      return { allowed: false, status: 401, error: "Sign in to use Express Render." };
    }

    const { data, error } = await supabase
      .from("user_access")
      .select("is_premium")
      .eq("user_id", userData.user.id)
      .maybeSingle<{ is_premium: boolean | null }>();

    if (error) {
      return { allowed: false, status: 503, error: "Premium access could not be verified." };
    }

    if (!data?.is_premium) {
      return { allowed: false, status: 403, error: "Express Render is available to Premium users only." };
    }

    return { allowed: true };
  } catch {
    return { allowed: false, status: 503, error: "Premium access could not be verified." };
  }
}
