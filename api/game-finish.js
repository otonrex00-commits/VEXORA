const { requireUser, json } = require("./_lib/auth");
const { sql } = require("./_lib/db");
module.exports = async function handler(req,res) {
  if(req.method!=="POST") return json(res,405,{error:"Method not allowed."});
  try {
    const user=await requireUser(req);
    const body=req.body||{};
    const roundId=body.round_id;
    const answers=body.answers;
    if(typeof roundId!=="string"||!Array.isArray(answers)||answers.length!==5||answers.some(x=>!Number.isInteger(x)||x<0||x>3)) return json(res,400,{error:"Invalid round submission."});
    const rounds=await sql`SELECT id,game_type,questions,expires_at FROM public.game_rounds WHERE id=${roundId}::uuid AND user_id=${user.id} LIMIT 1`;
    if(!rounds.length) return json(res,404,{error:"Round not found or already submitted."});
    const round=rounds[0];
    if(new Date(round.expires_at).getTime()<Date.now()) return json(res,410,{error:"This round expired. Start a new one."});
    const questions=typeof round.questions==="string"?JSON.parse(round.questions):round.questions;
    const correct=questions.reduce((sum,item,index)=>sum+(Number(answers[index])===Number(item[2])?1:0),0);
    const earned=correct*10+(correct===5?25:0);
    const duration=Math.max(0,Math.min(1200000,Number(body.duration_ms)||0));
    const updated=await sql`WITH inserted AS (
      INSERT INTO public.game_sessions (round_id,user_id,game_type,questions_count,correct_count,xp_earned,duration_ms)
      VALUES (${round.id}::uuid,${user.id},${round.game_type},5,${correct},${earned},${duration})
      ON CONFLICT (round_id) DO NOTHING
      RETURNING user_id,xp_earned,correct_count
    ), changed AS (
      UPDATE public.profiles p SET xp=p.xp+i.xp_earned, rounds_played=p.rounds_played+1,
        best_score=GREATEST(p.best_score,i.correct_count), updated_at=now()
      FROM inserted i WHERE p.user_id=i.user_id
      RETURNING p.xp,p.rounds_played,p.best_score,p.streak,p.username,p.display_name
    )
    SELECT changed.* FROM changed`;
    if(!updated.length) return json(res,409,{error:"This round has already been submitted."});
    await sql`DELETE FROM public.game_rounds WHERE id=${round.id}::uuid AND user_id=${user.id}`;
    return json(res,200,{correct,earned,profile:updated[0]});
  } catch(error) {
    return json(res,error.status||500,{error:error.status?error.message:"Could not save your result."});
  }
};