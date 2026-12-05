export function PageHeading({ title, description, compact = false }) {
  return (
    <div className="min-w-0">
      <h1 className={compact ? 'text-2xl font-semibold' : 'text-3xl font-semibold tracking-tight'}>{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
    </div>
  )
}
