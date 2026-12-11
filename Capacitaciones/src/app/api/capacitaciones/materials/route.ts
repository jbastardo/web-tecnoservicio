import crypto from "crypto";
import { NextResponse } from "next/server";
import {
  initialTrainings,
  initialRegistrations,
  appendAuditLog,
  persistDataset,
} from "@/lib/serverStorage";
import { requireAdmin } from "@/lib/adminAuth";
import { deleteMaterialFile, saveMaterialFile } from "@/lib/materialsStorage";
import { MaterialAccessLevel, TrainingMaterial } from "@/types";

const VALID_ACCESS_LEVELS = new Set<MaterialAccessLevel>([
  "attended_only",
  "confirmed_and_attended",
  "all_registered",
]);

function normalizeAccessLevel(raw: unknown): MaterialAccessLevel {
  const val = String(raw || "attended_only") as MaterialAccessLevel;
  return VALID_ACCESS_LEVELS.has(val) ? val : "attended_only";
}

function syncTrainingInRegistrations(training: any) {
  initialRegistrations.forEach((r) => {
    if (Number(r.trainingId) === Number(training.id)) {
      r.training = training;
    }
  });
}

export async function GET(request: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const trainingId = parseInt(searchParams.get("trainingId") || "", 10);
    if (!trainingId) {
      return NextResponse.json(
        { success: false, error: "trainingId es requerido." },
        { status: 400 }
      );
    }

    const training = initialTrainings.find((t) => Number(t.id) === trainingId);
    if (!training) {
      return NextResponse.json(
        { success: false, error: "Capacitación no encontrada." },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      data: Array.isArray(training.materials) ? training.materials : [],
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const contentType = request.headers.get("content-type") || "";
    let trainingId = 0;
    let title = "";
    let description = "";
    let externalUrl = "";
    let accessLevel: MaterialAccessLevel = "attended_only";
    let uploadedFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      trainingId = parseInt(String(formData.get("trainingId") || ""), 10);
      title = String(formData.get("title") || "").trim();
      description = String(formData.get("description") || "").trim();
      externalUrl = String(formData.get("externalUrl") || "").trim();
      accessLevel = normalizeAccessLevel(formData.get("accessLevel"));
      const fileEntry = formData.get("file");
      if (fileEntry && typeof fileEntry === "object" && "arrayBuffer" in fileEntry && fileEntry.size > 0) {
        uploadedFile = fileEntry as File;
      }
    } else {
      const body = await request.json();
      trainingId = parseInt(String(body?.trainingId || ""), 10);
      title = String(body?.title || "").trim();
      description = String(body?.description || "").trim();
      externalUrl = String(body?.externalUrl || "").trim();
      accessLevel = normalizeAccessLevel(body?.accessLevel);
    }

    if (!trainingId || !title) {
      return NextResponse.json(
        { success: false, error: "El ID del curso y el título del material son obligatorios." },
        { status: 400 }
      );
    }

    const tIdx = initialTrainings.findIndex((t) => Number(t.id) === trainingId);
    if (tIdx === -1) {
      return NextResponse.json(
        { success: false, error: "Capacitación no encontrada." },
        { status: 404 }
      );
    }

    const nowIso = new Date().toISOString();
    let newMaterial: TrainingMaterial;

    if (uploadedFile) {
      const saved = await saveMaterialFile(trainingId, uploadedFile);
      newMaterial = {
        id: `mat-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`,
        title,
        description: description || null,
        sourceType: "file",
        externalUrl: null,
        fileName: saved.fileName,
        storedFileName: saved.storedFileName,
        mimeType: saved.mimeType,
        fileSize: saved.fileSize,
        accessLevel,
        uploadedBy: auth.user.email,
        createdAt: nowIso,
      };
    } else if (externalUrl) {
      if (!/^https?:\/\//i.test(externalUrl)) {
        return NextResponse.json(
          { success: false, error: "El enlace externo debe comenzar con http:// o https://" },
          { status: 400 }
        );
      }
      newMaterial = {
        id: `mat-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`,
        title,
        description: description || null,
        sourceType: "link",
        externalUrl,
        fileName: null,
        storedFileName: null,
        mimeType: null,
        fileSize: null,
        accessLevel,
        uploadedBy: auth.user.email,
        createdAt: nowIso,
      };
    } else {
      return NextResponse.json(
        { success: false, error: "Debes adjuntar un archivo o indicar un enlace externo." },
        { status: 400 }
      );
    }

    const existing = Array.isArray(initialTrainings[tIdx].materials)
      ? [...initialTrainings[tIdx].materials]
      : [];
    existing.unshift(newMaterial);

    initialTrainings[tIdx] = {
      ...initialTrainings[tIdx],
      materials: existing,
      updatedAt: nowIso,
    };
    syncTrainingInRegistrations(initialTrainings[tIdx]);

    appendAuditLog({
      action: "MATERIAL_UPLOADED",
      entityType: "material",
      entityId: trainingId,
      actorName: auth.user.name,
      actorEmail: auth.user.email,
      actorRole: auth.user.role,
      summary: `Agregó material "${title}" a ${initialTrainings[tIdx].code}`,
      details: {
        trainingId,
        materialId: newMaterial.id,
        sourceType: newMaterial.sourceType,
        accessLevel,
      },
    });

    await persistDataset();

    return NextResponse.json(
      {
        success: true,
        data: newMaterial,
        materials: existing,
        message: "Material agregado correctamente.",
      },
      { status: 201 }
    );
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error?.message || "Error al subir material." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const body = await request.json();
    const trainingId = parseInt(String(body?.trainingId || ""), 10);
    const materialId = String(body?.materialId || "").trim();

    if (!trainingId || !materialId) {
      return NextResponse.json(
        { success: false, error: "trainingId y materialId son requeridos." },
        { status: 400 }
      );
    }

    const tIdx = initialTrainings.findIndex((t) => Number(t.id) === trainingId);
    if (tIdx === -1) {
      return NextResponse.json(
        { success: false, error: "Capacitación no encontrada." },
        { status: 404 }
      );
    }

    const materials = Array.isArray(initialTrainings[tIdx].materials)
      ? [...initialTrainings[tIdx].materials]
      : [];
    const mIdx = materials.findIndex((m) => m.id === materialId);
    if (mIdx === -1) {
      return NextResponse.json(
        { success: false, error: "Material no encontrado." },
        { status: 404 }
      );
    }

    const current = materials[mIdx];
    if (body.externalUrl !== undefined && current.sourceType === "link") {
      if (!/^https?:\/\//i.test(String(body.externalUrl))) {
        return NextResponse.json(
          { success: false, error: "El enlace externo debe comenzar con http:// o https://" },
          { status: 400 }
        );
      }
    }

    const updatedMaterial: TrainingMaterial = {
      ...current,
      ...(body.title !== undefined && String(body.title).trim() && {
        title: String(body.title).trim(),
      }),
      ...(body.description !== undefined && {
        description: String(body.description || "").trim() || null,
      }),
      ...(body.accessLevel !== undefined && {
        accessLevel: normalizeAccessLevel(body.accessLevel),
      }),
      ...(body.externalUrl !== undefined &&
        current.sourceType === "link" && {
          externalUrl: String(body.externalUrl).trim(),
        }),
    };

    materials[mIdx] = updatedMaterial;
    initialTrainings[tIdx] = {
      ...initialTrainings[tIdx],
      materials,
      updatedAt: new Date().toISOString(),
    };
    syncTrainingInRegistrations(initialTrainings[tIdx]);
    await persistDataset();

    return NextResponse.json({
      success: true,
      data: updatedMaterial,
      materials,
      message: "Material actualizado.",
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const auth = await requireAdmin();
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { searchParams } = new URL(request.url);
    const trainingId = parseInt(searchParams.get("trainingId") || "", 10);
    const materialId = String(searchParams.get("materialId") || "").trim();

    if (!trainingId || !materialId) {
      return NextResponse.json(
        { success: false, error: "trainingId y materialId son requeridos." },
        { status: 400 }
      );
    }

    const tIdx = initialTrainings.findIndex((t) => Number(t.id) === trainingId);
    if (tIdx === -1) {
      return NextResponse.json(
        { success: false, error: "Capacitación no encontrada." },
        { status: 404 }
      );
    }

    const materials = Array.isArray(initialTrainings[tIdx].materials)
      ? [...initialTrainings[tIdx].materials]
      : [];
    const mIdx = materials.findIndex((m) => m.id === materialId);
    if (mIdx === -1) {
      return NextResponse.json(
        { success: false, error: "Material no encontrado." },
        { status: 404 }
      );
    }

    const [removed] = materials.splice(mIdx, 1);
    if (removed.sourceType === "file" && removed.storedFileName) {
      deleteMaterialFile(trainingId, removed.storedFileName);
    }

    initialTrainings[tIdx] = {
      ...initialTrainings[tIdx],
      materials,
      updatedAt: new Date().toISOString(),
    };
    syncTrainingInRegistrations(initialTrainings[tIdx]);

    appendAuditLog({
      action: "MATERIAL_DELETED",
      entityType: "material",
      entityId: trainingId,
      actorName: auth.user.name,
      actorEmail: auth.user.email,
      actorRole: auth.user.role,
      summary: `Eliminó material "${removed.title}" de ${initialTrainings[tIdx].code}`,
      details: { trainingId, materialId },
    });

    await persistDataset();

    return NextResponse.json({
      success: true,
      materials,
      message: "Material eliminado correctamente.",
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
