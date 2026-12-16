import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  allowSupabaseAdminClient,
  isPreviewIsolationEnabled,
  previewIsolationBlockMessage,
} from "@/lib/preview-isolation";

let client: SupabaseClient | null = null;
let isolationWarned = false;

export function isSupabaseConfigured() {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return false;
  return allowSupabaseAdminClient(url);
}

export function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL?.trim();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!url || !key) {
    return null;
  }

  if (!allowSupabaseAdminClient(url)) {
    if (isPreviewIsolationEnabled() && !isolationWarned) {
      isolationWarned = true;
      console.error(previewIsolationBlockMessage());
    }
    return null;
  }

  if (!client) {
    client = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }

  return client;
}
