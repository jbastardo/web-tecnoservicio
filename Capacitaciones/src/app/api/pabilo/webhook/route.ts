import { NextResponse } from "next/server";
import { pabiloService } from "@/services/pabiloService";
import {
  initialRegistrations,
  persistDataset,
  syncDatasetFromDiskIfNewer,
} from "@/lib/serverStorage";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    syncDatasetFromDiskIfNewer();

    const rawBody = await request.text();
    const signature = request.headers.get("x-pabilo-signature") || "";

    const isValidSig = pabiloService.verifyWebhookSignature(rawBody, signature);
    if (!isValidSig) {
      return NextResponse.json({ success: false, error: "Firma inválida de webhook Pabilo" }, { status: 401 });
    }

    const payload = JSON.parse(rawBody);
    const { transactionId, reference, status } = payload;

    // Buscar inscripción activa por referencia o ID de transacción Pabilo
    const reg = initialRegistrations.find(
      (r) =>
        !r.deletedAt &&
        ((reference && r.paymentReference === reference) ||
          (transactionId && r.pabiloTransactionId === transactionId))
    );

    if (reg) {
      const nowIso = new Date().toISOString();
      reg.pabiloStatus = status === "approved" ? "approved" : "rejected";
      if (transactionId && !reg.pabiloTransactionId) {
        reg.pabiloTransactionId = String(transactionId);
      }
      if (status === "approved") {
        reg.isPaid = true;
        reg.paymentDate = reg.paymentDate || nowIso;
        if (!reg.paymentMethod || /sin especificar/i.test(reg.paymentMethod)) {
          reg.paymentMethod = "Binance (Pabilo)";
        }
        if (reg.status === "Inscrito") {
          reg.status = "Confirmado";
          reg.confirmationDate = nowIso;
        }
      }
      reg.updatedAt = nowIso;
      await persistDataset();
    }

    return NextResponse.json({
      success: true,
      message: `Transacción Pabilo ${transactionId} procesada correctamente.`,
      matched: !!reg,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
