const { requireUser, json } = require("../lib/server/auth");
const { sql } = require("../lib/server/db");
const banks = {
trivia:[["Which planet is known as the Red Planet?",["Venus","Mars","Jupiter","Mercury"],1],["How many sides does a hexagon have?",["Five","Six","Seven","Eight"],1],["What is the largest ocean on Earth?",["Atlantic","Indian","Pacific","Arctic"],2],["Which gas do plants absorb?",["Oxygen","Nitrogen","Carbon dioxide","Hydrogen"],2],["What is the chemical symbol for gold?",["Ag","Au","Go","Gd"],1]],
math:[["What is 12 × 8?",["86","92","96","108"],2],["What is 144 ÷ 12?",["10","11","12","14"],2],["What is 15% of 200?",["15","20","30","35"],2],["Solve: 9² − 17",["54","62","64","72"],1],["What is 3/4 of 80?",["40","50","60","70"],2]],
words:[["Unscramble: PLEAP",["PEAR","APPLE","PAPER","PLACE"],1],["Unscramble: NIAＲT",["TRAIN","TRAIL","TITAN","GIANT"],0],["Unscramble: OHCOSL",["CHOOSE","SCHOOL","CLOSED","COLOUR"],1],["Unscramble: NIPTA",["PAINT","PLANT","POINT","PRINT"],0],["Unscramble: RABIN",["BRAIN","BRING","BROWN","GRAIN"],0]],
truefalse:[["The Earth orbits the Sun.",["True","False"],0],["A triangle has four sides.",["True","False"],1],["Water boils at 100°C at sea level.",["True","False"],0],["Lightning is hotter than the surface of the Sun.",["True","False"],0],["Sound travels faster than light.",["True","False"],1]],
emoji:[["🌧️ + 🌈 = ?",["Storm","Rainbow","Waterfall","Sunset"],1],["🐝 + 🍯 = ?",["Milk","Honey","Sugar","Bread"],1],["🌍 + 🏃 = ?",["World tour","Space race","Marathon","Travel bug"],0],["📚 + 🐛 = ?",["Bookworm","Library","Homework","Story"],0],["🌞 + 🌻 = ?",["Sunflower","Sunrise","Summer","Garden"],0]]
};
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
    await sql`INSERT INTO public.profiles (user_id, display_name) VALUES (${user.id}, ${user.name}) ON CONFLICT (user_id) DO NOTHING`;
    await sql`DELETE FROM public.game_rounds r WHERE r.expires_at < now() AND NOT EXISTS (SELECT 1 FROM public.game_sessions s WHERE s.round_id = r.id)`;
    const shuffled=[...banks[type]].sort(()=>Math.random()-.5);
    const rows=await sql`INSERT INTO public.game_rounds (user_id,game_type,questions,challenge_id)
      VALUES (${user.id},${type},${JSON.stringify(shuffled)}::jsonb,${challengeId}::uuid) RETURNING id`;
    const questions=shuffled.map(([question,options])=>({question,options}));
    return json(res,201,{round_id:rows[0].id,questions});
  } catch(error) {
    return json(res,error.status||500,{error:error.status?error.message:"Could not start this round."});
  }
};