const crypto = require("crypto");
const { requireUser, json } = require("../lib/server/auth");
const { sql } = require("../lib/server/db");

module.exports = async function handler(req,res) {
  try {
    const user = await requireUser(req);
    if (req.method === "GET") {
      const [profile,friends,incoming,outgoing,challenges,groups,notifications,achievements] = await Promise.all([
        sql`SELECT username,display_name,xp,rounds_played,best_score,streak,current_streak,referral_code FROM public.profiles WHERE user_id=${user.id}`,
        sql`SELECT f.id,p.username,p.display_name,p.xp FROM public.friendships f JOIN public.profiles p ON p.user_id=CASE WHEN f.requester_id=${user.id} THEN f.addressee_id ELSE f.requester_id END WHERE (f.requester_id=${user.id} OR f.addressee_id=${user.id}) AND f.status='accepted' ORDER BY p.xp DESC LIMIT 100`,
        sql`SELECT f.id,p.username,p.display_name FROM public.friendships f JOIN public.profiles p ON p.user_id=f.requester_id WHERE f.addressee_id=${user.id} AND f.status='pending' ORDER BY f.created_at DESC LIMIT 50`,
        sql`SELECT f.id,p.username,p.display_name FROM public.friendships f JOIN public.profiles p ON p.user_id=f.addressee_id WHERE f.requester_id=${user.id} AND f.status='pending' ORDER BY f.created_at DESC LIMIT 50`,
        sql`SELECT c.id,c.game_type,c.status,c.challenger_score,c.opponent_score,c.expires_at,p.username AS other_username,p.display_name AS other_name,CASE WHEN c.challenger_id=${user.id} THEN 'sent' ELSE 'received' END AS direction FROM public.player_challenges c JOIN public.profiles p ON p.user_id=CASE WHEN c.challenger_id=${user.id} THEN c.opponent_id ELSE c.challenger_id END WHERE (c.challenger_id=${user.id} OR c.opponent_id=${user.id}) AND c.status IN ('pending','accepted','completed') ORDER BY c.created_at DESC LIMIT 50`,
        sql`SELECT g.id,g.name,g.description,g.invite_code,m.role,(SELECT count(*) FROM public.group_members mm WHERE mm.group_id=g.id) AS member_count FROM public.group_members m JOIN public.player_groups g ON g.id=m.group_id WHERE m.user_id=${user.id} ORDER BY g.created_at DESC LIMIT 50`,
        sql`SELECT id,type,title,body,payload,created_at FROM public.player_notifications WHERE user_id=${user.id} ORDER BY created_at DESC LIMIT 40`,
        sql`SELECT a.id,a.title,a.description,a.xp_reward,ua.unlocked_at,(ua.user_id IS NOT NULL) AS unlocked FROM public.achievements a LEFT JOIN public.user_achievements ua ON ua.achievement_id=a.id AND ua.user_id=${user.id} ORDER BY unlocked DESC,a.xp_reward,a.title`
      ]);
      return json(res,200,{profile:profile[0]||null,friends,incoming,outgoing,challenges,groups,notifications,achievements});
    }
    if (req.method !== "POST") return json(res,405,{error:"Method not allowed."});
    const body=req.body||{}, action=body.action;
    if(action==="search_users"){
      const term=String(body.query||"").trim().replace(/^@/,"").slice(0,32);
      if(term.length<2)return json(res,200,{users:[]});
      const users=await sql`SELECT p.username,p.display_name,p.xp FROM public.profiles p WHERE p.user_id<>${user.id} AND p.username IS NOT NULL AND (p.username ILIKE ${"%"+term+"%"} OR p.display_name ILIKE ${"%"+term+"%"}) ORDER BY p.xp DESC LIMIT 15`;
      return json(res,200,{users});
    }
    if(action==="friend_request"){
      const username=String(body.username||"").trim().toLowerCase();
      const target=await sql`SELECT user_id FROM public.profiles WHERE username=${username} LIMIT 1`;
      if(!target.length)return json(res,404,{error:"Player not found."});
      const targetId=target[0].user_id;
      if(targetId===user.id)return json(res,400,{error:"You cannot add yourself."});
      const existing=await sql`SELECT id,status,requester_id,addressee_id FROM public.friendships WHERE (requester_id=${user.id} AND addressee_id=${targetId}) OR (requester_id=${targetId} AND addressee_id=${user.id}) LIMIT 1`;
      if(existing.length){
        if(existing[0].status==="accepted")return json(res,409,{error:"You are already friends."});
        if(existing[0].status==="pending"&&existing[0].requester_id===targetId){
          await sql`UPDATE public.friendships SET status='accepted',updated_at=now() WHERE id=${existing[0].id}`;
          return json(res,200,{message:"Friend request accepted.",accepted:true});
        }
        return json(res,409,{error:"A friend request already exists."});
      }
      await sql`INSERT INTO public.friendships(requester_id,addressee_id) VALUES(${user.id},${targetId})`;
      await sql`INSERT INTO public.player_notifications(user_id,type,title,body,payload) VALUES(${targetId},'friend_request','New friend request',${user.name+" sent you a friend request."},jsonb_build_object('username',${user.name}))`;
      return json(res,201,{message:"Friend request sent."});
    }
    if(action==="friend_respond"){
      const id=String(body.id||"");
      const status=body.accept?"accepted":"declined";
      const rows=await sql`UPDATE public.friendships SET status=${status},updated_at=now() WHERE id=${id}::uuid AND addressee_id=${user.id} AND status='pending' RETURNING requester_id`;
      if(!rows.length)return json(res,404,{error:"Friend request not found."});
      await sql`INSERT INTO public.player_notifications(user_id,type,title,body) VALUES(${rows[0].requester_id},'friend_response','Friend request update',${body.accept?"Your friend request was accepted.":"Your friend request was declined."})`;
      return json(res,200,{message:body.accept?"Friend added.":"Request declined."});
    }
    if(action==="group_create"){
      const name=String(body.name||"").trim(),description=String(body.description||"").trim().slice(0,240);
      if(name.length<3||name.length>40)return json(res,400,{error:"Group name must be 3–40 characters."});
      const code=crypto.randomBytes(6).toString("hex");
      const rows=await sql`INSERT INTO public.player_groups(owner_id,name,description,invite_code) VALUES(${user.id},${name},${description},${code}) RETURNING id,name,description,invite_code`;
      await sql`INSERT INTO public.group_members(group_id,user_id,role) VALUES(${rows[0].id},${user.id},'owner')`;
      return json(res,201,{group:rows[0]});
    }
    if(action==="group_join"){
      const code=String(body.invite_code||"").trim().toLowerCase();
      const groups=await sql`SELECT id,name FROM public.player_groups WHERE invite_code=${code} LIMIT 1`;
      if(!groups.length)return json(res,404,{error:"Group invite code not found."});
      await sql`INSERT INTO public.group_members(group_id,user_id) VALUES(${groups[0].id},${user.id}) ON CONFLICT DO NOTHING`;
      return json(res,200,{message:"You joined "+groups[0].name+"."});
    }
    if(action==="challenge_create"){
      const username=String(body.username||"").trim().toLowerCase(),game=String(body.game_type||"trivia");
      if(!["trivia","math","words","truefalse","emoji"].includes(game))return json(res,400,{error:"Choose a valid game."});
      const target=await sql`SELECT user_id FROM public.profiles WHERE username=${username} LIMIT 1`;
      if(!target.length)return json(res,404,{error:"Player not found."});
      if(target[0].user_id===user.id)return json(res,400,{error:"You cannot challenge yourself."});
      const friends=await sql`SELECT id FROM public.friendships WHERE status='accepted' AND ((requester_id=${user.id} AND addressee_id=${target[0].user_id}) OR (requester_id=${target[0].user_id} AND addressee_id=${user.id})) LIMIT 1`;
      if(!friends.length)return json(res,403,{error:"Add this player as a friend before challenging them."});
      const rows=await sql`INSERT INTO public.player_challenges(challenger_id,opponent_id,game_type) VALUES(${user.id},${target[0].user_id},${game}) RETURNING id,game_type,status,expires_at`;
      await sql`INSERT INTO public.player_notifications(user_id,type,title,body,payload) VALUES(${target[0].user_id},'challenge','New game challenge',${user.name+" challenged you to "+game+"."},jsonb_build_object('challenge_id',${rows[0].id}))`;
      return json(res,201,{challenge:rows[0]});
    }
    if(action==="challenge_respond"){
      const id=String(body.id||""),accept=!!body.accept;
      const rows=await sql`UPDATE public.player_challenges SET status=${accept?"accepted":"declined"} WHERE id=${id}::uuid AND opponent_id=${user.id} AND status='pending' AND expires_at>now() RETURNING challenger_id,game_type`;
      if(!rows.length)return json(res,404,{error:"Challenge not found or expired."});
      await sql`INSERT INTO public.player_notifications(user_id,type,title,body,payload) VALUES(${rows[0].challenger_id},'challenge_response','Challenge update',${accept?"Your challenge was accepted.":"Your challenge was declined."},jsonb_build_object('challenge_id',${id}))`;
      return json(res,200,{message:accept?"Challenge accepted.":"Challenge declined.",game_type:rows[0].game_type});
    }
    if(action==="notification_read"){
      const id=String(body.id||"");
      await sql`UPDATE public.player_notifications SET read_at=now() WHERE id=${id}::uuid AND user_id=${user.id}`;
      return json(res,200,{message:"Notification updated."});
    }
    if(action==="referral"){
      let rows=await sql`SELECT code FROM public.referral_codes WHERE user_id=${user.id}`;
      if(!rows.length){const code=crypto.randomBytes(5).toString("hex");rows=await sql`INSERT INTO public.referral_codes(user_id,code) VALUES(${user.id},${code}) RETURNING code`;}
      return json(res,200,{code:rows[0].code,url:"https://vexora-rhexzy1.vercel.app/?ref="+rows[0].code});
    }
    return json(res,400,{error:"Unknown action."});
  } catch(error) {
    return json(res,error.status||500,{error:error.status?error.message:"Social service is temporarily unavailable."});
  }
};