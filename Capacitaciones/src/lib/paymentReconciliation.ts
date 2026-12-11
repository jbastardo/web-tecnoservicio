import {
  CoursePaymentSummary,
  DashboardMetrics,
  Participant,
  PaymentAuditRecord,
  PaymentMethodBreakdownItem,
  PaymentReconciliationCategory,
  Registration,
  Training,
} from "@/types";

export function roundUsd(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100) / 100;
}

export function normalizePaymentMethod(
  paymentMethod: string | null | undefined,
  isPabiloAuto: boolean
): { key: string; label: string; channel: "pabilo" | "manual" } {
  if (isPabiloAuto) {
    return {
      key: "pabilo_binance",
      label: "Binance Pay (Pabilo Auto)",
      channel: "pabilo",
    };
  }

  const raw = String(paymentMethod || "").trim();
  if (/binance|usdt/i.test(raw)) {
    return {
      key: "manual_binance",
      label: "Binance USDT (Manual)",
      channel: "manual",
    };
  }
  if (/zelle/i.test(raw)) {
    return {
      key: "manual_zelle",
      label: "Zelle USD",
      channel: "manual",
    };
  }
  if (/efectivo|cash|oficina|tienda/i.test(raw)) {
    return {
      key: "manual_cash",
      label: "Efectivo (Oficina / Tienda)",
      channel: "manual",
    };
  }
  if (/pago\s*m[oó]vil/i.test(raw)) {
    return {
      key: "manual_pagomovil",
      label: "Pago Móvil (Bs)",
      channel: "manual",
    };
  }
  if (/transfer/i.test(raw)) {
    return {
      key: "manual_transfer",
      label: "Transferencia Bancaria",
      channel: "manual",
    };
  }
  if (/pabilo/i.test(raw)) {
    return {
      key: "manual_pabilo_other",
      label: "Pabilo (Validación Manual)",
      channel: "manual",
    };
  }
  return {
    key: "manual_other",
    label: raw && !/sin especificar/i.test(raw) ? raw : "Manual / Otro método",
    channel: "manual",
  };
}

export interface ClassifiedRegistrationPayment {
  category: PaymentReconciliationCategory;
  amount: number;
  isPaidCourse: boolean;
  isPabiloAuto: boolean;
  hasProof: boolean;
  normalizedMethodKey: string;
  normalizedMethodLabel: string;
  channel: "pabilo" | "manual";
}

export function classifyRegistrationPayment(
  reg: Partial<Registration>,
  training?: Partial<Training> | null
): ClassifiedRegistrationPayment {
  const amount = roundUsd(reg.amount);
  const trainingPrice = roundUsd(training?.price);
  const isPaid = Boolean(reg.isPaid);
  const hasProof = Boolean(String(reg.paymentProofUrl || "").trim());
  const isPaidCourse =
    trainingPrice > 0 || training?.isFree === false || amount > 0 || isPaid;

  const isPabiloAuto = isPaid && amount > 0 && reg.pabiloStatus === "approved";
  const normalized = normalizePaymentMethod(reg.paymentMethod, isPabiloAuto);

  let category: PaymentReconciliationCategory;
  if (!isPaidCourse) {
    category = "free";
  } else if (isPaid && amount > 0) {
    category = isPabiloAuto ? "pabilo_auto" : "manual_paid";
  } else if (isPaid && amount <= 0) {
    category = "courtesy_zero";
  } else if (reg.status === "Cancelado" || reg.status === "No Asistió") {
    category = "unpaid_excluded";
  } else if (amount > 0) {
    category = "pending_active";
  } else {
    category = "courtesy_zero";
  }

  return {
    category,
    amount,
    isPaidCourse,
    isPabiloAuto,
    hasProof,
    normalizedMethodKey: normalized.key,
    normalizedMethodLabel: normalized.label,
    channel: normalized.channel,
  };
}

export function getCategoryLabel(category: PaymentReconciliationCategory): string {
  switch (category) {
    case "pabilo_auto":
      return "Pabilo Automático";
    case "manual_paid":
      return "Pago Manual Validado";
    case "pending_active":
      return "Pendiente por Cobrar";
    case "unpaid_excluded":
      return "No Asistió / Cancelado sin pago";
    case "courtesy_zero":
      return "Cortesía / Beca ($0)";
    case "free":
    default:
      return "Evento Gratuito";
  }
}

export interface ComputeReconciliationOptions {
  includeParticipantRecords?: boolean;
  trainingIdFilter?: number | null;
}

