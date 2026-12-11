"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  CalendarCheck,
  ClipboardList,
  UserCheck,
  Users,
  ExternalLink,
  Clock,
  Shield,
  Lock,
  LogOut,
  Eye,
  EyeOff,
  KeyRound,
  AlertCircle,
  CheckCircle2,
  Globe,
} from "lucide-react";
import { ThemeToggle } from "@/components/ThemeToggle";
import { OnprotecBrand } from "@/components/OnprotecBrand";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [authUser, setAuthUser] = useState<any | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);

  // Estado formulario Login + 2FA TOTP
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [loginStep, setLoginStep] = useState<"LOGIN" | "2FA_SETUP" | "2FA_VERIFY">("LOGIN");
  const [totpSecret, setTotpSecret] = useState("");
  const [otpauthUri, setOtpauthUri] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [copiedSecret, setCopiedSecret] = useState(false);

  useEffect(() => {
    // Verificar sesión local y cookie del servidor
    try {
      const cached = localStorage.getItem("onprotec_admin_user");
      if (cached) {
        setAuthUser(JSON.parse(cached));
      }
    } catch {
      // ignore
    }

    fetch("/api/auth")
      .then((r) => r.json())
      .then((d) => {
        if (d.authenticated && d.user) {
          setAuthUser(d.user);
          try {
            localStorage.setItem("onprotec_admin_user", JSON.stringify(d.user));
          } catch {}
        } else {
          // La cookie de sesión del servidor expiró o no existe: limpiar caché local para forzar re-login
          setAuthUser(null);
          try {
            localStorage.removeItem("onprotec_admin_user");
          } catch {}
        }
      })
      .catch(() => {})
      .finally(() => setCheckingAuth(false));
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError("");
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, password }),
      });
      const data = await res.json();
      if (data.success && data.require2faSetup) {
        setTotpSecret(data.secret || "");
        setOtpauthUri(data.otpauthUri || "");
        setOtpCode("");
        setLoginStep("2FA_SETUP");
      } else if (data.success && data.require2faVerify) {
        setOtpCode("");
        setLoginStep("2FA_VERIFY");
      } else if (data.success && data.user) {
        setAuthUser(data.user);
        try {
          localStorage.setItem("onprotec_admin_user", JSON.stringify(data.user));
        } catch {}
      } else {
        setLoginError(data.error || "Credenciales incorrectas");
      }
    } catch (err: any) {
      setLoginError("Error de conexión al verificar credenciales.");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleVerify2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = otpCode.replace(/\D/g, "");
    if (clean.length !== 6) {
      setLoginError("Ingresa el código de 6 dígitos de tu app autenticadora.");
      return;
    }
    setLoggingIn(true);
    setLoginError("");
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "verify_2fa", code: clean }),
      });
      const data = await res.json();
      if (data.success && data.user) {
        setAuthUser(data.user);
        setLoginStep("LOGIN");
        try {
          localStorage.setItem("onprotec_admin_user", JSON.stringify(data.user));
        } catch {}
      } else {
        setLoginError(data.error || "Código 2FA inválido.");
      }
    } catch {
      setLoginError("Error de conexión al verificar el código 2FA.");
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch("/api/auth", { method: "DELETE" });
      localStorage.removeItem("onprotec_admin_user");
    } catch {}
    setAuthUser(null);
    setIdentifier("");
    setPassword("");
  };

  const navItems = [
    { href: "/admin", label: "Dashboard & KPIs", icon: LayoutDashboard },
    { href: "/admin/capacitaciones", label: "Capacitaciones", icon: CalendarCheck },
    { href: "/admin/inscripciones", label: "Inscripciones & Pagos", icon: ClipboardList },
    { href: "/admin/checkin", label: "Lista de Asistencia & Check-in", icon: UserCheck },
    { href: "/admin/participantes", label: "Participantes (CRM)", icon: Users },
    { href: "/admin/credenciales", label: "Credenciales & Accesos", icon: KeyRound },
  ];

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#f8f9fc] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 border-4 border-[#f4730a] border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-sm font-bold text-slate-700 dark:text-slate-300 tracking-wide">
          Verificando autorización corporativa OnProtec...
        </p>
      </div>
    );
  }

  if (!authUser) {
    return (
      <div className="min-h-screen bg-[#f8f9fc] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col justify-between relative overflow-hidden">
        {/* Barra Superior Corporativa */}
        <div className="h-2 bg-gradient-to-r from-[#2a285c] via-[#f4730a] to-brand-500 w-full" />

        <header className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-4 flex items-center justify-between gap-3">
          <OnprotecBrand subtitle="Portal de Gestión Administrativa · www.onprotec.com" href="/" variant="auto" />
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <Link
              href="/"
              className="text-xs font-bold bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-[#2a285c] dark:text-slate-200 px-3.5 py-2 rounded-full border border-slate-300 dark:border-slate-700 flex items-center gap-1.5 shadow-sm transition"
            >
              <span>Volver a Portada Pública</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#f4730a]" />
            </Link>
          </div>
        </header>

        {/* Contenedor Central de Credenciales Widescreen (2 Columnas) */}
        <div className="max-w-5xl w-full mx-auto px-4 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          {/* Panel Izquierdo: Identidad Corporativa OnProtec & Políticas de Seguridad */}
          <div className="lg:col-span-6 space-y-5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#f4730a]/15 border border-[#f4730a]/40 text-[#f4730a] text-xs font-bold">
              <Shield className="w-3.5 h-3.5" />
              <span>Acceso Administrativo Seguro · OnProtec C.A.</span>
            </div>

            <h1 className="text-3xl sm:text-4xl font-extrabold text-[#2a285c] dark:text-white tracking-tight leading-tight">
              Control Integral de la{" "}
              <span className="text-[#f4730a]">Sala de Capacitaciones</span>
            </h1>

            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Plataforma corporativa de <strong>OnProtec («La Tienda del Instalador»)</strong> para
              la administración de cursos, workshops, control de aforo (18 participantes + 1
              instructor), validación de pagos, encuestas QR y fidelización comercial con Odoo ERP.
            </p>

            {/* Tarjeta de Seguridad y Políticas de Acceso Corporativo */}
            <div className="bg-white dark:bg-slate-900/90 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-sm">
              <div className="flex items-center gap-2 text-xs font-bold text-[#2a285c] dark:text-white border-b border-slate-200 dark:border-slate-800 pb-2">
                <Lock className="w-4 h-4 text-[#f4730a]" />
                <span>Políticas de Seguridad & Acceso Restringido</span>
              </div>
              <ul className="space-y-2.5 text-xs text-slate-700 dark:text-slate-300">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                  <span>
                    Acceso exclusivo para Gerencia, Operaciones y Coordinación técnica autorizada.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                  <span>
                    <strong>Autenticación en 2 Pasos (2FA TOTP):</strong> obligatoria con Google
                    Authenticator o Authy para todas las cuentas administrativas.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 flex-shrink-0 mt-0.5" />
                  <span>
                    Sesión cifrada con almacenamiento persistente y tokens de seguridad (7 días de vigencia).
                  </span>
                </li>
              </ul>
            </div>
          </div>

          {/* Panel Derecho: Formulario de Autenticación */}
          <div className="lg:col-span-6">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-2xl relative overflow-hidden">
              <div className="h-1.5 bg-gradient-to-r from-[#2a285c] via-[#f4730a] to-brand-500 absolute top-0 left-0 right-0" />

              <div className="flex items-center gap-3 mb-6 pb-4 border-b border-slate-200 dark:border-slate-800">
                <div className="w-12 h-12 rounded-2xl bg-[#2a285c] border border-[#f4730a]/50 flex items-center justify-center p-2 shadow-md">
                  <img
                    src="/brand/onprotec-icon.png"
                    alt="OnProtec"
                    className="w-full h-full object-contain"
                  />
                </div>
                <div>
                  <h2 className="text-lg font-extrabold text-[#2a285c] dark:text-white">
                    {loginStep === "LOGIN" && "Iniciar Sesión Administrativa"}
                    {loginStep === "2FA_SETUP" && "Configurar Autenticación 2FA"}
                    {loginStep === "2FA_VERIFY" && "Verificación en 2 Pasos (2FA)"}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {loginStep === "LOGIN" && "Ingrese su usuario o correo corporativo y su contraseña"}
                    {loginStep === "2FA_SETUP" && "Escanea el QR con Google Authenticator o Authy e ingresa el código"}
                    {loginStep === "2FA_VERIFY" && "Ingresa el código de 6 dígitos de tu app autenticadora"}
                  </p>
                </div>
              </div>

              {loginError && (
                <div
                  role="alert"
                  className="mb-4 p-3.5 rounded-xl bg-rose-50 dark:bg-red-500/10 border border-rose-300 dark:border-red-500/30 text-rose-800 dark:text-red-300 text-xs flex items-start gap-2.5"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 dark:text-red-400 flex-shrink-0 mt-0.5" />
                  <span className="font-semibold">{loginError}</span>
                </div>
              )}

              {loginStep === "LOGIN" && (
              <form onSubmit={handleLogin} className="space-y-4">
                <div>
                  <label
                    htmlFor="admin-identifier"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Usuario o Correo Corporativo *
                  </label>
                  <input
                    id="admin-identifier"
                    name="identifier"
                    type="text"
                    required
                    autoComplete="username"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="usuario@onprotec.com"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-[#f4730a]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-password"
                    className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5"
                  >
                    Contraseña de Acceso *
                  </label>
                  <div className="relative">
                    <input
                      id="admin-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="current-password"
                      placeholder="••••••••••••"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-2.5 pr-11 text-sm text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-[#f4730a]"
                    />
                    <button
                      type="button"
                      aria-pressed={showPassword}
                      aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-2.5 text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white p-0.5 cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loggingIn}
                  className="onprotec-btn-primary w-full bg-gradient-to-r from-[#2a285c] to-[#f4730a] hover:opacity-95 text-white font-bold py-3 px-4 rounded-xl shadow-lg transition flex items-center justify-center gap-2 text-sm disabled:opacity-50 cursor-pointer keep-white"
                >
                  <Lock className="w-4 h-4" />
                  <span>{loggingIn ? "Verificando credenciales..." : "Ingresar al Panel de Control"}</span>
                </button>
              </form>
              )}

              {loginStep === "2FA_SETUP" && (
              <form onSubmit={handleVerify2fa} className="space-y-4">
                {otpauthUri && (
                  <div className="flex justify-center p-3 rounded-xl border border-slate-200 bg-white">
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=190x190&data=${encodeURIComponent(otpauthUri)}`}
                      alt="QR 2FA Google Authenticator"
                      className="w-44 h-44"
                    />
                  </div>
                )}
                {totpSecret && (
                  <div>
                    <label className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-1">
                      Clave manual (Google Authenticator / Authy)
                    </label>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 px-3 py-2 rounded-lg bg-slate-100 dark:bg-slate-950 font-mono text-xs break-all select-all">
                        {totpSecret}
                      </code>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(totpSecret);
                            setCopiedSecret(true);
                            setTimeout(() => setCopiedSecret(false), 2000);
                          } catch {}
                        }}
                        className="px-3 py-2 text-xs font-bold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        {copiedSecret ? "Copiado" : "Copiar"}
                      </button>
                    </div>
                  </div>
                )}
                <div>
                  <label htmlFor="admin-otp-setup" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Código de 6 dígitos *
                  </label>
                  <input
                    id="admin-otp-setup"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    maxLength={6}
                    required
                    placeholder="000000"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-center font-mono text-2xl tracking-widest text-slate-900 dark:text-white focus:outline-none focus:border-[#f4730a]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loggingIn || otpCode.length < 6}
                  className="onprotec-btn-primary w-full bg-gradient-to-r from-[#2a285c] to-[#f4730a] hover:opacity-95 text-white font-bold py-3 px-4 rounded-xl shadow-lg transition flex items-center justify-center gap-2 text-sm disabled:opacity-50 cursor-pointer keep-white"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{loggingIn ? "Verificando..." : "Activar 2FA e Ingresar"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setLoginStep("LOGIN"); setLoginError(""); }}
                  className="w-full text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 py-1.5"
                >
                  Volver
                </button>
              </form>
              )}

              {loginStep === "2FA_VERIFY" && (
              <form onSubmit={handleVerify2fa} className="space-y-4">
                <div>
                  <label htmlFor="admin-otp-verify" className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1.5">
                    Código de Seguridad (6 dígitos) *
                  </label>
                  <input
                    id="admin-otp-verify"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    maxLength={6}
                    required
                    placeholder="000000"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ""))}
                    className="w-full bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-700 rounded-xl px-4 py-3 text-center font-mono text-2xl tracking-widest text-slate-900 dark:text-white focus:outline-none focus:border-[#f4730a]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loggingIn || otpCode.length < 6}
                  className="onprotec-btn-primary w-full bg-gradient-to-r from-[#2a285c] to-[#f4730a] hover:opacity-95 text-white font-bold py-3 px-4 rounded-xl shadow-lg transition flex items-center justify-center gap-2 text-sm disabled:opacity-50 cursor-pointer keep-white"
                >
                  <KeyRound className="w-4 h-4" />
                  <span>{loggingIn ? "Verificando..." : "Verificar Código 2FA"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => { setLoginStep("LOGIN"); setLoginError(""); }}
                  className="w-full text-xs font-semibold text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 py-1.5"
                >
                  Volver
                </button>
              </form>
              )}

              <div className="mt-6 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span className="flex items-center gap-1">
                  <Globe className="w-3.5 h-3.5 text-[#f4730a]" />
                  www.onprotec.com
                </span>
                <span>Caracas, Venezuela (UTC-4)</span>
              </div>
            </div>
          </div>
        </div>

        <footer className="py-4 text-center text-xs text-slate-500 border-t border-slate-200 dark:border-slate-900">
          © 2026 OnProtec C.A. («La Tienda del Instalador») · Seguridad Electrónica, Redes y Telecomunicaciones.
        </footer>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f8f9fc] dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col">
      {/* Franja Corporativa OnProtec Navy + Naranja */}
      <div className="h-1 bg-gradient-to-r from-[#2a285c] via-[#f4730a] to-brand-500 w-full" />

      {/* Cintillo de Navegación Fijo Superior (Sticky Widescreen Navbar) */}
      <nav
        aria-label="Navegación administrativa"
        className="sticky top-0 z-50 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-300 dark:border-slate-800 px-4 sm:px-6 lg:px-8 shadow-sm"
      >
        <div className="h-16 flex items-center justify-between gap-3">
          {/* Logo Oficial OnProtec Adaptable */}
          <OnprotecBrand subtitle="Gestión Sala (Aforo 18 + 1)" href="/admin" compact variant="auto" />

          {/* Menú de Navegación Horizontal Widescreen */}
          <div className="hidden lg:flex items-center gap-1 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={isActive ? "page" : undefined}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition whitespace-nowrap ${
                    isActive
                      ? "bg-[#2a285c] text-white shadow-sm keep-white"
                      : "text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>

          {/* Controles Derecha: Tema Claro/Oscuro, Usuario Activo, Ver Landing, Salir */}
          <div className="flex items-center gap-2.5">
            <ThemeToggle />

            {authUser && (
              <Link
                href="/admin/credenciales"
                className="hidden md:flex items-center gap-2 bg-slate-100 dark:bg-slate-950 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-800 hover:border-[#f4730a] transition text-xs shadow-sm"
                title="Gestionar Credenciales Administrativas"
              >
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <div className="text-left leading-tight">
                  <span className="font-extrabold text-slate-900 dark:text-white block text-[11px]">{authUser.name}</span>
                  <span className="text-[10px] text-[#f4730a] font-bold block">
                    {authUser.role}
                  </span>
                </div>
              </Link>
            )}

            <Link
              href="/"
              className="text-xs bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 flex items-center gap-1 transition font-bold shadow-sm"
              title="Ver Portada Pública de Inscripciones"
            >
              <span>Portada</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#f4730a]" />
            </Link>

            {authUser && (
              <button
                type="button"
                onClick={handleLogout}
                className="p-2 bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400 rounded-xl border border-red-300 dark:border-red-500/30 transition cursor-pointer"
                title="Cerrar Sesión Administrativa"
                aria-label="Cerrar Sesión Administrativa"
              >
                <LogOut className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Barra de navegación secundaria para pantallas medianas / móviles */}
        <div className="lg:hidden flex items-center gap-1 overflow-x-auto py-2 border-t border-slate-200 dark:border-slate-800">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.href === "/admin" ? pathname === "/admin" : pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap transition ${
                  isActive
                    ? "bg-[#2a285c] text-white shadow-sm keep-white"
                    : "text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800/60"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Contenido Widescreen */}
      <main className="flex-1 w-full max-w-[1700px] mx-auto p-4 sm:p-6 lg:p-8">
        {children}
      </main>
    </div>
  );
}
