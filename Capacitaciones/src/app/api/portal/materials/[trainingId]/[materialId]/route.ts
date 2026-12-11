import { NextResponse } from "next/server";
import { initialRegistrations, initialTrainings } from "@/lib/serverStorage";
import { getAuthenticatedAdmin } from "@/lib/adminAuth";
import {
  getAuthenticatedParticipant,
  getOwnedParticipantIds,
} from "@/lib/participantAuth";
import {
  canParticipantAccessMaterial,
  getMaterialLockReason,
  getMimeTypeFromFilename,
  readMaterialFile,
} from "@/lib/materialsStorage";

export async function GET(
  _request: Request,
  context: { params: Promise<{ trainingId: string; materialId: string }> }
) {
  try {
    const { trainingId, materialId } = await context.params;
    const trainingIdNum = parseInt(trainingId, 10);
    if (!trainingIdNum || !materialId) {
      return NextResponse.json(
        { success: false, error: "Parámetros inválidos." },
        { status: 400 }
      );
    }

    const admin = await getAuthenticatedAdmin();
    const participant = admin ? null : await getAuthenticatedParticipant();

    if (!admin && !participant) {
      return NextResponse.json(
        { success: false, error: "Inicia sesión para descargar materiales." },
        { status: 401 }
      );
    }

    const training = initialTrainings.find((t) => Number(t.id) === trainingIdNum);
    if (!training) {
      return NextResponse.json(
        { success: false, error: "Capacitación no encontrada." },
        { status: 404 }
      );
    }

    const materials = Array.isArray(training.materials) ? training.materials : [];
    const material = materials.find((m) => m.id === materialId);
    if (!material) {
      return NextResponse.json(
        { success: false, error: "Material no encontrado." },
        { status: 404 }
      );
    }

    if (!admin && participant) {
      const ownedIds = getOwnedParticipantIds(participant);
      const reg = initialRegistrations.find(
        (r) =>
          !r.deletedAt &&
          Number(r.trainingId) === trainingIdNum &&
          ownedIds.has(Number(r.participantId)) &&
          r.status !== "Cancelado"
      );

      if (!reg) {
        return NextResponse.json(
          { success: false, error: "No estás inscrito en esta capacitación." },
          { status: 403 }
        );
      }

      if (!canParticipantAccessMaterial(material, reg.status)) {
        return NextResponse.json(
          {
            success: false,
            error: getMaterialLockReason(material.accessLevel),
          },
          { status: 403 }
        );
      }
    }

    if (material.sourceType === "link" && material.externalUrl) {
      return NextResponse.redirect(material.externalUrl);
    }

    if (!material.storedFileName) {
      return NextResponse.json(
        { success: false, error: "Este material no tiene un archivo adjunto." },
        { status: 404 }
      );
    }

    const buffer = readMaterialFile(trainingIdNum, material.storedFileName);
    if (!buffer) {
      return NextResponse.json(
        { success: false, error: "El archivo no se encuentra disponible en el servidor." },
        { status: 404 }
      );
    }

    const downloadName = (material.fileName || material.storedFileName).replace(/"/g, "");
    const mime = material.mimeType || getMimeTypeFromFilename(downloadName);

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": mime,
        "Content-Disposition": `attachment; filename="${downloadName}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
