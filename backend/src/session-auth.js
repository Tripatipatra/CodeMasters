const { createHmac, randomBytes, timingSafeEqual } = require("crypto");

const COOKIE_NAME = "vani_session";
const SESSION_MAX_AGE_SECONDS = 7 * 24 * 60 * 60;
const developmentSecret = randomBytes(32).toString("hex");

function getSessionSecret() {
  const configuredSecret = typeof process.env.AUTH_SESSION_SECRET === "string"
    ? process.env.AUTH_SESSION_SECRET.trim()
    : "";

  if (configuredSecret) {
    if (configuredSecret.length < 32) {
      const error = new Error("AUTH_SESSION_SECRET must contain at least 32 characters.");
      error.status = 503;
      throw error;
    }
    return configuredSecret;
  }

  if (process.env.NODE_ENV === "production" || process.env.VERCEL) {
    const error = new Error("Authentication is unavailable. Configure AUTH_SESSION_SECRET.");
    error.status = 503;
    throw error;
  }

  return developmentSecret;
}

function assertSessionAvailable() {
  getSessionSecret();
}

function createSessionToken(user) {
  const payload = Buffer.from(JSON.stringify({
    email: user.email,
    name: user.name,
    expiresAt: Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS
  })).toString("base64url");
  const signature = createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest("base64url");

  return `${payload}.${signature}`;
}

function getSessionUser(req) {
  const cookies = (req.headers.cookie || "").split(";");
  const cookie = cookies
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${COOKIE_NAME}=`));

  if (!cookie) {
    return null;
  }

  const token = cookie.slice(COOKIE_NAME.length + 1);
  const [payload, signature, extra] = token.split(".");
  if (
    !payload ||
    !signature ||
    extra !== undefined ||
    !/^[A-Za-z0-9_-]+$/.test(payload) ||
    !/^[A-Za-z0-9_-]+$/.test(signature)
  ) {
    return null;
  }

  const expectedSignature = createHmac("sha256", getSessionSecret())
    .update(payload)
    .digest();
  const actualSignature = Buffer.from(signature, "base64url");
  if (
    actualSignature.length !== expectedSignature.length ||
    !timingSafeEqual(actualSignature, expectedSignature)
  ) {
    return null;
  }

  try {
    const user = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    if (
      typeof user.email !== "string" ||
      typeof user.name !== "string" ||
      !Number.isInteger(user.expiresAt) ||
      user.expiresAt <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return { email: user.email, name: user.name };
  } catch {
    return null;
  }
}

function setSessionCookie(res, user) {
  const secure = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
  const attributes = [
    `${COOKIE_NAME}=${createSessionToken(user)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${SESSION_MAX_AGE_SECONDS}`
  ];
  if (secure) {
    attributes.push("Secure");
  }
  res.setHeader("Set-Cookie", attributes.join("; "));
}

function clearSessionCookie(res) {
  const secure = process.env.NODE_ENV === "production" || Boolean(process.env.VERCEL);
  const attributes = [
    `${COOKIE_NAME}=`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    "Max-Age=0"
  ];
  if (secure) {
    attributes.push("Secure");
  }
  res.setHeader("Set-Cookie", attributes.join("; "));
}

function requireAuthentication(req, res, next) {
  const user = getSessionUser(req);
  if (!user) {
    return res.status(401).json({
      error: "Please log in to access your analysis history."
    });
  }

  req.authenticatedUser = user;
  next();
}

module.exports = {
  assertSessionAvailable,
  createSessionToken,
  getSessionUser,
  setSessionCookie,
  clearSessionCookie,
  requireAuthentication
};
