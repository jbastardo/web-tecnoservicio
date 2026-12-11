/**
 * Tipos y Modelos de Dominio para Onprotec Capacitaciones
 * Sala de Capacitaciones: Aforo Máximo = 18 Participantes + 1 Instructor
 */

export type TrainingType = "Curso" | "Workshop" | "Certificación" | "Interno" | "Otros";

export type TrainingStatus =
  | "Planificado"
  | "En Publicidad"
  | "Cupos Llenos"
  | "En Curso"
  | "Finalizado"
  | "Cancelado";

export type RegistrationStatus =
  | "Inscrito"
  | "Confirmado"
  | "Asistió"
  | "No Asistió"
  | "Lista de Espera"
  | "Cancelado";

export type PaymentCurrency = "USD" | "BS";

export type PabiloStatus = "pending" | "approved" | "rejected" | "manual";

export type QuestionFieldType = "text" | "textarea" | "select" | "radio" | "checkbox" | "file" | "rating" | "nps";

export type MaterialAccessLevel = "attended_only" | "confirmed_and_attended" | "all_registered";
export type MaterialSourceType = "file" | "link";

export interface TrainingMaterial {
  id: string;
  title: string;
  description?: string | null;
  sourceType: MaterialSourceType;
  externalUrl?: string | null;
  fileName?: string | null;
  storedFileName?: string | null;
  mimeType?: string | null;
  fileSize?: number | null;
  accessLevel: MaterialAccessLevel;
  uploadedBy?: string | null;
  createdAt: string;
}

export interface PaymentProofHistoryEntry {
  url: string;
  method: string;
  reference?: string | null;
  uploadedAt: string;
  uploadedBy: "participant" | "admin";
}

export interface FormQuestion {
  id: string;
  label: string;
  placeholder?: string;
  type: "text" | "textarea" | "select" | "radio" | "checkbox" | "file";
  options?: string[]; // Para select / radio
  required: boolean;
}

export interface SurveyQuestion {
  id: string;
  label: string;
  type: "rating" | "nps" | "text" | "textarea" | "select" | "radio";
  options?: string[];
  required: boolean;
}

export interface AdminUser {
  id: number;
  username: string;
  email: string;
  name: string;
  role:
    | "Super Admin Master"
    | "Super Admin"
    | "Gerencia General"
    | "Coordinador de Sala"
    | "Finanzas y Pagos"
    | "Recepción Check-in";
  department: string;
  password?: string;
  isActive: boolean;
  lastLoginAt?: string | null;
  createdAt?: string;
}

