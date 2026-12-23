export default function AppLoading() {
  return (
    <div className="space-y-4 py-4" aria-busy="true" aria-label="Carregando conteúdo">
      <div className="h-8 w-56 animate-pulse rounded-[8px] bg-soft" />
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="h-24 animate-pulse rounded-[10px] border border-line bg-soft/60" />
        <div className="h-24 animate-pulse rounded-[10px] border border-line bg-soft/60" />
        <div className="h-24 animate-pulse rounded-[10px] border border-line bg-soft/60" />
      </div>
      <div className="h-64 animate-pulse rounded-[10px] border border-line bg-soft/50" />
    </div>
  );
}
