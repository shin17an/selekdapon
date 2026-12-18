import { NextRequest, NextResponse } from "next/server";
import {
  isAdminAuthenticated,
  updateAdminPin,
  verifyAdminPinAsync,
} from "@/lib/auth";

export async function POST(request: NextRequest) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as {
      currentPin?: string;
      newPin?: string;
    };
    const currentPin = String(body.currentPin ?? "").trim();
    const newPin = String(body.newPin ?? "").trim();

    if (!currentPin || !newPin) {
      return NextResponse.json(
        { error: "Password lama dan password baru wajib diisi." },
        { status: 400 }
      );
    }
    if (newPin.length < 6) {
      return NextResponse.json(
        { error: "Password Admin baru minimal 6 karakter." },
        { status: 400 }
      );
    }

    const ok = await verifyAdminPinAsync(currentPin);
    if (!ok) {
      return NextResponse.json(
        { error: "Password / PIN lama tidak cocok." },
        { status: 401 }
      );
    }

    await updateAdminPin(newPin);
    return NextResponse.json({
      ok: true,
      message: "Password / PIN Admin berhasil diubah.",
    });
  } catch (err) {
    console.error("POST /api/admin/password error:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error
            ? err.message
            : "Gagal mengubah password admin.",
      },
      { status: 500 }
    );
  }
}
