import { NextResponse } from "next/server";
import {
  initialTrainings,
  initialRegistrations,
  initialSurveys,
  defaultFormQuestions,
  defaultSurveyQuestions,
  persistDataset,
  appendAuditLog,
} from "@/lib/serverStorage";
import { requireAdmin, getAuthenticatedAdmin } from "@/lib/adminAuth";
import { qrService } from "@/services/qrService";

function enrichTraining(t: any, includeMaterials = false) {
  const isPaid = Number(t.price) > 0 || t.isFree === false;
  const isFree = !isPaid;
  // Regla OnProtec: Cursos cobrados tienen aforo estricto de 18. Cursos gratuitos permiten hasta 40 pre-inscripciones para reconfirmar 18 físicos.
  const maxCap = isPaid ? 18 : Math.max(Number(t.maxCapacity) || 40, 40);
  const regs = initialRegistrations.filter(
    (r) => !r.deletedAt && Number(r.trainingId) === Number(t.id)
  );
  const confirmedCount = regs.filter((r) => r.status === "Confirmado").length;
  const registeredCount = regs.filter((r) => r.status === "Inscrito").length;
  const attendedCount = regs.filter((r) => r.status === "Asistió").length;
  const waitlistCount = regs.filter((r) => r.status === "Lista de Espera").length;
  const noShowCount = regs.filter((r) => r.status === "No Asistió").length;

  const totalOccupied = confirmedCount + registeredCount + attendedCount;
  const isFull = totalOccupied >= maxCap;

  const courseSurveys = initialSurveys.filter((s) => Number(s.trainingId) === Number(t.id));
  const surveyCount = courseSurveys.length;
  const avgInstructor =
    surveyCount > 0
      ? courseSurveys.reduce((acc, s) => acc + (Number(s.ratingInstructor) || 5), 0) / surveyCount
      : 0;
  const avgNps =
    surveyCount > 0
      ? courseSurveys.reduce((acc, s) => acc + (Number(s.recommendationScore) || 10), 0) / surveyCount
      : 0;

  const materialsList = Array.isArray(t.materials) ? t.materials : [];
  const { materials: _hiddenMaterials, ...rest } = t;

  return {
    ...rest,
    ...(includeMaterials ? { materials: materialsList } : {}),
    materialsCount: materialsList.length,
    isFree,
    maxCapacity: maxCap,
    physicalRoomCapacity: 18,
    formQuestions:
      t.formQuestions && t.formQuestions.length > 0 ? t.formQuestions : defaultFormQuestions,
    surveyQuestions:
      t.surveyQuestions && t.surveyQuestions.length > 0
        ? t.surveyQuestions
        : defaultSurveyQuestions,
    coverPhotos: Array.isArray(t.coverPhotos) ? t.coverPhotos : t.coverImageUrl ? [t.coverImageUrl] : [],
    location: t.location || "Torre América, Piso 14, Urb. El Recreo, Caracas",
    formQuestionsTitle: t.formQuestionsTitle || "Preguntas Específicas del Curso",
    formQuestionsDescription: t.formQuestionsDescription || null,
    paymentMethods: Array.isArray(t.paymentMethods) ? t.paymentMethods : [],
    registrationOpen: t.registrationOpen !== false,
    stats: {
      confirmedCount,
      registeredCount,
      attendedCount,
      waitlistCount,
      noShowCount,
      totalOccupied,
      availableSeats: Math.max(0, maxCap - totalOccupied),
      isFull,
      surveyCount,
      avgInstructor: Number(avgInstructor.toFixed(1)),
      avgNps: Number(avgNps.toFixed(1)),
    },
  };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get("id");
    const order = searchParams.get("order") || "desc";
    const admin = await getAuthenticatedAdmin();
    const isAdmin = Boolean(admin);

    if (idParam) {
      const found = initialTrainings.find(
        (t) => String(t.id) === idParam || t.code?.toLowerCase() === idParam.toLowerCase()
      );
      if (!found) {
        return NextResponse.json(
          { success: false, error: "Capacitación no encontrada" },
          { status: 404 }
        );
      }
      return NextResponse.json({ success: true, data: enrichTraining(found, isAdmin) });
    }

    const trainingsWithStats = initialTrainings.map((t) => enrichTraining(t, isAdmin));

    trainingsWithStats.sort((a, b) => {
      const hasOrderA = typeof a.displayOrder === "number" && Number.isFinite(a.displayOrder);
      const hasOrderB = typeof b.displayOrder === "number" && Number.isFinite(b.displayOrder);
      if (hasOrderA && hasOrderB && a.displayOrder !== b.displayOrder) {
        return a.displayOrder - b.displayOrder;
      }
      if (hasOrderA && !hasOrderB) return -1;
      if (!hasOrderA && hasOrderB) return 1;

      const timeA = new Date(a.eventDate || 0).getTime();
      const timeB = new Date(b.eventDate || 0).getTime();
      return order === "asc" ? timeA - timeB : timeB - timeA;
    });

    return NextResponse.json({ success: true, data: trainingsWithStats });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      name,
      code,
      type,
      brand,
      instructor,
      eventDate,
      adStartDate,
      adCosts,
      associatedCosts,
      maxCapacity,
      price,
      currency,
      status,
      relatedSkus,
      description,
      presentationNotes,
      coverImageUrl,
      coverPhotos,
      formQuestions,
      surveyQuestions,
      location,
      isFree,
      formQuestionsTitle,
      formQuestionsDescription,
      paymentMethods,
      displayOrder,
      registrationOpen,
    } = body;

    if (!name || !instructor || !eventDate) {
      return NextResponse.json(
        { success: false, error: "Faltan campos obligatorios (Nombre, Instructor, Fecha)" },
        { status: 400 }
      );
    }

    // Cálculo seguro del nuevo ID único para evitar colisiones con capacitaciones existentes
    const maxId = initialTrainings.reduce((max, t) => Math.max(max, Number(t.id) || 0), 0);
    const newId = maxId + 1;
    const finalCode =
      code && code.trim() !== ""
        ? code.trim().toUpperCase()
        : `CAP-2026-${String(newId).padStart(3, "0")}`;

    const surveyUrl = qrService.buildSurveyUrl(newId);
    const surveyQrCode = await qrService.generateDataUrl(surveyUrl);

    const photosList = Array.isArray(coverPhotos)
      ? coverPhotos.filter(Boolean)
      : coverImageUrl
      ? [coverImageUrl]
      : [];

    const isFreeVal = isFree !== undefined ? Boolean(isFree) : Number(price || 0) === 0;

    const newTraining = {
      id: newId,
      name,
      code: finalCode,
      type: type || "Curso",
      brand: brand || "OnProtec",
      instructor,
      eventDate,
      adStartDate: adStartDate || null,
      adCosts: parseFloat(adCosts) || 0,
      associatedCosts: parseFloat(associatedCosts) || 0,
      maxCapacity: parseInt(maxCapacity) || (isFreeVal ? 40 : 18),
      isFree: isFreeVal,
      instructorCapacity: 1,
      relatedSkus: Array.isArray(relatedSkus) ? relatedSkus : [],
      price: isFreeVal ? 0 : parseFloat(price) || 0,
      currency: currency || "USD",
      status: (status as any) || ("Planificado" as const),
      surveyUrl,
      surveyQrCode,
      description: description || null,
      presentationNotes: presentationNotes || null,
      coverImageUrl: coverImageUrl || photosList[0] || null,
      coverPhotos: photosList,
      formQuestions:
        Array.isArray(formQuestions) && formQuestions.length > 0
          ? formQuestions
          : defaultFormQuestions,
      surveyQuestions:
        Array.isArray(surveyQuestions) && surveyQuestions.length > 0
          ? surveyQuestions
          : defaultSurveyQuestions,
      location: location || "Torre América, Piso 14, Urb. El Recreo, Caracas",
      formQuestionsTitle: formQuestionsTitle || "Preguntas Específicas del Curso",
      formQuestionsDescription: formQuestionsDescription || null,
      paymentMethods: Array.isArray(paymentMethods) ? paymentMethods : [],
      materials: Array.isArray(body.materials) ? body.materials : [],
      registrationOpen: registrationOpen !== undefined ? Boolean(registrationOpen) : true,
      ...(typeof displayOrder === "number" && Number.isFinite(displayOrder)
        ? { displayOrder }
        : {}),
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };

    initialTrainings.push(newTraining);
    await persistDataset();

    return NextResponse.json(
      { success: true, data: enrichTraining(newTraining, true) },
      { status: 201 }
    );
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const body = await request.json();

    // Acción especial: Reordenamiento Drag-and-Drop de Capacitaciones/Banners
    if (body?.action === "reorder" && Array.isArray(body.orderedIds)) {
      const orderMap = new Map<number, number>();
      body.orderedIds.forEach((rawId: any, index: number) => {
        const numericId = Number(rawId);
        if (Number.isFinite(numericId)) {
          orderMap.set(numericId, index + 1);
        }
      });

      const nowIso = new Date().toISOString();
      let nextExtraOrder = orderMap.size + 1;
      initialTrainings.forEach((t) => {
        const mapped = orderMap.get(Number(t.id));
        if (mapped !== undefined) {
          t.displayOrder = mapped;
          t.updatedAt = nowIso;
        } else if (typeof t.displayOrder !== "number") {
          t.displayOrder = nextExtraOrder++;
        }
      });

      initialTrainings.sort((a, b) => (a.displayOrder ?? 9999) - (b.displayOrder ?? 9999));
      await persistDataset();

      return NextResponse.json({
        success: true,
        data: initialTrainings.map((t) => enrichTraining(t, true)),
      });
    }

    const { id } = body;

    if (!id) {
      return NextResponse.json(
        { success: false, error: "ID de capacitación requerido para editar" },
        { status: 400 }
      );
    }

    const idx = initialTrainings.findIndex((t) => Number(t.id) === Number(id));
    if (idx === -1) {
      return NextResponse.json(
        { success: false, error: "Capacitación no encontrada" },
        { status: 404 }
      );
    }

    const current = initialTrainings[idx];
    const surveyUrl = current.surveyUrl || qrService.buildSurveyUrl(current.id);
    const surveyQrCode =
      current.surveyQrCode || (await qrService.generateDataUrl(surveyUrl));

    const photosList =
      body.coverPhotos !== undefined
        ? Array.isArray(body.coverPhotos)
          ? body.coverPhotos.filter(Boolean)
          : []
        : current.coverPhotos || [];

    const primaryCover =
      body.coverImageUrl !== undefined
        ? body.coverImageUrl || photosList[0] || null
        : current.coverImageUrl || photosList[0] || null;

    const updated = {
      ...current,
      ...(body.name !== undefined && { name: body.name }),
      ...(body.code !== undefined && { code: body.code }),
      ...(body.type !== undefined && { type: body.type }),
      ...(body.brand !== undefined && { brand: body.brand }),
      ...(body.instructor !== undefined && { instructor: body.instructor }),
      ...(body.eventDate !== undefined && { eventDate: body.eventDate }),
      ...(body.adStartDate !== undefined && { adStartDate: body.adStartDate || null }),
      ...(body.adCosts !== undefined && { adCosts: parseFloat(body.adCosts) || 0 }),
      ...(body.associatedCosts !== undefined && {
        associatedCosts: parseFloat(body.associatedCosts) || 0,
      }),
      ...(body.maxCapacity !== undefined && {
        maxCapacity: parseInt(body.maxCapacity) || 18,
      }),
      ...(body.isFree !== undefined && { isFree: Boolean(body.isFree) }),
      ...(body.price !== undefined && { price: parseFloat(body.price) || 0 }),
      ...(body.currency !== undefined && { currency: body.currency }),
      ...(body.status !== undefined && { status: body.status }),
      ...(body.relatedSkus !== undefined && { relatedSkus: body.relatedSkus }),
      ...(body.description !== undefined && { description: body.description }),
      ...(body.presentationNotes !== undefined && {
        presentationNotes: body.presentationNotes,
      }),
      coverImageUrl: primaryCover,
      coverPhotos: photosList,
      ...(body.location !== undefined && { location: body.location }),
      ...(body.formQuestionsTitle !== undefined && { formQuestionsTitle: body.formQuestionsTitle }),
      ...(body.formQuestionsDescription !== undefined && { formQuestionsDescription: body.formQuestionsDescription }),
      ...(body.paymentMethods !== undefined && { paymentMethods: body.paymentMethods }),
      ...(body.registrationOpen !== undefined && {
        registrationOpen: Boolean(body.registrationOpen),
      }),
      ...(body.displayOrder !== undefined && {
        displayOrder:
          body.displayOrder === null ? null : Number(body.displayOrder) || current.displayOrder,
      }),
      ...(body.formQuestions !== undefined && { formQuestions: body.formQuestions }),
      ...(body.surveyQuestions !== undefined && {
        surveyQuestions: body.surveyQuestions,
      }),
      ...(body.materials !== undefined && { materials: body.materials }),
      surveyUrl,
      surveyQrCode,
      updatedAt: new Date().toISOString(),
    };

    initialTrainings[idx] = updated;

    // Actualizar referencia embebida en inscripciones
    initialRegistrations.forEach((r) => {
      if (Number(r.trainingId) === Number(updated.id)) {
        r.training = updated;
      }
    });

    await persistDataset();

    return NextResponse.json({ success: true, data: enrichTraining(updated, true) });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  return PUT(request);
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get("id");

    if (!idParam) {
      return NextResponse.json(
        { success: false, error: "ID de capacitación requerido para eliminar" },
        { status: 400 }
      );
    }

    const auth = await requireAdmin();
    if (auth.errorResponse) return auth.errorResponse;

    const idNum = Number(idParam);
    const idx = initialTrainings.findIndex(
      (t) => Number(t.id) === idNum || t.code?.toLowerCase() === idParam.toLowerCase()
    );

    if (idx === -1) {
      return NextResponse.json(
        { success: false, error: "Capacitación no encontrada" },
        { status: 404 }
      );
    }

    const deletedTraining = initialTrainings[idx];
    const trainingId = deletedTraining.id;
    const nowIso = new Date().toISOString();

    // Eliminar capacitación de la memoria activa
    initialTrainings.splice(idx, 1);

    // Soft-delete de inscripciones vinculadas (recuperables y con respaldo pre-eliminación)
    let movedRegs = 0;
    for (let i = 0; i < initialRegistrations.length; i++) {
      if (
        !initialRegistrations[i].deletedAt &&
        Number(initialRegistrations[i].trainingId) === Number(trainingId)
      ) {
        initialRegistrations[i] = {
          ...initialRegistrations[i],
          deletedAt: nowIso,
          deletedBy: auth.user.email,
          deletedReason: `Capacitación ${deletedTraining.code} eliminada`,
          updatedAt: nowIso,
        };
        movedRegs++;
      }
    }

    // Cascada: Eliminar encuestas vinculadas
    for (let i = initialSurveys.length - 1; i >= 0; i--) {
      if (Number(initialSurveys[i].trainingId) === Number(trainingId)) {
        initialSurveys.splice(i, 1);
      }
    }

    appendAuditLog({
      action: "TRAINING_DELETE",
      entityType: "training",
      entityId: trainingId,
      actorName: auth.user.name,
      actorEmail: auth.user.email,
      actorRole: auth.user.role,
      summary: `Eliminó capacitación ${deletedTraining.code} (${deletedTraining.name}); ${movedRegs} inscripciones movidas a Papelera`,
      details: {
        trainingId,
        code: deletedTraining.code,
        movedRegistrations: movedRegs,
      },
    });

    // Persistir cambios atómicamente con respaldo pre-eliminación
    await persistDataset({ reason: "pre-delete" });

    return NextResponse.json({
      success: true,
      message: `Capacitación ${deletedTraining.code} (${deletedTraining.name}) eliminada exitosamente.`,
      data: { id: trainingId, code: deletedTraining.code },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
