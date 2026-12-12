const { requireUser, json } = require("../lib/server/auth");
const { sql } = require("../lib/server/db");
module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "PATCH") return json(res, 405, { error: "Method not allowed." });
  try {
    const user = await requireUser(req);
    if (req.method === "GET") {
      const fallback = (user.name || "Player").trim().slice(0, 32) || "Player";
      const rows = await sql`INSERT INTO public.profiles (user_id, display_name)
        VALUES (${user.id}, ${fallback})
        ON CONFLICT (user_id) DO UPDATE SET updated_at = public.profiles.updated_at
        RETURNING user_id, username, display_name, avatar_url, xp, rounds_played, best_score, streak, created_at`;
      return json(res, 200, { profile: rows[0] });
    }
    const body = req.body || {};
    const displayName = typeof body.display_name === "string" ? body.display_name.trim() : "";
    const username = typeof body.username === "string" ? body.username.trim().toLowerCase() : "";
    if (displayName.length < 2 || displayName.length > 32) return json(res, 400, { error: "Display name must be 2–32 characters." });
    if (!/^[a-z0-9_]{3,20}$/.test(username)) return json(res, 400, { error: "Username must be 3–20 characters using letters, numbers or underscores." });
    const rows = await sql`INSERT INTO public.profiles (user_id, display_name, username)
      VALUES (${user.id}, ${displayName}, ${username})
      ON CONFLICT (user_id) DO UPDATE SET display_name = EXCLUDED.display_name, username = EXCLUDED.username, updated_at = now()
      RETURNING user_id, username, display_name, avatar_url, xp, rounds_played, best_score, streak, created_at`;
    return json(res, 200, { profile: rows[0] });
  } catch (error) {
    if (error.code === "23505") return json(res, 409, { error: "That username is already taken." });
    return json(res, error.status || 500, { error: error.status ? error.message : "Could not load your profile." });
  }
};