"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  User,
  Lock,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Clock,
  CreditCard,
  FileText,
  Download,
  ExternalLink,
  Calendar,
  MapPin,
  Award,
  BookOpen,
  LogOut,
  UploadCloud,
  Copy,
  Check,
  Loader2,
  ShieldCheck,
  Sparkles,
  Phone,
  X,
  RefreshCw,
  KeyRound,
  FolderDown,
  LockKeyhole,
  Building2,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { OnprotecBrand } from "@/components/OnprotecBrand";
import {
  fmtLocalDate,
  fmtLocalHour,
  fmtLocalTime,
  formatCurrency,
  buildOnprotecWhatsAppUrl,
  ONPROTEC_WHATSAPP_DISPLAY,
} from "@/utils/formatUtils";

function getCaracasTodayYMD(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Caracas",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isImageProofUrl(url?: string | null): boolean {
  if (!url) return false;
  if (url.startsWith("data:image/")) return true;
  return /\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(url);
}

function normalizeMethodLabel(m: string): string {
  if (/binance/i.test(m)) return "Binance (Pabilo)";
  if (/pago\s*m[oó]vil/i.test(m)) return "Pago Móvil";
  return m;
}

type PortalTab = "cursos" | "pagos" | "materiales" | "historial" | "perfil";

