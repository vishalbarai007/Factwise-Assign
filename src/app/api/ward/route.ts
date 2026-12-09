import { NextResponse } from "next/server";
import { getWardDashboard } from "@/lib/ward-store";
import { handleApiError } from "@/lib/api-response";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const data = await getWardDashboard();
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
