import { NextResponse } from "next/server";
import {
  initialRegistrations,
  initialTrainings,
  appendAuditLog,
  persistDataset,
} from "@/lib/serverStorage";
import { getOwnedParticipantIds, requireParticipant } from "@/lib/participantAuth";
import { savePaymentProofFile } from "@/lib/materialsStorage";
import { pabiloService } from "@/services/pabiloService";
import { PaymentProofHistoryEntry } from "@/types";

export async function POST(request: Request) {
  const auth = await requireParticipant();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const contentType = request.headers.get("content-type") || "";
    let registrationIdRaw = "";
    let paymentMethod = "";
    let paymentReference = "";
    let paymentDate = "";
    let paymentNotes = "";
    let pabiloPaymentId = "";
    let pabiloVerificationToken = "";
    let uploadedFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      registrationIdRaw = String(formData.get("registrationId") || "");
      paymentMethod = String(formData.get("paymentMethod") || "").trim();
      paymentReference = String(formData.get("paymentReference") || "").trim();
      paymentDate = String(formData.get("paymentDate") || "").trim();
      paymentNotes = String(formData.get("paymentNotes") || "").trim();
      pabiloPaymentId = String(formData.get("pabiloPaymentId") || "").trim();
      pabiloVerificationToken = String(formData.get("pabiloVerificationToken") || "").trim();
      const fileEntry = formData.get("file");
      if (fileEntry && typeof fileEntry === "object" && "arrayBuffer" in fileEntry && fileEntry.size > 0) {
        uploadedFile = fileEntry as File;
      }
    } else {
      const body = await request.json();
      registrationIdRaw = String(body?.registrationId || "");
      paymentMethod = String(body?.paymentMethod || "").trim();
      paymentReference = String(body?.paymentReference || "").trim();
      paymentDate = String(body?.paymentDate || "").trim();
      paymentNotes = String(body?.paymentNotes || "").trim();
      pabiloPaymentId = String(body?.pabiloPaymentId || "").trim();
      pabiloVerificationToken = String(body?.pabiloVerificationToken || "").trim();
    }

    const registrationId = parseInt(registrationIdRaw, 10);
    if (!registrationId) {
      return NextResponse.json(
        { success: false, error: "Debes indicar el ID de inscripción." },
        { status: 400 }
      );
    }

    const regIndex = initialRegistrations.findIndex(
      (r) => !r.deletedAt && Number(r.id) === registrationId
    );
    if (regIndex === -1) {
      return NextResponse.json(
        { success: false, error: "Inscripción no encontrada." },
        { status: 404 }
      );
    }

    const reg = initialRegistrations[regIndex];
    const ownedIds = getOwnedParticipantIds(auth.participant);
    if (!ownedIds.has(Number(reg.participantId))) {
      return NextResponse.json(
        { success: false, error: "No tienes permiso para modificar esta inscripción." },
        { status: 403 }
      );
    }

    if (reg.status === "Cancelado") {
      return NextResponse.json(
        { success: false, error: "Esta inscripción se encuentra cancelada." },
        { status: 400 }
      );
    }

    const training =
      initialTrainings.find((t) => Number(t.id) === Number(reg.trainingId)) || reg.training;
    const isPaidEvent =
      Number(training?.price ?? reg.amount ?? 0) > 0 || training?.isFree === false;

    if (!isPaidEvent) {
      return NextResponse.json(
        {
          success: false,
          error: "Esta capacitación es gratuita y no requiere comprobante de pago.",
        },
        { status: 400 }
      );
    }

    // Regla estricta: pagos ya autovalidados (Binance/Pabilo) o aprobados no aceptan cambios/comprobantes
    if (reg.isPaid || reg.pabiloStatus === "approved") {
      return NextResponse.json(
        {
          success: false,
          error:
            "Tu pago ya fue confirmado y validado. No es necesario ni posible subir o modificar comprobantes.",
        },
        { status: 409 }
      );
    }

    const chosenMethod = paymentMethod || reg.paymentMethod || "Pago Móvil";
    const isBinanceMethod =
      /binance|pabilo/i.test(chosenMethod) &&
      !/zelle|efectivo|transferencia/i.test(chosenMethod);
    const isCashMethod = /efectivo/i.test(chosenMethod);
    const nowIso = new Date().toISOString();

    // Caso 1: Validación instantánea de Binance vía Pabilo (no requiere comprobante gráfico)
    if (isBinanceMethod) {
      if (paymentReference.length < 4) {
        return NextResponse.json(
          {
            success: false,
            error: "Ingresa el Order ID o referencia de Binance (mínimo 4 caracteres).",
          },
          { status: 400 }
        );
      }

      const refAlreadyConsumed = initialRegistrations.some(
        (r) =>
          !r.deletedAt &&
          Number(r.id) !== Number(reg.id) &&
          r.status !== "Cancelado" &&
          r.isPaid &&
          String(r.paymentReference || "").trim().toLowerCase() ===
            paymentReference.toLowerCase()
      );
      if (refAlreadyConsumed) {
        return NextResponse.json(
          {
            success: false,
            error:
              "Esta referencia de Binance ya fue utilizada en otra inscripción.",
          },
          { status: 409 }
        );
      }

      const expectedAmount =
        Math.round((Number(training?.price ?? reg.amount ?? 0) || 0) * 100) / 100;

      let verifiedPaymentId = "";
      let verifiedMsg = "Pago verificado en tiempo real con Pabilo.";

      if (
        pabiloPaymentId &&
        pabiloVerificationToken &&
        pabiloService.verifyVerificationToken(
          pabiloVerificationToken,
          pabiloPaymentId,
          paymentReference,
          expectedAmount,
          Number(reg.trainingId)
        )
      ) {
        verifiedPaymentId = pabiloPaymentId;
      } else {
        const pabiloCheck = await pabiloService.verifyPayment(
          paymentReference,
          expectedAmount,
          paymentDate || undefined
        );
        if (!pabiloCheck.isValid || !pabiloCheck.verified) {
          return NextResponse.json(
            {
              success: false,
              error:
                pabiloCheck.message ||
                "No se pudo validar tu pago en Binance mediante Pabilo.",
            },
            { status: 400 }
          );
        }
        verifiedPaymentId = pabiloCheck.paymentId;
        verifiedMsg = pabiloCheck.message;
      }

      const txUsed = initialRegistrations.some(
        (r) =>
          !r.deletedAt &&
          Number(r.id) !== Number(reg.id) &&
          r.status !== "Cancelado" &&
          r.pabiloTransactionId &&
          String(r.pabiloTransactionId).trim() === verifiedPaymentId
      );
      if (txUsed) {
        return NextResponse.json(
          {
            success: false,
            error: "Este pago de Binance ya fue asociado a otra inscripción.",
          },
          { status: 409 }
        );
      }

      const updated = {
        ...reg,
        paymentMethod: "Binance (Pabilo)",
        paymentReference,
        pabiloTransactionId: verifiedPaymentId,
        pabiloStatus: "approved" as const,
        isPaid: true,
        paymentDate: nowIso,
        status:
          reg.status === "Inscrito" || reg.status === "Lista de Espera"
            ? ("Confirmado" as const)
            : reg.status,
        paymentNotes: paymentNotes || reg.paymentNotes || "Verificado vía Binance (Pabilo) desde Portal",
        updatedAt: nowIso,
      };
      initialRegistrations[regIndex] = updated;

      appendAuditLog({
        action: "PORTAL_PAYMENT_UPDATED",
        entityType: "registration",
        entityId: reg.id,
        actorName: auth.participant.name,
        actorEmail: auth.participant.email,
        actorRole: "Participante (Portal)",
        summary: `Validó pago Binance (Pabilo #${verifiedPaymentId}) en inscripción #${reg.id}`,
        details: {
          registrationId: reg.id,
          trainingId: reg.trainingId,
          paymentMethod: "Binance (Pabilo)",
          pabiloTransactionId: verifiedPaymentId,
        },
      });

      await persistDataset();

      return NextResponse.json({
        success: true,
        verified: true,
        message: `${verifiedMsg} Tu cupo ha quedado formalmente confirmado.`,
        data: updated,
      });
    }

    // Caso 2: Cambio a Efectivo en Tienda OnProtec (solo si faltan > 48 horas)
    if (isCashMethod) {
      const eventMs = training?.eventDate ? new Date(training.eventDate).getTime() : 0;
      if (eventMs && eventMs - Date.now() <= 48 * 60 * 60 * 1000) {
        return NextResponse.json(
          {
            success: false,
            error:
              "El pago en efectivo en tienda solo está disponible cuando faltan más de 48 horas para el evento.",
          },
          { status: 400 }
        );
      }

      const updated = {
        ...reg,
        paymentMethod: chosenMethod,
        paymentReference: paymentReference || null,
        pabiloStatus: "pending" as const,
        isPaid: false,
        paymentNotes:
          paymentNotes ||
          "Pago en efectivo en tienda OnProtec (plazo máximo 48h) actualizado desde Portal",
        updatedAt: nowIso,
      };
      initialRegistrations[regIndex] = updated;

      appendAuditLog({
        action: "PORTAL_PAYMENT_UPDATED",
        entityType: "registration",
        entityId: reg.id,
        actorName: auth.participant.name,
        actorEmail: auth.participant.email,
        actorRole: "Participante (Portal)",
        summary: `Cambió método de pago a ${chosenMethod} en inscripción #${reg.id}`,
        details: { registrationId: reg.id, paymentMethod: chosenMethod },
      });

      await persistDataset();

      return NextResponse.json({
        success: true,
        message:
          "Método de pago actualizado a Efectivo en Tienda OnProtec. Recuerda formalizar tu pago en caja dentro de las próximas 48 horas.",
        data: updated,
      });
    }

    // Caso 3: Métodos manuales (Pago Móvil, Zelle USD, Transferencia Bancaria Bs)
    if (paymentReference.length < 4) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Ingresa el número de referencia de la transacción (mínimo 4 caracteres).",
        },
        { status: 400 }
      );
    }

    let nextProofUrl = reg.paymentProofUrl || null;
    const history: PaymentProofHistoryEntry[] = Array.isArray(reg.paymentProofHistory)
      ? [...reg.paymentProofHistory]
      : [];

    if (uploadedFile) {
      const saved = await savePaymentProofFile(reg.id, uploadedFile);
      nextProofUrl = `/api/portal/payment-proofs/${reg.id}/${saved.storedFileName}`;
      history.unshift({
        url: nextProofUrl,
        method: chosenMethod,
        reference: paymentReference,
        uploadedAt: nowIso,
        uploadedBy: "participant",
      });
    } else if (!nextProofUrl) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Debes adjuntar el archivo o captura de tu comprobante de pago (PNG, JPG, WEBP o PDF).",
        },
        { status: 400 }
      );
    } else {
      history.unshift({
        url: nextProofUrl,
        method: chosenMethod,
        reference: paymentReference,
        uploadedAt: nowIso,
        uploadedBy: "participant",
      });
    }

    const updated = {
      ...reg,
      paymentMethod: chosenMethod,
      paymentReference,
      paymentProofUrl: nextProofUrl,
      paymentProofUpdatedAt: nowIso,
      paymentProofHistory: history.slice(0, 20),
      pabiloStatus: "pending" as const,
      isPaid: false,
      ...(paymentNotes && { paymentNotes }),
      updatedAt: nowIso,
    };
    initialRegistrations[regIndex] = updated;

    appendAuditLog({
      action: "PORTAL_PAYMENT_UPDATED",
      entityType: "registration",
      entityId: reg.id,
      actorName: auth.participant.name,
      actorEmail: auth.participant.email,
      actorRole: "Participante (Portal)",
      summary: `Subió/actualizó comprobante (${chosenMethod} · Ref ${paymentReference}) en inscripción #${reg.id}`,
      details: {
        registrationId: reg.id,
        trainingId: reg.trainingId,
        paymentMethod: chosenMethod,
        paymentReference,
        hasNewFile: Boolean(uploadedFile),
      },
    });

    await persistDataset();

    return NextResponse.json({
      success: true,
      message:
        "Comprobante recibido correctamente. Nuestro equipo de Finanzas lo validará a la brevedad.",
      data: updated,
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Error al procesar comprobante." },
      { status: 500 }
    );
  }
}
