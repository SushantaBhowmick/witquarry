export function EmptyState({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <div className="rounded-[12px] border border-dashed border-border bg-surface px-6 py-10 text-center">
      <h2 className="font-serif text-xl text-foreground">{title}</h2>
      {description ? (
        <p className="mx-auto mt-2 max-w-md text-muted">{description}</p>
      ) : null}
    </div>
  );
}
