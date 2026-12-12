const crypto=require("crypto");
const {sql}=require("../lib/server/db");
const {fulfill}=require("../lib/server/billing");
module.exports.config={api:{bodyParser:false}};
async function readRaw(req){
 const chunks=[];for await(const chunk of req)chunks.push(Buffer.isBuffer(chunk)?chunk:Buffer.from(chunk));return Buffer.concat(chunks);
}
function verifySignature(req,raw){
 const modern=req.headers["paystack-signature"],legacy=req.headers["x-paystack-signature"];
 if(modern&&process.env.PAYSTACK_WEBHOOK_SECRET){
  const parts=String(modern).split(","),time=parts.find(x=>x.startsWith("t="))?.slice(2);
  if(!time||Math.abs(Date.now()/1000-Number(time))>300)return false;
  const expected=crypto.createHmac("sha512",process.env.PAYSTACK_WEBHOOK_SECRET).update(time+"."+raw.toString("utf8")).digest("hex");
  return parts.filter(x=>x.startsWith("v1=")).some(x=>{const sig=x.slice(3).split(":").pop();return sig.length===expected.length&&crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(expected));});
 }
 if(legacy&&process.env.PAYSTACK_SECRET_KEY){
  const expected=crypto.createHmac("sha512",process.env.PAYSTACK_SECRET_KEY).update(raw).digest("hex");
  const sig=String(legacy);return sig.length===expected.length&&crypto.timingSafeEqual(Buffer.from(sig),Buffer.from(expected));
 }
 return false;
}
module.exports=async function handler(req,res){
 if(req.method!=="POST")return res.status(405).end();
 try{
  const raw=await readRaw(req);
  if(!verifySignature(req,raw))return res.status(401).end();
  const event=JSON.parse(raw.toString("utf8"));
  if(event.event==="charge.success"&&event.data?.reference){
   const result=await fulfill(event.data.reference,event.data);
   if(!result.ok)return res.status(400).json({received:false});
  }
  if(event.event==="refund.processed"&&event.data?.transaction?.reference){
   await sql`UPDATE public.billing_orders SET status='refunded',provider_payload=${JSON.stringify(event.data)}::jsonb WHERE provider_reference=${event.data.transaction.reference}`;
  }
  return res.status(200).json({received:true});
 }catch(error){return res.status(500).json({received:false});}
};