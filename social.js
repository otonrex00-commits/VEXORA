(()=>{
const $=id=>document.getElementById(id);
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
async function api(path,method="GET",body){
 const token=await window.vexoraGetToken();
 const options={method,headers:{Authorization:"Bearer "+token}};
 if(body){options.headers["Content-Type"]="application/json";options.body=JSON.stringify(body);}
 const response=await fetch(path,options),data=await response.json();
 if(!response.ok)throw new Error(data.error||"Request failed.");
 return data;
}
async function daily(){
 const el=$("dailyChallenge");if(!el)return;
 try{
  const d=await api("/api/daily"),c=d.challenge;
  el.innerHTML="<strong>"+esc(c.title)+"</strong><p class='sub'>"+esc(c.description)+"</p><div class='statrow'><span>"+esc(c.game_type.toUpperCase())+"</span><span>+"+Number(c.xp_reward)+" XP</span></div>"+(d.completed?"<p class='pill'>COMPLETED TODAY</p>":"<button class='btn secondary' data-action='daily-play' data-game='"+esc(c.game_type)+"' style='width:100%;margin-top:12px'>Play daily challenge</button>");
 }catch(e){el.textContent=e.message;}
}
async function social(){
 try{
  const d=await api("/api/social");
  const requests=$("friendRequests"),friends=$("friendList"),matches=$("challengeList"),groups=$("groupList"),notes=$("notificationList"),ach=$("achievementList");
  if(requests)requests.innerHTML=d.incoming.length?d.incoming.map(x=>"<div class='challenge'><div><strong>"+esc(x.display_name)+"</strong><p>@"+esc(x.username)+"</p></div><div><button class='btn' data-action='friend-respond' data-id='"+x.id+"' data-accept='1'>Accept</button> <button class='btn secondary' data-action='friend-respond' data-id='"+x.id+"' data-accept='0'>Decline</button></div></div>").join(""):"<p class='empty'>No pending friend requests.</p>";
  if(friends)friends.innerHTML=d.friends.length?d.friends.map(x=>"<div class='challenge'><div><strong>"+esc(x.display_name)+"</strong><p>@"+esc(x.username)+" · "+Number(x.xp).toLocaleString()+" XP</p></div><button class='btn secondary' data-action='challenge-fill' data-username='"+esc(x.username)+"'>Challenge</button></div>").join(""):"<p class='empty'>No friends yet. Search for players to connect.</p>";
  if(matches)matches.innerHTML=d.challenges.length?d.challenges.map(x=>{
   let action="";
   if(x.status==="pending"&&x.direction==="received")action="<button class='btn' data-action='challenge-respond' data-id='"+x.id+"' data-accept='1'>Accept</button> <button class='btn secondary' data-action='challenge-respond' data-id='"+x.id+"' data-accept='0'>Decline</button>";
   else if(x.status==="accepted")action="<button class='btn' data-action='challenge-play' data-id='"+x.id+"' data-game='"+esc(x.game_type)+"'>Play match</button>";
   else if(x.status==="completed")action="<span class='pill'>"+(x.challenger_score===x.opponent_score?"DRAW":((x.direction==="sent"?x.challenger_score>x.opponent_score:x.opponent_score>x.challenger_score)?"YOU WON":"YOU LOST"))+"</span>";
   else action="<span class='pill'>"+esc(x.status.toUpperCase())+"</span>";
   return "<div class='challenge'><div><strong>"+esc(x.other_name)+"</strong><p>"+esc(x.game_type)+" · "+esc(x.status)+" · "+(x.direction==="sent"?"Sent":"Received")+"</p>"+(x.status==="completed"?"<small>"+x.challenger_score+" – "+x.opponent_score+"</small>":"")+"</div><div>"+action+"</div></div>";
  }).join(""):"<p class='empty'>No matches yet. Challenge a friend to start one.</p>";
  if(groups)groups.innerHTML=d.groups.length?d.groups.map(x=>"<div class='challenge'><div><strong>"+esc(x.name)+"</strong><p>"+Number(x.member_count)+" members · "+esc(x.role)+"</p><small>Invite code: "+esc(x.invite_code)+"</small></div></div>").join(""):"<p class='empty'>No groups yet. Create one or join with an invite code.</p>";
  if(notes)notes.innerHTML=d.notifications.length?d.notifications.map(x=>"<div class='challenge'><div><strong>"+esc(x.title)+"</strong><p>"+esc(x.body)+"</p></div>"+(!x.read_at?"<button class='btn secondary' data-action='notification-read' data-id='"+x.id+"'>Mark read</button>":"")+"</div>").join(""):"<p class='empty'>No notifications.</p>";
  if(ach)ach.innerHTML=d.achievements.map(x=>"<div class='challenge'><div><strong>"+(x.unlocked?"✓ ":"")+esc(x.title)+"</strong><p>"+esc(x.description)+"</p></div><span class='pill'>"+(x.unlocked?"UNLOCKED":"+"+Number(x.xp_reward)+" XP")+"</span></div>").join("");
 }catch(e){["friendRequests","friendList","challengeList","groupList","notificationList","achievementList"].forEach(id=>{if($(id))$(id).textContent=e.message;});}
}
async function billing(){
 const panel=$("billingPanel"),items=$("billingItems");if(!panel||!items)return;
 try{
  const d=await api("/api/billing");
  if(!d.enabled||!d.catalog.length){panel.style.display="none";return;}
  panel.style.display="block";
  const active=d.entitlements.map(x=>"<div class='challenge'><div><strong>"+esc(x.entitlement)+"</strong><p>Active until "+(x.ends_at?new Date(x.ends_at).toLocaleDateString():"ongoing")+"</p></div><span class='pill'>ACTIVE</span></div>").join("");
  const products=d.catalog.map(x=>"<div class='challenge'><div><strong>"+esc(x.name)+"</strong><p>"+esc(x.description)+"</p></div><div><strong>"+new Intl.NumberFormat(undefined,{style:"currency",currency:x.currency,maximumFractionDigits:0}).format(Number(x.amount_minor)/100)+"</strong><button class='btn' data-action='billing-buy' data-sku='"+esc(x.sku)+"'>Purchase</button></div></div>").join("");
  items.innerHTML=active+products;
 }catch(e){panel.style.display="none";}
}
async function sponsors(){
 const panel=$("sponsorPanel"),list=$("sponsorList");if(!panel||!list)return;
 try{
  const d=await api("/api/sponsors");
  if(!d.campaigns.length){panel.style.display="none";return;}
  panel.style.display="block";
  list.innerHTML=d.campaigns.map(x=>"<div class='challenge'><div><strong>"+esc(x.title)+"</strong><p>"+esc(x.sponsor_name)+" · "+esc(x.description)+"</p></div><div><span class='pill'>+"+Number(x.reward_xp)+" XP</span><button class='btn' data-action='sponsor-play' data-game='"+esc(x.game_type)+"'>Play</button>"+(x.destination_url?"<a href='"+esc(x.destination_url)+"' target='_blank' rel='noopener'>Learn more</a>":"")+"</div></div>").join("");
 }catch(e){panel.style.display="none";}
}
window.initSocial=async()=>{await Promise.all([daily(),social(),billing(),sponsors()]);};
window.loadSocial=social;
window.searchPlayers=async()=>{
 const term=$("playerSearch")?.value.trim()||"",out=$("playerResults");
 if(term.length<2){out.textContent="Enter at least two characters.";return;}
 try{const d=await api("/api/social","POST",{action:"search_users",query:term});
  out.innerHTML=d.users.length?d.users.map(x=>"<div class='challenge'><div><strong>"+esc(x.display_name)+"</strong><p>@"+esc(x.username)+" · "+Number(x.xp).toLocaleString()+" XP</p></div><button class='btn' data-action='friend-add' data-username='"+esc(x.username)+"'>Add friend</button></div>").join(""):"<p class='empty'>No matching players found.</p>";
 }catch(e){out.textContent=e.message;}
};
window.createChallenge=async()=>{
 const out=$("challengeStatus");
 try{await api("/api/social","POST",{action:"challenge_create",username:$("challengeUsername").value,game_type:$("challengeGame").value});out.textContent="Challenge sent.";await social();}
 catch(e){out.textContent=e.message;}
};
window.createGroup=async()=>{
 try{await api("/api/social","POST",{action:"group_create",name:$("groupName").value,description:$("groupDescription").value});$("groupName").value="";$("groupDescription").value="";await social();}
 catch(e){$("groupList").textContent=e.message;}
};
window.joinGroup=async()=>{
 try{await api("/api/social","POST",{action:"group_join",invite_code:$("groupCode").value});$("groupCode").value="";await social();}
 catch(e){$("groupList").textContent=e.message;}
};
window.shareReferral=async()=>{
 try{const d=await api("/api/social","POST",{action:"referral"});await navigator.clipboard.writeText(d.url);alert("Your invite link was copied.");}
 catch(e){alert(e.message);}
};
document.addEventListener("click",async e=>{
 const b=e.target.closest("[data-action]");if(!b)return;
 const action=b.dataset.action;
 try{
  if(action==="daily-play")window.startGame(b.dataset.game);
  if(action==="sponsor-play")window.startGame(b.dataset.game);
  if(action==="billing-buy"){
   const d=await api("/api/billing","POST",{action:"checkout",sku:b.dataset.sku});
   location.href=d.authorization_url;
  }
  if(action==="friend-add"){await api("/api/social","POST",{action:"friend_request",username:b.dataset.username});await social();}
  if(action==="friend-respond"){await api("/api/social","POST",{action:"friend_respond",id:b.dataset.id,accept:b.dataset.accept==="1"});await social();}
  if(action==="challenge-fill"){$("challengeUsername").value=b.dataset.username;document.querySelector("[data-view='challenges']").click();}
  if(action==="challenge-respond"){await api("/api/social","POST",{action:"challenge_respond",id:b.dataset.id,accept:b.dataset.accept==="1"});await social();}
  if(action==="challenge-play")window.startGame(b.dataset.game,b.dataset.id);
  if(action==="notification-read"){await api("/api/social","POST",{action:"notification_read",id:b.dataset.id});await social();}
 }catch(err){alert(err.message);}
});
})();