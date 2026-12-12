const {requireUser,json}=require("../lib/server/auth");
const {sql}=require("../lib/server/db");
const allowed=["trivia","math","words","truefalse","emoji"];
module.exports=async function handler(req,res){
 try{
  const user=await requireUser(req);
  if(req.method==="GET"){
   await sql`UPDATE public.sponsor_campaigns SET status='active' WHERE status='scheduled' AND starts_at<=now() AND ends_at>now()`;
   await sql`UPDATE public.sponsor_campaigns SET status='completed' WHERE status IN ('scheduled','active') AND ends_at<=now()`;
   const rows=await sql`SELECT id,sponsor_name,title,description,game_type,reward_xp,destination_url,ends_at FROM public.sponsor_campaigns WHERE status='active' AND starts_at<=now() AND ends_at>now() ORDER BY starts_at DESC LIMIT 20`;
   return json(res,200,{campaigns:rows});
  }
  if(req.method!=="POST")return json(res,405,{error:"Method not allowed."});
  const admins=(process.env.VEXORA_ADMIN_USER_IDS||"").split(",").map(x=>x.trim()).filter(Boolean);
  if(!admins.includes(user.id))return json(res,403,{error:"Administrator access required."});
  const b=req.body||{};
  if(b.action==="create"){
   const sponsor=String(b.sponsor_name||"").trim(),title=String(b.title||"").trim(),description=String(b.description||"").trim(),game=String(b.game_type||"");
   const starts=new Date(b.starts_at),ends=new Date(b.ends_at),reward=Math.max(0,Math.min(1000,Number(b.reward_xp)||0));
   if(sponsor.length<2||title.length<3||description.length<10||!allowed.includes(game)||!Number.isFinite(starts.getTime())||!Number.isFinite(ends.getTime())||ends<=starts)return json(res,400,{error:"Campaign details are invalid."});
   const url=b.destination_url?String(b.destination_url):null;
   if(url&&!/^https:\/\//i.test(url))return json(res,400,{error:"Sponsor links must use HTTPS."});
   const rows=await sql`INSERT INTO public.sponsor_campaigns(sponsor_name,title,description,game_type,reward_xp,starts_at,ends_at,destination_url,status) VALUES(${sponsor},${title},${description},${game},${reward},${starts.toISOString()},${ends.toISOString()},${url},CASE WHEN ${starts.toISOString()}::timestamptz<=now() AND ${ends.toISOString()}::timestamptz>now() THEN 'active' ELSE 'scheduled' END) RETURNING id,title,status`;
   return json(res,201,{campaign:rows[0]});
  }
  return json(res,400,{error:"Unknown sponsor action."});
 }catch(error){return json(res,error.status||500,{error:error.status?error.message:"Sponsor service is unavailable."});}
};