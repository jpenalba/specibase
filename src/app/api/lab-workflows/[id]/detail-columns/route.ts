import { NextRequest, NextResponse } from "next/server";
import {
  addDetailColumn,
  getWorkflow,
  listDetailColumns,
  reorderDetailColumns,
} from "@/lib/lab-workflows-store";
import { requireUser } from "@/lib/require-user";
import { requireEntityProjectRole } from "@/lib/require-project-role";
import { apiError } from "@/lib/api-error";

const ADDABLE_KINDS = ["text", "date"] as const;

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    const { id } = await params;
    const wfAuth = await requireEntityProjectRole(auth.user.id, () => getWorkflow(id), "viewer");
    if ("response" in wfAuth) return wfAuth.response;

    const columns = await listDetailColumns(id);
    return NextResponse.json({ columns });
  } catch (error) {
    return apiError(error);
  }
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    const { id } = await params;
    const wfAuth = await requireEntityProjectRole(auth.user.id, () => getWorkflow(id), "editor");
    if ("response" in wfAuth) return wfAuth.response;

    const body = await request.json();
    const label = typeof body?.label === "string" ? body.label.trim() : "";
    if (!label) {
      return NextResponse.json({ errors: ["Column label is required"] }, { status: 400 });
    }
    const kind = body?.kind;
    if (!ADDABLE_KINDS.includes(kind)) {
      return NextResponse.json({ errors: [`Unknown column kind "${kind}"`] }, { status: 400 });
    }
    const column = await addDetailColumn(id, label, kind);
    return NextResponse.json({ column }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}

// Reorders the user-managed columns at once — the Manage detail columns
// dialog always submits the complete ordering after a move, same as the
// step builder's own PATCH /steps. The fixed Status column is never part
// of orderedColumnIds (see reorderDetailColumns) and always stays first.
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    const { id } = await params;
    const wfAuth = await requireEntityProjectRole(auth.user.id, () => getWorkflow(id), "editor");
    if ("response" in wfAuth) return wfAuth.response;

    const body = await request.json();
    const orderedColumnIds = body?.orderedColumnIds;
    if (!Array.isArray(orderedColumnIds) || !orderedColumnIds.every((c) => typeof c === "string")) {
      return NextResponse.json(
        { errors: ["orderedColumnIds must be an array of strings"] },
        { status: 400 }
      );
    }
    await reorderDetailColumns(id, orderedColumnIds);
    return NextResponse.json({ ok: true });
  } catch (error) {
    return apiError(error);
  }
}
