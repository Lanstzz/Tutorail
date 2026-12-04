import { NextResponse } from "next/server";
import { getLearningLibraryReadiness } from "../../../src/lib/runtime-status";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET() {
  const readiness = getLearningLibraryReadiness(process.env.TUTORAIL_SCHEMA_VERSION);

  if (!readiness.ready) {
    return NextResponse.json(
      { status: "unavailable", database: "unavailable" },
      { status: 503 },
    );
  }

  return NextResponse.json({
    status: "ready",
    database: "ready",
    schemaVersion: readiness.schemaVersion,
  });
}