export function computePaymentReconciliation(
  registrations: Partial<Registration>[],
  trainings: Partial<Training>[],
  participants: Partial<Participant>[] = [],
  options: ComputeReconciliationOptions = {}
): DashboardMetrics["paymentStatus"] {
  const { includeParticipantRecords = false, trainingIdFilter = null } = options;

  const trainingMap = new Map<number, Partial<Training>>();
  for (const t of trainings) {
    if (t?.id !== undefined && t?.id !== null) {
      trainingMap.set(Number(t.id), t);
    }
  }

  const participantMap = new Map<number, Partial<Participant>>();
  for (const p of participants) {
    if (p?.id !== undefined && p?.id !== null) {
      participantMap.set(Number(p.id), p);
    }
  }

  const activeRegs = registrations.filter((r) => {
    if (r?.deletedAt) return false;
    if (trainingIdFilter && Number(r.trainingId) !== Number(trainingIdFilter)) {
      return false;
    }
    return true;
  });

  let totalCollectedPabilo = 0;
  let totalCollectedManual = 0;
  let totalPending = 0;
  let pabiloApprovedCount = 0;
  let manualApprovedCount = 0;
  let pendingCount = 0;
  let pendingWithProofCount = 0;
  let pendingWithoutProofCount = 0;
  let unpaidExcludedCount = 0;
  let unpaidExcludedAmount = 0;
  let courtesyCount = 0;
  let freeRegistrationsCount = 0;
  let paidCourseRegistrationsCount = 0;

  const methodMap = new Map<string, PaymentMethodBreakdownItem>();
  const courseMap = new Map<number, CoursePaymentSummary>();
  const participantRecords: PaymentAuditRecord[] = [];

  // Pre-seed paid courses that exist in trainings (if no filter or matching filter)
  // only when they have registrations OR are paid courses in scope?
  // Better: build from registrations in scope so counts/courses match filtered rows cleanly,
  // and also include active paid courses with 0 registrations only when requested? No — keeping
  // courseBreakdown strictly tied to paid courses with registrations (or paid courses in dataset)
  // ensures every row has real data. Let's include every paid course that has at least 1 registration.

  for (const reg of activeRegs) {
    const tid = Number(reg.trainingId) || 0;
    const tr = trainingMap.get(tid) || reg.training || null;
    const classified = classifyRegistrationPayment(reg, tr);

    if (classified.category === "free") {
      freeRegistrationsCount += 1;
      continue;
    }

    paidCourseRegistrationsCount += 1;

    const courseEntry = courseMap.get(tid) || {
      trainingId: tid,
      code: tr?.code || `CAP-${tid}`,
      name: tr?.name || reg.originalFormName || "Capacitación Paga",
      eventDate: tr?.eventDate || "",
      status: tr?.status || "Planificado",
      price: roundUsd(tr?.price ?? classified.amount),
      totalRegistrations: 0,
      pabiloCount: 0,
      pabiloAmount: 0,
      manualCount: 0,
      manualAmount: 0,
      totalPaidCount: 0,
      totalCollected: 0,
      pendingCount: 0,
      pendingAmount: 0,
      pendingWithProofCount: 0,
      unpaidExcludedCount: 0,
      unpaidExcludedAmount: 0,
      courtesyCount: 0,
    };

    courseEntry.totalRegistrations += 1;

    switch (classified.category) {
      case "pabilo_auto": {
        pabiloApprovedCount += 1;
        totalCollectedPabilo = roundUsd(totalCollectedPabilo + classified.amount);
        courseEntry.pabiloCount += 1;
        courseEntry.pabiloAmount = roundUsd(courseEntry.pabiloAmount + classified.amount);
        courseEntry.totalPaidCount += 1;
        courseEntry.totalCollected = roundUsd(courseEntry.totalCollected + classified.amount);

        const existingMethod = methodMap.get(classified.normalizedMethodKey) || {
          key: classified.normalizedMethodKey,
          label: classified.normalizedMethodLabel,
          channel: "pabilo" as const,
          count: 0,
          amount: 0,
        };
        existingMethod.count += 1;
        existingMethod.amount = roundUsd(existingMethod.amount + classified.amount);
        methodMap.set(classified.normalizedMethodKey, existingMethod);
        break;
      }
      case "manual_paid": {
        manualApprovedCount += 1;
        totalCollectedManual = roundUsd(totalCollectedManual + classified.amount);
        courseEntry.manualCount += 1;
        courseEntry.manualAmount = roundUsd(courseEntry.manualAmount + classified.amount);
        courseEntry.totalPaidCount += 1;
        courseEntry.totalCollected = roundUsd(courseEntry.totalCollected + classified.amount);

        const existingMethod = methodMap.get(classified.normalizedMethodKey) || {
          key: classified.normalizedMethodKey,
          label: classified.normalizedMethodLabel,
          channel: "manual" as const,
          count: 0,
          amount: 0,
        };
        existingMethod.count += 1;
        existingMethod.amount = roundUsd(existingMethod.amount + classified.amount);
        methodMap.set(classified.normalizedMethodKey, existingMethod);
        break;
      }
      case "pending_active": {
        pendingCount += 1;
        totalPending = roundUsd(totalPending + classified.amount);
        courseEntry.pendingCount += 1;
        courseEntry.pendingAmount = roundUsd(courseEntry.pendingAmount + classified.amount);
        if (classified.hasProof) {
          pendingWithProofCount += 1;
          courseEntry.pendingWithProofCount += 1;
        } else {
          pendingWithoutProofCount += 1;
        }
        break;
      }
      case "unpaid_excluded": {
        unpaidExcludedCount += 1;
        unpaidExcludedAmount = roundUsd(unpaidExcludedAmount + classified.amount);
        courseEntry.unpaidExcludedCount += 1;
        courseEntry.unpaidExcludedAmount = roundUsd(
          courseEntry.unpaidExcludedAmount + classified.amount
        );
        break;
      }
      case "courtesy_zero": {
        courtesyCount += 1;
        courseEntry.courtesyCount += 1;
        break;
      }
    }

    courseMap.set(tid, courseEntry);

    if (includeParticipantRecords) {
      const part = participantMap.get(Number(reg.participantId)) || reg.participant || null;
      participantRecords.push({
        registrationId: Number(reg.id) || 0,
        trainingId: tid,
        trainingCode: courseEntry.code,
        trainingName: courseEntry.name,
        eventDate: courseEntry.eventDate,
        trainingStatus: courseEntry.status,
        participantName: part?.name || `Participante #${reg.participantId || "?"}`,
        docType: part?.docType || "V",
        docNumber: part?.docNumber || "S/D",
        phone: part?.phone || "",
        email: part?.email || "",
        status: reg.status || "Inscrito",
        category: classified.category,
        isPaid: Boolean(reg.isPaid),
        amount: classified.amount,
        paymentMethod: reg.paymentMethod || "Sin especificar",
        normalizedMethod: classified.normalizedMethodLabel,
        pabiloStatus: reg.pabiloStatus || "pending",
        paymentReference: reg.paymentReference || null,
        pabiloTransactionId: reg.pabiloTransactionId || null,
        hasProof: classified.hasProof,
        paymentDate: reg.paymentDate || null,
        invoiceNumber: reg.invoiceNumber || null,
        createdAt: reg.formSubmittedAt || reg.createdAt || null,
      });
    }
  }

  const totalCollected = roundUsd(totalCollectedPabilo + totalCollectedManual);
  const totalPaidCount = pabiloApprovedCount + manualApprovedCount;
  const totalBilledExpected = roundUsd(totalCollected + totalPending);

  const methodBreakdown = Array.from(methodMap.values()).sort((a, b) => {
    if (a.channel !== b.channel) return a.channel === "pabilo" ? -1 : 1;
    return b.amount - a.amount;
  });

  const courseBreakdown = Array.from(courseMap.values()).sort((a, b) => {
    const da = a.eventDate ? new Date(a.eventDate).getTime() : 0;
    const db = b.eventDate ? new Date(b.eventDate).getTime() : 0;
    return db - da;
  });

  if (includeParticipantRecords) {
    participantRecords.sort((a, b) => b.registrationId - a.registrationId);
  }

  return {
    totalBilledExpected,
    totalCollected,
    totalCollectedPabilo,
    totalCollectedManual,
    totalPending,
    totalPaidCount,
    pabiloApprovedCount,
    manualApprovedCount,
    pendingCount,
    pendingWithProofCount,
    pendingWithoutProofCount,
    unpaidExcludedCount,
    unpaidExcludedAmount,
    courtesyCount,
    freeRegistrationsCount,
    paidCourseRegistrationsCount,
    methodBreakdown,
    courseBreakdown,
    ...(includeParticipantRecords ? { participantRecords } : {}),
  };
}
