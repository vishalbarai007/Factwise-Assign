import { NextResponse } from "next/server";
import { advanceSimulationDay } from "@/lib/ward-store";
import { handleApiError } from "@/lib/api-response";

export async function POST() {
  try {
    const payload = await advanceSimulationDay();
    return NextResponse.json({ payload });
  } catch (error) {
    return handleApiError(error);
  }
}
