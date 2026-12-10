import Link from "next/link";
import { Pencil } from "lucide-react";
import { Project } from "@/lib/projects-store";
import { ProjectMemberWithProfile } from "@/lib/project-members-store";
import { formatDateDisplay } from "@/lib/date-format";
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
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:gap-6">
        <div className="flex min-w-0 shrink-0 items-center gap-3 lg:w-64">
          {/* 1.4x the component's own default (40px) — smaller than the
              old grid card's icon since a wide row has less height to
              spare than a tall one did. */}
          <FocalGroupIcon focalGroup={project.focal_group} logo={project.logo} size={56} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="truncate font-semibold">
                <Link href={`/projects/${project.id}`} className="hover:underline">
                  {project.name}
                </Link>
              </h3>
              <ProjectStatusBadge status={project.status} />
            </div>
            {project.description && (
              <p className="truncate text-sm text-muted-foreground" title={project.description}>
                {project.description}
              </p>
            )}
          </div>
        </div>
        <dl className="grid flex-1 grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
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
        <div className="flex shrink-0 items-center gap-2 self-end lg:self-center">
          <p className="whitespace-nowrap text-xs text-muted-foreground">
            {sampleIds.length} sample{sampleIds.length === 1 ? "" : "s"}
          </p>
          <ProjectDialog
            project={project}
            onSaved={onSaved}
            trigger={
              <button
                type="button"
                className="rounded-md p-1.5 text-muted-foreground hover:bg-accent hover:text-accent-foreground"
                aria-label={`Edit ${project.name}`}
              >
                <Pencil className="size-4" />
              </button>
            }
          />
        </div>
      </div>
    </Card>
  );
}
