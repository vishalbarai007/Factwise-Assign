import { NextResponse } from "next/server";
import { getServerSession } from "@/lib/auth";
import { logTemperature } from "@/lib/ward-store";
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
    if (session.role !== "NURSE") {
      return NextResponse.json(
        { error: "Only staff signed in with the Nurse role can log temperatures." },
        { status: 403 }
      );
    }

    const body = await request.json();
    const result = await logTemperature({
      patientId: Number(body.patientId),
      tempF: Number(body.tempF),
      nurseName: session.name,
      notes: typeof body.notes === "string" ? body.notes : undefined,
    });
    return NextResponse.json(result);
  } catch (error) {
    return handleApiError(error);
  }
}