export interface Training {
  id: number;
  name: string;
  code: string;
  type: TrainingType;
  brand?: string | null;
  instructor: string;
  eventDate: string; // ISO String (America/Caracas presentation)
  adStartDate: string | null;
  adCosts: number; // Costos de Publicidad
  associatedCosts: number; // Refrigerios, logística, materiales
  maxCapacity: number; // 18 cupos
  instructorCapacity: number; // 1
  relatedSkus: string[]; // SKUs de Odoo vinculados
  price: number;
  currency: PaymentCurrency;
  status: TrainingStatus;
  surveyUrl: string | null;
  surveyQrCode: string | null;
  description?: string | null;
  presentationNotes?: string | null; // Nota para la presentación / portada
  coverImageUrl?: string | null; // Foto principal de portada
  coverPhotos?: string[]; // Galería de fotos para la portada
  formQuestions?: FormQuestion[]; // Preguntas redactadas del formulario de inscripción
  surveyQuestions?: SurveyQuestion[]; // Preguntas de la encuesta al final del curso
  location?: string | null; // Sede / Ubicación del evento (editable)
  isFree?: boolean; // Flag explícito de gratuidad / pago
  formQuestionsTitle?: string | null; // Título personalizado de la sección de preguntas técnicas/específicas
  formQuestionsDescription?: string | null; // Descripción o instrucción editable de la sección de preguntas
  paymentMethods?: string[] | null; // Lista de métodos de pago habilitados expresados en el formulario
  displayOrder?: number | null; // Orden de visualización configurable para banners
  registrationOpen?: boolean; // Si es false, oculta el banner y bloquea nuevas inscripciones
  materials?: TrainingMaterial[];
  materialsCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface ParticipantParticipation {
  registrationId: number;
  trainingId: number;
  trainingCode: string;
  trainingName: string;
  trainingType: string;
  eventDate: string;
  status: RegistrationStatus;
  isPaid: boolean;
  amount: number;
  checkInAt?: string | null;
}

export interface Participant {
  id: number;
  name: string;
  docType: "V" | "E" | "J" | "G" | "P";
  docNumber?: string | null; // Cédula o RIF
  phone: string; // WhatsApp
  email: string;
  hasStorePurchases: boolean; // Historial de compras en tienda Onprotec
  storePurchasesAmount: number; // Monto acumulado en tienda ($)
  company?: string | null;
  cargo?: string | null;
  city?: string | null;
  experienceLevel?: string | null;
  referralSource?: string | null;
  allowsContact?: boolean;
  notes?: string | null;
  portalPasswordHash?: string | null;
  portalActivatedAt?: string | null;
  portalLastLoginAt?: string | null;
  hasPortalAccount?: boolean;
  deletedAt?: string | null;
  deletedBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
  // Historial de cursos donde ha participado
  participations?: ParticipantParticipation[];
}

export interface Registration {
  id: number;
  trainingId: number;
  participantId: number;
  status: RegistrationStatus;
  confirmationDate: string | null; // 24h antes
  amount: number;
  currency: PaymentCurrency;
  isPaid: boolean; // Cobrado (Sí / No)
  paymentDate: string | null;
  paymentMethod: string | null; // Pabilo, Binance USDT, Transferencia, Pago Móvil, Efectivo
  paymentReference: string | null;
  pabiloTransactionId: string | null;
  pabiloStatus: PabiloStatus;
  invoiceNumber: string | null; // Control de Factura o Nota de Entrega
  paymentProofUrl: string | null;
  paymentProofUpdatedAt?: string | null;
  paymentProofHistory?: PaymentProofHistoryEntry[];
  paymentNotes?: string | null;
  specialNotes?: string | null;
  experienceLevel?: string | null;
  customAnswers?: Record<string, any>; // Respuestas a preguntas personalizadas del formulario
  originalFormName?: string | null;
  formSubmittedAt?: string | null;
  carnetNumber?: string | null; // Nº de Carnet físico asignado en mesa
  reminderSentAt: string | null;
  surveySentAt: string | null;
  checkInAt: string | null;
  deletedAt?: string | null;
  deletedBy?: string | null;
  deletedReason?: string | null;
  createdAt?: string;
  updatedAt?: string;

  // Relaciones pobladas (Joins)
  training?: Training;
  participant?: Participant;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string; // ISO string (formatear en America/Caracas UTC-4)
  action:
    | "REGISTRATION_SOFT_DELETE"
    | "REGISTRATION_RESTORE"
    | "REGISTRATION_PERMANENT_DELETE"
    | "REGISTRATION_UPDATE"
    | "PARTICIPANT_SOFT_DELETE"
    | "TRAINING_DELETE"
    | "BACKUP_RESTORE"
    | "PORTAL_PAYMENT_UPDATED"
    | "PORTAL_PASSWORD_RESET"
    | "MATERIAL_UPLOADED"
    | "MATERIAL_DELETED";
  entityType: "registration" | "participant" | "training" | "backup" | "material";
  entityId?: number | string | null;
  actorName: string;
  actorEmail: string;
  actorRole: string;
  summary: string;
  details?: Record<string, any>;
}

export interface Survey {
  id: number;
  trainingId: number;
  participantId?: number | null;
  participantName?: string | null;
  company?: string | null;
  cargo?: string | null;
  ratingInstructor?: number | null;
  ratingContent?: number | null;
  ratingFacilities?: number | null;
  recommendationScore?: number | null;
  feedback?: string | null;
  mostLiked?: string | null;
  suggestions?: string | null;
  wantsFutureCertifications?: string | null;
  hasActiveProjects?: string | null;
  customAnswers?: Record<string, any>;
  submittedAt?: string | null;
  createdAt?: string;
}

export interface OdooProduct {
  id: number;
  odooId: number;
  sku: string;
  name: string;
  listPrice: number;
  qtyAvailable: number;
  category: string;
  lastSyncAt: string;
}

export type PaymentReconciliationCategory =
  | "pabilo_auto"
  | "manual_paid"
  | "pending_active"
  | "unpaid_excluded"
  | "courtesy_zero"
  | "free";

export interface PaymentMethodBreakdownItem {
  key: string;
  label: string;
  channel: "pabilo" | "manual";
  count: number;
  amount: number;
}

export interface CoursePaymentSummary {
  trainingId: number;
  code: string;
  name: string;
  eventDate: string;
  status: string;
  price: number;
  totalRegistrations: number;
  pabiloCount: number;
  pabiloAmount: number;
  manualCount: number;
  manualAmount: number;
  totalPaidCount: number;
  totalCollected: number;
  pendingCount: number;
  pendingAmount: number;
  pendingWithProofCount: number;
  unpaidExcludedCount: number;
  unpaidExcludedAmount: number;
  courtesyCount: number;
}

export interface PaymentAuditRecord {
  registrationId: number;
  trainingId: number;
  trainingCode: string;
  trainingName: string;
  eventDate: string;
  trainingStatus: string;
  participantName: string;
  docType: string;
  docNumber: string;
  phone: string;
  email: string;
  status: string;
  category: PaymentReconciliationCategory;
  isPaid: boolean;
  amount: number;
  paymentMethod: string;
  normalizedMethod: string;
  pabiloStatus: string;
  paymentReference: string | null;
  pabiloTransactionId: string | null;
  hasProof: boolean;
  paymentDate: string | null;
  invoiceNumber: string | null;
  createdAt: string | null;
}

export interface DashboardMetrics {
  // 1. Tasa de Asistencia vs. Inscripción (No-show rate)
  attendanceRate: {
    totalRegistered: number;
    totalConfirmed: number;
    totalAttended: number;
    totalNoShow: number;
    noShowRatePercent: number; // Ej: 35 inscritos vs 20 confirmados vs 15 asistieron
    attendanceRatePercent: number;
  };

