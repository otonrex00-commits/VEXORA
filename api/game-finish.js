const { requireUser, json } = require("../lib/server/auth");
const { sql } = require("../lib/server/db");
module.exports = async function handler(req,res) {
  if(req.method!=="POST") return json(res,405,{error:"Method not allowed."});
  try {
    const user=await requireUser(req);
    const body=req.body||{};
    const roundId=body.round_id;
    const answers=body.answers;
    if(typeof roundId!=="string"||!Array.isArray(answers)||answers.length!==5||answers.some(x=>!Number.isInteger(x)||x<0||x>3)) return json(res,400,{error:"Invalid round submission."});
    const rounds=await sql`SELECT id,game_type,questions,expires_at,challenge_id,created_at FROM public.game_rounds WHERE id=${roundId}::uuid AND user_id=${user.id} LIMIT 1`;
    if(!rounds.length) return json(res,404,{error:"Round not found or already submitted."});
    const round=rounds[0];
    if(new Date(round.expires_at).getTime()<Date.now()) return json(res,410,{error:"This round expired. Start a new one."});
    const questions=typeof round.questions==="string"?JSON.parse(round.questions):round.questions;
    const correct=questions.reduce((sum,item,index)=>sum+(Number(answers[index])===Number(item[2])?1:0),0);
    const duration=Math.max(0,Math.min(1200000,Date.now()-new Date(round.created_at).getTime()));
    if(duration<5000)return json(res,400,{error:"Please complete the full round before submitting your result."});
    const earned=correct*10+(correct===5?25:0);
    const updated=await sql`WITH inserted AS (
      INSERT INTO public.game_sessions (round_id,user_id,game_type,questions_count,correct_count,xp_earned,duration_ms)
      VALUES (${round.id}::uuid,${user.id},${round.game_type},5,${correct},${earned},${duration})
      ON CONFLICT (round_id) DO NOTHING
      RETURNING user_id,xp_earned,correct_count
    ), changed AS (
      UPDATE public.profiles p SET xp=p.xp+i.xp_earned, rounds_played=p.rounds_played+1,
        best_score=GREATEST(p.best_score,i.correct_count), current_streak=CASE WHEN p.last_active_date=current_date THEN p.current_streak WHEN p.last_active_date=current_date-1 THEN p.current_streak+1 ELSE 1 END, streak=CASE WHEN p.last_active_date=current_date THEN p.streak WHEN p.last_active_date=current_date-1 THEN p.streak+1 ELSE 1 END, last_active_date=current_date, updated_at=now()
      FROM inserted i WHERE p.user_id=i.user_id
      RETURNING p.xp,p.rounds_played,p.best_score,p.streak,p.username,p.display_name
    )
    SELECT changed.* FROM changed`;
    if(!updated.length) return json(res,409,{error:"This round has already been submitted."});
    const session=await sql`SELECT s.id,r.challenge_id FROM public.game_sessions s JOIN public.game_rounds r ON r.id=s.round_id WHERE s.round_id=${round.id}::uuid LIMIT 1`;
    let bonusXp=0,challengeUpdate=null;
    if(round.challenge_id){
      const challengeRows=await sql`UPDATE public.player_challenges SET
        challenger_score=CASE WHEN challenger_id=${user.id} THEN ${correct} ELSE challenger_score END,
        opponent_score=CASE WHEN opponent_id=${user.id} THEN ${correct} ELSE opponent_score END,
        status=CASE WHEN (challenger_id=${user.id} AND opponent_score IS NOT NULL) OR (opponent_id=${user.id} AND challenger_score IS NOT NULL) THEN 'completed' ELSE status END,
        completed_at=CASE WHEN (challenger_id=${user.id} AND opponent_score IS NOT NULL) OR (opponent_id=${user.id} AND challenger_score IS NOT NULL) THEN now() ELSE completed_at END
        WHERE id=${round.challenge_id}::uuid AND status='accepted'
        AND ((challenger_id=${user.id} AND challenger_score IS NULL) OR (opponent_id=${user.id} AND opponent_score IS NULL))
        RETURNING id,status,challenger_id,opponent_id,challenger_score,opponent_score`;
      if(!challengeRows.length)return json(res,409,{error:"Your result for this challenge has already been recorded."});
      challengeUpdate=challengeRows[0];
      if(challengeUpdate.status==="completed"){
        const winner=challengeUpdate.challenger_score===challengeUpdate.opponent_score?null:(challengeUpdate.challenger_score>challengeUpdate.opponent_score?challengeUpdate.challenger_id:challengeUpdate.opponent_id);
        const loser=winner===challengeUpdate.challenger_id?challengeUpdate.opponent_id:challengeUpdate.challenger_id;
        await sql`INSERT INTO public.player_notifications(user_id,type,title,body,payload) VALUES
          (${challengeUpdate.challenger_id},'challenge_result','Challenge completed',${winner===null?"Your match ended in a draw.":winner===challengeUpdate.challenger_id?"You won your challenge!":"Your opponent won this challenge."},jsonb_build_object('challenge_id',${challengeUpdate.id})),
          (${challengeUpdate.opponent_id},'challenge_result','Challenge completed',${winner===null?"Your match ended in a draw.":winner===challengeUpdate.opponent_id?"You won your challenge!":"Your opponent won this challenge."},jsonb_build_object('challenge_id',${challengeUpdate.id}))`;
      }
    }
    const daily=await sql`SELECT id,xp_reward FROM public.daily_challenges WHERE challenge_date=current_date AND game_type=${round.game_type} LIMIT 1`;
    if(daily.length){
      const completed=await sql`INSERT INTO public.daily_challenge_completions(user_id,daily_challenge_id,game_session_id) VALUES(${user.id},${daily[0].id},${session[0].id}) ON CONFLICT DO NOTHING RETURNING user_id`;
      if(completed.length){bonusXp+=Number(daily[0].xp_reward);await sql`UPDATE public.profiles SET xp=xp+${Number(daily[0].xp_reward)},updated_at=now() WHERE user_id=${user.id}`;}
    }
    const sponsorCampaigns=await sql`SELECT id,reward_xp FROM public.sponsor_campaigns WHERE status='active' AND starts_at<=now() AND ends_at>now() AND game_type=${round.game_type}`;
    const sponsorRewards=[];
    for(const campaign of sponsorCampaigns){
      const claimed=await sql`INSERT INTO public.sponsor_campaign_completions(user_id,campaign_id,game_session_id) VALUES(${user.id},${campaign.id},${session[0].id}) ON CONFLICT DO NOTHING RETURNING campaign_id`;
      if(claimed.length&&Number(campaign.reward_xp)>0){
        const reward=Number(campaign.reward_xp);bonusXp+=reward;sponsorRewards.push({campaign_id:campaign.id,xp:reward});
        await sql`UPDATE public.profiles SET xp=xp+${reward},updated_at=now() WHERE user_id=${user.id}`;
      }
    }
    const newlyUnlocked=await sql`WITH p AS (SELECT xp,rounds_played FROM public.profiles WHERE user_id=${user.id}), earned AS (
      INSERT INTO public.user_achievements(user_id,achievement_id)
      SELECT ${user.id},a.id FROM public.achievements a CROSS JOIN p
      WHERE (a.rule_key='first_round' AND p.rounds_played>=1)
         OR (a.rule_key='perfect_round' AND ${correct}=5)
         OR (a.rule_key='five_rounds' AND p.rounds_played>=5)
         OR (a.rule_key='ten_rounds' AND p.rounds_played>=10)
         OR (a.rule_key='hundred_xp' AND p.xp>=100)
      ON CONFLICT DO NOTHING RETURNING achievement_id
    ) SELECT a.id,a.title,a.xp_reward FROM earned e JOIN public.achievements a ON a.id=e.achievement_id`;
    const achievementXp=newlyUnlocked.reduce((sum,a)=>sum+Number(a.xp_reward),0);
    if(achievementXp){bonusXp+=achievementXp;await sql`UPDATE public.profiles SET xp=xp+${achievementXp},updated_at=now() WHERE user_id=${user.id}`;}
    const finalProfile=await sql`SELECT xp,rounds_played,best_score,streak,username,display_name,current_streak FROM public.profiles WHERE user_id=${user.id}`;
    return json(res,200,{correct,earned:earned+bonusXp,base_earned:earned,bonus_xp:bonusXp,achievements:newlyUnlocked,challenge:challengeUpdate,sponsor_rewards:sponsorRewards,profile:finalProfile[0]});
  } catch(error) {
    return json(res,error.status||500,{error:error.status?error.message:"Could not save your result."});
  }
};