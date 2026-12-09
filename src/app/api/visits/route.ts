import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { recordDoctorVisit } from "@/lib/ward-store";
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
    if (session.role !== "DOCTOR") {
      return NextResponse.json(
        {
          error:
            "Only staff signed in with the Doctor role can record visits, approve discharges, or record mortality.",
        },
        { status: 403 }
      );
    }

    const body = await request.json();
    const payload = await recordDoctorVisit({
      patientId: Number(body.patientId),
      doctorName: session.name,
      treatmentNotes:
        typeof body.treatmentNotes === "string" ? body.treatmentNotes : "",
      decision: body.decision,
    });
    return NextResponse.json({ payload });
  } catch (error) {
    return handleApiError(error);
  }
}
