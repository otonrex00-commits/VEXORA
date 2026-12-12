const { requireUser, json } = require("../lib/server/auth");
const { sql } = require("../lib/server/db");
const games=["trivia","math","words","truefalse","emoji"];
const titles={trivia:"Daily Knowledge Test",math:"Daily Number Sprint",words:"Daily Word Challenge",truefalse:"Daily Fact Check",emoji:"Daily Emoji Puzzle"};
module.exports=async function handler(req,res){
 if(req.method!=="GET")return json(res,405,{error:"Method not allowed."});
 try{
  const user=await requireUser(req);
  const day=new Date().toISOString().slice(0,10);
  const index=Math.floor(Date.now()/86400000)%games.length;
  const game=games[index];
  const rows=await sql`INSERT INTO public.daily_challenges(challenge_date,game_type,title,description,xp_reward)
   VALUES(${day}::date,${game},${titles[game]},'Complete one verified five-question round in this game mode.',25)
   ON CONFLICT(challenge_date) DO UPDATE SET challenge_date=EXCLUDED.challenge_date
   RETURNING id,challenge_date,game_type,title,description,xp_reward`;
  const completed=await sql`SELECT completed_at FROM public.daily_challenge_completions WHERE user_id=${user.id} AND daily_challenge_id=${rows[0].id}`;
  return json(res,200,{challenge:rows[0],completed:completed.length>0,completed_at:completed[0]?.completed_at||null});
 }catch(error){return json(res,error.status||500,{error:error.status?error.message:"Daily challenge is unavailable."});}
};