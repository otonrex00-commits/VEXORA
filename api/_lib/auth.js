const { createRemoteJWKSet, jwtVerify } = require("jose");
const jwks = createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL));
async function requireUser(req) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) throw Object.assign(new Error("Sign in to continue."), { status: 401 });
  const { payload } = await jwtVerify(token, jwks, { issuer: process.env.NEON_AUTH_BASE_URL });
  if (!payload.sub) throw Object.assign(new Error("Invalid account session."), { status: 401 });
  return { id: payload.sub, name: typeof payload.name === "string" ? payload.name : "Player" };
}
function json(res, status, body) {
  res.status(status).setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  return res.json(body);
}
module.exports = { requireUser, json };