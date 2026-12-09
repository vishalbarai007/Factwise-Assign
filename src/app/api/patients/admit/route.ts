import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { admitPatient } from "@/lib/ward-store";
import { handleApiError } from "@/lib/api-response";

export async function POST(request: Request) {
  try {
    const session = await getServerSession();
    if (!session) {
      return NextResponse.json(
        { error: "Authentication required. Please sign in first." },
        { status: 401 }
      );
    }
    if (session.role !== "ADMIN") {
      return NextResponse.json(
        {
          error:
            "Only staff signed in with the Admin / Head Doctor role can admit patients.",
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const payload = await admitPatient({
      fullName: typeof body.fullName === "string" ? body.fullName : "",
      age: Number(body.age),
      sex: typeof body.sex === "string" ? body.sex : "M",
      roomNumber:
        body.roomNumber !== undefined && body.roomNumber !== ""
          ? Number(body.roomNumber)
          : undefined,
      adminName: session.name,
    });
    return NextResponse.json({ payload }, { status: 201 });
  } catch (error) {
    return handleApiError(error);
  }
}
