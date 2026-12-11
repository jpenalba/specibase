"use client";

import { useEffect, useRef, useState } from "react";
import { Project, ProjectStatus } from "@/lib/projects-store";
import { formatDisplayName } from "@/lib/profile-store";
import { parseDDMMYYYY, DATE_FORMAT_LABEL, DATE_FORMAT_HELP, formatToDDMMYYYY } from "@/lib/dates";
import { categorizeFocalGroup, FocalGroupCategory } from "@/lib/focal-group";
import { ALLOWED_IMAGE_TYPES, MAX_IMAGE_BYTES } from "@/lib/image-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FocalGroupIcon, PICKABLE_LOGO_CATEGORIES } from "./focal-group-icon";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogTrigger,
} from "@/components/ui/dialog";

type FormState = {
  name: string;
  description: string;
  startDate: string;
  focalGroup: string;
  focalRegion: string;
  // null means "auto-match from focal species/group" — see FocalGroupIcon.
  logo: FocalGroupCategory | null;
  // An uploaded photo — takes precedence over `logo` when set. Cleared by
  // picking "Auto" or a category below; set only by uploading a new photo
  // (there's no "pick" interaction for it, unlike the category buttons).
  logoImageUrl: string | null;
  status: ProjectStatus;
};

function todayDDMMYYYY(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  return `${dd}-${mm}-${now.getFullYear()}`;
}

function emptyForm(): FormState {
  return {
    name: "",
    description: "",
    // Defaults to today, still a plain editable field if the project
    // actually started on a different day.
    startDate: todayDDMMYYYY(),
    focalGroup: "",
    focalRegion: "",
    logo: null,
    logoImageUrl: null,
    status: "in_progress",
  };
}

function formFromProject(project: Project): FormState {
  return {
    name: project.name,
    description: project.description ?? "",
    startDate: project.start_date ? formatToDDMMYYYY(project.start_date) : "",
    focalGroup: project.focal_group ?? "",
    focalRegion: project.focal_region ?? "",
    logo: project.logo,
    logoImageUrl: project.logo_image_url,
    status: project.status,
  };
}