export default function ParticipantPortalPage() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [participant, setParticipant] = useState<any | null>(null);
  const [summary, setSummary] = useState<any | null>(null);
  const [registrations, setRegistrations] = useState<any[]>([]);
  const [loadingPortal, setLoadingPortal] = useState(false);

  // Estado de Acceso (Login vs Activar Cuenta)
  const [authMode, setAuthMode] = useState<"login" | "activate">("login");
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [activateEmail, setActivateEmail] = useState("");
  const [verificationValue, setVerificationValue] = useState("");
  const [activatePassword, setActivatePassword] = useState("");
  const [showActivatePassword, setShowActivatePassword] = useState(false);
  const [authError, setAuthError] = useState("");
  const [authCode, setAuthCode] = useState("");
  const [authBusy, setAuthBusy] = useState(false);

  // Navegación del Portal
  const [activeTab, setActiveTab] = useState<PortalTab>("cursos");
  const [historyFilter, setHistoryFilter] = useState<"all" | "attended" | "active">("all");
  const [toast, setToast] = useState("");

  // Modal de Pago / Comprobante
  const [paymentModalReg, setPaymentModalReg] = useState<any | null>(null);
  const [payMethod, setPayMethod] = useState("Pago Móvil");
  const [payRef, setPayRef] = useState("");
  const [payDate, setPayDate] = useState(() => getCaracasTodayYMD());
  const [payNotes, setPayNotes] = useState("");
  const [payFile, setPayFile] = useState<File | null>(null);
  const [submittingPay, setSubmittingPay] = useState(false);
  const [payError, setPayError] = useState("");
  const [bcvRate, setBcvRate] = useState<number | null>(null);
  const [copiedText, setCopiedText] = useState("");

  // Edición de Perfil & Cambio de Clave
  const [profileForm, setProfileForm] = useState({
    name: "",
    phone: "",
    company: "",
    cargo: "",
    city: "",
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordMsg, setPasswordMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 4500);
  };

  const copyToClipboard = (text: string, label: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text).then(() => {
        setCopiedText(label);
        setTimeout(() => setCopiedText(""), 2200);
      });
    }
  };

  const loadPortalData = useCallback(async () => {
    setLoadingPortal(true);
    try {
      const res = await fetch("/api/portal/me", { cache: "no-store" });
      if (res.status === 401) {
        setParticipant(null);
        setRegistrations([]);
        setSummary(null);
        return;
      }
      const data = await res.json();
      if (data.success && data.participant) {
        setParticipant(data.participant);
        setSummary(data.summary);
        setRegistrations(data.registrations || []);
        setProfileForm({
          name: data.participant.name || "",
          phone: data.participant.phone || "",
          company: data.participant.company || "",
          cargo: data.participant.cargo || "",
          city: data.participant.city || "",
        });
      }
    } catch (err) {
      console.error("Error cargando portal:", err);
    } finally {
      setLoadingPortal(false);
    }
  }, []);

  useEffect(() => {
    // Verificar sesión actual y parámetro ?email=
    fetch("/api/portal/auth", { cache: "no-store" })
      .then((r) => r.json())
      .then(async (d) => {
        if (d.authenticated && d.participant) {
          setParticipant(d.participant);
          await loadPortalData();
        } else if (typeof window !== "undefined") {
          const params = new URLSearchParams(window.location.search);
          const qEmail = (params.get("email") || "").trim();
          if (qEmail) {
            setLoginEmail(qEmail);
            setActivateEmail(qEmail);
            try {
              const chk = await fetch("/api/portal/auth", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action: "check-email", email: qEmail }),
              }).then((r) => r.json());
              if (chk.success && chk.exists && !chk.activated) {
                setAuthMode("activate");
              }
            } catch {}
          }
        }
      })
      .catch(() => {})
      .finally(() => setCheckingAuth(false));
  }, [loadPortalData]);

  useEffect(() => {
    if (!paymentModalReg) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submittingPay) setPaymentModalReg(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [paymentModalReg, submittingPay]);

  const fetchBcvRate = async () => {
    try {
      const res = await fetch("/api/bcv", { cache: "no-store" });
      const d = await res.json();
      if (d?.success && Number(d.rate) > 0) {
        setBcvRate(Number(d.rate));
        return;
      }
    } catch {}
    try {
      const fb = await fetch("https://ve.dolarapi.com/v1/dolares/oficial", { cache: "no-store" });
      const fd = await fb.json();
      const rate = Number(fd?.promedio ?? fd?.venta);
      if (Number.isFinite(rate) && rate > 0) setBcvRate(rate);
    } catch {}
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError("");
    setAuthCode("");
    try {
      const res = await fetch("/api/portal/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "login",
          email: loginEmail,
          password: loginPassword,
        }),
      });
      const data = await res.json();
      if (data.success && data.participant) {
        setParticipant(data.participant);
        await loadPortalData();
      } else {
        setAuthError(data.error || "No se pudo iniciar sesión.");
        setAuthCode(data.code || "");
        if (data.code === "ACCOUNT_NOT_ACTIVATED") {
          setActivateEmail(loginEmail);
        }
      }
    } catch {
      setAuthError("Error de conexión al iniciar sesión.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleActivate = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthBusy(true);
    setAuthError("");
    setAuthCode("");
    try {
      const res = await fetch("/api/portal/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "activate",
          email: activateEmail,
          verificationValue,
          password: activatePassword,
        }),
      });
      const data = await res.json();
      if (data.success && data.participant) {
        setParticipant(data.participant);
        notify(data.message || "Cuenta activada exitosamente.");
        await loadPortalData();
      } else {
        setAuthError(data.error || "No se pudo activar la cuenta.");
        setAuthCode(data.code || "");
      }
    } catch {
      setAuthError("Error de conexión al activar tu cuenta.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/portal/auth", { method: "DELETE" });
    } catch {}
    setParticipant(null);
    setRegistrations([]);
    setSummary(null);
    setLoginPassword("");
    setActivatePassword("");
  };

  const openPaymentModal = (reg: any) => {
    const methods = (reg.allowedPaymentMethods || []).map(normalizeMethodLabel);
    const currentNormalized = reg.paymentMethod ? normalizeMethodLabel(reg.paymentMethod) : "";
    const defaultMethod = methods.includes(currentNormalized)
      ? currentNormalized
      : methods.find((m: string) => !/efectivo/i.test(m) || reg.cashAllowed) || "Pago Móvil";

    setPaymentModalReg(reg);
    setPayMethod(defaultMethod);
    setPayRef(reg.paymentReference && reg.paymentReference !== "Pago en tienda (48h)" ? reg.paymentReference : "");
    setPayDate(getCaracasTodayYMD());
    setPayNotes("");
    setPayFile(null);
    setPayError("");
    if (!bcvRate) fetchBcvRate();
  };

  const handleSubmitPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentModalReg) return;
    setSubmittingPay(true);
    setPayError("");

    try {
      const isBinance = /binance|pabilo/i.test(payMethod);
      const isCash = /efectivo/i.test(payMethod);

      if (!isCash && payRef.trim().length < 4) {
        setPayError("Ingresa el número de referencia u Order ID (mínimo 4 caracteres).");
        setSubmittingPay(false);
        return;
      }

      if (!isBinance && !isCash && !payFile && !paymentModalReg.paymentProofUrl) {
        setPayError("Adjunta la imagen o PDF de tu comprobante de pago.");
        setSubmittingPay(false);
        return;
      }

      let res: Response;
      if (!isBinance && !isCash && payFile) {
        const fd = new FormData();
        fd.append("registrationId", String(paymentModalReg.id));
        fd.append("paymentMethod", payMethod);
        fd.append("paymentReference", payRef.trim());
        fd.append("paymentDate", payDate);
        fd.append("paymentNotes", payNotes.trim());
        fd.append("file", payFile);
        res = await fetch("/api/portal/payments", { method: "POST", body: fd });
      } else {
        res = await fetch("/api/portal/payments", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            registrationId: paymentModalReg.id,
            paymentMethod: payMethod,
            paymentReference: payRef.trim(),
            paymentDate: payDate,
            paymentNotes: payNotes.trim(),
          }),
        });
      }

      const data = await res.json();
      if (data.success) {
        notify(data.message || "Información de pago actualizada.");
        setPaymentModalReg(null);
        await loadPortalData();
      } else {
        setPayError(data.error || "No se pudo actualizar el pago.");
      }
    } catch {
      setPayError("Error de red al enviar la información de pago.");
    } finally {
      setSubmittingPay(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await fetch("/api/portal/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(profileForm),
      });
      const data = await res.json();
      if (data.success) {
        setParticipant(data.participant);
        notify("Perfil actualizado con éxito.");
      } else {
        notify(data.error || "No se pudo actualizar el perfil.");
      }
    } catch {
      notify("Error de conexión al guardar perfil.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPassword(true);
    setPasswordMsg(null);
    try {
      const res = await fetch("/api/portal/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "change-password",
          currentPassword,
          newPassword,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setCurrentPassword("");
        setNewPassword("");
        setPasswordMsg({ type: "ok", text: data.message });
      } else {
        setPasswordMsg({ type: "err", text: data.error || "Error al cambiar contraseña." });
      }
    } catch {
      setPasswordMsg({ type: "err", text: "Error de conexión al cambiar contraseña." });
    } finally {
      setSavingPassword(false);
    }
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#f8f9fc] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 border-4 border-[#f4730a] border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
          Cargando tu Portal de Participantes OnProtec...
        </p>
      </div>
    );
  }

  // =========================================================================
  // VISTA 1: ACCESO AL PORTAL (NO AUTENTICADO)
  // =========================================================================
  if (!participant) {
    return (
      <div className="min-h-screen bg-[#f8f9fc] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-between">
        <div className="h-2 bg-gradient-to-r from-[#2a285c] via-[#f4730a] to-brand-500 w-full" />

        <header className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between gap-3">
          <OnprotecBrand
            subtitle="Portal del Participante · Mis Cursos, Pagos y Materiales"
            href="/"
            variant="auto"
          />
          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link
              href="/"
              className="text-xs font-bold bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[#2a285c] dark:text-slate-200 px-3.5 py-2 rounded-full border border-slate-300 dark:border-slate-700 flex items-center gap-1.5 shadow-sm transition"
            >
              <span>Ver Capacitaciones</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#f4730a]" />
            </Link>
          </div>
        </header>

        <main className="max-w-6xl w-full mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Panel Izquierdo: Beneficios del Portal */}
          <div className="lg:col-span-6 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#f4730a]/15 border border-[#f4730a]/40 text-[#f4730a] text-xs font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Portal Exclusivo para Participantes · OnProtec C.A.</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold text-[#2a285c] dark:text-white tracking-tight leading-tight">
              Gestiona tus <span className="text-[#f4730a]">Capacitaciones, Pagos</span> y
              Materiales Técnicos
            </h1>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Accede con el correo electrónico que usaste al inscribirte para consultar tus
              solicitudes en tiempo real, adjuntar comprobantes de pago pendientes y descargar las
              presentaciones o guías técnicas de las sesiones.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <Clock className="w-5 h-5 text-[#f4730a] mb-2" />
                <h2 className="text-xs font-extrabold text-[#2a285c] dark:text-white">
                  Estatus de Cupos Gratuitos
                </h2>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                  Verifica si tu solicitud está en preselección, lista de espera o confirmada con
                  dirección de sala.
                </p>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <CreditCard className="w-5 h-5 text-emerald-600 dark:text-emerald-400 mb-2" />
                <h2 className="text-xs font-extrabold text-[#2a285c] dark:text-white">
                  Comprobantes & Cambio de Pago
                </h2>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                  Sube comprobantes manuales o cambia de Efectivo a Pago Móvil, Zelle o Binance
                  verificado.
                </p>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <FolderDown className="w-5 h-5 text-cyan-600 dark:text-cyan-400 mb-2" />
                <h2 className="text-xs font-extrabold text-[#2a285c] dark:text-white">
                  Materiales Complementarios
                </h2>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                  Descarga manuales PDF, presentaciones, software y recursos compartidos por el
                  instructor.
                </p>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                <Award className="w-5 h-5 text-amber-500 mb-2" />
                <h2 className="text-xs font-extrabold text-[#2a285c] dark:text-white">
                  Historial de Asistencia
                </h2>
                <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1">
                  Revisa todas las capacitaciones a las que has asistido y completa tus encuestas
                  pendientes.
                </p>
              </div>
            </div>
          </div>

          {/* Panel Derecho: Login / Activación Primera Vez */}
          <div className="lg:col-span-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl relative overflow-hidden">
              <div className="h-1.5 bg-gradient-to-r from-[#2a285c] via-[#f4730a] to-brand-500 absolute top-0 left-0 right-0" />

              {/* Pestañas Login / Activar Cuenta */}
              <div
                role="tablist"
                aria-label="Modo de acceso al portal"
                className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 mb-6"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === "login"}
                  onClick={() => {
                    setAuthMode("login");
                    setAuthError("");
                    setAuthCode("");
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                    authMode === "login"
                      ? "bg-[#2a285c] text-white shadow-sm keep-white"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  Iniciar Sesión
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={authMode === "activate"}
                  onClick={() => {
                    setAuthMode("activate");
                    setAuthError("");
                    setAuthCode("");
                    if (loginEmail && !activateEmail) setActivateEmail(loginEmail);
                  }}
                  className={`py-2.5 px-3 rounded-xl text-xs font-extrabold transition cursor-pointer ${
                    authMode === "activate"
                      ? "bg-[#f4730a] text-white shadow-sm keep-white"
                      : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  }`}
                >
                  Activar Cuenta (1ra vez)
                </button>
              </div>

              {authError && (
                <div
                  role="alert"
                  aria-live="polite"
                  className="mb-4 p-3.5 rounded-xl bg-rose-50 dark:bg-red-500/10 border border-rose-300 dark:border-red-500/30 text-rose-800 dark:text-red-300 text-xs space-y-2"
                >
                  <div className="flex items-start gap-2">
                    <AlertCircle className="w-4 h-4 text-rose-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
                    <span className="font-semibold">{authError}</span>
                  </div>
                  {authCode === "ACCOUNT_NOT_ACTIVATED" && (
                    <button
                      type="button"
                      onClick={() => {
                        setActivateEmail(loginEmail);
                        setAuthMode("activate");
                        setAuthError("");
                        setAuthCode("");
                      }}
                      className="text-xs font-extrabold text-[#f4730a] hover:underline cursor-pointer"
                    >
                      → Ir a Activar mi Cuenta ahora
                    </button>
                  )}
                </div>
              )}

              {authMode === "login" ? (
                <form onSubmit={handleLogin} className="space-y-4">
                  <div>
                    <h2 className="text-lg font-extrabold text-[#2a285c] dark:text-white">
                      Ingresa a tu Cuenta de Participante
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Usa el correo electrónico con el que te inscribiste en OnProtec.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="portal-login-email"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Correo Electrónico Registrado *
                    </label>
                    <input
                      id="portal-login-email"
                      name="email"
                      type="email"
                      required
                      autoComplete="username"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      enterKeyHint="next"
                      placeholder="sucorreo@gmail.com"
                      value={loginEmail}
                      onChange={(e) => setLoginEmail(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#f4730a]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="portal-login-password"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Contraseña *
                    </label>
                    <div className="relative">
                      <input
                        id="portal-login-password"
                        name="password"
                        type={showLoginPassword ? "text" : "password"}
                        required
                        autoComplete="current-password"
                        enterKeyHint="done"
                        placeholder="Tu contraseña de acceso"
                        value={loginPassword}
                        onChange={(e) => setLoginPassword(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 pr-11 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#f4730a]"
                      />
                      <button
                        type="button"
                        aria-pressed={showLoginPassword}
                        aria-label={showLoginPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                        onClick={() => setShowLoginPassword(!showLoginPassword)}
                        className="absolute right-3 top-2.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white p-0.5 cursor-pointer"
                      >
                        {showLoginPassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={authBusy}
                    className="onprotec-btn-primary w-full bg-gradient-to-r from-[#2a285c] to-[#f4730a] hover:opacity-95 text-white font-bold py-3 px-4 rounded-xl shadow-lg transition flex items-center justify-center gap-2 text-sm disabled:opacity-50 cursor-pointer keep-white"
                  >
                    {authBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Lock className="w-4 h-4" />
                    )}
                    <span>{authBusy ? "Ingresando..." : "Iniciar Sesión"}</span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleActivate} className="space-y-4">
                  <div>
                    <h2 className="text-lg font-extrabold text-[#2a285c] dark:text-white">
                      Activa tu Acceso por Primera Vez
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      Si ya te inscribiste en alguna capacitación de OnProtec, valida tu identidad
                      para crear tu contraseña.
                    </p>
                  </div>

                  <div>
                    <label
                      htmlFor="portal-activate-email"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Correo Electrónico de tu Inscripción *
                    </label>
                    <input
                      id="portal-activate-email"
                      name="email"
                      type="email"
                      required
                      autoComplete="username"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="sucorreo@gmail.com"
                      value={activateEmail}
                      onChange={(e) => setActivateEmail(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#f4730a]"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="portal-activate-verify"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Cédula / RIF o WhatsApp Registrado *
                    </label>
                    <input
                      id="portal-activate-verify"
                      name="verificationValue"
                      type="text"
                      required
                      inputMode="tel"
                      aria-describedby="activate-verify-help"
                      placeholder="Ej. 18450221 o 04121234567"
                      value={verificationValue}
                      onChange={(e) => setVerificationValue(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#f4730a]"
                    />
                    <span
                      id="activate-verify-help"
                      className="block text-[11px] text-slate-500 dark:text-slate-400 mt-1"
                    >
                      Ingresa solo los dígitos de tu cédula/RIF o tu número de WhatsApp registrado.
                    </span>
                  </div>

                  <div>
                    <label
                      htmlFor="portal-activate-password"
                      className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                    >
                      Crea tu Contraseña *
                    </label>
                    <div className="relative">
                      <input
                        id="portal-activate-password"
                        name="new-password"
                        type={showActivatePassword ? "text" : "password"}
                        required
                        minLength={6}
                        autoComplete="new-password"
                        aria-describedby="activate-pass-help"
                        placeholder="Mínimo 6 caracteres"
                        value={activatePassword}
                        onChange={(e) => setActivatePassword(e.target.value)}
                        className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 pr-11 text-sm text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:border-[#f4730a]"
                      />
                      <button
                        type="button"
                        aria-pressed={showActivatePassword}
                        aria-label={
                          showActivatePassword ? "Ocultar contraseña" : "Mostrar contraseña"
                        }
                        onClick={() => setShowActivatePassword(!showActivatePassword)}
                        className="absolute right-3 top-2.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white p-0.5 cursor-pointer"
                      >
                        {showActivatePassword ? (
                          <EyeOff className="w-4 h-4" />
                        ) : (
                          <Eye className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                    <span
                      id="activate-pass-help"
                      className="block text-[11px] text-slate-500 dark:text-slate-400 mt-1"
                    >
                      Usa al menos 6 caracteres para proteger tu acceso.
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={authBusy}
                    className="onprotec-btn-primary w-full bg-[#f4730a] hover:bg-[#ef7922] text-white font-bold py-3 px-4 rounded-xl shadow-lg transition flex items-center justify-center gap-2 text-sm disabled:opacity-50 cursor-pointer keep-white"
                  >
                    {authBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <KeyRound className="w-4 h-4" />
                    )}
                    <span>{authBusy ? "Activando..." : "Activar Cuenta e Ingresar"}</span>
                  </button>
                </form>
              )}

              <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <a
                  href={buildOnprotecWhatsAppUrl(
                    `Hola equipo de OnProtec, necesito ayuda para restablecer mi contraseña en el Portal de Participantes. Mi correo es: ${
                      loginEmail || activateEmail || "sucorreo@gmail.com"
                    }`
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-bold text-[#f4730a] hover:underline flex items-center gap-1"
                >
                  <Phone className="w-3.5 h-3.5" />
                  <span>¿Olvidaste tu contraseña? Solicitar apoyo ({ONPROTEC_WHATSAPP_DISPLAY})</span>
                </a>
                <Link href="/#registro-express" className="font-bold hover:underline">
                  ¿Aún no estás inscrito? Regístrate aquí →
                </Link>
              </div>
            </div>
          </div>
        </main>

        <footer className="py-4 text-center text-xs text-slate-500 border-t border-slate-200 dark:border-slate-900">
          © 2026 OnProtec C.A. («La Tienda del Instalador») · Caracas, Venezuela (UTC-4)
        </footer>
      </div>
    );
  }

  // =========================================================================
  // VISTA 2: PORTAL AUTENTICADO (WIDESCREEN HORIZONTAL LAYOUT)
  // =========================================================================
  const paidRegistrations = registrations.filter((r) => r.isPaidEvent);
  const pendingPaidRegistrations = paidRegistrations.filter((r) => r.canModifyPayment);
  const completedPaidRegistrations = paidRegistrations.filter((r) => !r.canModifyPayment);
  const trainingsWithMaterials = registrations.filter(
    (r) => Array.isArray(r.materials) && r.materials.length > 0
  );

  const filteredHistory = registrations.filter((r) => {
    if (historyFilter === "attended") return r.status === "Asistió";
    if (historyFilter === "active")
      return ["Inscrito", "Confirmado", "Lista de Espera"].includes(r.status);
    return true;
  });

  const navTabs: { id: PortalTab; label: string; icon: any; badge?: number }[] = [
    { id: "cursos", label: "Mis Cursos y Cupos", icon: BookOpen, badge: registrations.length },
    {
      id: "pagos",
      label: "Pagos y Comprobantes",
      icon: CreditCard,
      badge: pendingPaidRegistrations.length || undefined,
    },
    {
      id: "materiales",
      label: "Materiales",
      icon: FolderDown,
      badge: summary?.unlockedMaterialsCount || undefined,
    },
    { id: "historial", label: "Historial de Asistencia", icon: Award },
    { id: "perfil", label: "Mi Perfil", icon: User },
  ];

  return (
    <div className="min-h-screen bg-[#f8f9fc] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      <div className="h-1 bg-gradient-to-r from-[#2a285c] via-[#f4730a] to-brand-500 w-full" />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed top-5 right-5 z-50 bg-emerald-950 border border-emerald-500 text-emerald-100 text-xs px-4 py-3 rounded-xl shadow-2xl flex items-center gap-2 keep-white"
        >
          <CheckCircle2 className="w-4 h-4 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}

      {/* Cintillo de Navegación Fijo Superior Widescreen */}
      <nav
        aria-label="Navegación del portal de participantes"
        className="sticky top-0 z-40 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 px-4 sm:px-6 lg:px-8 shadow-sm"
      >
        <div className="max-w-[1600px] mx-auto h-16 flex items-center justify-between gap-3">
          <OnprotecBrand subtitle="Portal del Participante" href="/portal" compact variant="auto" />

          <div className="hidden lg:flex items-center gap-1 overflow-x-auto">
            {navTabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                    isActive
                      ? "bg-[#2a285c] text-white shadow-sm keep-white"
                      : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                  {tab.badge !== undefined && tab.badge > 0 && (
                    <span
                      className={`ml-0.5 px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                        isActive
                          ? "bg-[#f4730a] text-white"
                          : "bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                      }`}
                    >
                      {tab.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <ThemeToggle />
            <div className="hidden md:flex items-center gap-2 bg-slate-100 dark:bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <div className="leading-tight">
                <span className="font-extrabold text-slate-900 dark:text-white block text-[11px] max-w-[160px] truncate">
                  {participant.name}
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block max-w-[160px] truncate">
                  {participant.email}
                </span>
              </div>
            </div>

            <Link
              href="/"
              className="text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 flex items-center gap-1 transition font-bold"
            >
              <span>Ver Cursos</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#f4730a]" />
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              className="p-2 bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 rounded-xl border border-red-300 dark:border-red-500/30 transition cursor-pointer"
              title="Cerrar Sesión"
              aria-label="Cerrar Sesión"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Barra móvil/tablet */}
        <div className="lg:hidden flex items-center gap-1 overflow-x-auto py-2 border-t border-slate-200 dark:border-slate-800">
          {navTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                  isActive
                    ? "bg-[#2a285c] text-white keep-white"
                    : "text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <main className="flex-1 w-full max-w-[1600px] mx-auto p-4 sm:p-6 lg:p-8 space-y-6">
        {/* Cabecera + 4 KPIs en Fila Horizontal */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-black text-[#2a285c] dark:text-white tracking-tight">
              ¡Hola, {participant.name}!
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Consulta el estatus de tus cupos, gestiona comprobantes pendientes y descarga
              materiales complementarios (Horario local Caracas UTC-4).
            </p>
          </div>

          <button
            type="button"
            onClick={loadPortalData}
            disabled={loadingPortal}
            className="self-start lg:self-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-[#f4730a] transition cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#f4730a] ${loadingPortal ? "animate-spin" : ""}`} />
            <span>Actualizar Estado</span>
          </button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
            <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
              Cursos Asistidos
            </span>
            <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
              {summary?.attendedCount ?? 0}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              De {summary?.totalRegistrations ?? 0} inscripciones totales
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#f4730a]">
              Solicitudes & Cupos Activos
            </span>
            <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
              {summary?.activeRequestsCount ?? 0}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Preselección, confirmados o lista de espera
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
              Pagos Pendientes
            </span>
            <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
              {summary?.pendingPaymentsCount ?? 0}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Disponibles para comprobante o verificación
            </p>
          </div>

          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
            <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">
              Materiales Disponibles
            </span>
            <p className="text-2xl font-black text-slate-900 dark:text-white mt-1">
              {summary?.unlockedMaterialsCount ?? 0}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Listos para descargar o consultar
            </p>
          </div>
        </div>

        {/* =================================================================
            TAB 1: MIS CURSOS Y CUPOS
        ================================================================= */}
        {activeTab === "cursos" && (
          <section className="space-y-4">
            {registrations.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-10 text-center space-y-3">
                <BookOpen className="w-10 h-10 text-[#f4730a] mx-auto" />
                <h2 className="text-lg font-bold text-[#2a285c] dark:text-white">
                  Aún no tienes inscripciones registradas
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-400 max-w-md mx-auto">
                  Explora nuestras próximas capacitaciones técnicas presenciales y reserva tu cupo.
                </p>
                <Link
                  href="/#registro-express"
                  className="onprotec-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#f4730a] text-white text-xs font-bold"
                >
                  <span>Explorar Capacitaciones</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
                {registrations.map((reg) => {
                  const unlockedMats = (reg.materials || []).filter((m: any) => m.unlocked);
                  const statusColor =
                    reg.status === "Asistió"
                      ? "bg-emerald-100 text-emerald-900 border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40"
                      : reg.status === "Confirmado"
                      ? "bg-cyan-100 text-cyan-900 border-cyan-300 dark:bg-cyan-500/20 dark:text-cyan-300 dark:border-cyan-500/40"
                      : reg.status === "Lista de Espera"
                      ? "bg-amber-100 text-amber-900 border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/40"
                      : reg.status === "Cancelado" || reg.status === "No Asistió"
                      ? "bg-rose-100 text-rose-900 border-rose-300 dark:bg-red-500/20 dark:text-red-300 dark:border-red-500/40"
                      : "bg-orange-100 text-orange-900 border-orange-300 dark:bg-orange-500/20 dark:text-orange-300 dark:border-orange-500/40";

                  const freeStatusExplain = !reg.isPaidEvent
                    ? reg.status === "Confirmado"
                      ? "Tu cupo presencial está confirmado dentro de los 18 puestos en sala."
                      : reg.status === "Asistió"
                      ? "Asistencia verificada en Sala OnProtec."
                      : reg.status === "Lista de Espera"
                      ? "Convocatoria llena. Estás en lista de espera prioritaria si se libera un cupo."
                      : reg.status === "Inscrito"
                      ? "Solicitud recibida (en preselección). El equipo de OnProtec te confirmará por WhatsApp 24h antes."
                      : reg.status === "No Asistió"
                      ? "No se registró tu check-in el día del evento."
                      : "Solicitud cancelada."
                    : null;

                  return (
                    <article
                      key={reg.id}
                      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-sm flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-[#2a285c] dark:text-cyan-300 border border-slate-200 dark:border-slate-700">
                              {reg.training.code}
                            </span>
                            <span className="text-[11px] font-bold text-[#f4730a]">
                              {reg.training.brand}
                            </span>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${statusColor}`}
                          >
                            {reg.status === "Inscrito" && !reg.isPaidEvent
                              ? "En Preselección (Inscrito)"
                              : reg.status}
                          </span>
                        </div>

                        <h2 className="text-base font-extrabold text-[#2a285c] dark:text-white leading-snug">
                          {reg.training.name}
                        </h2>

                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs text-slate-600 dark:text-slate-300">
                          <div className="flex items-center gap-1.5">
                            <Calendar className="w-3.5 h-3.5 text-[#f4730a] flex-shrink-0" />
                            <span>{fmtLocalDate(reg.training.eventDate)}</span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400 flex-shrink-0" />
                            <span>{fmtLocalHour(reg.training.eventDate)}</span>
                          </div>
                          <div className="flex items-center gap-1.5 col-span-2 sm:col-span-1">
                            <User className="w-3.5 h-3.5 text-slate-400 flex-shrink-0" />
                            <span className="truncate">{reg.training.instructor}</span>
                          </div>
                        </div>

                        {/* Sede / Privacidad */}
                        <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
                          {reg.training.location ? (
                            <p className="flex items-start gap-2 text-slate-700 dark:text-slate-200 font-semibold">
                              <MapPin className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                              <span>Sede confirmada: {reg.training.location}</span>
                            </p>
                          ) : (
                            <p className="flex items-start gap-2 text-slate-600 dark:text-slate-400">
                              <LockKeyhole className="w-4 h-4 text-[#f4730a] flex-shrink-0 mt-0.5" />
                              <span>{reg.training.locationHiddenReason}</span>
                            </p>
                          )}
                          {freeStatusExplain && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-400 mt-1.5 pl-6">
                              {freeStatusExplain}
                            </p>
                          )}
                        </div>

                        {/* Bloque de Pago si es capacitación paga */}
                        {reg.isPaidEvent && (
                          <div className="p-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                            <div>
                              <span className="font-bold text-slate-700 dark:text-slate-200">
                                Inversión: {formatCurrency(reg.amount, reg.currency)}
                              </span>
                              <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                                {reg.isAutoValidated
                                  ? `Pago confirmado (${reg.paymentMethod || "Verificado"})`
                                  : `Método actual: ${reg.paymentMethod || "Pendiente"} ${
                                      reg.paymentReference ? `· Ref: ${reg.paymentReference}` : ""
                                    }`}
                              </span>
                            </div>

                            {reg.isAutoValidated ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-900 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300">
                                <ShieldCheck className="w-3.5 h-3.5" />
                                <span>Pago Confirmado</span>
                              </span>
                            ) : reg.canModifyPayment ? (
                              <button
                                type="button"
                                onClick={() => openPaymentModal(reg)}
                                className="onprotec-btn-primary px-3.5 py-2 rounded-xl bg-[#f4730a] hover:bg-[#ef7922] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer keep-white"
                              >
                                <UploadCloud className="w-3.5 h-3.5" />
                                <span>
                                  {reg.paymentProofUrl
                                    ? "Actualizar Comprobante / Método"
                                    : "Subir Comprobante / Cambiar Pago"}
                                </span>
                              </button>
                            ) : null}
                          </div>
                        )}
                      </div>

                      {/* Pie de Acciones */}
                      <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          {(reg.materials || []).length > 0 && (
                            <button
                              type="button"
                              onClick={() => setActiveTab("materiales")}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-cyan-50 dark:bg-cyan-500/10 text-cyan-800 dark:text-cyan-300 border border-cyan-200 dark:border-cyan-500/30 text-[11px] font-bold hover:opacity-90 cursor-pointer"
                            >
                              <FolderDown className="w-3.5 h-3.5" />
                              <span>
                                {unlockedMats.length > 0
                                  ? `${unlockedMats.length} Material(es) listos`
                                  : `${reg.materials.length} Material(es) del curso`}
                              </span>
                            </button>
                          )}

                          {reg.surveyUrl && !reg.hasCompletedSurvey && (
                            <Link
                              href={reg.surveyUrl}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-500/30 text-[11px] font-bold hover:opacity-90"
                            >
                              <Sparkles className="w-3.5 h-3.5" />
                              <span>Completar Encuesta</span>
                            </Link>
                          )}
                        </div>

                        <span className="text-[11px] text-slate-400 font-mono">
                          Registro #{reg.id}
                        </span>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* =================================================================
            TAB 2: PAGOS Y COMPROBANTES
        ================================================================= */}
        {activeTab === "pagos" && (
          <section className="space-y-6">
            {paidRegistrations.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-10 text-center space-y-2">
                <CreditCard className="w-10 h-10 text-slate-400 mx-auto" />
                <h2 className="text-base font-bold text-[#2a285c] dark:text-white">
                  No tienes capacitaciones pagas registradas
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tus inscripciones actuales corresponden a sesiones técnicas gratuitas.
                </p>
              </div>
            ) : (
              <>
                {pendingPaidRegistrations.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="text-sm font-extrabold uppercase tracking-wider text-[#f4730a]">
                      Pendientes de Pago o Validación ({pendingPaidRegistrations.length})
                    </h2>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {pendingPaidRegistrations.map((reg) => (
                        <div
                          key={reg.id}
                          className="bg-white dark:bg-slate-900 border border-amber-300 dark:border-amber-500/40 rounded-2xl p-5 shadow-sm space-y-4"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <span className="text-[11px] font-mono font-bold text-[#f4730a]">
                                {reg.training.code}
                              </span>
                              <h3 className="text-sm font-extrabold text-[#2a285c] dark:text-white">
                                {reg.training.name}
                              </h3>
                              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                                {fmtLocalDate(reg.training.eventDate)} ·{" "}
                                {formatCurrency(reg.amount, reg.currency)}
                              </p>
                            </div>
                            <span className="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300">
                              Por Validar
                            </span>
                          </div>

                          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs space-y-1">
                            <p>
                              <strong>Método seleccionado:</strong>{" "}
                              {reg.paymentMethod || "Sin definir"}
                            </p>
                            <p>
                              <strong>Referencia:</strong>{" "}
                              {reg.paymentReference || "Pendiente por reportar"}
                            </p>
                            {reg.paymentProofUpdatedAt && (
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                Última actualización:{" "}
                                {fmtLocalTime(reg.paymentProofUpdatedAt)}
                              </p>
                            )}
                          </div>

                          {reg.paymentProofUrl && (
                            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
                              <div className="flex items-center justify-between text-xs">
                                <span className="font-bold text-slate-700 dark:text-slate-200">
                                  Comprobante Actual Adjunto
                                </span>
                                <a
                                  href={reg.paymentProofUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-cyan-600 dark:text-cyan-400 font-bold hover:underline flex items-center gap-1"
                                >
                                  <span>Ver completo</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                              {isImageProofUrl(reg.paymentProofUrl) ? (
                                <img
                                  src={reg.paymentProofUrl}
                                  alt="Comprobante de pago"
                                  className="max-h-40 rounded-lg border border-slate-200 dark:border-slate-800 object-contain"
                                />
                              ) : (
                                <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                                  <FileText className="w-4 h-4 text-[#f4730a]" />
                                  <span>Documento PDF / archivo adjunto</span>
                                </p>
                              )}
                            </div>
                          )}

                          <button
                            type="button"
                            onClick={() => openPaymentModal(reg)}
                            className="onprotec-btn-primary w-full py-2.5 px-4 rounded-xl bg-[#f4730a] hover:bg-[#ef7922] text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer keep-white"
                          >
                            <UploadCloud className="w-4 h-4" />
                            <span>
                              {reg.paymentProofUrl
                                ? "Subir Nuevo Comprobante o Cambiar Método"
                                : "Subir Comprobante o Cambiar Método de Pago"}
                            </span>
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {completedPaidRegistrations.length > 0 && (
                  <div className="space-y-3">
                    <h2 className="text-sm font-extrabold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
                      Pagos Confirmados y Conciliados ({completedPaidRegistrations.length})
                    </h2>
                    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                      {completedPaidRegistrations.map((reg) => (
                        <div
                          key={reg.id}
                          className="bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/30 rounded-2xl p-5 shadow-sm space-y-3"
                        >
                          <div className="flex items-start justify-between gap-3">
                            <div>
                              <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400">
                                {reg.training.code}
                              </span>
                              <h3 className="text-sm font-extrabold text-[#2a285c] dark:text-white">
                                {reg.training.name}
                              </h3>
                            </div>
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-300">
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>Confirmado</span>
                            </span>
                          </div>
                          <div className="grid grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                            <div>
                              <span className="text-[10px] uppercase text-slate-400 block">
                                Monto
                              </span>
                              <strong>{formatCurrency(reg.amount, reg.currency)}</strong>
                            </div>
                            <div>
                              <span className="text-[10px] uppercase text-slate-400 block">
                                Método
                              </span>
                              <strong>{reg.paymentMethod || "Validado"}</strong>
                            </div>
                            {reg.paymentReference && (
                              <div>
                                <span className="text-[10px] uppercase text-slate-400 block">
                                  Referencia
                                </span>
                                <strong className="font-mono">{reg.paymentReference}</strong>
                              </div>
                            )}
                            {reg.paymentDate && (
                              <div>
                                <span className="text-[10px] uppercase text-slate-400 block">
                                  Fecha Pago (Caracas)
                                </span>
                                <strong>{fmtLocalDate(reg.paymentDate)}</strong>
                              </div>
                            )}
                          </div>
                          <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                            ✓ Pago validado y aprobado. No se requiere carga adicional de
                            comprobantes.
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* =================================================================
            TAB 3: MATERIALES COMPLEMENTARIOS
        ================================================================= */}
        {activeTab === "materiales" && (
          <section className="space-y-5">
            {trainingsWithMaterials.length === 0 ? (
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-10 text-center space-y-2">
                <FolderDown className="w-10 h-10 text-slate-400 mx-auto" />
                <h2 className="text-base font-bold text-[#2a285c] dark:text-white">
                  Aún no hay materiales publicados en tus capacitaciones
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  Cuando los instructores o el equipo de OnProtec publiquen guías, PDFs o enlaces
                  complementarios para tus cursos, aparecerán aquí.
                </p>
              </div>
            ) : (
              trainingsWithMaterials.map((reg) => (
                <div
                  key={reg.id}
                  className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 shadow-sm space-y-4"
                >
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-slate-200 dark:border-slate-800">
                    <div>
                      <span className="text-[11px] font-mono font-bold text-[#f4730a]">
                        {reg.training.code} · {fmtLocalDate(reg.training.eventDate)}
                      </span>
                      <h2 className="text-base font-extrabold text-[#2a285c] dark:text-white">
                        {reg.training.name}
                      </h2>
                    </div>
                    <span className="text-xs font-bold px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 self-start">
                      Tu estatus: {reg.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                    {reg.materials.map((mat: any) => (
                      <div
                        key={mat.id}
                        className={`rounded-2xl p-4 border flex flex-col justify-between gap-3 ${
                          mat.unlocked
                            ? "bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800"
                            : "bg-slate-100/70 dark:bg-slate-950/40 border-slate-200 dark:border-slate-800/70 opacity-85"
                        }`}
                      >
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase bg-[#2a285c]/10 dark:bg-cyan-500/15 text-[#2a285c] dark:text-cyan-300">
                              {mat.sourceType === "link" ? "Enlace Externo" : "Archivo"}
                            </span>
                            {mat.fileSize ? (
                              <span className="text-[10px] text-slate-500 font-mono">
                                {formatFileSize(mat.fileSize)}
                              </span>
                            ) : null}
                          </div>
                          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                            {mat.title}
                          </h3>
                          {mat.description && (
                            <p className="text-xs text-slate-600 dark:text-slate-400">
                              {mat.description}
                            </p>
                          )}
                          {mat.fileName && (
                            <p className="text-[11px] font-mono text-slate-500 truncate">
                              {mat.fileName}
                            </p>
                          )}
                        </div>

                        {mat.unlocked && mat.downloadUrl ? (
                          mat.sourceType === "link" ? (
                            <a
                              href={mat.downloadUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="onprotec-btn-primary w-full py-2 px-3 rounded-xl bg-[#2a285c] hover:bg-[#1f1d47] text-white text-xs font-bold flex items-center justify-center gap-1.5 keep-white"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              <span>Abrir Recurso</span>
                            </a>
                          ) : (
                            <a
                              href={mat.downloadUrl}
                              download={mat.fileName || undefined}
                              className="onprotec-btn-primary w-full py-2 px-3 rounded-xl bg-[#f4730a] hover:bg-[#ef7922] text-white text-xs font-bold flex items-center justify-center gap-1.5 keep-white"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Descargar Material</span>
                            </a>
                          )
                        ) : (
                          <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 text-[11px] text-amber-900 dark:text-amber-300 flex items-start gap-2">
                            <Lock className="w-3.5 h-3.5 flex-shrink-0 mt-0.5" />
                            <span>{mat.lockReason}</span>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))
            )}
          </section>
        )}

        {/* =================================================================
            TAB 4: HISTORIAL DE ASISTENCIA
        ================================================================= */}
        {activeTab === "historial" && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-base font-extrabold text-[#2a285c] dark:text-white">
                Historial Completo de Capacitaciones ({filteredHistory.length})
              </h2>
              <div className="flex items-center gap-1.5">
                {[
                  { id: "all", label: "Todas" },
                  { id: "attended", label: "Solo Asistidas" },
                  { id: "active", label: "Activas / Confirmadas" },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setHistoryFilter(f.id as any)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      historyFilter === f.id
                        ? "bg-[#2a285c] text-white border-[#2a285c] keep-white"
                        : "bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-200 dark:border-slate-800">
                    <tr>
                      <th className="py-3.5 px-4">Capacitación</th>
                      <th className="py-3.5 px-4">Marca / Instructor</th>
                      <th className="py-3.5 px-4">Fecha Evento (Caracas)</th>
                      <th className="py-3.5 px-4">Estatus</th>
                      <th className="py-3.5 px-4">Check-in en Sala</th>
                      <th className="py-3.5 px-4 text-right">Encuesta / Materiales</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    {filteredHistory.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-slate-500">
                          No hay registros para el filtro seleccionado.
                        </td>
                      </tr>
                    ) : (
                      filteredHistory.map((reg) => (
                        <tr
                          key={reg.id}
                          className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition"
                        >
                          <td className="py-3.5 px-4">
                            <span className="font-mono text-[10px] text-[#f4730a] font-bold block">
                              {reg.training.code}
                            </span>
                            <span className="font-bold text-slate-900 dark:text-white">
                              {reg.training.name}
                            </span>
                          </td>
                          <td className="py-3.5 px-4">
                            <span className="font-semibold block">{reg.training.brand}</span>
                            <span className="text-[11px] text-slate-500">
                              {reg.training.instructor}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 whitespace-nowrap font-mono text-[11px]">
                            {fmtLocalDate(reg.training.eventDate)} ·{" "}
                            {fmtLocalHour(reg.training.eventDate)}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                                reg.status === "Asistió"
                                  ? "bg-emerald-100 text-emerald-900 dark:bg-emerald-500/20 dark:text-emerald-300"
                                  : reg.status === "Confirmado"
                                  ? "bg-cyan-100 text-cyan-900 dark:bg-cyan-500/20 dark:text-cyan-300"
                                  : "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                              }`}
                            >
                              {reg.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-4 font-mono text-[11px]">
                            {reg.checkInAt ? fmtLocalTime(reg.checkInAt) : "—"}
                          </td>
                          <td className="py-3.5 px-4 text-right">
                            <div className="flex items-center justify-end gap-2">
                              {reg.surveyUrl && !reg.hasCompletedSurvey && (
                                <Link
                                  href={reg.surveyUrl}
                                  className="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-300 text-[11px] font-bold hover:opacity-90"
                                >
                                  Encuesta
                                </Link>
                              )}
                              {reg.materials.some((m: any) => m.unlocked) && (
                                <button
                                  type="button"
                                  onClick={() => setActiveTab("materiales")}
                                  className="px-2.5 py-1 rounded-lg bg-cyan-100 text-cyan-900 dark:bg-cyan-500/20 dark:text-cyan-300 text-[11px] font-bold cursor-pointer"
                                >
                                  Materiales
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {/* =================================================================
            TAB 5: MI PERFIL Y CONTRASEÑA
        ================================================================= */}
        {activeTab === "perfil" && (
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
              <h2 className="text-base font-extrabold text-[#2a285c] dark:text-white flex items-center gap-2 mb-4 pb-3 border-b border-slate-200 dark:border-slate-800">
                <User className="w-4 h-4 text-[#f4730a]" />
                <span>Mis Datos de Participante</span>
              </h2>

              <form onSubmit={handleSaveProfile} className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
                  <div>
                    <span className="text-[10px] uppercase text-slate-400 block">
                      Correo Registrado (Solo lectura)
                    </span>
                    <strong className="text-slate-900 dark:text-white">{participant.email}</strong>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase text-slate-400 block">
                      Documento de Identidad
                    </span>
                    <strong className="text-slate-900 dark:text-white">
                      {participant.docNumber
                        ? `${participant.docType}-${participant.docNumber}`
                        : "Sin documento registrado"}
                    </strong>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label
                      htmlFor="profile-name"
                      className="block font-bold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Nombre y Apellido *
                    </label>
                    <input
                      id="profile-name"
                      name="name"
                      type="text"
                      required
                      autoComplete="name"
                      value={profileForm.name}
                      onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-phone"
                      className="block font-bold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Teléfono WhatsApp *
                    </label>
                    <input
                      id="profile-phone"
                      name="phone"
                      type="tel"
                      required
                      autoComplete="tel"
                      value={profileForm.phone}
                      onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor="profile-company"
                      className="block font-bold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Empresa / Negocio
                    </label>
                    <input
                      id="profile-company"
                      name="company"
                      type="text"
                      autoComplete="organization"
                      value={profileForm.company}
                      onChange={(e) => setProfileForm({ ...profileForm, company: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-cargo"
                      className="block font-bold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Cargo Técnico
                    </label>
                    <input
                      id="profile-cargo"
                      name="cargo"
                      type="text"
                      autoComplete="organization-title"
                      value={profileForm.cargo}
                      onChange={(e) => setProfileForm({ ...profileForm, cargo: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="profile-city"
                      className="block font-bold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Ciudad / Estado
                    </label>
                    <input
                      id="profile-city"
                      name="city"
                      type="text"
                      autoComplete="address-level2"
                      value={profileForm.city}
                      onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="submit"
                    disabled={savingProfile}
                    className="onprotec-btn-primary px-5 py-2.5 rounded-xl bg-[#2a285c] hover:bg-[#1f1d47] text-white font-bold flex items-center gap-1.5 cursor-pointer keep-white"
                  >
                    <Check className="w-4 h-4" />
                    <span>{savingProfile ? "Guardando..." : "Guardar Perfil"}</span>
                  </button>
                </div>
              </form>
            </div>

            <div className="lg:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 shadow-sm">
              <h2 className="text-base font-extrabold text-[#2a285c] dark:text-white flex items-center gap-2 mb-4 pb-3 border-b border-slate-200 dark:border-slate-800">
                <KeyRound className="w-4 h-4 text-[#f4730a]" />
                <span>Cambiar Contraseña</span>
              </h2>

              {passwordMsg && (
                <div
                  role="status"
                  className={`mb-4 p-3 rounded-xl text-xs font-semibold border ${
                    passwordMsg.type === "ok"
                      ? "bg-emerald-50 dark:bg-emerald-500/10 border-emerald-300 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300"
                      : "bg-rose-50 dark:bg-red-500/10 border-rose-300 dark:border-red-500/30 text-rose-800 dark:text-red-300"
                  }`}
                >
                  {passwordMsg.text}
                </div>
              )}

              <form onSubmit={handleChangePassword} className="space-y-4 text-xs">
                <div>
                  <label
                    htmlFor="profile-current-pass"
                    className="block font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Contraseña Actual *
                  </label>
                  <input
                    id="profile-current-pass"
                    name="current-password"
                    type="password"
                    required
                    autoComplete="current-password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5"
                  />
                </div>

                <div>
                  <label
                    htmlFor="profile-new-pass"
                    className="block font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Nueva Contraseña *
                  </label>
                  <div className="relative">
                    <input
                      id="profile-new-pass"
                      name="new-password"
                      type={showNewPassword ? "text" : "password"}
                      required
                      minLength={6}
                      autoComplete="new-password"
                      placeholder="Mínimo 6 caracteres"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5 pr-10"
                    />
                    <button
                      type="button"
                      aria-pressed={showNewPassword}
                      aria-label={showNewPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                      onClick={() => setShowNewPassword(!showNewPassword)}
                      className="absolute right-3 top-2.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 cursor-pointer"
                    >
                      {showNewPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingPassword}
                  className="onprotec-btn-primary w-full py-2.5 px-4 rounded-xl bg-[#f4730a] hover:bg-[#ef7922] text-white font-bold flex items-center justify-center gap-1.5 cursor-pointer keep-white"
                >
                  <Lock className="w-4 h-4" />
                  <span>{savingPassword ? "Actualizando..." : "Actualizar Contraseña"}</span>
                </button>
              </form>
            </div>
          </section>
        )}
      </main>

      {/* =====================================================================
          MODAL: SUBIR / ACTUALIZAR COMPROBANTE O CAMBIAR MÉTODO DE PAGO
      ===================================================================== */}
      {paymentModalReg && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="portal-payment-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submittingPay) setPaymentModalReg(null);
          }}
          className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-3xl p-6 max-w-xl w-full shadow-2xl relative max-h-[92vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => !submittingPay && setPaymentModalReg(null)}
              aria-label="Cerrar ventana de pago"
              className="absolute top-4 right-4 p-1.5 rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div className="mb-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <span className="text-[11px] font-mono font-bold text-[#f4730a]">
                {paymentModalReg.training.code} ·{" "}
                {formatCurrency(paymentModalReg.amount, paymentModalReg.currency)}
              </span>
              <h3
                id="portal-payment-modal-title"
                className="text-lg font-extrabold text-[#2a285c] dark:text-white"
              >
                Gestionar Pago y Comprobante
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {paymentModalReg.training.name}
              </p>
            </div>

            {payError && (
              <div
                role="alert"
                className="mb-4 p-3 rounded-xl bg-rose-50 dark:bg-red-500/10 border border-rose-300 dark:border-red-500/30 text-rose-800 dark:text-red-300 text-xs font-semibold flex items-start gap-2"
              >
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
                <span>{payError}</span>
              </div>
            )}

            <form onSubmit={handleSubmitPayment} className="space-y-4 text-xs">
              {/* Selector horizontal de método */}
              <div>
                <span className="block font-bold text-slate-700 dark:text-slate-300 mb-2">
                  Selecciona el Método de Pago:
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {Array.from(
                    new Set(
                      (paymentModalReg.allowedPaymentMethods || []).map(normalizeMethodLabel)
                    )
                  ).map((methodName: any) => {
                    const isCashOpt = /efectivo/i.test(methodName);
                    const disabled = isCashOpt && !paymentModalReg.cashAllowed;
                    const active = payMethod === methodName;
                    return (
                      <button
                        key={methodName}
                        type="button"
                        disabled={disabled}
                        onClick={() => {
                          setPayMethod(methodName);
                          setPayError("");
                        }}
                        className={`px-3 py-2.5 rounded-xl font-bold border text-left transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          active
                            ? "bg-[#2a285c] text-white border-[#2a285c] keep-white"
                            : "bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700"
                        }`}
                      >
                        {methodName}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Instrucciones según método */}
              {/binance|pabilo/i.test(payMethod) ? (
                <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 space-y-2">
                  <p className="font-extrabold text-amber-950 dark:text-amber-200">
                    Validación Automática Binance Pay (Pabilo)
                  </p>
                  <p className="text-[11px] text-amber-900 dark:text-amber-300">
                    Envía exactamente{" "}
                    <strong>{formatCurrency(paymentModalReg.amount, "USD")} USDT</strong> al
                    Binance ID de OnProtec. No necesitas subir imagen: al validar tu Order ID tu
                    cupo queda confirmado al instante.
                  </p>
                  <div className="flex items-center justify-between bg-white dark:bg-slate-950 p-2.5 rounded-xl border border-amber-200 dark:border-slate-800">
                    <span>
                      Binance ID: <strong className="font-mono">1076181690</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard("1076181690", "binance")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer"
                    >
                      {copiedText === "binance" ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedText === "binance" ? "Copiado" : "Copiar ID"}</span>
                    </button>
                  </div>
                </div>
              ) : /efectivo/i.test(payMethod) ? (
                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-1.5">
                  <p className="font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Building2 className="w-4 h-4 text-[#f4730a]" />
                    <span>Pago en Efectivo en Tienda OnProtec</span>
                  </p>
                  <p className="text-[11px] text-slate-600 dark:text-slate-400">
                    Dispones de 48 horas continuas para formalizar el pago en caja. Puedes cambiar
                    luego a Pago Móvil, Zelle o Binance desde este mismo portal.
                  </p>
                </div>
              ) : /zelle/i.test(payMethod) ? (
                <div className="p-4 rounded-2xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200 dark:border-indigo-500/30 space-y-2">
                  <p className="font-extrabold text-indigo-950 dark:text-indigo-200">
                    Datos para Zelle USD ({formatCurrency(paymentModalReg.amount, "USD")})
                  </p>
                  <div className="flex items-center justify-between bg-white dark:bg-slate-950 p-2.5 rounded-xl border border-indigo-200 dark:border-slate-800">
                    <span className="font-mono font-bold">zelle@onprotec.com</span>
                    <button
                      type="button"
                      onClick={() => copyToClipboard("zelle@onprotec.com", "zelle")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer"
                    >
                      {copiedText === "zelle" ? (
                        <Check className="w-3 h-3 text-emerald-500" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      <span>{copiedText === "zelle" ? "Copiado" : "Copiar"}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-cyan-50 dark:bg-cyan-500/10 border border-cyan-200 dark:border-cyan-500/30 space-y-2">
                  <p className="font-extrabold text-cyan-950 dark:text-cyan-200">
                    Datos Banesco (Pago Móvil / Transferencia Bs)
                  </p>
                  <div className="grid grid-cols-3 gap-2 text-[11px]">
                    <div className="bg-white dark:bg-slate-950 p-2 rounded-xl border border-cyan-200 dark:border-slate-800">
                      <span className="text-slate-400 block">Banco</span>
                      <strong>Banesco (0134)</strong>
                    </div>
                    <div className="bg-white dark:bg-slate-950 p-2 rounded-xl border border-cyan-200 dark:border-slate-800">
                      <span className="text-slate-400 block">Cédula</span>
                      <strong className="font-mono">V15871667</strong>
                    </div>
                    <div className="bg-white dark:bg-slate-950 p-2 rounded-xl border border-cyan-200 dark:border-slate-800">
                      <span className="text-slate-400 block">Teléfono</span>
                      <strong className="font-mono">04126087854</strong>
                    </div>
                  </div>
                  {bcvRate && (
                    <div className="flex items-center justify-between bg-white dark:bg-slate-950 p-2.5 rounded-xl border border-cyan-200 dark:border-slate-800">
                      <span>
                        Monto BCV:{" "}
                        <strong className="text-cyan-700 dark:text-cyan-300">
                          Bs.{" "}
                          {(Number(paymentModalReg.amount) * bcvRate).toLocaleString("es-VE", {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </strong>{" "}
                        <span className="text-[10px] text-slate-400">
                          (Tasa {bcvRate.toFixed(2)})
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          copyToClipboard(
                            (Number(paymentModalReg.amount) * bcvRate).toFixed(2),
                            "bs"
                          )
                        }
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 font-bold cursor-pointer"
                      >
                        {copiedText === "bs" ? (
                          <Check className="w-3 h-3 text-emerald-500" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>{copiedText === "bs" ? "Copiado" : "Copiar Bs"}</span>
                      </button>
                    </div>
                  )}
                </div>
              )}

              {!/efectivo/i.test(payMethod) && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label
                      htmlFor="pay-ref"
                      className="block font-bold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      {/binance|pabilo/i.test(payMethod)
                        ? "Order ID / Referencia Binance *"
                        : "Número de Referencia *"}
                    </label>
                    <input
                      id="pay-ref"
                      type="text"
                      required
                      placeholder="Ej. 3049581234"
                      value={payRef}
                      onChange={(e) => setPayRef(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5 font-mono"
                    />
                  </div>
                  <div>
                    <label
                      htmlFor="pay-date"
                      className="block font-bold text-slate-700 dark:text-slate-300 mb-1"
                    >
                      Fecha del Pago (Caracas)
                    </label>
                    <input
                      id="pay-date"
                      type="date"
                      value={payDate}
                      onChange={(e) => setPayDate(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5"
                    />
                  </div>
                </div>
              )}

              {!/binance|pabilo/i.test(payMethod) && !/efectivo/i.test(payMethod) && (
                <div>
                  <label
                    htmlFor="pay-proof-file"
                    className="block font-bold text-slate-700 dark:text-slate-300 mb-1"
                  >
                    Comprobante de Pago (PNG, JPG, WEBP o PDF · Máx 10 MB){" "}
                    {paymentModalReg.paymentProofUrl ? "(Opcional si conservas el actual)" : "*"}
                  </label>
                  <input
                    id="pay-proof-file"
                    type="file"
                    accept="image/png,image/jpeg,image/webp,application/pdf"
                    onChange={(e) => setPayFile(e.target.files?.[0] || null)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2 text-xs"
                  />
                  {payFile && (
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400 mt-1 font-semibold">
                      Archivo seleccionado: {payFile.name} ({formatFileSize(payFile.size)})
                    </p>
                  )}
                </div>
              )}

              <div>
                <label
                  htmlFor="pay-notes"
                  className="block font-bold text-slate-700 dark:text-slate-300 mb-1"
                >
                  Nota adicional (opcional)
                </label>
                <input
                  id="pay-notes"
                  type="text"
                  placeholder="Ej. Pago enviado desde cuenta de..."
                  value={payNotes}
                  onChange={(e) => setPayNotes(e.target.value)}
                  className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-3 py-2.5"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  disabled={submittingPay}
                  onClick={() => setPaymentModalReg(null)}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingPay}
                  className="onprotec-btn-primary px-5 py-2.5 rounded-xl bg-[#f4730a] hover:bg-[#ef7922] text-white font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50 keep-white"
                >
                  {submittingPay ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4" />
                  )}
                  <span>
                    {submittingPay
                      ? "Procesando..."
                      : /binance|pabilo/i.test(payMethod)
                      ? "Verificar Pago en Binance"
                      : /efectivo/i.test(payMethod)
                      ? "Confirmar Cambio a Efectivo"
                      : "Guardar Comprobante"}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
