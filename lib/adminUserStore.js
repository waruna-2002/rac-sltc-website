import crypto from "node:crypto";
import dbConnect from "@/lib/mongodb";
import AdminUser from "@/models/AdminUser";

export const TRUSTED_DEVICE_COOKIE_NAME = "rotaract_trusted_device";
export const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000; // 3 Days inactivity rule

const dynamicDeviceSecret = crypto.randomBytes(32).toString("hex");
function getDeviceSecret() {
  return process.env.ADMIN_SESSION_SECRET || dynamicDeviceSecret;
}

export const DEFAULT_ADMIN_EMAIL = (
  process.env.ADMIN_EMAIL || "rotaractsltc@gmail.com"
)
  .toLowerCase()
  .trim();

const DEFAULT_INITIAL_PASSCODE =
  process.env.ADMIN_PASSCODE ||
  (process.env.NODE_ENV === "production"
    ? crypto.randomBytes(24).toString("hex")
    : "admin123");

export function hashPassword(plainPassword) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto
    .pbkdf2Sync(plainPassword, salt, 100000, 64, "sha512")
    .toString("hex");
  return { hash, salt };
}

export function verifyPassword(plainPassword, storedHash, storedSalt) {
  if (!plainPassword || !storedHash || !storedSalt) return false;
  try {
    const derived = crypto
      .pbkdf2Sync(plainPassword, storedSalt, 100000, 64, "sha512")
      .toString("hex");
    const derivedBuf = Buffer.from(derived, "hex");
    const storedBuf = Buffer.from(storedHash, "hex");
    if (derivedBuf.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derivedBuf, storedBuf);
  } catch {
    return false;
  }
}

export function signDeviceToken(deviceId) {
  const signature = crypto
    .createHmac("sha256", getDeviceSecret())
    .update(deviceId)
    .digest("base64url");
  return `${deviceId}.${signature}`;
}

export function verifyDeviceToken(token) {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [deviceId, signature] = parts;
  const expectedSig = crypto
    .createHmac("sha256", getDeviceSecret())
    .update(deviceId)
    .digest("base64url");

  const sigBuf = Buffer.from(signature);
  const expBuf = Buffer.from(expectedSig);
  if (
    sigBuf.length !== expBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expBuf)
  ) {
    return null;
  }
  return deviceId;
}

const fallbackSaltAndHash = hashPassword(DEFAULT_INITIAL_PASSCODE);
let memoryAdminState = {
  email: DEFAULT_ADMIN_EMAIL,
  role: "super_admin",
  passwordHash: fallbackSaltAndHash.hash,
  passwordSalt: fallbackSaltAndHash.salt,
  tokenVersion: 1,
  passwordChangedAt: null,
  trustedDevices: [],
  activeOtp: null,
  resetToken: null,
};

export async function getAdminUser(email = DEFAULT_ADMIN_EMAIL) {
  const cleanEmail = email.toLowerCase().trim();

  try {
    await dbConnect();
    let admin = await AdminUser.findOne({ email: cleanEmail });

    if (!admin && cleanEmail === DEFAULT_ADMIN_EMAIL) {
      const initial = hashPassword(DEFAULT_INITIAL_PASSCODE);
      admin = await AdminUser.create({
        email: DEFAULT_ADMIN_EMAIL,
        role: "super_admin",
        passwordHash: initial.hash,
        passwordSalt: initial.salt,
        tokenVersion: 1,
        trustedDevices: [],
      });
      console.log(`[AdminStore] Default admin seeded in MongoDB: ${DEFAULT_ADMIN_EMAIL}`);
    }

    if (admin) return admin;
  } catch (err) {
    console.warn(
      `[AdminStore] MongoDB connection unavailable (${err.message}). Using memory fallback store.`
    );
  }

  if (cleanEmail === memoryAdminState.email) {
    return memoryAdminState;
  }
  return null;
}

export async function getAdminTokenVersion(email = DEFAULT_ADMIN_EMAIL) {
  const cleanEmail = (email || DEFAULT_ADMIN_EMAIL).toLowerCase().trim();
  try {
    await dbConnect();
    const admin = await AdminUser.findOne({ email: cleanEmail })
      .select("tokenVersion")
      .lean();
    if (admin) return admin.tokenVersion ?? 1;
  } catch {
    // Fallback to memory state when DB is unreachable
  }
  if (cleanEmail === memoryAdminState.email) {
    return memoryAdminState.tokenVersion ?? 1;
  }
  return 1;
}

