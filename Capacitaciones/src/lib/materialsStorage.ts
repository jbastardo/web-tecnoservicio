import fs from "fs";
import path from "path";
import crypto from "crypto";
import { getStorageFilePath } from "@/lib/serverStorage";
import { MaterialAccessLevel, TrainingMaterial } from "@/types";

export const MAX_MATERIAL_FILE_BYTES = 25 * 1024 * 1024; // 25 MB
export const MAX_PAYMENT_PROOF_BYTES = 10 * 1024 * 1024; // 10 MB

const ALLOWED_MATERIAL_EXTENSIONS = new Set([
  ".pdf",
  ".pptx",
  ".ppt",
  ".docx",
  ".doc",
  ".xlsx",
  ".xls",
  ".zip",
  ".rar",
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".txt",
  ".csv",
  ".mp4",
]);

const ALLOWED_PROOF_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".pdf"]);

const MIME_BY_EXT: Record<string, string> = {
  ".pdf": "application/pdf",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  ".ppt": "application/vnd.ms-powerpoint",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".doc": "application/msword",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".xls": "application/vnd.ms-excel",
  ".zip": "application/zip",
  ".rar": "application/vnd.rar",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".txt": "text/plain; charset=utf-8",
  ".csv": "text/csv; charset=utf-8",
  ".mp4": "video/mp4",
};

function getPersistentBaseDir(): string {
  return path.dirname(getStorageFilePath());
}

function safeResolveInside(baseDir: string, ...segments: string[]): string | null {
  const resolvedBase = path.resolve(baseDir);
  const safeSegments = segments.map((s) => path.basename(String(s || "")));
  if (safeSegments.some((s) => !s || s === "." || s === "..")) {
    return null;
  }
  const target = path.resolve(resolvedBase, ...safeSegments);
  if (!target.startsWith(resolvedBase + path.sep)) {
    return null;
  }
  return target;
}

function sanitizeOriginalFilename(name: string): string {
  const base = path.basename(name || "archivo");
  return base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "archivo";
}

export function getMimeTypeFromFilename(filename: string): string {
  const ext = path.extname(filename || "").toLowerCase();
  return MIME_BY_EXT[ext] || "application/octet-stream";
}

