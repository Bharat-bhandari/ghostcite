import { repoFileUrl } from "@/lib/links";

/** Links to a file in the repository, or names it plainly if no repo is set. */
export function RepoFile({
  path,
  children,
}: {
  path: string;
  children?: React.ReactNode;
}) {
  const href = repoFileUrl(path);
  const label = children ?? path;

  if (!href) {
    return <code className="font-mono text-[0.95em]">{path}</code>;
  }

  return (
    <a href={href} target="_blank" rel="noreferrer">
      {label}
    </a>
  );
}
