export function DemoEvidence() {
  return <div className="grid grid-cols-2 gap-3 text-sm">
    <figure className="rounded-lg border bg-muted p-3">
      <div className="grid h-20 place-items-center rounded-md bg-[#6c7377]" aria-hidden="true">
        <div className="h-5 w-14 -rotate-6 rounded-[40%] border-2 border-[#a19a87] bg-[#333b40]" />
      </div>
      <figcaption className="mt-2">Before · Illustrated pothole</figcaption>
    </figure>
    <figure className="rounded-lg border bg-muted p-3">
      <div className="grid h-20 place-items-center rounded-md bg-[#6c7377]" aria-hidden="true">
        <div className="h-6 w-16 -rotate-6 rounded bg-[#4e5c5d]" />
      </div>
      <figcaption className="mt-2">After · Illustrated patch</figcaption>
    </figure>
  </div>;
}
