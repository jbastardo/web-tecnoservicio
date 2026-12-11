import crypto from "crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { initialParticipants } from "@/lib/serverStorage";
import { Participant } from "@/types";
import { normalizeWhatsAppPhone } from "@/utils/formatUtils";

export const PARTICIPANT_SESSION_COOKIE = "onprotec_participant_session";

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 14; // 14 días

function getSessionSecret(): string {
  return (
    process.env.PARTICIPANT_SESSION_SECRET ||
    process.env.ADMIN_SECRET_KEY ||
    "onprotec_participant_portal_secret_2026"
  );
}

/**
 * Genera un hash seguro scrypt con salt aleatorio de 16 bytes.
 * Formato: scrypt$<saltHex>$<hashHex>
 */
export function hashParticipantPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt$${salt}$${derived}`;
}

/**
 * Verifica una contraseña en texto plano contra un hash almacenado en tiempo constante.
 */
export function verifyParticipantPassword(password: string, storedHash?: string | null): boolean {
  if (!storedHash || !password) return false;
  const parts = storedHash.split("$");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const [, salt, originalHex] = parts;
  if (!salt || !originalHex) return false;

  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(originalHex, "hex");
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

interface ParticipantTokenPayload {
  id: number;
  email: string;
  iat: number;
  exp: number;
}

/**
 * Crea un token firmado con HMAC-SHA256 para la cookie de sesión del participante.
 */
export function createParticipantSessionToken(participant: Participant): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const payload: ParticipantTokenPayload = {
    id: Number(participant.id),
    email: String(participant.email || "").trim().toLowerCase(),
    iat: nowSec,
    exp: nowSec + SESSION_TTL_SECONDS,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf-8").toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSessionSecret())
    .update(payloadB64)
    .digest("hex");
  return `${payloadB64}.${sig}`;
}

/**
 * Valida la firma HMAC y la expiración del token de sesión del participante.
 */
export function verifyParticipantSessionToken(
  token?: string | null
): { id: number; email: string } | null {
  if (!token) return null;
  const dotIdx = token.indexOf(".");
  if (dotIdx <= 0) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const sigHex = token.slice(dotIdx + 1);
  if (!payloadB64 || !sigHex) return null;

  try {
    const expectedSigHex = crypto
      .createHmac("sha256", getSessionSecret())
      .update(payloadB64)
      .digest("hex");

    const sigBuf = Buffer.from(sigHex, "hex");
    const expectedBuf = Buffer.from(expectedSigHex, "hex");
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return null;
    }

    const parsed = JSON.parse(
      Buffer.from(payloadB64, "base64url").toString("utf-8")
    ) as ParticipantTokenPayload;

    const nowSec = Math.floor(Date.now() / 1000);
    if (!parsed.id || !parsed.email || !parsed.exp || parsed.exp < nowSec) {
      return null;
    }

    return { id: Number(parsed.id), email: String(parsed.email).toLowerCase() };
  } catch {
    return null;
  }
}

export async function setParticipantSessionCookie(
  participant: Participant,
  request?: Request
): Promise<void> {
  const token = createParticipantSessionToken(participant);
  const isHttps = Boolean(
    request &&
      (request.headers.get("x-forwarded-proto") === "https" ||
        request.url.startsWith("https://"))
  );
  const cookieStore = await cookies();
  cookieStore.set(PARTICIPANT_SESSION_COOKIE, token, {
    httpOnly: true,
    path: "/",
    sameSite: "lax",
    secure: isHttps,
    maxAge: SESSION_TTL_SECONDS,
  });
}

export function getOwnedParticipantIds(participant: Participant): Set<number> {
  const ids = new Set<number>([Number(participant.id)]);
  const cleanEmail = String(participant.email || "").trim().toLowerCase();
  if (cleanEmail) {
    initialParticipants.forEach((p) => {
      if (!p.deletedAt && String(p.email || "").trim().toLowerCase() === cleanEmail) {
        ids.add(Number(p.id));
      }
    });
  }
  return ids;
}

export async function clearParticipantSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(PARTICIPANT_SESSION_COOKIE);
}

export async function getAuthenticatedParticipant(): Promise<Participant | null> {
  try {
    const cookieStore = await cookies();
    const rawToken = cookieStore.get(PARTICIPANT_SESSION_COOKIE)?.value;
    const verified = verifyParticipantSessionToken(rawToken);
    if (!verified) return null;

    const found = initialParticipants.find(
      (p) => !p.deletedAt && Number(p.id) === Number(verified.id)
    );
    return found || null;
  } catch {
    return null;
  }
}

export async function requireParticipant(): Promise<
  | { participant: Participant; errorResponse?: never }
  | { participant?: never; errorResponse: NextResponse }
> {
  const participant = await getAuthenticatedParticipant();
  if (!participant) {
    return {
      errorResponse: NextResponse.json(
        {
          success: false,
          error: "Sesión de participante requerida. Por favor inicia sesión en /portal.",
        },
        { status: 401 }
      ),
    };
  }
  return { participant };
}

/**
 * Valida la identidad del participante al activar su cuenta por primera vez:
 * acepta coincidencia por Cédula/RIF (si tiene registrada) o por teléfono WhatsApp registrado.
 */
export function matchesParticipantIdentity(
  participant: Participant,
  verificationValue: string
): boolean {
  const inputDigits = String(verificationValue || "").replace(/\D/g, "");
  if (inputDigits.length < 5) return false;

  const docDigits = String(participant.docNumber || "").replace(/\D/g, "");
  if (docDigits.length >= 5) {
    if (
      docDigits === inputDigits ||
      docDigits.replace(/^0+/, "") === inputDigits.replace(/^0+/, "")
    ) {
      return true;
    }
  }

  if (inputDigits.length >= 7 && participant.phone) {
    const storedNormalized = normalizeWhatsAppPhone(participant.phone);
    const inputNormalized = normalizeWhatsAppPhone(inputDigits);
    if (storedNormalized && inputNormalized && storedNormalized === inputNormalized) {
      return true;
    }
    const storedRawDigits = String(participant.phone).replace(/\D/g, "");
    if (
      storedRawDigits.length >= 10 &&
      inputDigits.length >= 10 &&
      storedRawDigits.slice(-10) === inputDigits.slice(-10)
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Sanitiza el participante para devolverlo al propio Portal de Clientes
 * (nunca expone hash de contraseña ni notas internas de CRM/tienda).
 */
export function sanitizeParticipantForPortal(p: Participant) {
  return {
    id: p.id,
    name: p.name,
    docType: p.docType,
    docNumber: p.docNumber || null,
    phone: p.phone,
    email: p.email,
    company: p.company || null,
    cargo: p.cargo || null,
    city: p.city || null,
    experienceLevel: p.experienceLevel || null,
    hasPortalAccount: Boolean(p.portalPasswordHash),
    portalActivatedAt: p.portalActivatedAt || null,
    portalLastLoginAt: p.portalLastLoginAt || null,
    createdAt: p.createdAt || null,
  };
}

/**
 * Sanitiza el participante para respuestas del Panel Administrativo
 * (elimina portalPasswordHash manteniendo indicadores de estado de acceso).
 */
export function sanitizeParticipantForAdmin<T extends Participant>(p: T) {
  const { portalPasswordHash, ...rest } = p;
  return {
    ...rest,
    hasPortalAccount: Boolean(portalPasswordHash),
  };
}

// =============================================================================
// Rate limiter ligero en memoria para login y activación (máx. 10 intentos / 15 min)
// =============================================================================
interface RateLimitBucket {
  count: number;
  resetAt: number;
}

const PORTAL_MAX_ATTEMPTS = 10;
const PORTAL_WINDOW_MS = 15 * 60 * 1000;
const rateLimitStore = new Map<string, RateLimitBucket>();

export function buildRateLimitKey(request: Request, email: string): string {
  const fwd = request.headers.get("x-forwarded-for") || "";
  const ip = fwd.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "local";
  return `${ip}:${email.trim().toLowerCase()}`;
}

export function checkPortalRateLimit(key: string): {
  allowed: boolean;
  retryAfterSeconds?: number;
} {
  const now = Date.now();
  const bucket = rateLimitStore.get(key);
  if (!bucket) return { allowed: true };
  if (bucket.resetAt <= now) {
    rateLimitStore.delete(key);
    return { allowed: true };
  }
  if (bucket.count >= PORTAL_MAX_ATTEMPTS) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)),
    };
  }
  return { allowed: true };
}

export function recordPortalFailedAttempt(key: string): void {
  const now = Date.now();
  const bucket = rateLimitStore.get(key);
  if (!bucket || bucket.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + PORTAL_WINDOW_MS });
  } else {
    bucket.count += 1;
    rateLimitStore.set(key, bucket);
  }
}

export function clearPortalRateLimit(key: string): void {
  rateLimitStore.delete(key);
}