  // 2. ROI de Capacitación
  roiMetrics: {
    totalRevenue: number; // Ingresos cobrados por inscripciones
    totalAdCosts: number; // Costos de Publicidad
    totalAssociatedCosts: number; // Refrigerios, logística, etc.
    totalCosts: number; // Publicidad + Asociados
    netProfit: number; // Ingresos - Costos
    roiPercent: number; // (Ingresos - Costos) / Costos * 100
  };

  // 3. Mapa de Fidelización
  fidelizationMap: {
    totalParticipants: number;
    storeClientsCount: number; // Clientes con compras previas en tienda
    prospectsCount: number; // Asistentes que NO han comprado en tienda
    prospectConversionOpportunityPercent: number; // % prospectos vírgenes para ventas cruzadas
    recurringParticipantsCount: number; // Participantes con más de 1 curso
    recurringWithoutPurchasesPercent: number; // Asistentes recurrentes que NO han comprado en tienda
  };

  // 4. Estado de Pagos (Conciliación Real Pabilo vs Manual)
  paymentStatus: {
    totalBilledExpected: number; // Total cobrable activo (cobrados + pendientes activos)
    totalCollected: number; // Total recaudado real (Pabilo + Manual)
    totalCollectedPabilo: number; // Validados automáticamente por Pabilo
    totalCollectedManual: number; // Validados manualmente (Binance manual, Zelle, Efectivo, Pago Móvil, Transferencia)
    totalPending: number; // Montos pendientes activos por cobrar (solo cursos pagos, excluyendo Cancelado/No Asistió)
    totalPaidCount: number; // Total de pagos aprobados (pabiloApprovedCount + manualApprovedCount)
    pabiloApprovedCount: number; // Cantidad real de pagos validados por Pabilo
    manualApprovedCount: number; // Cantidad real de pagos validados manualmente
    pendingCount: number; // Cantidad real de inscritos en cursos pagos con cobro pendiente activo
    pendingWithProofCount: number; // Pendientes que ya subieron comprobante para revisión
    pendingWithoutProofCount: number; // Pendientes sin comprobante aún (ej. efectivo en tienda)
    unpaidExcludedCount: number; // No Asistió / Cancelado sin pago en cursos pagos (no cobrable)
    unpaidExcludedAmount: number; // Monto teórico de No Asistió / Cancelado sin pago
    courtesyCount: number; // Becas / cortesías $0 en cursos pagos
    freeRegistrationsCount: number; // Inscripciones en cursos gratuitos ($0) excluidas del cobro
    paidCourseRegistrationsCount: number; // Total de inscripciones en cursos pagos
    methodBreakdown: PaymentMethodBreakdownItem[];
    courseBreakdown: CoursePaymentSummary[];
    participantRecords?: PaymentAuditRecord[];
  };

  generatedAt?: string;
}
