import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { initialAdminUsers, persistDataset } from "@/lib/serverStorage";
import { getAuthenticatedAdmin, isSuperAdmin, requireAdmin } from "@/lib/adminAuth";
import {
  SESSION_COOKIE,
  PENDING_2FA_COOKIE,
  buildOtpAuthUri,
  generateTotpSecret,
  hashAdminPassword,
  signAdminSessionToken,
  signPending2faToken,
  verifyAdminPassword,
  verifyPending2faToken,
  verifyTotpCode,
} from "@/lib/totp";

function sanitizeUser(u: any) {
  const { password, totpSecret, ...rest } = u;
  return {
    ...rest,
    totpEnabled: Boolean(u.totpEnabled),
  };
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const listAll = searchParams.get("list") === "true";

    if (listAll) {
      const auth = await requireAdmin();
      if (auth.errorResponse) return auth.errorResponse;
      return NextResponse.json({
        success: true,
        data: initialAdminUsers.map(sanitizeUser),
      });
    }

    const found = await getAuthenticatedAdmin();
    if (!found) {
      return NextResponse.json({ success: true, authenticated: false, user: null });
    }
    return NextResponse.json({
      success: true,
      authenticated: true,
      user: sanitizeUser(found),
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { action, identifier, password, code, username, email, name, role, department } = body;
    const isProd = process.env.NODE_ENV === "production";

    // Acción 1: Crear nuevo usuario administrativo (SOLO Super Admin autenticado)
    if (action === "create") {
      const auth = await requireAdmin();
      if (auth.errorResponse) return auth.errorResponse;
      if (!isSuperAdmin(auth.user)) {
        return NextResponse.json(
          { success: false, error: "Solo un Super Admin puede crear credenciales administrativas." },
          { status: 403 }
        );
      }

      if (!username || !email || !name || !password) {
        return NextResponse.json(
          { success: false, error: "Todos los campos son obligatorios para crear la credencial." },
          { status: 400 }
        );
      }

      const exists = initialAdminUsers.some(
        (u) =>
          u.username.toLowerCase() === username.toLowerCase() ||
          u.email.toLowerCase() === email.toLowerCase()
      );
      if (exists) {
        return NextResponse.json(
          { success: false, error: "El usuario o correo electrónico ya está registrado." },
          { status: 400 }
        );
      }

      const maxId = initialAdminUsers.reduce((m, u) => Math.max(m, Number(u.id) || 0), 0);
      const newUser: any = {
        id: maxId + 1,
        username: username.trim().toLowerCase(),
        email: email.trim().toLowerCase(),
        name: name.trim(),
        role: (role as any) || "Coordinador de Sala",
        department: department || "OnProtec Capacitaciones",
        password: hashAdminPassword(String(password)),
        isActive: true,
        totpSecret: null,
        totpEnabled: false,
        lastLoginAt: null,
        createdAt: new Date().toISOString(),
      };

      initialAdminUsers.push(newUser);
      await persistDataset();

      return NextResponse.json({
        success: true,
        data: sanitizeUser(newUser),
        message: "Credencial administrativa creada exitosamente.",
      });
    }

    // Acción 2: Verificar código 2FA TOTP (Paso 2 del login)
    if (action === "verify_2fa") {
      const cookieStore = await cookies();
      const pendingVal = cookieStore.get(PENDING_2FA_COOKIE)?.value;
      if (!pendingVal) {
        return NextResponse.json(
          { success: false, error: "Sesión 2FA expirada. Inicia sesión nuevamente." },
          { status: 401 }
        );
      }
      const pending = verifyPending2faToken(pendingVal);
      if (!pending) {
        cookieStore.delete(PENDING_2FA_COOKIE);
        return NextResponse.json(
          { success: false, error: "Sesión 2FA inválida o expirada. Inicia sesión nuevamente." },
          { status: 401 }
        );
      }

      const user: any = initialAdminUsers.find(
        (u) => Number(u.id) === Number(pending.id) && u.isActive
      );
      if (!user || !user.totpSecret) {
        cookieStore.delete(PENDING_2FA_COOKIE);
        return NextResponse.json(
          { success: false, error: "Configuración 2FA no encontrada. Inicia sesión nuevamente." },
          { status: 401 }
        );
      }

      if (!verifyTotpCode(user.totpSecret, String(code || ""))) {
        return NextResponse.json(
          { success: false, error: "Código 2FA incorrecto. Verifica tu app autenticadora." },
          { status: 401 }
        );
      }

      user.totpEnabled = true;
      user.lastLoginAt = new Date().toISOString();
      await persistDataset();

      const signedToken = signAdminSessionToken({
        id: Number(user.id),
        username: user.username,
        email: user.email,
        name: user.name,
        role: user.role,
      });

      cookieStore.delete(PENDING_2FA_COOKIE);
      cookieStore.set(SESSION_COOKIE, signedToken, {
        httpOnly: true,
        secure: isProd,
        path: "/",
        sameSite: "lax",
        maxAge: 60 * 60 * 24 * 7, // 7 días
      });

      return NextResponse.json({
        success: true,
        user: sanitizeUser(user),
        message: `Bienvenido a OnProtec Capacitaciones, ${user.name}`,
      });
    }

    // Acción 3: Iniciar Sesión Paso 1 (Usuario + Contraseña -> Solicitar 2FA TOTP)
    const cleanId = (identifier || "").trim().toLowerCase();
    const rawPass = String(password || "");
    if (!cleanId || !rawPass) {
      return NextResponse.json(
        { success: false, error: "Ingrese su usuario/correo y contraseña." },
        { status: 400 }
      );
    }

    const user: any = initialAdminUsers.find(
      (u) => u.username.toLowerCase() === cleanId || u.email.toLowerCase() === cleanId
    );

    if (!user) {
      return NextResponse.json(
        {
          success: false,
          error: "Credenciales inválidas. Verifique su usuario/correo y contraseña de OnProtec.",
        },
        { status: 401 }
      );
    }

    const pwCheck = verifyAdminPassword(rawPass, String(user.password || ""));
    if (!pwCheck.valid) {
      return NextResponse.json(
        {
          success: false,
          error: "Credenciales inválidas. Verifique su usuario/correo y contraseña de OnProtec.",
        },
        { status: 401 }
      );
    }

    if (!user.isActive) {
      return NextResponse.json(
        {
          success: false,
          error: "Esta credencial administrativa se encuentra desactivada.",
        },
        { status: 403 }
      );
    }

    // Auto-migrar contraseñas heredadas a scrypt
    if (pwCheck.needsUpgrade) {
      user.password = hashAdminPassword(rawPass);
      await persistDataset();
    }

    // Emitir cookie temporal firmada pending_2fa (10 min)
    const pendingToken = signPending2faToken({ id: Number(user.id), email: user.email });
    const cookieStore = await cookies();
    cookieStore.set(PENDING_2FA_COOKIE, pendingToken, {
      httpOnly: true,
      secure: isProd,
      path: "/",
      sameSite: "lax",
      maxAge: 60 * 10,
    });

    if (user.totpEnabled && user.totpSecret) {
      return NextResponse.json({
        success: true,
        require2faVerify: true,
        email: user.email,
        name: user.name,
      });
    }

    const secret = user.totpSecret || generateTotpSecret();
    if (!user.totpSecret) {
      user.totpSecret = secret;
      user.totpEnabled = false;
      await persistDataset();
    }
    const otpauthUri = buildOtpAuthUri("OnProtec Capacitaciones", user.email, secret);
    return NextResponse.json({
      success: true,
      require2faSetup: true,
      email: user.email,
      name: user.name,
      secret,
      otpauthUri,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const auth = await requireAdmin();
    if (auth.errorResponse) return auth.errorResponse;
    if (!isSuperAdmin(auth.user)) {
      return NextResponse.json(
        { success: false, error: "Solo un Super Admin puede modificar credenciales." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const { id, name, username, email, role, department, password, isActive } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: "ID requerido" }, { status: 400 });
    }

    const idx = initialAdminUsers.findIndex((u) => Number(u.id) === Number(id));
    if (idx === -1) {
      return NextResponse.json({ success: false, error: "Usuario no encontrado" }, { status: 404 });
    }

    const current = initialAdminUsers[idx];
    const updated = {
      ...current,
      ...(name !== undefined && { name }),
      ...(username !== undefined && { username: username.trim().toLowerCase() }),
      ...(email !== undefined && { email: email.trim().toLowerCase() }),
      ...(role !== undefined && { role }),
      ...(department !== undefined && { department }),
      ...(password !== undefined && password.trim() !== "" && { password: hashAdminPassword(String(password)) }),
      ...(isActive !== undefined && { isActive: Boolean(isActive) }),
    };

    initialAdminUsers[idx] = updated;
    await persistDataset();

    return NextResponse.json({
      success: true,
      data: sanitizeUser(updated),
      message: "Credencial actualizada correctamente.",
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get("id");

    if (idParam) {
      const auth = await requireAdmin();
      if (auth.errorResponse) return auth.errorResponse;
      if (!isSuperAdmin(auth.user)) {
        return NextResponse.json(
          { success: false, error: "Solo un Super Admin puede eliminar credenciales." },
          { status: 403 }
        );
      }

      const idx = initialAdminUsers.findIndex((u) => String(u.id) === idParam);
      if (idx === -1) {
        return NextResponse.json(
          { success: false, error: "Credencial no encontrada" },
          { status: 404 }
        );
      }
      if (initialAdminUsers.length <= 1) {
        return NextResponse.json(
          { success: false, error: "Debe existir al menos un administrador activo." },
          { status: 400 }
        );
      }
      initialAdminUsers.splice(idx, 1);
      await persistDataset();
      return NextResponse.json({ success: true, message: "Credencial eliminada." });
    }

    // Cerrar sesión
    const cookieStore = await cookies();
    cookieStore.delete(SESSION_COOKIE);
    cookieStore.delete(PENDING_2FA_COOKIE);
    return NextResponse.json({ success: true, message: "Sesión cerrada." });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
