const { requireUser, json } = require("../lib/server/auth");
const { sql } = require("../lib/server/db");
module.exports = async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "PATCH") return json(res, 405, { error: "Method not allowed." });
  try {
    const user = await requireUser(req);
    if (req.method === "GET") {
      const fallback = (user.name || "Player").trim().slice(0, 32) || "Player";
      await sql`INSERT INTO public.profiles (user_id, display_name)
        VALUES (${user.id}, ${fallback})
        ON CONFLICT (user_id) DO UPDATE SET updated_at = public.profiles.updated_at`;
      const referralCode = typeof req.query?.ref === "string" ? req.query.ref.trim().slice(0, 24) : "";
      if (referralCode) {
        const inviter = await sql`SELECT user_id FROM public.referral_codes WHERE code=${referralCode} LIMIT 1`;
        if (inviter.length && inviter[0].user_id !== user.id) {
          const referral = await sql`INSERT INTO public.referrals(inviter_id,invited_id) VALUES(${inviter[0].user_id},${user.id}) ON CONFLICT(invited_id) DO NOTHING RETURNING inviter_id`;
          if (referral.length) {
            await sql`UPDATE public.profiles SET xp=xp+50,updated_at=now() WHERE user_id=${referral[0].inviter_id}`;
            await sql`UPDATE public.profiles SET xp=xp+25,updated_at=now() WHERE user_id=${user.id}`;
            await sql`INSERT INTO public.player_notifications(user_id,type,title,body) VALUES(${referral[0].inviter_id},'referral','Referral reward','A player joined using your invite link. You earned 50 XP.')`;
          }
        }
      }
      const rows = await sql`SELECT user_id, username, display_name, avatar_url, xp, rounds_played, best_score, streak, current_streak, created_at FROM public.profiles WHERE user_id=${user.id}`;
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