export async function incrementTokenVersion(email = DEFAULT_ADMIN_EMAIL) {
  const cleanEmail = (email || DEFAULT_ADMIN_EMAIL).toLowerCase().trim();
  try {
    await dbConnect();
    const updated = await AdminUser.findOneAndUpdate(
      { email: cleanEmail },
      { $inc: { tokenVersion: 1 }, $set: { trustedDevices: [] } },
      { new: true }
    );
    if (updated) {
      memoryAdminState.tokenVersion = updated.tokenVersion;
      memoryAdminState.trustedDevices = [];
      return updated.tokenVersion;
    }
  } catch (err) {
    console.warn(`[AdminStore] DB error in incrementTokenVersion: ${err.message}`);
  }
  memoryAdminState.tokenVersion = (memoryAdminState.tokenVersion || 1) + 1;
  memoryAdminState.trustedDevices = [];
  return memoryAdminState.tokenVersion;
}

export async function revokeTrustedDevice(email = DEFAULT_ADMIN_EMAIL, deviceId) {
  const cleanEmail = (email || DEFAULT_ADMIN_EMAIL).toLowerCase().trim();
  if (!deviceId) return false;
  try {
    await dbConnect();
    await AdminUser.findOneAndUpdate(
      { email: cleanEmail },
      { $pull: { trustedDevices: { deviceId } } }
    );
  } catch (err) {
    console.warn(`[AdminStore] DB error in revokeTrustedDevice: ${err.message}`);
  }
  memoryAdminState.trustedDevices = (memoryAdminState.trustedDevices || []).filter(
    (d) => d.deviceId !== deviceId
  );
  return true;
}

export function checkDeviceTrustStatus(admin, deviceId) {
  if (!admin || !deviceId) {
    return { trusted: false, reason: "no_device_id" };
  }

  const devices = admin.trustedDevices || [];
  const device = devices.find((d) => d.deviceId === deviceId);

  if (!device) {
    return { trusted: false, reason: "new_device" };
  }

  const lastActive = new Date(device.lastActiveAt).getTime();
  const elapsed = Date.now() - lastActive;

  if (elapsed > THREE_DAYS_MS) {
    return {
      trusted: false,
      reason: "inactivity_3_days",
      elapsedDays: Math.floor(elapsed / (24 * 60 * 60 * 1000)),
    };
  }

  return { trusted: true, device };
}

export async function registerTrustedDevice(
  email,
  { deviceId, userAgent = "", ip = "" }
) {
  const cleanEmail = email.toLowerCase().trim();
  const now = new Date();

  try {
    await dbConnect();
    const admin = await AdminUser.findOne({ email: cleanEmail });
    if (admin) {
      const existingIdx = admin.trustedDevices.findIndex(
        (d) => d.deviceId === deviceId
      );
      if (existingIdx >= 0) {
        admin.trustedDevices[existingIdx].lastActiveAt = now;
        admin.trustedDevices[existingIdx].ip =
          ip || admin.trustedDevices[existingIdx].ip;
        admin.trustedDevices[existingIdx].userAgent =
          userAgent || admin.trustedDevices[existingIdx].userAgent;
      } else {
        admin.trustedDevices.push({
          deviceId,
          userAgent,
          ip,
          createdAt: now,
          lastActiveAt: now,
        });
      }
      admin.markModified("trustedDevices");
      await admin.save();
      return true;
    }
  } catch (err) {
    console.warn(
      `[AdminStore] DB error in registerTrustedDevice: ${err.message}. Updating memory.`
    );
  }

  if (cleanEmail === memoryAdminState.email) {
    const existingIdx = memoryAdminState.trustedDevices.findIndex(
      (d) => d.deviceId === deviceId
    );
    if (existingIdx >= 0) {
      memoryAdminState.trustedDevices[existingIdx].lastActiveAt = now;
    } else {
      memoryAdminState.trustedDevices.push({
        deviceId,
        userAgent,
        ip,
        createdAt: now,
        lastActiveAt: now,
      });
    }
    return true;
  }

  return false;
}

export async function createOtp(email, purpose = "login_2fa") {
  const cleanEmail = email.toLowerCase().trim();
  const code = crypto.randomInt(100000, 999999).toString();
  const tempToken = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

  try {
    await dbConnect();
    const admin = await AdminUser.findOne({ email: cleanEmail });
    if (admin) {
      admin.activeOtp = {
        code,
        purpose,
        tempToken,
        expiresAt,
        attempts: 0,
      };
      await admin.save();
      return { code, tempToken, expiresAt };
    }
  } catch (err) {
    console.warn(`[AdminStore] DB error in createOtp: ${err.message}. Using memory store.`);
  }

  if (cleanEmail === memoryAdminState.email) {
    memoryAdminState.activeOtp = {
      code,
      purpose,
      tempToken,
      expiresAt,
      attempts: 0,
    };
    return { code, tempToken, expiresAt };
  }

  return null;
}

