/** Loading screen: yesterday's line is struck out while today's is added, like a diff applying. */
export function Loading({ label = 'applying today’s changes…' }: { label?: string }) {
  return (
    <div role="status" className="loading flex flex-col items-center gap-3 py-24">
      <div aria-hidden="true" className="font-mono text-sm">
        <div className="loading-out text-[var(--topic-security)]">- yesterday’s news</div>
        <div className="loading-in text-[var(--topic-infra)]">+ today’s diff</div>
      </div>
      <p className="text-sm italic text-neutral-500">{label}</p>
    </div>
  );
}
