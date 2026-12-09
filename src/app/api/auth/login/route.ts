import { NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  encodeSessionToken,
  verifyBasicCredentials,
} from "@/lib/auth";
import type { UserRole } from "@/lib/clinical";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const role = body.role as UserRole;
    if (role !== "NURSE" && role !== "DOCTOR" && role !== "ADMIN") {
      return NextResponse.json(
        { error: "Please select a valid clinical role." },
        { status: 400 }
      );
    }

    const result = verifyBasicCredentials({
      name: typeof body.name === "string" ? body.name : "",
      staffId: typeof body.staffId === "string" ? body.staffId : "",
      password: typeof body.password === "string" ? body.password : "",
      role,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 401 });
    }

    const token = encodeSessionToken(result.session);
    const response = NextResponse.json({ session: result.session });

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure:
        request.url.startsWith("https://") || process.env.VERCEL === "1",
      path: "/",
      maxAge: 60 * 60 * 24,
    });

    return response;
  } catch {
    return NextResponse.json(
      { error: "Unable to process sign-in request." },
      { status: 400 }
    );
  }
}
