import { NextResponse } from "next/server";
import {
  initialParticipants,
  initialRegistrations,
  initialSurveys,
  initialTrainings,
  persistDataset,
} from "@/lib/serverStorage";
import {
  getOwnedParticipantIds,
  requireParticipant,
  sanitizeParticipantForPortal,
} from "@/lib/participantAuth";
import {
  canParticipantAccessMaterial,
  getMaterialLockReason,
} from "@/lib/materialsStorage";
import { TrainingMaterial } from "@/types";

const DEFAULT_PAID_METHODS = [
  "Binance (Pabilo)",
  "Pago Móvil",
  "Zelle USD",
  "Transferencia Bancaria Bs",
];

export async function GET() {
  const auth = await requireParticipant();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const participant = auth.participant;
    const ownedIds = getOwnedParticipantIds(participant);
    const nowMs = Date.now();

    const regs = initialRegistrations
      .filter((r) => !r.deletedAt && ownedIds.has(Number(r.participantId)))
      .map((r) => {
        const training =
          initialTrainings.find((t) => Number(t.id) === Number(r.trainingId)) || r.training;
        const isPaidEvent =
          Number(training?.price ?? r.amount ?? 0) > 0 || training?.isFree === false;
        const isAutoValidated = Boolean(r.isPaid || r.pabiloStatus === "approved");
        const canModifyPayment =
          isPaidEvent &&
          !r.isPaid &&
          r.pabiloStatus !== "approved" &&
          r.status !== "Cancelado";

        const isConfirmedOrAttended =
          r.status === "Confirmado" ||
          r.status === "Asistió" ||
          (isPaidEvent && isAutoValidated);

        const rawLocation =
          training?.location || "Torre América, Piso 14, Urb. El Recreo, Caracas";
        const visibleLocation = isConfirmedOrAttended ? rawLocation : null;
        const locationHiddenReason = isConfirmedOrAttended
          ? null
          : "La dirección exacta de la sala se mostrará una vez confirmado tu cupo.";

        const eventMs = training?.eventDate ? new Date(training.eventDate).getTime() : 0;
        const cashAllowed = !eventMs || eventMs - nowMs > 48 * 60 * 60 * 1000;

        const allowedPaymentMethods =
          Array.isArray(training?.paymentMethods) && training.paymentMethods.length > 0
            ? training.paymentMethods
            : DEFAULT_PAID_METHODS;

        const rawMaterials: TrainingMaterial[] = Array.isArray(training?.materials)
          ? training.materials
          : [];

        const materials = rawMaterials.map((mat) => {
          const unlocked =
            r.status !== "Cancelado" && canParticipantAccessMaterial(mat, r.status);
          return {
            id: mat.id,
            title: mat.title,
            description: mat.description || null,
            sourceType: mat.sourceType,
            fileName: mat.fileName || null,
            mimeType: mat.mimeType || null,
            fileSize: mat.fileSize || null,
            accessLevel: mat.accessLevel,
            createdAt: mat.createdAt,
            unlocked,
            lockReason: unlocked ? null : getMaterialLockReason(mat.accessLevel),
            downloadUrl: unlocked
              ? mat.sourceType === "link"
                ? mat.externalUrl || null
                : `/api/portal/materials/${training?.id || r.trainingId}/${mat.id}`
              : null,
          };
        });

        const hasCompletedSurvey = initialSurveys.some(
          (s) =>
            Number(s.trainingId) === Number(r.trainingId) &&
            (ownedIds.has(Number(s.participantId)) ||
              (s.participantName &&
                s.participantName.trim().toLowerCase() ===
                  participant.name.trim().toLowerCase()))
        );

        return {
          id: r.id,
          trainingId: r.trainingId,
          status: r.status,
          amount: Number(r.amount) || Number(training?.price) || 0,
          currency: r.currency || training?.currency || "USD",
          isPaid: Boolean(r.isPaid),
          paymentDate: r.paymentDate || null,
          paymentMethod: r.paymentMethod || null,
          paymentReference: r.paymentReference || null,
          pabiloTransactionId: r.pabiloTransactionId || null,
          pabiloStatus: r.pabiloStatus || "pending",
          invoiceNumber: r.invoiceNumber || null,
          paymentProofUrl: r.paymentProofUrl || null,
          paymentProofUpdatedAt: r.paymentProofUpdatedAt || null,
          paymentProofHistory: Array.isArray(r.paymentProofHistory)
            ? r.paymentProofHistory
            : [],
          paymentNotes: r.paymentNotes || null,
          checkInAt: r.checkInAt || null,
          createdAt: r.createdAt || null,
          updatedAt: r.updatedAt || null,
          isPaidEvent,
          isAutoValidated,
          canModifyPayment,
          cashAllowed,
          allowedPaymentMethods,
          hasCompletedSurvey,
          surveyUrl:
            training?.id && r.status === "Asistió" ? `/encuesta/${training.id}` : null,
          training: {
            id: training?.id || r.trainingId,
            code: training?.code || `CAP-${r.trainingId}`,
            name: training?.name || r.originalFormName || "Capacitación OnProtec",
            type: training?.type || "Workshop",
            brand: training?.brand || "OnProtec",
            instructor: training?.instructor || "Especialista OnProtec",
            eventDate:
              training?.eventDate || r.formSubmittedAt || r.createdAt || new Date().toISOString(),
            price: Number(training?.price ?? r.amount ?? 0),
            currency: training?.currency || r.currency || "USD",
            isFree: !isPaidEvent,
            status: training?.status || "Planificado",
            description: training?.description || null,
            presentationNotes: training?.presentationNotes || null,
            coverImageUrl: training?.coverImageUrl || null,
            location: visibleLocation,
            locationHiddenReason,
          },
          materials,
        };
      })
      .sort(
        (a, b) =>
          new Date(b.training.eventDate || 0).getTime() -
          new Date(a.training.eventDate || 0).getTime()
      );

    const attendedCount = regs.filter((r) => r.status === "Asistió").length;
    const activeRequestsCount = regs.filter((r) =>
      ["Inscrito", "Confirmado", "Lista de Espera"].includes(r.status)
    ).length;
    const pendingPaymentsCount = regs.filter((r) => r.canModifyPayment).length;
    const unlockedMaterialsCount = regs.reduce(
      (acc, r) => acc + r.materials.filter((m) => m.unlocked).length,
      0
    );

    return NextResponse.json({
      success: true,
      participant: sanitizeParticipantForPortal(participant),
      summary: {
        totalRegistrations: regs.length,
        attendedCount,
        activeRequestsCount,
        pendingPaymentsCount,
        unlockedMaterialsCount,
      },
      registrations: regs,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const auth = await requireParticipant();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    const { name, phone, company, cargo, city } = body || {};

    const idx = initialParticipants.findIndex(
      (p) => Number(p.id) === Number(auth.participant.id)
    );
    if (idx === -1) {
      return NextResponse.json(
        { success: false, error: "Participante no encontrado." },
        { status: 404 }
      );
    }

    const cleanName = name !== undefined ? String(name).trim() : initialParticipants[idx].name;
    const cleanPhone = phone !== undefined ? String(phone).trim() : initialParticipants[idx].phone;

    if (!cleanName || !cleanPhone) {
      return NextResponse.json(
        { success: false, error: "Nombre completo y WhatsApp son obligatorios." },
        { status: 400 }
      );
    }

    const ownedIds = getOwnedParticipantIds(auth.participant);
    const nowIso = new Date().toISOString();
    let updated = auth.participant;

    for (let i = 0; i < initialParticipants.length; i++) {
      if (ownedIds.has(Number(initialParticipants[i].id))) {
        const nextRec = {
          ...initialParticipants[i],
          name: cleanName,
          phone: cleanPhone,
          ...(company !== undefined && { company: String(company).trim() || null }),
          ...(cargo !== undefined && { cargo: String(cargo).trim() || null }),
          ...(city !== undefined && { city: String(city).trim() || null }),
          updatedAt: nowIso,
        };
        initialParticipants[i] = nextRec;
        if (Number(nextRec.id) === Number(auth.participant.id)) {
          updated = nextRec;
        }
      }
    }

    // Sincronizar copia embebida en inscripciones del participante
    initialRegistrations.forEach((r) => {
      if (ownedIds.has(Number(r.participantId))) {
        r.participant = { ...r.participant, ...updated };
      }
    });

    await persistDataset();

    return NextResponse.json({
      success: true,
      participant: sanitizeParticipantForPortal(updated),
      message: "Tus datos de perfil fueron actualizados.",
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
