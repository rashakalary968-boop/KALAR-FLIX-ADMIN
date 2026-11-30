

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: cors });
  }

  if (req.method !== "POST") {
    return reply({ error: "Method not allowed" }, 405);
  }

  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authHeader = req.headers.get("Authorization");

    if (!authHeader) {
      return reply({ error: "Authorization required" }, 401);
    }

    const userClient = createClient(url, anon, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: authError } =
      await userClient.auth.getUser();

    if (authError || !user) {
      return reply({ error: "Unauthorized" }, 401);
    }

    const adminClient = createClient(url, service);

    const { data: profile } = await adminClient
      .from("profiles")
      .select("role,is_active")
      .eq("id", user.id)
      .single();

    if (
      !profile ||
      profile.role !== "admin" ||
      profile.is_active !== true
    ) {
      return reply({ error: "ڕێگەپێدانی بەڕێوەبەر نییە" }, 403);
    }

    const body = await req.json();

    if (body.action === "list") {
      const { data, error } = await adminClient
        .from("profiles")
        .select("id,username,role,is_active,expires_at,created_at")
        .eq("role", "user")
        .order("created_at", { ascending: false });

      if (error) throw error;
      return reply({ users: data });
    }

    if (body.action === "create") {
      const username = String(body.username || "")
        .trim()
        .toLowerCase();
      const password = String(body.password || "");

      if (!/^[a-z0-9_.-]{3,30}$/.test(username)) {
        return reply({ error: "ناوی بەکارهێنەر نادروستە" }, 400);
      }

      if (password.length < 8) {
        return reply({ error: "وشەی نهێنی لانیکەم ٨ پیت بێت" }, 400);
      }

      const email = `${username}@accounts.kalarflix.invalid`;

      const { data: created, error: createError } =
        await adminClient.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { username },
        });

      if (createError) throw createError;

      const { error: profileError } = await adminClient
        .from("profiles")
        .insert({
          id: created.user.id,
          username,
          role: "user",
          is_active: body.is_active !== false,
          expires_at: body.expires_at || null,
        });

      if (profileError) {
        await adminClient.auth.admin.deleteUser(created.user.id);
        throw profileError;
      }

      return reply({ success: true });
    }

    if (body.action === "status") {
      const { error } = await adminClient
        .from("profiles")
        .update({ is_active: body.is_active === true })
        .eq("id", body.id)
        .eq("role", "user");

      if (error) throw error;
      return reply({ success: true });
    }

    if (body.action === "expiry") {
      const { error } = await adminClient
        .from("profiles")
        .update({ expires_at: body.expires_at || null })
        .eq("id", body.id)
        .eq("role", "user");

      if (error) throw error;
      return reply({ success: true });
    }

    if (body.action === "delete") {
      if (body.id === user.id) {
        return reply({ error: "ناتوانیت هەژماری خۆت بسڕیتەوە" }, 400);
      }

      const { error } = await adminClient.auth.admin.deleteUser(body.id);
      if (error) throw error;

      return reply({ success: true });
    }

    return reply({ error: "Action not found" }, 400);
  } catch (error) {
    return reply({
      error: error instanceof Error ? error.message : "Server error",
    }, 500);
  }
});
