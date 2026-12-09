import { NextRequest, NextResponse } from "next/server";
import { getSpeciesInfo } from "@/lib/species-info-store";
import { apiError } from "@/lib/api-error";

// Species photo (+ GBIF usageKey, for the "View on GBIF" link) for the
// "Species info" popover (see species-info-dialog.tsx) — unauthenticated
// like this app's other GBIF passthrough routes (/api/gbif/species,
// /api/gbif/species/match): reference taxonomic data, not account-owned
// data.
export async function GET(request: NextRequest) {
  try {
    const name = request.nextUrl.searchParams.get("name")?.trim() ?? "";
    if (!name) {
      return NextResponse.json({ info: null });
    }
    const info = await getSpeciesInfo(name);
    return NextResponse.json({ info });
  } catch (error) {
    return apiError(error);
  }
}
