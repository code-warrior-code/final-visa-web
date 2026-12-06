const crypto = require("crypto");

const SECRET = process.env.ADMIN_SECRET || crypto.randomBytes(32).toString("hex");
const TTL = 12 * 3600 * 1000;

const sign = (s) => crypto.createHmac("sha256", SECRET).update(s).digest("hex");
function safeEq(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function checkLogin(user, pass) {
  const u = process.env.ADMIN_USER || "admin";
  const p = process.env.ADMIN_PASSWORD || "safar@123";
  return safeEq(user || "", u) && safeEq(pass || "", p);
}
function issueToken() {
  const exp = Date.now() + TTL;
  return `${exp}.${sign(String(exp))}`;
}
function verifyToken(token) {
  if (!token || typeof token !== "string") return false;
  const [exp, sig] = token.split(".");
  return !!exp && !!sig && Number(exp) > Date.now() && safeEq(sig, sign(exp));
}
function requireAdmin(req, res, next) {
  const t = (req.headers.authorization || "").replace(/^Bearer /, "");
  if (!verifyToken(t)) return res.status(401).json({ error: "Unauthorized" });
  next();
}
module.exports = { checkLogin, issueToken, verifyToken, requireAdmin };
