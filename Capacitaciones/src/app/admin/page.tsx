"use client";

import React, { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  TrendingUp,
  Users,
  CreditCard,
  DollarSign,
  AlertCircle,
  Target,
  ShoppingBag,
  CheckCircle2,
  ArrowUpRight,
  RefreshCw,
  FileBarChart2,
  Printer,
  Download,
  X,
  ShieldCheck,
  Clock,
  FileCheck2,
} from "lucide-react";
import {
  DashboardMetrics,
  PaymentAuditRecord,
  PaymentMethodBreakdownItem,
  PaymentReconciliationCategory,
} from "@/types";
import { formatCurrency, fmtLocalDate, fmtLocalTime } from "@/utils/formatUtils";
import { emptyDashboardMetrics } from "@/lib/constants";
import { getCategoryLabel, roundUsd } from "@/lib/paymentReconciliation";

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function csvCell(value: unknown): string {
  const s = String(value ?? "").replace(/\r?\n/g, " ");
  if (s.includes(",") || s.includes('"') || s.includes(";")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function getCaracasYMD(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Caracas",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export default function AdminDashboardPage() {
  const [metrics, setMetrics] = useState<DashboardMetrics>(emptyDashboardMetrics);
  const [loading, setLoading] = useState(false);

  // Filtro por capacitación paga en Sección 4 + Modal de Informe Real de Conciliación
  const [selectedPaidCourseId, setSelectedPaidCourseId] = useState<string>("all");
  const [showReconciliationModal, setShowReconciliationModal] = useState(false);
  const [auditTab, setAuditTab] = useState<
    "all" | "pabilo_auto" | "manual_paid" | "pending_active" | "unpaid_excluded"
  >("all");

  const fetchMetrics = () => {
    setLoading(true);
    fetch("/api/metrics", { cache: "no-store" })
      .then((res) => res.json())
      .then((data) => {
        if (data.success && data.data) {
          setMetrics(data.data);
        }
      })
      .catch((err) => console.error(err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchMetrics();
  }, []);

  const { attendanceRate, roiMetrics, fidelizationMap, paymentStatus } = metrics;

  // Vista filtrada de Sección 4 (Todos los cursos pagos o 1 curso específico)
  const scopedPayment = useMemo(() => {
    const allCourses = paymentStatus.courseBreakdown || [];
    const allRecords = paymentStatus.participantRecords || [];

    if (selectedPaidCourseId === "all") {
      return {
        label: "Todos los cursos pagos",
        totalCollected: paymentStatus.totalCollected,
        totalCollectedPabilo: paymentStatus.totalCollectedPabilo,
        totalCollectedManual: paymentStatus.totalCollectedManual,
        totalPending: paymentStatus.totalPending,
        totalBilledExpected: paymentStatus.totalBilledExpected,
        totalPaidCount: paymentStatus.totalPaidCount,
        pabiloApprovedCount: paymentStatus.pabiloApprovedCount,
        manualApprovedCount: paymentStatus.manualApprovedCount,
        pendingCount: paymentStatus.pendingCount,
        pendingWithProofCount: paymentStatus.pendingWithProofCount,
        pendingWithoutProofCount: paymentStatus.pendingWithoutProofCount,
        unpaidExcludedCount: paymentStatus.unpaidExcludedCount,
        unpaidExcludedAmount: paymentStatus.unpaidExcludedAmount,
        courtesyCount: paymentStatus.courtesyCount,
        paidCourseRegistrationsCount: paymentStatus.paidCourseRegistrationsCount,
        freeRegistrationsCount: paymentStatus.freeRegistrationsCount,
        methodBreakdown: paymentStatus.methodBreakdown || [],
        courseBreakdown: allCourses,
        participantRecords: allRecords,
      };
    }

    const tid = Number(selectedPaidCourseId);
    const course = allCourses.find((c) => Number(c.trainingId) === tid);
    const filteredRecords = allRecords.filter((r) => Number(r.trainingId) === tid);

    // Recalcular desglose por método solo para este curso
    const mMap = new Map<string, PaymentMethodBreakdownItem>();
    for (const r of filteredRecords) {
      if (r.category !== "pabilo_auto" && r.category !== "manual_paid") continue;
      const channel = r.category === "pabilo_auto" ? ("pabilo" as const) : ("manual" as const);
      const key = `${channel}::${r.normalizedMethod}`;
      const existing = mMap.get(key) || {
        key,
        label: r.normalizedMethod,
        channel,
        count: 0,
        amount: 0,
      };
      existing.count += 1;
      existing.amount = roundUsd(existing.amount + (Number(r.amount) || 0));
      mMap.set(key, existing);
    }

    const methodBreakdown = Array.from(mMap.values()).sort((a, b) => {
      if (a.channel !== b.channel) return a.channel === "pabilo" ? -1 : 1;
      return b.amount - a.amount;
    });

    const pabiloCount = course?.pabiloCount || 0;
    const manualCount = course?.manualCount || 0;
    const pendingCount = course?.pendingCount || 0;
    const pendingWithProofCount = course?.pendingWithProofCount || 0;

    return {
      label: course ? `${course.code} — ${course.name}` : `Curso #${tid}`,
      totalCollected: course?.totalCollected || 0,
      totalCollectedPabilo: course?.pabiloAmount || 0,
      totalCollectedManual: course?.manualAmount || 0,
      totalPending: course?.pendingAmount || 0,
      totalBilledExpected: roundUsd((course?.totalCollected || 0) + (course?.pendingAmount || 0)),
      totalPaidCount: pabiloCount + manualCount,
      pabiloApprovedCount: pabiloCount,
      manualApprovedCount: manualCount,
      pendingCount,
      pendingWithProofCount,
      pendingWithoutProofCount: Math.max(0, pendingCount - pendingWithProofCount),
      unpaidExcludedCount: course?.unpaidExcludedCount || 0,
      unpaidExcludedAmount: course?.unpaidExcludedAmount || 0,
      courtesyCount: course?.courtesyCount || 0,
      paidCourseRegistrationsCount: course?.totalRegistrations || filteredRecords.length,
      freeRegistrationsCount: 0,
      methodBreakdown,
      courseBreakdown: course ? [course] : [],
      participantRecords: filteredRecords,
    };
  }, [paymentStatus, selectedPaidCourseId]);

  const filteredAuditRecords = useMemo(() => {
    const rows = scopedPayment.participantRecords || [];
    if (auditTab === "all") return rows;
    return rows.filter((r) => r.category === auditTab);
  }, [scopedPayment.participantRecords, auditTab]);

  const pabiloSharePercent =
    scopedPayment.totalCollected > 0
      ? (scopedPayment.totalCollectedPabilo / scopedPayment.totalCollected) * 100
      : 0;
  const manualSharePercent =
    scopedPayment.totalCollected > 0
      ? (scopedPayment.totalCollectedManual / scopedPayment.totalCollected) * 100
      : 0;

  const manualMethodsOnly = scopedPayment.methodBreakdown.filter((m) => m.channel === "manual");

  const handleExportReconciliationCsv = () => {
    const headers = [
      "ID Inscripcion",
      "Codigo Curso",
      "Capacitacion",
      "Fecha Evento",
      "Participante",
      "Cedula/RIF",
      "Telefono",
      "Correo",
      "Estado Asistencia",
      "Clasificacion Conciliacion",
      "Cobrado",
      "Monto USD",
      "Metodo Normalizado",
      "Metodo Original",
      "Estado Pabilo",
      "ID Transaccion Pabilo",
      "Referencia Pago",
      "Comprobante Adjunto",
      "Fecha Pago (Caracas)",
      "Nro Factura",
    ];

    const lines = [headers.map(csvCell).join(",")];
    for (const r of scopedPayment.participantRecords) {
      const row = [
        r.registrationId,
        r.trainingCode,
        r.trainingName,
        r.eventDate ? fmtLocalDate(r.eventDate) : "N/D",
        r.participantName,
        `${r.docType}-${r.docNumber}`,
        r.phone,
        r.email,
        r.status,
        getCategoryLabel(r.category),
        r.isPaid ? "Sí" : "No",
        Number(r.amount || 0).toFixed(2),
        r.normalizedMethod,
        r.paymentMethod,
        r.pabiloStatus,
        r.pabiloTransactionId || "",
        r.paymentReference || "",
        r.hasProof ? "Sí" : "No",
        r.paymentDate ? fmtLocalTime(r.paymentDate) : "",
        r.invoiceNumber || "",
      ];
      lines.push(row.map(csvCell).join(","));
    }

    const csvContent = "\uFEFF" + lines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `conciliacion-pagos-onprotec-${getCaracasYMD()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrintReconciliationReport = () => {
    const printWin = window.open("", "_blank", "width=1150,height=850");
    if (!printWin) return;

    const methodRowsHtml =
      scopedPayment.methodBreakdown.length > 0
        ? scopedPayment.methodBreakdown
            .map(
              (m) => `
          <tr>
            <td><strong>${escapeHtml(m.label)}</strong></td>
            <td>${m.channel === "pabilo" ? "Pabilo Pay (Automático)" : "Validación Manual / Caja"}</td>
            <td style="text-align:center">${m.count}</td>
            <td style="text-align:right"><strong>$${m.amount.toFixed(2)}</strong></td>
          </tr>`
            )
            .join("")
        : `<tr><td colspan="4" style="text-align:center;color:#64748b">Sin pagos confirmados en el alcance seleccionado.</td></tr>`;

    const courseRowsHtml = scopedPayment.courseBreakdown
      .map(
        (c) => `
        <tr>
          <td><strong>${escapeHtml(c.code)}</strong> — ${escapeHtml(c.name)}</td>
          <td>${c.eventDate ? escapeHtml(fmtLocalDate(c.eventDate)) : "N/D"}</td>
          <td style="text-align:center">${c.totalRegistrations}</td>
          <td style="text-align:center">${c.pabiloCount} ($${c.pabiloAmount.toFixed(2)})</td>
          <td style="text-align:center">${c.manualCount} ($${c.manualAmount.toFixed(2)})</td>
          <td style="text-align:center">${c.pendingCount} ($${c.pendingAmount.toFixed(2)})</td>
          <td style="text-align:center">${c.unpaidExcludedCount}</td>
          <td style="text-align:right"><strong>$${c.totalCollected.toFixed(2)}</strong></td>
        </tr>`
      )
      .join("");

    const detailRowsHtml = scopedPayment.participantRecords
      .map((r) => {
        const badgeColor =
          r.category === "pabilo_auto"
            ? "#0369a1"
            : r.category === "manual_paid"
            ? "#047857"
            : r.category === "pending_active"
            ? "#b45309"
            : "#64748b";
        return `
        <tr>
          <td>#${r.registrationId}</td>
          <td><strong>${escapeHtml(r.participantName)}</strong><br/><span style="color:#64748b;font-size:10px">${escapeHtml(r.docType)}-${escapeHtml(r.docNumber)} · ${escapeHtml(r.phone)}</span></td>
          <td><strong>${escapeHtml(r.trainingCode)}</strong><br/><span style="color:#475569;font-size:10px">${escapeHtml(r.trainingName)}</span></td>
          <td>${escapeHtml(r.status)}</td>
          <td style="color:${badgeColor};font-weight:700">${escapeHtml(getCategoryLabel(r.category))}</td>
          <td>${escapeHtml(r.normalizedMethod)}<br/><span style="color:#64748b;font-size:10px">${escapeHtml(r.pabiloTransactionId ? `Pabilo #${r.pabiloTransactionId}` : r.paymentReference || "Sin ref.")}</span></td>
          <td style="text-align:right"><strong>$${Number(r.amount || 0).toFixed(2)}</strong></td>
        </tr>`;
      })
      .join("");

    const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Informe Real de Conciliación de Pagos — OnProtec</title>
  <style>
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 22px; font-size: 12px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #2a285c; padding-bottom: 12px; margin-bottom: 16px; }
    .brand { font-size: 20px; font-weight: 900; color: #2a285c; margin: 0; }
    .sub { color: #f4730a; font-weight: 700; font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; margin-top: 2px; }
    .meta { text-align: right; font-size: 11px; color: #475569; }
    .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px; }
    .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 10px; background: #f8fafc; }
    .kpi-label { font-size: 10px; text-transform: uppercase; color: #64748b; font-weight: 700; }
    .kpi-val { font-size: 18px; font-weight: 900; color: #0f172a; margin-top: 4px; }
    .kpi-sub { font-size: 10px; color: #475569; margin-top: 3px; }
    .note { background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 8px; padding: 8px 12px; font-size: 11px; color: #334155; margin-bottom: 14px; }
    h2 { font-size: 12px; text-transform: uppercase; color: #2a285c; border-left: 4px solid #f4730a; padding-left: 8px; margin: 16px 0 8px; }
    table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 11px; }
    th { background: #2a285c; color: #fff; text-align: left; padding: 6px 8px; font-size: 10px; text-transform: uppercase; }
    td { border-bottom: 1px solid #e2e8f0; padding: 6px 8px; vertical-align: top; }
    tr:nth-child(even) td { background: #f8fafc; }
    @media print { body { margin: 10mm; } }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="brand">OnProtec® • Sala de Capacitaciones</h1>
      <div class="sub">Informe Real de Conciliación de Pagos (Pabilo Pay vs. Manual)</div>
      <div style="font-size:11px;color:#475569;margin-top:4px;">Alcance: ${escapeHtml(scopedPayment.label)}</div>
    </div>
    <div class="meta">
      <div><strong>Generado (America/Caracas, UTC-4):</strong></div>
      <div>${escapeHtml(fmtLocalTime(new Date()))}</div>
    </div>
  </div>

  <div class="kpis">
    <div class="kpi">
      <div class="kpi-label">Total Recaudado Real</div>
      <div class="kpi-val" style="color:#047857">$${scopedPayment.totalCollected.toFixed(2)}</div>
      <div class="kpi-sub">${scopedPayment.totalPaidCount} pagos confirmados</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Pabilo Pay (Automático)</div>
      <div class="kpi-val" style="color:#0369a1">$${scopedPayment.totalCollectedPabilo.toFixed(2)}</div>
      <div class="kpi-sub">${scopedPayment.pabiloApprovedCount} transacciones (${pabiloSharePercent.toFixed(1)}%)</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Pagos Manuales / Caja</div>
      <div class="kpi-val" style="color:#059669">$${scopedPayment.totalCollectedManual.toFixed(2)}</div>
      <div class="kpi-sub">${scopedPayment.manualApprovedCount} pagos aprobados (${manualSharePercent.toFixed(1)}%)</div>
    </div>
    <div class="kpi">
      <div class="kpi-label">Pendientes Activos</div>
      <div class="kpi-val" style="color:#b45309">$${scopedPayment.totalPending.toFixed(2)}</div>
      <div class="kpi-sub">${scopedPayment.pendingCount} participantes por cobrar</div>
    </div>
  </div>

  <div class="note">
    <strong>Cuadre Matemático:</strong> ${scopedPayment.paidCourseRegistrationsCount} inscripciones en cursos pagos =
    <strong>${scopedPayment.pabiloApprovedCount}</strong> Pabilo Auto +
    <strong>${scopedPayment.manualApprovedCount}</strong> Manuales +
    <strong>${scopedPayment.pendingCount}</strong> Pendientes activos${
      scopedPayment.unpaidExcludedCount > 0
        ? ` + <strong>${scopedPayment.unpaidExcludedCount}</strong> No Asistió/Cancelado sin pago ($${scopedPayment.unpaidExcludedAmount.toFixed(2)}, no cobrables)`
        : ""
    }${
      scopedPayment.courtesyCount > 0 ? ` + <strong>${scopedPayment.courtesyCount}</strong> Cortesías ($0)` : ""
    }.${
      selectedPaidCourseId === "all" && scopedPayment.freeRegistrationsCount > 0
        ? ` Se excluyen <strong>${scopedPayment.freeRegistrationsCount}</strong> inscripciones de eventos gratuitos ($0).`
        : ""
    }
  </div>

  <h2>1. Resumen de Cobros por Método de Pago</h2>
  <table>
    <thead>
      <tr>
        <th>Método de Pago</th>
        <th>Canal de Validación</th>
        <th style="text-align:center">Participantes</th>
        <th style="text-align:right">Total Cobrado USD</th>
      </tr>
    </thead>
    <tbody>${methodRowsHtml}</tbody>
  </table>

  <h2>2. Conciliación por Capacitación Paga (${scopedPayment.courseBreakdown.length})</h2>
  <table>
    <thead>
      <tr>
        <th>Capacitación</th>
        <th>Fecha</th>
        <th style="text-align:center">Reg.</th>
        <th style="text-align:center">Pabilo Auto</th>
        <th style="text-align:center">Manual / Caja</th>
        <th style="text-align:center">Pendiente Activo</th>
        <th style="text-align:center">No Asist./Canc.</th>
        <th style="text-align:right">Recaudado</th>
      </tr>
    </thead>
    <tbody>${courseRowsHtml}</tbody>
  </table>

  <h2>3. Auditoría Nominal de Participantes en Cursos Pagos (${scopedPayment.participantRecords.length})</h2>
  <table>
    <thead>
      <tr>
        <th>ID</th>
        <th>Participante</th>
        <th>Capacitación</th>
        <th>Asistencia</th>
        <th>Clasificación</th>
        <th>Método / Referencia</th>
        <th style="text-align:right">Monto</th>
      </tr>
    </thead>
    <tbody>${detailRowsHtml}</tbody>
  </table>
</body>
</html>`;

    printWin.document.open();
    printWin.document.write(html);
    printWin.document.close();
    setTimeout(() => {
      printWin.focus();
      printWin.print();
    }, 350);
  };

  return (
    <div className="space-y-6">
      {/* Cintillo de Título y Filtros Horizontales (Widescreen Toolbar) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-300 dark:border-slate-800">
        <div>
          <h1 className="text-2xl font-black text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
            <span>Panel de Control & Inteligencia Operativa</span>
            <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-orange-100 text-[#f4730a] border border-[#f4730a]/30 dark:bg-brand-500/20 dark:text-brand-300 dark:border-brand-500/30">
              Sala Onprotec (Capacidad: 18)
            </span>
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1 font-medium">
            Métricas de conversión, aforo, rentabilidad ROI y conciliación real de pagos en tiempo real.
            {metrics.generatedAt && (
              <span className="ml-2 text-slate-500 font-mono">
                · Act.: {fmtLocalTime(metrics.generatedAt)}
              </span>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setAuditTab("all");
              setShowReconciliationModal(true);
            }}
            className="flex items-center gap-2 px-3.5 py-2 bg-[#2a285c] hover:bg-[#3a377c] text-white text-xs font-bold rounded-xl transition shadow-sm cursor-pointer keep-white"
          >
            <FileBarChart2 className="w-3.5 h-3.5 text-[#f4730a]" />
            <span>Informe de Conciliación</span>
          </button>

          <button
            type="button"
            onClick={fetchMetrics}
            disabled={loading}
            className="flex items-center gap-2 px-3.5 py-2 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-xs font-semibold rounded-xl transition shadow-sm cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-[#f4730a]" : ""}`} />
            <span>Actualizar Métricas</span>
          </button>
        </div>
      </div>

      {/* KPI Cards: Fila Horizontal Compacta de 4 Columnas */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* KPI 1: No-Show Rate */}
        <Link
          href="/admin/checkin"
          className="bg-slate-900 border border-slate-800 hover:border-[#f4730a] rounded-2xl p-4 shadow-sm relative overflow-hidden transition group block"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Tasa de No-Show</span>
            <div className="w-8 h-8 rounded-lg bg-red-500/10 text-red-400 flex items-center justify-center">
              <AlertCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-white">
              {attendanceRate.noShowRatePercent.toFixed(1)}%
            </span>
            <span className="text-xs text-slate-400">
              ({attendanceRate.totalNoShow} de {attendanceRate.totalConfirmed} confirmados)
            </span>
          </div>
          <div className="mt-2 text-[11px] text-emerald-400 flex items-center justify-between gap-1">
            <span className="flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" />
              Asistencia efectiva: {attendanceRate.attendanceRatePercent.toFixed(1)}%
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#f4730a] transition" />
          </div>
        </Link>

        {/* KPI 2: ROI Financiero */}
        <Link
          href="/admin/capacitaciones"
          className="bg-slate-900 border border-slate-800 hover:border-[#f4730a] rounded-2xl p-4 shadow-sm relative overflow-hidden transition group block"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Retorno de Inversión (ROI)</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-emerald-400">
              {roiMetrics.roiPercent >= 0 ? "+" : ""}
              {roiMetrics.roiPercent.toFixed(1)}%
            </span>
            <span className="text-xs text-slate-400">
              (Neto: {formatCurrency(roiMetrics.netProfit)})
            </span>
          </div>
          <div className="mt-2 text-[11px] text-slate-400 flex items-center justify-between gap-1">
            <span>
              Ingresos: <strong className="text-white">{formatCurrency(roiMetrics.totalRevenue)}</strong> vs Costos:{" "}
              {formatCurrency(roiMetrics.totalCosts)}
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#f4730a] transition flex-shrink-0" />
          </div>
        </Link>

        {/* KPI 3: Fidelización / Prospectos Vírgenes */}
        <Link
          href="/admin/participantes"
          className="bg-slate-900 border border-slate-800 hover:border-[#f4730a] rounded-2xl p-4 shadow-sm relative overflow-hidden transition group block"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Oportunidad Cross-Selling</span>
            <div className="w-8 h-8 rounded-lg bg-cyan-500/10 text-cyan-400 flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-white">
              {fidelizationMap.prospectConversionOpportunityPercent.toFixed(1)}%
            </span>
            <span className="text-xs text-slate-400">
              ({fidelizationMap.prospectsCount} prospectos sin compras)
            </span>
          </div>
          <div className="mt-2 text-[11px] text-cyan-300 flex items-center justify-between gap-1">
            <span>
              {fidelizationMap.recurringWithoutPurchasesPercent.toFixed(1)}% recurrentes aún sin compra en tienda
            </span>
            <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#f4730a] transition flex-shrink-0" />
          </div>
        </Link>

        {/* KPI 4: Validación y Recaudación de Pagos (100% Real) */}
        <Link
          href="/admin/inscripciones"
          className="bg-slate-900 border border-slate-800 hover:border-[#f4730a] rounded-2xl p-4 shadow-sm relative overflow-hidden transition group block"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-400">Total Recaudado (Cursos Pagos)</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-black text-white">
              {formatCurrency(paymentStatus.totalCollected)}
            </span>
            <span className="text-xs text-slate-400">
              ({paymentStatus.totalPaidCount} pagos)
            </span>
          </div>
          <div className="mt-2 text-[11px] flex items-center justify-between gap-1">
            <span className="text-amber-400">
              Pendiente: {formatCurrency(paymentStatus.totalPending)} ({paymentStatus.pendingCount})
            </span>
            <span className="text-cyan-300 font-mono flex items-center gap-1">
              <span>Pabilo: {paymentStatus.pabiloApprovedCount}</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#f4730a] transition" />
            </span>
          </div>
        </Link>
      </div>

      {/* Gráficos y Desgloses Principales en Rejilla Widescreen (2x2) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Gráfico 1: Tasa de Asistencia vs. Inscripción (Funnel No-Show) */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Users className="w-4 h-4 text-brand-400" />
                <span>1. Embudo: Inscritos vs. Confirmados vs. Asistentes Reales</span>
              </h2>
              <span className="text-xs text-slate-400">
                Comparativa de aforo para controlar sobrecupos y no-show (Meta: 18 cupos)
              </span>
            </div>
            <Link
              href="/admin/checkin"
              className="text-xs font-bold bg-slate-800 hover:bg-[#f4730a] hover:text-white px-2.5 py-1 rounded-lg text-brand-300 flex items-center gap-1 transition whitespace-nowrap"
            >
              <span>Check-in</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="space-y-4">
            {/* Paso 1: Inscritos Totales */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-slate-300 font-medium">1. Inscritos Totales (Landing Web)</span>
                <span className="text-white font-bold">{attendanceRate.totalRegistered} personas</span>
              </div>
              <div className="w-full bg-slate-800 h-3 rounded-full overflow-hidden">
                <div className="bg-slate-600 h-full rounded-full w-full" />
              </div>
            </div>

            {/* Paso 2: Confirmados (Reconfirmación 24h WhatsApp) */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-cyan-300 font-medium">2. Confirmados 24h Antes (WhatsApp / Llamada)</span>
                <span className="text-cyan-400 font-bold">
                  {attendanceRate.totalConfirmed} personas (
                  {((attendanceRate.totalConfirmed / (attendanceRate.totalRegistered || 1)) * 100).toFixed(0)}%)
                </span>
              </div>
              <div className="w-full bg-slate-800 h-3 rounded-full overflow-hidden">
                <div
                  className="bg-cyan-500 h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(100, (attendanceRate.totalConfirmed / (attendanceRate.totalRegistered || 1)) * 100)}%`,
                  }}
                />
              </div>
            </div>

            {/* Paso 3: Asistentes Reales en Sala (Check-in) */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-emerald-300 font-medium">3. Asistentes Reales en Sala (Check-in)</span>
                <span className="text-emerald-400 font-bold">
                  {attendanceRate.totalAttended} presentes de 18 cupos
                </span>
              </div>
              <div className="w-full bg-slate-800 h-3 rounded-full overflow-hidden">
                <div
                  className="bg-emerald-500 h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(100, (attendanceRate.totalAttended / (attendanceRate.totalRegistered || 1)) * 100)}%`,
                  }}
                />
              </div>
            </div>

            {/* Paso 4: No-Show (Confirmaron pero no asistieron) */}
            <div>
              <div className="flex justify-between text-xs mb-1">
                <span className="text-red-300 font-medium">4. No-Show (Confirmaron y Faltaron)</span>
                <span className="text-red-400 font-bold">
                  {attendanceRate.totalNoShow} faltantes ({attendanceRate.noShowRatePercent.toFixed(1)}%)
                </span>
              </div>
              <div className="w-full bg-slate-800 h-3 rounded-full overflow-hidden">
                <div
                  className="bg-red-500 h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(100, attendanceRate.noShowRatePercent)}%`,
                  }}
                />
              </div>
            </div>
          </div>

          <div className="mt-4 p-3 bg-slate-950/80 rounded-xl border border-slate-800 text-xs text-slate-400 flex items-center justify-between">
            <span>Diagnóstico de Operación:</span>
            <span className="text-emerald-400 font-semibold">
              Ocupación efectiva de la sala: {((attendanceRate.totalAttended / 18) * 100).toFixed(0)}%
            </span>
          </div>
        </div>

        {/* Gráfico 2: ROI Financiero de la Capacitación */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <DollarSign className="w-4 h-4 text-emerald-400" />
                <span>2. Retorno de Inversión (ROI) y Estructura de Costos</span>
              </h2>
              <span className="text-xs text-slate-400">
                Ingresos cobrados vs. Costos de Publicidad y Logística/Refrigerios
              </span>
            </div>
            <Link
              href="/admin/capacitaciones"
              className="text-xs font-mono bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 px-2.5 py-1 rounded-full font-bold flex items-center gap-1 hover:opacity-85 transition whitespace-nowrap"
            >
              <span>
                ROI: {roiMetrics.roiPercent >= 0 ? "+" : ""}
                {roiMetrics.roiPercent.toFixed(1)}%
              </span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-2 gap-4 mb-4">
            <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800">
              <span className="text-xs text-slate-400 block">Ingresos Cobrados</span>
              <span className="text-xl font-black text-emerald-400 block mt-1">
                {formatCurrency(roiMetrics.totalRevenue)}
              </span>
              <span className="text-[10px] text-slate-500">Por concepto de inscripciones</span>
            </div>

            <div className="bg-slate-950 p-3.5 rounded-xl border border-slate-800">
              <span className="text-xs text-slate-400 block">Costos Totales Incurridos</span>
              <span className="text-xl font-black text-red-400 block mt-1">
                {formatCurrency(roiMetrics.totalCosts)}
              </span>
              <span className="text-[10px] text-slate-500">Publicidad + Refrigerios/Material</span>
            </div>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex justify-between py-1.5 border-b border-slate-800/80">
              <span className="text-slate-400">Costos de Pauta Publicitaria (Meta/Google Ads):</span>
              <span className="text-white font-semibold">{formatCurrency(roiMetrics.totalAdCosts)}</span>
            </div>
            <div className="flex justify-between py-1.5 border-b border-slate-800/80">
              <span className="text-slate-400">Costos Asociados (Refrigerios, certificados, logística):</span>
              <span className="text-white font-semibold">{formatCurrency(roiMetrics.totalAssociatedCosts)}</span>
            </div>
            <div className="flex justify-between py-1.5 text-slate-200 font-bold bg-slate-950 px-3 py-2 rounded-lg">
              <span>Ganancia Operativa Neta de la Sala:</span>
              <span className="text-emerald-400 text-sm">{formatCurrency(roiMetrics.netProfit)}</span>
            </div>
          </div>
        </div>

        {/* Gráfico 3: Mapa de Fidelización y Conversión de Hardware */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-sm font-bold text-white flex items-center gap-2">
                <Target className="w-4 h-4 text-cyan-400" />
                <span>3. Mapa de Fidelización (Asistentes vs. Compras en Tienda)</span>
              </h2>
              <span className="text-xs text-slate-400">
                Identifica cuántos asistentes son prospectos vírgenes para vender equipos Odoo
              </span>
            </div>
            <Link
              href="/admin/participantes"
              className="text-xs font-bold bg-slate-800 hover:bg-[#f4730a] hover:text-white px-2.5 py-1 rounded-lg text-cyan-300 flex items-center gap-1 transition whitespace-nowrap"
            >
              <span>Ver CRM</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-3 mb-4 text-center">
            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
              <span className="text-[11px] text-slate-400 block">Clientes Existentes</span>
              <span className="text-lg font-bold text-emerald-400 block mt-1">
                {fidelizationMap.storeClientsCount}
              </span>
              <span className="text-[10px] text-slate-500">Ya compran en tienda</span>
            </div>

            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
              <span className="text-[11px] text-cyan-300 block font-medium">Nuevos Prospectos</span>
              <span className="text-lg font-bold text-cyan-400 block mt-1">
                {fidelizationMap.prospectsCount}
              </span>
              <span className="text-[10px] text-slate-500">Sin compras previas</span>
            </div>

            <div className="bg-slate-950 p-3 rounded-xl border border-slate-800">
              <span className="text-[11px] text-amber-300 block font-medium">Recurrentes Sin Compra</span>
              <span className="text-lg font-bold text-amber-400 block mt-1">
                {fidelizationMap.recurringWithoutPurchasesPercent.toFixed(0)}%
              </span>
              <span className="text-[10px] text-slate-500">Frecuentes en sala</span>
            </div>
          </div>

          <div className="p-3.5 bg-gradient-to-r from-blue-50 to-cyan-50 dark:from-brand-950/60 dark:to-cyan-950/60 rounded-xl border border-blue-200 dark:border-brand-800/40 text-xs">
            <div className="flex items-center gap-2 text-[#0e5cd7] dark:text-brand-300 font-bold mb-1">
              <ShoppingBag className="w-4 h-4" />
              <span>Oportunidad de Venta Cruzada Comercial</span>
            </div>
            <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
              El <strong>{fidelizationMap.prospectConversionOpportunityPercent.toFixed(1)}%</strong> de
              los asistentes son técnicos o empresas que aún no adquieren suministros en la tienda de
              Onprotec. Puedes ofrecerles descuentos en los SKUs de Odoo utilizados durante la
              práctica.
            </p>
          </div>
        </div>

        {/* Gráfico 4: Conciliación Real de Pagos (Pabilo Pay vs. Manual) */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <CreditCard className="w-4 h-4 text-brand-400" />
                  <span>4. Conciliación Real de Pagos (Pabilo Pay vs. Manual)</span>
                </h2>
                <span className="text-xs text-slate-400">
                  Cuadre exacto por participante en cursos pagos (excluye eventos gratuitos $0)
                </span>
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setAuditTab("all");
                    setShowReconciliationModal(true);
                  }}
                  className="text-xs font-bold bg-[#2a285c] hover:bg-[#3a377c] text-white px-2.5 py-1 rounded-lg flex items-center gap-1 transition whitespace-nowrap cursor-pointer keep-white"
                  title="Ver auditoría nominal por participante y exportar informe PDF/CSV"
                >
                  <FileBarChart2 className="w-3.5 h-3.5 text-[#f4730a]" />
                  <span>Informe</span>
                </button>
                <Link
                  href="/admin/inscripciones"
                  className="text-xs font-bold bg-slate-800 hover:bg-[#f4730a] hover:text-white px-2.5 py-1 rounded-lg text-cyan-300 flex items-center gap-1 transition whitespace-nowrap"
                >
                  <span>Conciliar</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            {/* Selector Compacto por Capacitación Paga */}
            {paymentStatus.courseBreakdown.length > 0 && (
              <div className="mb-3 flex items-center justify-between gap-2 bg-slate-950/90 border border-slate-800 rounded-xl px-3 py-1.5">
                <span className="text-[11px] font-bold text-slate-400 whitespace-nowrap">
                  Alcance:
                </span>
                <select
                  aria-label="Filtrar conciliación por capacitación paga"
                  value={selectedPaidCourseId}
                  onChange={(e) => setSelectedPaidCourseId(e.target.value)}
                  className="flex-1 bg-transparent text-xs font-semibold text-white focus:outline-none cursor-pointer truncate"
                >
                  <option value="all" className="bg-slate-900 text-white">
                    Todos los cursos pagos ({paymentStatus.courseBreakdown.length} cursos ·{" "}
                    {paymentStatus.paidCourseRegistrationsCount} inscritos)
                  </option>
                  {paymentStatus.courseBreakdown.map((c) => (
                    <option key={c.trainingId} value={String(c.trainingId)} className="bg-slate-900 text-white">
                      {c.code} — {c.name} ({c.totalPaidCount} cobrados / {c.pendingCount} pend.)
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="space-y-2.5 text-xs">
              {/* Bloque 1: Pabilo Pay Automático */}
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-2.5 h-2.5 rounded-full bg-cyan-400 shrink-0" />
                    <div className="min-w-0">
                      <span className="font-bold text-white block">
                        Pabilo Pay (Automático Binance)
                      </span>
                      <span className="text-[10px] text-slate-400">
                        Validado en línea vía API / Webhook Pabilo ({pabiloSharePercent.toFixed(0)}% del cobro)
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-sm font-black text-cyan-400 block">
                      {formatCurrency(scopedPayment.totalCollectedPabilo)}
                    </span>
                    <span className="text-[10px] text-slate-300 font-semibold">
                      {scopedPayment.pabiloApprovedCount}{" "}
                      {scopedPayment.pabiloApprovedCount === 1 ? "participante" : "participantes"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Bloque 2: Pagos Manuales / Caja con desglose por método */}
              <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
                    <div className="min-w-0">
                      <span className="font-bold text-white block">Pagos Manuales / Caja</span>
                      <span className="text-[10px] text-slate-400">
                        Aprobados por administración ({manualSharePercent.toFixed(0)}% del cobro)
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-sm font-black text-emerald-400 block">
                      {formatCurrency(scopedPayment.totalCollectedManual)}
                    </span>
                    <span className="text-[10px] text-slate-300 font-semibold">
                      {scopedPayment.manualApprovedCount}{" "}
                      {scopedPayment.manualApprovedCount === 1 ? "participante" : "participantes"}
                    </span>
                  </div>
                </div>

                {manualMethodsOnly.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1.5 border-t border-slate-800/80">
                    {manualMethodsOnly.map((m) => (
                      <span
                        key={m.key}
                        className="text-[10px] px-2 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 font-medium"
                      >
                        {m.label}: <strong>{m.count}</strong> ({formatCurrency(m.amount)})
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Bloque 3: Pendientes Reales por Cobrar (solo cursos pagos activos) */}
              <div className="p-3 rounded-xl bg-amber-950/25 border border-amber-500/35">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-2.5 h-2.5 rounded-full bg-amber-400 shrink-0" />
                    <div className="min-w-0">
                      <span className="font-bold text-amber-200 block">
                        Pendientes por Cobrar (Activos)
                      </span>
                      <span className="text-[10px] text-amber-300/80">
                        Solo cursos pagos vigentes ·{" "}
                        {scopedPayment.pendingWithProofCount > 0
                          ? `${scopedPayment.pendingWithProofCount} con comprobante por validar, `
                          : ""}
                        {scopedPayment.pendingWithoutProofCount} sin pago/efectivo en caja
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-sm font-black text-amber-400 block">
                      {formatCurrency(scopedPayment.totalPending)}
                    </span>
                    <span className="text-[10px] text-amber-200 font-semibold">
                      {scopedPayment.pendingCount}{" "}
                      {scopedPayment.pendingCount === 1 ? "participante" : "participantes"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Barra de Cuadre Transparente (Audit Footer) */}
          <div className="mt-3 pt-2.5 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span>
                Cuadre real: <strong className="text-white">{scopedPayment.paidCourseRegistrationsCount}</strong>{" "}
                en cursos pagos ={" "}
                <strong className="text-emerald-300">{scopedPayment.totalPaidCount}</strong> cobrados +{" "}
                <strong className="text-amber-300">{scopedPayment.pendingCount}</strong> pend.
                {scopedPayment.unpaidExcludedCount > 0 && (
                  <>
                    {" "}
                    +{" "}
                    <strong className="text-slate-300">
                      {scopedPayment.unpaidExcludedCount}
                    </strong>{" "}
                    No Asistió/Canc. ({formatCurrency(scopedPayment.unpaidExcludedAmount)})
                  </>
                )}
              </span>
            </span>
            {selectedPaidCourseId === "all" && scopedPayment.freeRegistrationsCount > 0 && (
              <span className="text-[10px] text-slate-500">
                Excluidos: {scopedPayment.freeRegistrationsCount} gratuitos ($0)
              </span>
            )}
          </div>
        </div>
      </div>

      {/* MODAL WIDESCREEN: INFORME REAL DE CONCILIACIÓN DE PAGOS (AUDITORÍA POR PARTICIPANTE) */}
      {showReconciliationModal && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowReconciliationModal(false);
          }}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
        >
          <div className="bg-slate-900 border border-slate-700 rounded-3xl w-full max-w-6xl max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            {/* Cabecera */}
            <div className="p-5 border-b border-slate-800 bg-slate-950/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-[#f4730a]">
                  ONPROTEC SALA VIP • CONCILIACIÓN FINANCIERA VERIFICADA
                </span>
                <h3 className="text-lg font-black text-white flex items-center gap-2 mt-0.5">
                  <FileBarChart2 className="w-5 h-5 text-[#f4730a]" />
                  <span>Informe Real de Pagos: Pabilo Pay vs. Validación Manual</span>
                </h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Seleccionar capacitación para el informe"
                  value={selectedPaidCourseId}
                  onChange={(e) => setSelectedPaidCourseId(e.target.value)}
                  className="bg-slate-900 border border-slate-700 rounded-xl px-3 py-1.5 text-xs font-semibold text-white focus:outline-none focus:border-[#f4730a]"
                >
                  <option value="all">
                    Todos los cursos pagos ({paymentStatus.courseBreakdown.length})
                  </option>
                  {paymentStatus.courseBreakdown.map((c) => (
                    <option key={c.trainingId} value={String(c.trainingId)}>
                      {c.code} — {c.name}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setShowReconciliationModal(false)}
                  className="p-2 text-slate-400 hover:text-white rounded-xl hover:bg-slate-800 transition cursor-pointer"
                  title="Cerrar"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Cuerpo Widescreen */}
            <div className="p-5 overflow-y-auto space-y-5 flex-1">
              {/* Fila de 4 KPIs Reales */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
                  <span className="text-[10px] font-black uppercase text-slate-400">
                    Total Recaudado Real
                  </span>
                  <p className="text-2xl font-black text-emerald-400 mt-1">
                    {formatCurrency(scopedPayment.totalCollected)}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {scopedPayment.totalPaidCount} pagos confirmados
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
                  <span className="text-[10px] font-black uppercase text-slate-400">
                    Pabilo Pay (Automático)
                  </span>
                  <p className="text-2xl font-black text-cyan-400 mt-1">
                    {formatCurrency(scopedPayment.totalCollectedPabilo)}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {scopedPayment.pabiloApprovedCount} transacciones ({pabiloSharePercent.toFixed(1)}%)
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
                  <span className="text-[10px] font-black uppercase text-slate-400">
                    Pagos Manuales / Caja
                  </span>
                  <p className="text-2xl font-black text-emerald-300 mt-1">
                    {formatCurrency(scopedPayment.totalCollectedManual)}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {scopedPayment.manualApprovedCount} pagos ({manualSharePercent.toFixed(1)}%)
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
                  <span className="text-[10px] font-black uppercase text-slate-400">
                    Pendientes Activos
                  </span>
                  <p className="text-2xl font-black text-amber-400 mt-1">
                    {formatCurrency(scopedPayment.totalPending)}
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    {scopedPayment.pendingCount} por cobrar
                    {scopedPayment.unpaidExcludedCount > 0
                      ? ` · ${scopedPayment.unpaidExcludedCount} No Asistió/Canc.`
                      : ""}
                  </p>
                </div>
              </div>

              {/* 2 Columnas Paralelas: Métodos de Pago + Desglose por Curso Pago */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-5 bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-200">
                      Desglose por Método Cobrado
                    </h4>
                    <span className="text-[10px] font-mono text-emerald-400">
                      {formatCurrency(scopedPayment.totalCollected)}
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-slate-300">
                      <thead className="bg-slate-900 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                        <tr>
                          <th className="py-2 px-3">Método</th>
                          <th className="py-2 px-3 text-center">Canal</th>
                          <th className="py-2 px-3 text-center">Cant.</th>
                          <th className="py-2 px-3 text-right">Monto</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {scopedPayment.methodBreakdown.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="py-5 text-center text-slate-500">
                              Sin pagos confirmados en este alcance.
                            </td>
                          </tr>
                        ) : (
                          scopedPayment.methodBreakdown.map((m) => (
                            <tr key={m.key}>
                              <td className="py-2 px-3 font-semibold text-white">{m.label}</td>
                              <td className="py-2 px-3 text-center">
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                    m.channel === "pabilo"
                                      ? "bg-cyan-500/20 text-cyan-300"
                                      : "bg-emerald-500/20 text-emerald-300"
                                  }`}
                                >
                                  {m.channel === "pabilo" ? "Pabilo" : "Manual"}
                                </span>
                              </td>
                              <td className="py-2 px-3 text-center font-bold">{m.count}</td>
                              <td className="py-2 px-3 text-right font-mono font-bold text-emerald-400">
                                {formatCurrency(m.amount)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="lg:col-span-7 bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden">
                  <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-200">
                      Conciliación por Capacitación Paga ({scopedPayment.courseBreakdown.length})
                    </h4>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs text-slate-300">
                      <thead className="bg-slate-900 text-slate-400 uppercase text-[10px] border-b border-slate-800">
                        <tr>
                          <th className="py-2 px-3">Curso</th>
                          <th className="py-2 px-3 text-center">Pabilo</th>
                          <th className="py-2 px-3 text-center">Manual</th>
                          <th className="py-2 px-3 text-center">Pend.</th>
                          <th className="py-2 px-3 text-center">No Asist.</th>
                          <th className="py-2 px-3 text-right">Recaudado</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {scopedPayment.courseBreakdown.map((c) => (
                          <tr key={c.trainingId}>
                            <td className="py-2 px-3">
                              <span className="font-mono text-[#f4730a] font-bold mr-1">
                                {c.code}
                              </span>
                              <span className="text-white font-semibold">{c.name}</span>
                            </td>
                            <td className="py-2 px-3 text-center text-cyan-300 font-bold">
                              {c.pabiloCount}
                            </td>
                            <td className="py-2 px-3 text-center text-emerald-300 font-bold">
                              {c.manualCount}
                            </td>
                            <td className="py-2 px-3 text-center text-amber-300 font-bold">
                              {c.pendingCount}
                            </td>
                            <td className="py-2 px-3 text-center text-slate-400">
                              {c.unpaidExcludedCount}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-bold text-emerald-400">
                              {formatCurrency(c.totalCollected)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Auditoría Nominal por Participante */}
              <div className="bg-slate-950 border border-slate-800 rounded-2xl overflow-hidden">
                <div className="px-4 py-3 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-200">
                    Auditoría Nominal por Participante ({filteredAuditRecords.length})
                  </h4>

                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                    {(
                      [
                        { id: "all", label: `Todos (${scopedPayment.participantRecords.length})` },
                        { id: "pabilo_auto", label: `Pabilo (${scopedPayment.pabiloApprovedCount})` },
                        { id: "manual_paid", label: `Manual (${scopedPayment.manualApprovedCount})` },
                        { id: "pending_active", label: `Pendientes (${scopedPayment.pendingCount})` },
                        {
                          id: "unpaid_excluded",
                          label: `No Asistió/Canc. (${scopedPayment.unpaidExcludedCount})`,
                        },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setAuditTab(tab.id)}
                        className={`px-2.5 py-1 rounded-lg font-bold transition cursor-pointer ${
                          auditTab === tab.id
                            ? "bg-[#f4730a] text-white"
                            : "bg-slate-900 text-slate-400 hover:text-white border border-slate-800"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="overflow-x-auto max-h-72">
                  <table className="w-full text-left text-xs text-slate-300">
                    <thead className="bg-slate-900 text-slate-400 uppercase text-[10px] border-b border-slate-800 sticky top-0">
                      <tr>
                        <th className="py-2 px-3">ID</th>
                        <th className="py-2 px-3">Participante</th>
                        <th className="py-2 px-3">Capacitación</th>
                        <th className="py-2 px-3">Asistencia</th>
                        <th className="py-2 px-3">Clasificación</th>
                        <th className="py-2 px-3">Método / Referencia</th>
                        <th className="py-2 px-3 text-right">Monto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/70">
                      {filteredAuditRecords.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-6 text-center text-slate-500">
                            No hay participantes en esta categoría.
                          </td>
                        </tr>
                      ) : (
                        filteredAuditRecords.map((r: PaymentAuditRecord) => (
                          <tr key={r.registrationId} className="hover:bg-slate-900/60">
                            <td className="py-2 px-3 font-mono text-slate-400">#{r.registrationId}</td>
                            <td className="py-2 px-3">
                              <span className="font-bold text-white block">{r.participantName}</span>
                              <span className="text-[10px] text-slate-400 font-mono">
                                {r.docType}-{r.docNumber} · {r.phone}
                              </span>
                            </td>
                            <td className="py-2 px-3">
                              <span className="font-mono text-[#f4730a] font-bold">{r.trainingCode}</span>
                              <span className="text-[10px] text-slate-400 block truncate max-w-[200px]">
                                {r.trainingName}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-slate-300">{r.status}</td>
                            <td className="py-2 px-3">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  r.category === "pabilo_auto"
                                    ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/30"
                                    : r.category === "manual_paid"
                                    ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                                    : r.category === "pending_active"
                                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                                    : "bg-slate-800 text-slate-400 border border-slate-700"
                                }`}
                              >
                                {r.category === "pending_active" && <Clock className="w-3 h-3" />}
                                {(r.category === "pabilo_auto" || r.category === "manual_paid") && (
                                  <FileCheck2 className="w-3 h-3" />
                                )}
                                {getCategoryLabel(r.category)}
                              </span>
                            </td>
                            <td className="py-2 px-3">
                              <span className="text-white font-medium block">{r.normalizedMethod}</span>
                              <span className="text-[10px] text-slate-400 font-mono">
                                {r.pabiloTransactionId
                                  ? `Pabilo #${r.pabiloTransactionId}`
                                  : r.paymentReference || "Sin referencia"}
                                {r.hasProof ? " · Comprobante ✓" : ""}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-black text-white">
                              {formatCurrency(r.amount)}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>

            {/* Pie del Modal */}
            <div className="p-4 border-t border-slate-800 bg-slate-950/90 flex flex-wrap items-center justify-between gap-3">
              <span className="text-[11px] text-slate-400">
                Hora local (America/Caracas, UTC-4):{" "}
                <strong className="text-slate-200">{fmtLocalTime(new Date())}</strong>
              </span>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleExportReconciliationCsv}
                  disabled={scopedPayment.participantRecords.length === 0}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Exportar CSV Conciliación</span>
                </button>
                <button
                  type="button"
                  onClick={handlePrintReconciliationReport}
                  disabled={scopedPayment.participantRecords.length === 0}
                  className="px-4 py-2 rounded-xl bg-[#2a285c] hover:bg-[#3a377c] disabled:opacity-50 text-white text-xs font-black flex items-center gap-1.5 transition cursor-pointer keep-white"
                >
                  <Printer className="w-4 h-4" />
                  <span>Imprimir / Guardar Informe PDF</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
