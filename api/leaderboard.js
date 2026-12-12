const { json } = require("../lib/server/auth");
const { sql } = require("../lib/server/db");
module.exports = async function handler(req,res) {
  if(req.method!=="GET") return json(res,405,{error:"Method not allowed."});
  try {
    const rows=await sql`SELECT username,display_name,xp,rounds_played,best_score
      FROM public.profiles
      WHERE username IS NOT NULL
      ORDER BY xp DESC, best_score DESC, rounds_played DESC, created_at ASC
      LIMIT 25`;
    return json(res,200,{players:rows});
  } catch(error) {
    return json(res,500,{error:"Leaderboard is temporarily unavailable."});
  }
};