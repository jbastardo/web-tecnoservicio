import { NextResponse } from "next/server";
import {
  initialTrainings,
  initialParticipants,
  initialRegistrations,
  syncDatasetFromDiskIfNewer,
} from "@/lib/serverStorage";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import { computePaymentReconciliation, roundUsd } from "@/lib/paymentReconciliation";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    syncDatasetFromDiskIfNewer();

    const { searchParams } = new URL(request.url);
    const trainingIdParam = searchParams.get("trainingId");
    const parsedTrainingId =
      trainingIdParam && trainingIdParam !== "all" ? parseInt(trainingIdParam, 10) : null;
    const trainingIdFilter =
      parsedTrainingId && Number.isFinite(parsedTrainingId) ? parsedTrainingId : null;

    const adminUser = await getAuthenticatedAdmin();

    const activeRegistrations = initialRegistrations.filter((r) => {
      if (r.deletedAt) return false;
      if (trainingIdFilter && Number(r.trainingId) !== trainingIdFilter) return false;
      return true;
    });
    const activeParticipants = initialParticipants.filter((p) => !p.deletedAt);
    const scopedTrainings = trainingIdFilter
      ? initialTrainings.filter((t) => Number(t.id) === trainingIdFilter)
      : initialTrainings;

    // 1. Tasa de Asistencia vs. Inscripción
    const totalRegistered = activeRegistrations.length;
    const totalConfirmed = activeRegistrations.filter((r) =>
      ["Confirmado", "Asistió"].includes(r.status)
    ).length;
    const totalAttended = activeRegistrations.filter((r) => r.status === "Asistió").length;
    const totalNoShow = activeRegistrations.filter((r) => r.status === "No Asistió").length;

    const noShowBase = totalAttended + totalNoShow;
    const noShowRatePercent = noShowBase > 0 ? (totalNoShow / noShowBase) * 100 : 0;
    const attendanceRatePercent = noShowBase > 0 ? (totalAttended / noShowBase) * 100 : 0;

    // 4. Conciliación Real de Pagos (Motor Único: Pabilo Automático vs. Pagos Manuales vs. Pendientes Reales)
    const paymentStatus = computePaymentReconciliation(
      activeRegistrations,
      initialTrainings,
      activeParticipants,
      {
        includeParticipantRecords: Boolean(adminUser),
        trainingIdFilter,
      }
    );

    // 2. ROI de Capacitación (100% alineado con la recaudación real conciliada)
    const totalRevenue = paymentStatus.totalCollected;
    const totalAdCosts = roundUsd(
      scopedTrainings.reduce((acc, t) => acc + (Number(t.adCosts) || 0), 0)
    );
    const totalAssociatedCosts = roundUsd(
      scopedTrainings.reduce((acc, t) => acc + (Number(t.associatedCosts) || 0), 0)
    );
    const totalCosts = roundUsd(totalAdCosts + totalAssociatedCosts);
    const netProfit = roundUsd(totalRevenue - totalCosts);
    const roiPercent = totalCosts > 0 ? (netProfit / totalCosts) * 100 : 0;

    // 3. Mapa de Fidelización
    const totalParticipants = activeParticipants.length;
    const storeClientsCount = activeParticipants.filter((p) => p.hasStorePurchases).length;
    const prospectsCount = totalParticipants - storeClientsCount;
    const prospectConversionOpportunityPercent =
      totalParticipants > 0 ? (prospectsCount / totalParticipants) * 100 : 0;

    const participantRegistrationCounts = new Map<number, number>();
    initialRegistrations
      .filter((r) => !r.deletedAt)
      .forEach((r) => {
        participantRegistrationCounts.set(
          Number(r.participantId),
          (participantRegistrationCounts.get(Number(r.participantId)) || 0) + 1
        );
      });

    let recurringCount = 0;
    let recurringWithoutPurchases = 0;
    activeParticipants.forEach((p) => {
      const count = participantRegistrationCounts.get(Number(p.id)) || 0;
      if (count > 1) {
        recurringCount++;
        if (!p.hasStorePurchases) {
          recurringWithoutPurchases++;
        }
      }
    });

    const recurringWithoutPurchasesPercent =
      recurringCount > 0 ? (recurringWithoutPurchases / recurringCount) * 100 : 0;

    const metrics = {
      attendanceRate: {
        totalRegistered,
        totalConfirmed,
        totalAttended,
        totalNoShow,
        noShowRatePercent,
        attendanceRatePercent,
      },
      roiMetrics: {
        totalRevenue,
        totalAdCosts,
        totalAssociatedCosts,
        totalCosts,
        netProfit,
        roiPercent,
      },
      fidelizationMap: {
        totalParticipants,
        storeClientsCount,
        prospectsCount,
        prospectConversionOpportunityPercent,
        recurringParticipantsCount: recurringCount,
        recurringWithoutPurchasesPercent,
      },
      paymentStatus,
      generatedAt: new Date().toISOString(),
    };

    return NextResponse.json(
      { success: true, data: metrics },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
        },
      }
    );
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
