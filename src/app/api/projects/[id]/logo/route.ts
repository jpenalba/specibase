import { NextRequest, NextResponse } from "next/server";
import { uploadProjectImage } from "@/lib/project-images-store";
import { updateProject } from "@/lib/projects-store";
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES } from "@/lib/image-types";
import { requireUser } from "@/lib/require-user";
import { requireProjectRole } from "@/lib/require-project-role";
import { apiError } from "@/lib/api-error";

// Uploads a custom photo to use as this project's logo in place of the
// built-in category icons (see focal-group-icon.tsx) — displayed cropped
// to a circle the same way src/components/account/avatar.tsx shows a
// profile photo, with no interactive crop step.
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireUser();
    if ("response" in auth) return auth.response;
    const { id } = await params;
    const roleAuth = await requireProjectRole(auth.user.id, id, "editor");
    if ("response" in roleAuth) return roleAuth.response;

    const formData = await request.formData();
    const file = formData.get("file");

    if (!(file instanceof File)) {
      return NextResponse.json({ errors: ["No file uploaded"] }, { status: 400 });
    }
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      return NextResponse.json(
        { errors: [`Unsupported image type "${file.type || "unknown"}"`] },
        { status: 400 }
      );
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json(
        { errors: [`Image is too large — max ${Math.floor(MAX_IMAGE_BYTES / (1024 * 1024))}MB`] },
        { status: 400 }
      );
    }

    const url = await uploadProjectImage(id, file);
    const project = await updateProject(id, { logo_image_url: url }, auth.user.id);
    return NextResponse.json({ project }, { status: 201 });
  } catch (error) {
    return apiError(error);
  }
}