export async function verifyOtp(email, inputCode, expectedPurpose, tempToken) {
  const cleanEmail = email.toLowerCase().trim();
  const cleanCode = (inputCode || "").toString().trim();

  const verifyLogic = (activeOtp) => {
    if (!activeOtp || !activeOtp.code) {
      return {
        valid: false,
        error: "No active verification code found. Please request a new one.",
      };
    }

    if (activeOtp.purpose !== expectedPurpose) {
      return { valid: false, error: "Invalid verification purpose." };
    }

    if (!tempToken || activeOtp.tempToken !== tempToken) {
      return {
        valid: false,
        error: "Session token mismatch. Please request a new code.",
      };
    }

    if (new Date() > new Date(activeOtp.expiresAt)) {
      return {
        valid: false,
        error: "Verification code expired (10 min limit). Please request a new one.",
      };
    }

    if (activeOtp.attempts >= 5) {
      return {
        valid: false,
        error: "Too many incorrect OTP attempts. Code invalidated.",
      };
    }

    const codeBuf = Buffer.from(activeOtp.code);
    const inputBuf = Buffer.from(cleanCode);
    if (
      codeBuf.length !== inputBuf.length ||
      !crypto.timingSafeEqual(codeBuf, inputBuf)
    ) {
      activeOtp.attempts = (activeOtp.attempts || 0) + 1;
      return {
        valid: false,
        error: "Incorrect verification code.",
        remainingAttempts: 5 - activeOtp.attempts,
      };
    }

    return { valid: true };
  };

  try {
    await dbConnect();
    const admin = await AdminUser.findOne({ email: cleanEmail });
    if (admin) {
      const check = verifyLogic(admin.activeOtp);
      if (!check.valid) {
        await admin.save();
        return check;
      }
      admin.activeOtp = null;
      await admin.save();
      return { valid: true };
    }
  } catch (err) {
    console.warn(`[AdminStore] DB error in verifyOtp: ${err.message}. Checking memory store.`);
  }

  if (cleanEmail === memoryAdminState.email) {
    const check = verifyLogic(memoryAdminState.activeOtp);
    if (!check.valid) return check;
    memoryAdminState.activeOtp = null;
    return { valid: true };
  }

  return { valid: false, error: "Account not found." };
}

export async function createPasswordResetToken(email) {
  const cleanEmail = email.toLowerCase().trim();
  const token = crypto.randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

  try {
    await dbConnect();
    const admin = await AdminUser.findOne({ email: cleanEmail });
    if (admin) {
      admin.resetToken = { token, expiresAt };
      await admin.save();
      return token;
    }
  } catch (err) {
    console.warn(`[AdminStore] DB error in createPasswordResetToken: ${err.message}.`);
  }

  if (cleanEmail === memoryAdminState.email) {
    memoryAdminState.resetToken = { token, expiresAt };
    return token;
  }

  return token;
}

export async function updateAdminPassword(email, resetToken, newPassword) {
  const cleanEmail = email.toLowerCase().trim();
  const { hash, salt } = hashPassword(newPassword);

  const validateResetToken = (tokenRecord) => {
    if (!tokenRecord || !tokenRecord.token) return false;
    const storedBuf = Buffer.from(tokenRecord.token);
    const inputBuf = Buffer.from(resetToken || "");
    if (
      storedBuf.length !== inputBuf.length ||
      !crypto.timingSafeEqual(storedBuf, inputBuf)
    ) {
      return false;
    }
    if (new Date() > new Date(tokenRecord.expiresAt)) return false;
    return true;
  };

  try {
    await dbConnect();
    const admin = await AdminUser.findOne({ email: cleanEmail });
    if (admin) {
      if (!validateResetToken(admin.resetToken)) {
        return {
          success: false,
          error: "Invalid or expired password reset session.",
        };
      }

      admin.passwordHash = hash;
      admin.passwordSalt = salt;
      admin.tokenVersion = (admin.tokenVersion || 1) + 1;
      admin.passwordChangedAt = new Date();
      admin.resetToken = null;
      admin.activeOtp = null;
      admin.trustedDevices = [];
      await admin.save();
      memoryAdminState.tokenVersion = admin.tokenVersion;
      return { success: true };
    }
  } catch (err) {
    console.warn(`[AdminStore] DB error in updateAdminPassword: ${err.message}.`);
  }

  if (cleanEmail === memoryAdminState.email) {
    if (!validateResetToken(memoryAdminState.resetToken)) {
      return {
        success: false,
        error: "Invalid or expired password reset session.",
      };
    }

    memoryAdminState.passwordHash = hash;
    memoryAdminState.passwordSalt = salt;
    memoryAdminState.tokenVersion = (memoryAdminState.tokenVersion || 1) + 1;
    memoryAdminState.passwordChangedAt = new Date();
    memoryAdminState.resetToken = null;
    memoryAdminState.activeOtp = null;
    memoryAdminState.trustedDevices = [];
    return { success: true };
  }

  return { success: false, error: "Admin user not found." };
}
