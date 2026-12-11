import Link from "next/link";
import { Pencil } from "lucide-react";
import { Project } from "@/lib/projects-store";
import { ProjectMemberWithProfile } from "@/lib/project-members-store";
import { formatDateDisplay, formatTimestampDisplay } from "@/lib/date-format";
import { FocalGroupIcon } from "./focal-group-icon";
import { ProjectStatusBadge } from "./project-status-badge";
import { ProjectDialog } from "./project-dialog";
import { Card } from "@/components/ui/card";

function Field({ label, value }: { label: string; value: string | null }) {
  if (!value) return null;
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm">{value}</dd>
    </div>
  );
}

function memberName(member: ProjectMemberWithProfile): string {
  return member.display_name ?? member.username ?? member.email;
}

export function ProjectCard({
  project,
  sampleIds,
  members,
  onSaved,
}: {
  project: Project;
  sampleIds: string[];
  // Every member of this project, Owner included — see /projects/page.tsx,
  // which fetches all visible projects' members in one call so each card
  // doesn't have to.
  members: ProjectMemberWithProfile[];
  onSaved: () => void;
}) {
  const owner = members.find((m) => m.role === "owner");
  // "Collaborators" is everyone the Owner has shared the project with —
  // i.e. every member who isn't an Owner themselves.
  const collaborators = members.filter((m) => m.role !== "owner");
  return (
    <Card className="p-4 sm:p-5">
      {/* Stacked below `sm` (not enough width for a left/right split —
          the icon+details block and the badge/count/last-edited block
          both go full-width instead), a row above it. */}
      <div className="flex flex-col gap-4 sm:flex-row sm:gap-6">
        <div className="flex min-w-0 gap-4 sm:flex-1">
          {/* 1.4x the component's own default (40px) — smaller than the
              old grid card's icon since a wide row has less height to
              spare than a tall one did. */}
          <FocalGroupIcon
            focalGroup={project.focal_group}
            logo={project.logo}
            imageUrl={project.logo_image_url}
            size={56}
          />
          <div className="min-w-0 flex-1">
            <h3 className="flex items-center gap-1 font-semibold">
              <Link href={`/projects/${project.id}`} className="hover:underline">
                {project.name}
              </Link>
              <ProjectDialog
                project={project}
                onSaved={onSaved}
                trigger={
                  <button
                    type="button"
                    className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                    aria-label={`Edit ${project.name}`}
                  >
                    <Pencil className="size-3.5" />
                  </button>
                }
              />
            </h3>
            {project.description && (
              // Bumped up from the mobile layout's base text-sm — on a
              // narrow phone the icon+name row leaves this little width
              // to wrap in, and at the same size as everything else it
              // read as cramped. Unchanged at sm+ where there's more room.
              <p className="text-base text-muted-foreground sm:text-sm">{project.description}</p>
            )}
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
              <Field
                label="Start date"
                value={project.start_date ? formatDateDisplay(project.start_date) : null}
              />
              <Field label="Owner" value={owner ? memberName(owner) : null} />
              <Field label="Focal species/group" value={project.focal_group} />
              <Field label="Focal region" value={project.focal_region} />
              {collaborators.length > 0 && (
                <div className="col-span-2 min-w-0 sm:col-span-4">
                  <dt className="text-xs font-medium text-muted-foreground">Collaborators</dt>
                  <dd className="flex flex-wrap gap-1 pt-1">
                    {collaborators.map((member) => (
                      <span
                        key={member.user_id}
                        className="rounded-full bg-accent px-2 py-0.5 text-xs text-accent-foreground"
                      >
                        {memberName(member)}
                      </span>
                    ))}
                  </dd>
                </div>
              )}
            </dl>
          </div>
        </div>
        <div className="flex shrink-0 flex-row items-center justify-between gap-3 sm:flex-col sm:items-end">
          <ProjectStatusBadge status={project.status} />
          <div className="text-right">
            <p className="whitespace-nowrap text-xs text-muted-foreground">
              {sampleIds.length} sample{sampleIds.length === 1 ? "" : "s"}
            </p>
            <p className="whitespace-nowrap text-xs text-muted-foreground">
              Last edited: {formatTimestampDisplay(project.updated_at)}
            </p>
          </div>
        </div>
      </div>
    </Card>
  );
}
