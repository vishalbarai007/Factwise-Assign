import { NextResponse } from "next/server";
import { WardActionError } from "./ward-store";

export function handleApiError(error: unknown) {
  if (error instanceof WardActionError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.statusCode }
    );
  }
  console.error("[Ward API Error]", error);
  return NextResponse.json(
    {
      error:
        error instanceof Error
          ? error.message
          : "Unexpected server error while processing ward request.",
    },
    { status: 500 }
  );
}