// Handles both creating a new project (no `project` prop, POSTs) and
// editing an existing one (PATCHes) — one form, since the fields are
// identical either way and duplicating it would just be a maintenance
// hazard the next time a field's added.
//
// Usually opened by clicking `trigger`, but `open`/`onOpenChange` can be
// passed instead to drive it from elsewhere (e.g. the sample upload
// page's project picker opens it without rendering a trigger of its own).
export function ProjectDialog({
  project,
  onSaved,
  onCreated,
  trigger,
  open: openProp,
  onOpenChange: onOpenChangeProp,
}: {
  project?: Project;
  onSaved: () => void;
  // Fires only on a successful create (not edit), with the new project —
  // lets a caller like the project picker select it immediately instead
  // of waiting on a refetch.
  onCreated?: (project: Project) => void;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const isEdit = Boolean(project);
  const [internalOpen, setInternalOpen] = useState(false);
  const open = openProp ?? internalOpen;
  const [values, setValues] = useState<FormState>(() =>
    project ? formFromProject(project) : emptyForm()
  );
  const [errors, setErrors] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  // Only shown (disabled) on create — creating a project always makes the
  // signed-in account its first Owner (see createProject in
  // projects-store.ts), so there's nothing to pick. Fetched fresh each
  // time the dialog opens rather than passed in, since callers of this
  // dialog (the Projects page, the sample upload page's project picker)
  // don't otherwise need to know who's signed in.
  const [ownerName, setOwnerName] = useState("");
  // Only usable on edit (see the logo picker below) — uploading needs a
  // real project id to scope the storage path to, and a brand-new project
  // doesn't have one yet.
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open || isEdit) return;
    fetch("/api/profile")
      .then((res) => res.json())
      .then((data) => {
        const profile = data.profile;
        setOwnerName(profile ? (formatDisplayName(profile) ?? profile.username ?? profile.email) : "");
      })
      .catch(() => {});
  }, [open, isEdit]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  // Picking "Auto" or a category clears any uploaded photo, since the two
  // are mutually exclusive (see FocalGroupIcon, which shows the photo over
  // either when both happen to be set).
  function selectLogo(category: FocalGroupCategory | null) {
    setValues((prev) => ({ ...prev, logo: category, logoImageUrl: null }));
  }

  function setOpen(next: boolean) {
    if (onOpenChangeProp) onOpenChangeProp(next);
    else setInternalOpen(next);
  }

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      // Reset each time it opens, so an earlier cancelled edit doesn't
      // linger into the next time this dialog is opened.
      setValues(project ? formFromProject(project) : emptyForm());
      setErrors([]);
    }
  }

  // Uploaded immediately on selection, same reasoning as the profile
  // photo (profile-dialog.tsx) — there's nothing to stage, the file
  // itself is the whole submission. Only reachable in edit mode (see
  // uploadingPhoto above), so `project` is always defined here.
  async function handlePhotoChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !project) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setErrors([`Unsupported image type "${file.type || "unknown"}"`]);
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setErrors([`Image is too large — max ${Math.floor(MAX_IMAGE_BYTES / (1024 * 1024))}MB`]);
      return;
    }

    setUploadingPhoto(true);
    setErrors([]);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`/api/projects/${project.id}/logo`, { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) {
        setErrors(data.errors ?? ["Couldn't upload that photo."]);
        return;
      }
      update("logoImageUrl", data.project.logo_image_url);
      onSaved();
    } catch {
      setErrors(["Couldn't reach the server."]);
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const name = values.name.trim();
    if (!name) {
      setErrors(["Project name is required"]);
      return;
    }
    let startDateIso: string | undefined;
    if (values.startDate.trim()) {
      const parsed = parseDDMMYYYY(values.startDate);
      if (!parsed) {
        setErrors([`Start date must be a valid date in ${DATE_FORMAT_HELP} format`]);
        return;
      }
      startDateIso = parsed;
    }

    setSubmitting(true);
    setErrors([]);
    try {
      const url = project ? `/api/projects/${project.id}` : "/api/projects";
      const res = await fetch(url, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          description: values.description,
          start_date: startDateIso ?? "",
          focal_group: values.focalGroup,
          focal_region: values.focalRegion,
          logo: values.logo ?? "",
          logo_image_url: values.logoImageUrl ?? "",
          status: values.status,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrors(data.errors ?? [`Couldn't ${isEdit ? "save" : "create"} the project.`]);
        return;
      }
      setOpen(false);
      onSaved();
      if (!isEdit) onCreated?.(data.project);
    } catch {
      setErrors(["Couldn't reach the server."]);
    } finally {
      setSubmitting(false);
    }
  }

  const autoCategory = categorizeFocalGroup(values.focalGroup);

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit project" : "Add project"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Update this project's details."
              : "Set up a new project. You can add samples to it afterwards from its sample list."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="grid gap-4">
          {errors.length > 0 && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
              <ul className="list-disc pl-4">
                {errors.map((err) => (
                  <li key={err}>{err}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor="project-name">Project name *</Label>
            <Input
              id="project-name"
              value={values.name}
              onChange={(e) => update("name", e.target.value)}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="project-description">Short description</Label>
            <Textarea
              id="project-description"
              rows={2}
              value={values.description}
              onChange={(e) => update("description", e.target.value)}
            />
          </div>

          <div className={isEdit ? "grid gap-1.5" : "grid grid-cols-2 gap-3"}>
            <div className="grid gap-1.5">
              <Label htmlFor="project-start-date">Start date</Label>
              <Input
                id="project-start-date"
                placeholder={DATE_FORMAT_LABEL}
                value={values.startDate}
                onChange={(e) => update("startDate", e.target.value)}
              />
            </div>
            {!isEdit && (
              <div className="grid gap-1.5">
                <Label htmlFor="project-owner">Owner</Label>
                <Input id="project-owner" value={ownerName} disabled />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="project-focal-group">Focal species/group</Label>
              <Input
                id="project-focal-group"
                value={values.focalGroup}
                onChange={(e) => update("focalGroup", e.target.value)}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="project-focal-region">Focal region</Label>
              <Input
                id="project-focal-region"
                value={values.focalRegion}
                onChange={(e) => update("focalRegion", e.target.value)}
              />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label>Logo</Label>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => selectLogo(null)}
                className={cn(
                  "flex size-9 items-center justify-center rounded-full border-2",
                  values.logoImageUrl === null && values.logo === null
                    ? "border-foreground"
                    : "border-transparent hover:border-border"
                )}
                title={`Auto (currently: ${autoCategory})`}
              >
                <FocalGroupIcon logo={autoCategory} focalGroup={null} size={32} />
              </button>
              {PICKABLE_LOGO_CATEGORIES.map((category) => (
                <button
                  key={category}
                  type="button"
                  onClick={() => selectLogo(category)}
                  className={cn(
                    "flex size-9 items-center justify-center rounded-full border-2",
                    values.logoImageUrl === null && values.logo === category
                      ? "border-foreground"
                      : "border-transparent hover:border-border"
                  )}
                  title={category}
                >
                  <FocalGroupIcon logo={category} focalGroup={null} size={32} />
                </button>
              ))}
              {isEdit && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ALLOWED_IMAGE_TYPES.join(",")}
                    className="hidden"
                    onChange={handlePhotoChange}
                  />
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    className={cn(
                      "flex size-9 items-center justify-center rounded-full border-2 text-xs text-muted-foreground",
                      values.logoImageUrl
                        ? "border-foreground"
                        : "border-dashed border-border hover:border-foreground"
                    )}
                    title={values.logoImageUrl ? "Change uploaded photo" : "Upload your own photo"}
                  >
                    {values.logoImageUrl ? (
                      <FocalGroupIcon focalGroup={null} imageUrl={values.logoImageUrl} size={32} />
                    ) : (
                      "+"
                    )}
                  </button>
                </>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              {uploadingPhoto
                ? "Uploading..."
                : values.logoImageUrl
                  ? "Your own uploaded photo — pick \"Auto\" or a category above to go back to one of those."
                  : values.logo === null
                    ? `Auto-matched from focal species/group (currently: ${autoCategory}).`
                    : "Manually chosen — clears if you pick \"Auto\" above."}
              {isEdit && !values.logoImageUrl && " You can also upload your own photo."}
            </p>
          </div>

          <div className="grid gap-1.5">
            <Label>Status</Label>
            <div className="flex w-fit overflow-hidden rounded-md border border-input">
              {(["in_progress", "completed"] as ProjectStatus[]).map((status) => (
                <button
                  key={status}
                  type="button"
                  onClick={() => update("status", status)}
                  className={cn(
                    "px-3 py-1.5 text-sm",
                    values.status === status
                      ? "bg-primary text-primary-foreground"
                      : "hover:bg-accent"
                  )}
                >
                  {status === "in_progress" ? "In progress" : "Completed"}
                </button>
              ))}
            </div>
          </div>

          <DialogFooter>
            <Button type="submit" disabled={submitting}>
              {submitting
                ? isEdit
                  ? "Saving..."
                  : "Creating..."
                : isEdit
                  ? "Save changes"
                  : "Create project"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
