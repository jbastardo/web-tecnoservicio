import { NextResponse } from "next/server";
import { initialParticipants, persistDataset } from "@/lib/serverStorage";
import {
  buildRateLimitKey,
  checkPortalRateLimit,
  clearPortalRateLimit,
  getAuthenticatedParticipant,
  getOwnedParticipantIds,
  hashParticipantPassword,
  matchesParticipantIdentity,
  recordPortalFailedAttempt,
  requireParticipant,
  sanitizeParticipantForPortal,
  setParticipantSessionCookie,
  clearParticipantSessionCookie,
  verifyParticipantPassword,
} from "@/lib/participantAuth";

function findActiveParticipantsByEmail(rawEmail: string) {
  const cleanEmail = String(rawEmail || "").trim().toLowerCase();
  if (!cleanEmail) return [];
  return initialParticipants.filter(
    (p) => !p.deletedAt && String(p.email || "").trim().toLowerCase() === cleanEmail
  );
}

export async function GET() {
  try {
    const participant = await getAuthenticatedParticipant();
    if (!participant) {
      return NextResponse.json({
        success: true,
        authenticated: false,
        participant: null,
      });
    }
    return NextResponse.json({
      success: true,
      authenticated: true,
      participant: sanitizeParticipantForPortal(participant),
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const action = String(body?.action || "login").trim();

    // 1. Verificar si el correo existe y si ya tiene contraseña activada
    if (action === "check-email") {
      const cleanEmail = String(body?.email || "").trim().toLowerCase();
      if (!cleanEmail || !cleanEmail.includes("@")) {
        return NextResponse.json(
          { success: false, error: "Ingresa un correo electrónico válido." },
          { status: 400 }
        );
      }

      const matches = findActiveParticipantsByEmail(cleanEmail);
      const activated = matches.some((p) => Boolean(p.portalPasswordHash));
      const hasDocNumber = matches.some(
        (p) => p.docNumber && String(p.docNumber).replace(/\D/g, "").length >= 5
      );
      return NextResponse.json({
        success: true,
        exists: matches.length > 0,
        activated,
        hasDocNumber,
      });
    }

    // 2. Cambio de contraseña desde el perfil autenticado
    if (action === "change-password") {
      const auth = await requireParticipant();
      if (auth.errorResponse) return auth.errorResponse;

      const currentPassword = String(body?.currentPassword || "");
      const newPassword = String(body?.newPassword || "");

      if (newPassword.length < 6) {
        return NextResponse.json(
          {
            success: false,
            error: "La nueva contraseña debe tener al menos 6 caracteres.",
          },
          { status: 400 }
        );
      }

      if (
        auth.participant.portalPasswordHash &&
        !verifyParticipantPassword(currentPassword, auth.participant.portalPasswordHash)
      ) {
        return NextResponse.json(
          { success: false, error: "La contraseña actual no es correcta." },
          { status: 401 }
        );
      }

      const ownedIds = getOwnedParticipantIds(auth.participant);
      const nowIso = new Date().toISOString();
      const newHash = hashParticipantPassword(newPassword);
      let updatedPrimary = auth.participant;

      for (let i = 0; i < initialParticipants.length; i++) {
        if (ownedIds.has(Number(initialParticipants[i].id))) {
          initialParticipants[i] = {
            ...initialParticipants[i],
            portalPasswordHash: newHash,
            portalActivatedAt: initialParticipants[i].portalActivatedAt || nowIso,
            updatedAt: nowIso,
          };
          if (Number(initialParticipants[i].id) === Number(auth.participant.id)) {
            updatedPrimary = initialParticipants[i];
          }
        }
      }

      await persistDataset();
      await setParticipantSessionCookie(updatedPrimary, request);

      return NextResponse.json({
        success: true,
        message: "Tu contraseña ha sido actualizada correctamente.",
      });
    }

    // 3. Activación de cuenta por primera vez (para participantes ya inscritos)
    if (action === "activate") {
      const cleanEmail = String(body?.email || "").trim().toLowerCase();
      const verificationValue = String(body?.verificationValue || "").trim();
      const password = String(body?.password || "");

      if (!cleanEmail || !cleanEmail.includes("@")) {
        return NextResponse.json(
          { success: false, error: "Ingresa tu correo electrónico registrado." },
          { status: 400 }
        );
      }
      if (!verificationValue) {
        return NextResponse.json(
          {
            success: false,
            error: "Ingresa tu número de Cédula/RIF o teléfono WhatsApp registrado.",
          },
          { status: 400 }
        );
      }
      if (password.length < 6) {
        return NextResponse.json(
          {
            success: false,
            error: "Crea una contraseña de al menos 6 caracteres.",
          },
          { status: 400 }
        );
      }

      const rateKey = buildRateLimitKey(request, cleanEmail);
      const rate = checkPortalRateLimit(rateKey);
      if (!rate.allowed) {
        return NextResponse.json(
          {
            success: false,
            error: `Demasiados intentos fallidos. Intenta nuevamente en ${Math.ceil(
              (rate.retryAfterSeconds || 60) / 60
            )} minutos.`,
          },
          { status: 429 }
        );
      }

      const matches = findActiveParticipantsByEmail(cleanEmail);
      if (matches.length === 0) {
        recordPortalFailedAttempt(rateKey);
        return NextResponse.json(
          {
            success: false,
            error:
              "No encontramos una inscripción activa asociada a ese correo. Por favor regístrate primero en un curso desde la portada.",
          },
          { status: 404 }
        );
      }

      if (matches.some((p) => Boolean(p.portalPasswordHash))) {
        return NextResponse.json(
          {
            success: false,
            code: "ALREADY_ACTIVATED",
            error:
              "Tu cuenta ya está activada. Inicia sesión con tu contraseña o solicita un restablecimiento con el equipo de OnProtec.",
          },
          { status: 409 }
        );
      }

      const verifiedMatch = matches.find((p) =>
        matchesParticipantIdentity(p, verificationValue)
      );
      if (!verifiedMatch) {
        recordPortalFailedAttempt(rateKey);
        return NextResponse.json(
          {
            success: false,
            error:
              "La cédula/RIF o teléfono WhatsApp no coincide con nuestros registros para ese correo.",
          },
          { status: 401 }
        );
      }

      clearPortalRateLimit(rateKey);
      const nowIso = new Date().toISOString();
      const newHash = hashParticipantPassword(password);
      const matchIds = new Set(matches.map((m) => Number(m.id)));
      let primaryParticipant = verifiedMatch;

      for (let i = 0; i < initialParticipants.length; i++) {
        if (matchIds.has(Number(initialParticipants[i].id))) {
          initialParticipants[i] = {
            ...initialParticipants[i],
            portalPasswordHash: newHash,
            portalActivatedAt: nowIso,
            portalLastLoginAt: nowIso,
            updatedAt: nowIso,
          };
          if (Number(initialParticipants[i].id) === Number(verifiedMatch.id)) {
            primaryParticipant = initialParticipants[i];
          }
        }
      }

      await persistDataset();
      await setParticipantSessionCookie(primaryParticipant, request);

      return NextResponse.json({
        success: true,
        participant: sanitizeParticipantForPortal(primaryParticipant),
        message: `¡Cuenta activada! Bienvenido a tu Portal OnProtec, ${primaryParticipant.name}.`,
      });
    }

    // 4. Inicio de sesión tradicional (correo + contraseña)
    const cleanEmail = String(body?.email || "").trim().toLowerCase();
    const password = String(body?.password || "");

    if (!cleanEmail || !password) {
      return NextResponse.json(
        { success: false, error: "Ingresa tu correo electrónico y contraseña." },
        { status: 400 }
      );
    }

    const rateKey = buildRateLimitKey(request, cleanEmail);
    const rate = checkPortalRateLimit(rateKey);
    if (!rate.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: `Demasiados intentos fallidos. Espera ${Math.ceil(
            (rate.retryAfterSeconds || 60) / 60
          )} minutos antes de volver a intentar.`,
        },
        { status: 429 }
      );
    }

    const matches = findActiveParticipantsByEmail(cleanEmail);
    if (matches.length === 0) {
      recordPortalFailedAttempt(rateKey);
      return NextResponse.json(
        {
          success: false,
          error: "Correo electrónico o contraseña incorrectos.",
        },
        { status: 401 }
      );
    }

    const activatedRecords = matches.filter((p) => Boolean(p.portalPasswordHash));
    if (activatedRecords.length === 0) {
      return NextResponse.json(
        {
          success: false,
          code: "ACCOUNT_NOT_ACTIVATED",
          error:
            "Tu correo está registrado en OnProtec, pero aún no has creado tu contraseña de acceso. Activa tu cuenta usando tu Cédula o WhatsApp.",
        },
        { status: 403 }
      );
    }

    const authenticatedRecord = activatedRecords.find((p) =>
      verifyParticipantPassword(password, p.portalPasswordHash)
    );
    if (!authenticatedRecord) {
      recordPortalFailedAttempt(rateKey);
      return NextResponse.json(
        {
          success: false,
          error: "Correo electrónico o contraseña incorrectos.",
        },
        { status: 401 }
      );
    }

    clearPortalRateLimit(rateKey);
    const nowIso = new Date().toISOString();
    const matchIds = new Set(matches.map((m) => Number(m.id)));
    let primaryParticipant = authenticatedRecord;

    for (let i = 0; i < initialParticipants.length; i++) {
      if (matchIds.has(Number(initialParticipants[i].id))) {
        initialParticipants[i] = {
          ...initialParticipants[i],
          portalLastLoginAt: nowIso,
          updatedAt: nowIso,
        };
        if (Number(initialParticipants[i].id) === Number(authenticatedRecord.id)) {
          primaryParticipant = initialParticipants[i];
        }
      }
    }

    await persistDataset();
    await setParticipantSessionCookie(primaryParticipant, request);

    return NextResponse.json({
      success: true,
      participant: sanitizeParticipantForPortal(primaryParticipant),
      message: `Bienvenido nuevamente, ${primaryParticipant.name}.`,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE() {
  try {
    await clearParticipantSessionCookie();
    return NextResponse.json({ success: true, message: "Sesión cerrada." });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