export async function saveMaterialFile(
  trainingId: number,
  file: File
): Promise<{
  storedFileName: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
}> {
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new Error("Archivo inválido.");
  }
  if (file.size <= 0) {
    throw new Error("El archivo está vacío.");
  }
  if (file.size > MAX_MATERIAL_FILE_BYTES) {
    throw new Error("El archivo excede el tamaño máximo permitido de 25 MB.");
  }

  const originalName = sanitizeOriginalFilename(file.name || "material");
  const ext = path.extname(originalName).toLowerCase();
  if (!ALLOWED_MATERIAL_EXTENSIONS.has(ext)) {
    throw new Error(
      `Extensión no permitida (${ext || "desconocida"}). Formatos válidos: PDF, PPTX, DOCX, XLSX, ZIP, RAR, PNG, JPG, WEBP, TXT, CSV o MP4.`
    );
  }

  const materialsRoot = path.join(getPersistentBaseDir(), "materials");
  const trainingDir = safeResolveInside(materialsRoot, String(Number(trainingId)));
  if (!trainingDir) {
    throw new Error("Ruta de capacitación inválida.");
  }
  fs.mkdirSync(trainingDir, { recursive: true });

  const storedFileName = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${ext}`;
  const targetPath = safeResolveInside(trainingDir, storedFileName);
  if (!targetPath) {
    throw new Error("Nombre de archivo inválido.");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  fs.writeFileSync(targetPath, buffer);

  return {
    storedFileName,
    fileName: path.basename(file.name || originalName),
    mimeType: file.type || getMimeTypeFromFilename(originalName),
    fileSize: buffer.byteLength,
  };
}

export function readMaterialFile(trainingId: number, storedFileName: string): Buffer | null {
  const materialsRoot = path.join(getPersistentBaseDir(), "materials");
  const targetPath = safeResolveInside(materialsRoot, String(Number(trainingId)), storedFileName);
  if (!targetPath || !fs.existsSync(targetPath)) {
    return null;
  }
  return fs.readFileSync(targetPath);
}

export function deleteMaterialFile(trainingId: number, storedFileName?: string | null): boolean {
  if (!storedFileName) return false;
  const materialsRoot = path.join(getPersistentBaseDir(), "materials");
  const targetPath = safeResolveInside(materialsRoot, String(Number(trainingId)), storedFileName);
  if (!targetPath || !fs.existsSync(targetPath)) {
    return false;
  }
  try {
    fs.unlinkSync(targetPath);
    return true;
  } catch {
    return false;
  }
}

export async function savePaymentProofFile(
  registrationId: number,
  file: File
): Promise<{
  storedFileName: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
}> {
  if (!file || typeof file.arrayBuffer !== "function") {
    throw new Error("Archivo de comprobante inválido.");
  }
  if (file.size <= 0) {
    throw new Error("El archivo de comprobante está vacío.");
  }
  if (file.size > MAX_PAYMENT_PROOF_BYTES) {
    throw new Error("El comprobante excede el límite permitido de 10 MB.");
  }

  const originalName = sanitizeOriginalFilename(file.name || "comprobante.png");
  let ext = path.extname(originalName).toLowerCase();
  if (!ext && file.type) {
    if (file.type === "application/pdf") ext = ".pdf";
    else if (file.type === "image/png") ext = ".png";
    else if (file.type === "image/webp") ext = ".webp";
    else if (file.type === "image/jpeg") ext = ".jpg";
  }

  if (!ALLOWED_PROOF_EXTENSIONS.has(ext)) {
    throw new Error("Formato de comprobante no permitido. Usa PNG, JPG, WEBP o PDF.");
  }

  const proofsRoot = path.join(getPersistentBaseDir(), "payment-proofs");
  const regDir = safeResolveInside(proofsRoot, String(Number(registrationId)));
  if (!regDir) {
    throw new Error("Ruta de inscripción inválida.");
  }
  fs.mkdirSync(regDir, { recursive: true });

  const storedFileName = `proof-${Date.now()}-${crypto.randomBytes(6).toString("hex")}${ext}`;
  const targetPath = safeResolveInside(regDir, storedFileName);
  if (!targetPath) {
    throw new Error("Nombre de archivo de comprobante inválido.");
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  fs.writeFileSync(targetPath, buffer);

  return {
    storedFileName,
    fileName: path.basename(file.name || `comprobante${ext}`),
    mimeType: file.type || getMimeTypeFromFilename(storedFileName),
    fileSize: buffer.byteLength,
  };
}

export function readPaymentProofFile(registrationId: number, storedFileName: string): Buffer | null {
  const proofsRoot = path.join(getPersistentBaseDir(), "payment-proofs");
  const targetPath = safeResolveInside(proofsRoot, String(Number(registrationId)), storedFileName);
  if (!targetPath || !fs.existsSync(targetPath)) {
    return null;
  }
  return fs.readFileSync(targetPath);
}

export function canParticipantAccessMaterial(
  material: Pick<TrainingMaterial, "accessLevel">,
  registrationStatus: string
): boolean {
  const level = material.accessLevel || "attended_only";
  if (level === "attended_only") {
    return registrationStatus === "Asistió";
  }
  if (level === "confirmed_and_attended") {
    return registrationStatus === "Confirmado" || registrationStatus === "Asistió";
  }
  if (level === "all_registered") {
    return ["Inscrito", "Confirmado", "Asistió", "Lista de Espera"].includes(registrationStatus);
  }
  return false;
}

export function getMaterialLockReason(accessLevel: MaterialAccessLevel): string {
  if (accessLevel === "attended_only") {
    return "Disponible al registrar tu asistencia presencial en sala.";
  }
  if (accessLevel === "confirmed_and_attended") {
    return "Disponible una vez que tu cupo esté Confirmado o hayas asistido al evento.";
  }
  return "Disponible para participantes con inscripción activa.";
}
