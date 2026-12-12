const crypto=require("crypto");
const {requireUser,json}=require("../lib/server/auth");
const {sql}=require("../lib/server/db");
const {fulfill}=require("../lib/server/billing");
module.exports=async function handler(req,res){
 try{
  const user=await requireUser(req);
  if(req.method==="GET"){
   const [catalog,entitlements]=await Promise.all([
    sql`SELECT sku,name,description,item_type,amount_minor,currency,billing_interval,duration_days FROM public.billing_catalog WHERE active=true ORDER BY amount_minor`,
    sql`SELECT entitlement,starts_at,ends_at FROM public.user_entitlements WHERE user_id=${user.id} AND (ends_at IS NULL OR ends_at>now()) ORDER BY ends_at DESC`
   ]);
   return json(res,200,{enabled:!!process.env.PAYSTACK_SECRET_KEY,catalog,entitlements});
  }
  if(req.method!=="POST")return json(res,405,{error:"Method not allowed."});
  const body=req.body||{};
  if(body.action==="checkout"){
   if(!process.env.PAYSTACK_SECRET_KEY)return json(res,503,{error:"Premium purchases are not enabled yet. Payment merchant credentials are not configured."});
   const sku=String(body.sku||"");
   const items=await sql`SELECT sku,name,amount_minor,currency,paystack_plan_code FROM public.billing_catalog WHERE sku=${sku} AND active=true LIMIT 1`;
   if(!items.length)return json(res,404,{error:"This item is not available."});
   if(!user.email)return json(res,400,{error:"Your account does not have a verified email address."});
   const item=items[0],reference="vexora_"+crypto.randomUUID().replace(/-/g,"");
   await sql`INSERT INTO public.billing_orders(user_id,sku,amount_minor,currency,provider_reference) VALUES(${user.id},${item.sku},${item.amount_minor},${item.currency},${reference})`;
   const payload={email:user.email,amount:String(item.amount_minor),currency:item.currency,reference,callback_url:"https://vexora-rhexzy1.vercel.app/?payment=verify&reference="+reference,metadata:{user_id:user.id,sku:item.sku,product_name:item.name}};
   if(item.paystack_plan_code)payload.plan=item.paystack_plan_code;
   const response=await fetch("https://api.paystack.co/transaction/initialize",{method:"POST",headers:{Authorization:"Bearer "+process.env.PAYSTACK_SECRET_KEY,"Content-Type":"application/json"},body:JSON.stringify(payload)});
   const result=await response.json();
   if(!response.ok||!result.status||!result.data?.authorization_url){
    await sql`UPDATE public.billing_orders SET status='failed',provider_payload=${JSON.stringify(result)}::jsonb WHERE provider_reference=${reference}`;
    return json(res,502,{error:result.message||"Payment checkout could not be started."});
   }
   return json(res,200,{authorization_url:result.data.authorization_url,reference});
  }
  if(body.action==="verify"){
   const reference=String(body.reference||"");
   const orders=await sql`SELECT id,amount_minor,currency,status FROM public.billing_orders WHERE provider_reference=${reference} AND user_id=${user.id} LIMIT 1`;
   if(!orders.length)return json(res,404,{error:"Payment order not found."});
   if(orders[0].status==="success")return json(res,200,{status:"success",already_processed:true});
   if(!process.env.PAYSTACK_SECRET_KEY)return json(res,503,{error:"Payment verification is not configured."});
   const response=await fetch("https://api.paystack.co/transaction/verify/"+encodeURIComponent(reference),{headers:{Authorization:"Bearer "+process.env.PAYSTACK_SECRET_KEY}});
   const result=await response.json(),payment=result.data;
   if(!response.ok||!result.status||payment?.status!=="success")return json(res,402,{error:"Payment has not been confirmed."});
   const done=await fulfill(reference,payment);
   if(!done.ok)return json(res,400,{error:done.reason});
   return json(res,200,{status:"success",entitlement:done.entitlement||null});
  }
  return json(res,400,{error:"Unknown billing action."});
 }catch(error){return json(res,error.status||500,{error:error.status?error.message:"Billing service is temporarily unavailable."});}
};