export function PublicPagePlaceholder({ title }: { title: string }) {
  return (
    <div className="page-container py-20 sm:py-28 lg:py-36">
      <p className="mb-5 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Brintellio / Public site</p>
      <h1 className="max-w-3xl font-editorial text-title leading-tight tracking-tight">{title}</h1>
      <p className="mt-5 max-w-reading text-base leading-relaxed text-muted-foreground">More about Brintellio will be available here soon.</p>
    </div>
  );
}
