import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { completeAdminDischarge } from "@/lib/ward-store";
import { handleApiError } from "@/lib/api-response";

export async function POST(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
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
            "Only staff signed in with the Admin / Head Doctor role can complete patient discharges.",
        },
        { status: 403 }
      );
    }

    const { id } = await context.params;
    const payload = await completeAdminDischarge({
      patientId: Number(id),
      adminName: session.name,
    });
    return NextResponse.json({ payload });
  } catch (error) {
    return handleApiError(error);
  }
}
