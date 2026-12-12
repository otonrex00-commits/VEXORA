const { requireUser, json } = require("../lib/server/auth");
const { sql } = require("../lib/server/db");
const crypto = require("crypto");
const banks = require("../lib/server/question-bank");
module.exports = async function handler(req,res) {
  if(req.method!=="POST") return json(res,405,{error:"Method not allowed."});
  try {
    const user=await requireUser(req);
    const type=req.body && req.body.game_type;
    const challengeId=req.body && req.body.challenge_id ? String(req.body.challenge_id) : null;
    if(!Object.prototype.hasOwnProperty.call(banks,type)) return json(res,400,{error:"Unknown game mode."});
    if(challengeId){
      const challenge=await sql`SELECT id,game_type,challenger_id,opponent_id,challenger_score,opponent_score FROM public.player_challenges WHERE id=${challengeId}::uuid AND status='accepted' AND expires_at>now() AND (challenger_id=${user.id} OR opponent_id=${user.id}) LIMIT 1`;
      if(!challenge.length) return json(res,403,{error:"This challenge is not available to your account."});
      if(challenge[0].game_type!==type) return json(res,400,{error:"This challenge uses a different game mode."});
      if((challenge[0].challenger_id===user.id&&challenge[0].challenger_score!==null)||(challenge[0].opponent_id===user.id&&challenge[0].opponent_score!==null))return json(res,409,{error:"You have already submitted this challenge."});
    }
    const recent=await sql`SELECT count(*)::int AS total FROM public.game_rounds WHERE user_id=${user.id} AND created_at>now()-interval '1 hour'`;
    if(Number(recent[0].total)>=30)return json(res,429,{error:"You have reached the hourly game limit. Try again later."});
    await sql`INSERT INTO public.profiles (user_id, display_name) VALUES (${user.id}, ${user.name}) ON CONFLICT (user_id) DO NOTHING`;
    await sql`DELETE FROM public.game_rounds r WHERE r.expires_at < now() AND NOT EXISTS (SELECT 1 FROM public.game_sessions s WHERE s.round_id = r.id)`;
    const shuffled=[...banks[type]];for(let i=shuffled.length-1;i>0;i--){const j=crypto.randomInt(i+1);[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}
    const rows=await sql`INSERT INTO public.game_rounds (user_id,game_type,questions,challenge_id)
      VALUES (${user.id},${type},${JSON.stringify(shuffled)}::jsonb,${challengeId}::uuid) RETURNING id`;
    const questions=shuffled.map(([question,options])=>({question,options}));
    return json(res,201,{round_id:rows[0].id,questions});
  } catch(error) {
    return json(res,error.status||500,{error:error.status?error.message:"Could not start this round."});
  }
};