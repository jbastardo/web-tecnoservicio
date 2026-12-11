import { NextResponse } from "next/server";
import { initialRegistrations } from "@/lib/serverStorage";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import {
  getAuthenticatedParticipant,
  getOwnedParticipantIds,
} from "@/lib/participantAuth";
import {
  getMimeTypeFromFilename,
  readPaymentProofFile,
} from "@/lib/materialsStorage";

export async function GET(
  _request: Request,
  context: { params: Promise<{ registrationId: string; fileName: string }> }
) {
  try {
    const { registrationId, fileName } = await context.params;
    const regIdNum = parseInt(registrationId, 10);
    if (!regIdNum || !fileName) {
      return NextResponse.json(
        { success: false, error: "Parámetros inválidos." },
        { status: 400 }
      );
    }

    const admin = await getAuthenticatedAdmin();
    const participant = admin ? null : await getAuthenticatedParticipant();

    if (!admin && !participant) {
      return NextResponse.json(
        { success: false, error: "No autorizado para ver este comprobante." },
        { status: 401 }
      );
    }

    const reg = initialRegistrations.find(
      (r) => !r.deletedAt && Number(r.id) === regIdNum
    );
    if (!reg) {
      return NextResponse.json(
        { success: false, error: "Inscripción no encontrada." },
        { status: 404 }
      );
    }

    if (!admin && participant) {
      const ownedIds = getOwnedParticipantIds(participant);
      if (!ownedIds.has(Number(reg.participantId))) {
        return NextResponse.json(
          { success: false, error: "Acceso denegado a este comprobante." },
          { status: 403 }
        );
      }
    }

    const buffer = readPaymentProofFile(regIdNum, fileName);
    if (!buffer) {
      return NextResponse.json(
        { success: false, error: "Archivo de comprobante no encontrado." },
        { status: 404 }
      );
    }

    const mime = getMimeTypeFromFilename(fileName);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Content-Disposition": `inline; filename="${fileName.replace(/"/g, "")}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
