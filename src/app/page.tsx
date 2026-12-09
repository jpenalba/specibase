import Link from "next/link";
import { Database, FolderKanban, Archive, ClipboardList } from "lucide-react";
import { Logo } from "@/components/logo";
import { getCurrentUser } from "@/lib/current-user";
import { listProjectsForUser } from "@/lib/projects-store";
import { countSamples } from "@/lib/samples-store";
import { listCollections } from "@/lib/collections-store";
import { listProtocols } from "@/lib/protocols-store";

function plural(count: number, singular: string, pluralForm: string): string {
  return count === 1 ? singular : pluralForm;
}

const CAPABILITIES = [
  {
    href: "/projects",
    icon: FolderKanban,
    description:
      "Main functionality of Specibase — create projects, add samples, and manage workflows from start to finish. Compile relevant information, write notes, link protocols and share projects with collaborators to take advantage of the full capability.",
  },
  {
    href: "/database",
    icon: Database,
    description:
      "Contains the samples across all projects and collections. The main database can be searched, filtered, and mapped with markers being styled by any field. Additional feature of being able to overlap a heatmap of GBIF occurrence data for any species.",
  },
  {
    href: "/collections",
    icon: Archive,
    description:
      "Track field, museum or collaborator sample sets that may be relevant to research but does not necessarily belong to a particular project.",
  },
  {
    href: "/protocols",
    icon: ClipboardList,
    description:
      "Keep field, lab, and bioinformatic protocols in one place either as an uploaded PDF or build directly in Specibase and link protocols to specific projects.",
  },
];

const QUICK_START = [
  {
    title: "Create a project",
    body: "Start from the Projects page — give it a name, a focal species or region, and a start date. It's visible only to you until you decide to share it.",
  },
  {
    title: "Add samples",
    body: "From the project's Samples tab (or the shared Database), add samples one at a time or import a CSV. Typing a species name offers GBIF suggestions and auto-fills its higher taxonomy.",
  },
  {
    title: "Map and explore",
    body: "Every sample with coordinates shows on the map. Color or shape markers by species, genus, or any other field, and toggle a GBIF occurrence overlay to spot sampling gaps.",
  },
  {
    title: "Invite collaborators",
    body: "Add people to the project from its Members button and pick their role — Viewer (read-only), Editor (can add and edit), or Owner (can also manage membership).",
  },
  {
    title: "Track lab & bioinformatic work",
    body: "Build a workflow for however your lab actually works — extraction, library prep, sequencing, analysis — in a spreadsheet-style grid with custom columns, shared with everyone on the project.",
  },
  {
    title: "Export your work",
    body: "Download a CSV of any table, a PDF of a single section, or compile the whole project — including the map — into one report.",
  },
];

export default async function Home() {
  // The homepage is only ever reached signed in (middleware.ts redirects
  // "/" to /login otherwise) — the null fallback here is only defensive,
  // same as layout.tsx's own getCurrentUser().catch(() => null) and for
  // the same reason: before NEXT_PUBLIC_SUPABASE_* is configured, this
  // throws rather than returning null. Falling back here just shows every
  // count as 0 instead of a 500.
  const user = await getCurrentUser().catch(() => null);
  const [projects, sampleCount, collections, protocols] = user
    ? await Promise.all([
        listProjectsForUser(user.id),
        countSamples(user.id),
        listCollections(user.id),
        listProtocols(user.id),
      ])
    : [[], 0, [], []];
  const activeProjectCount = projects.filter((p) => p.status === "in_progress").length;
  const collectionCount = collections.length;
  const protocolCount = protocols.length;

  const titles = [
    `${activeProjectCount} active ${plural(activeProjectCount, "Project", "Projects")}`,
    `${sampleCount} ${plural(sampleCount, "sample", "samples")} in the database`,
    `${collectionCount} ${plural(collectionCount, "Collection", "Collections")}`,
    `${protocolCount} ${plural(protocolCount, "Protocol", "Protocols")}`,
  ];

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-16 p-6 sm:p-10">
      <div className="flex flex-col items-center gap-5 pt-8 text-center sm:pt-16">
        <Logo width={136} height={144} />
        <div className="flex flex-col gap-3">
          <h1 className="text-3xl font-semibold sm:text-4xl">Specibase</h1>
          <p className="mx-auto max-w-xl text-balance text-muted-foreground">
            A highly customizable project tracker and sample database for
            evolutionary biology workflows. Customize your own private
            workspace tracking samples from the field, lab, data analysis,
            and museum collections or share with collaborators and lab
            members.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {CAPABILITIES.map(({ href, icon: Icon, description }, i) => (
          <Link
            key={href}
            href={href}
            className="flex flex-col gap-2 rounded-lg border border-border p-5 transition-colors hover:bg-accent"
          >
            <Icon className="size-5 text-muted-foreground" />
            <h2 className="font-medium">{titles[i]}</h2>
            <p className="text-sm text-muted-foreground">{description}</p>
          </Link>
        ))}
      </div>

      <div className="flex flex-col gap-5">
        <h2 className="text-xl font-semibold">Getting started</h2>
        <ol className="flex flex-col gap-4">
          {QUICK_START.map((step, i) => (
            <li key={step.title} className="flex gap-4">
              <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-medium text-accent-foreground">
                {i + 1}
              </span>
              <div className="grid gap-0.5 pt-0.5">
                <p className="font-medium">{step.title}</p>
                <p className="text-sm text-muted-foreground">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
