/** A screenshot from public/connect. */
export function Shot({ name, alt }: { name: string; alt: string }) {
  return (
    <img
      src={`/connect/${name}.png`}
      alt={alt}
      className="mt-3 max-h-96 max-w-full rounded-md border border-slate-200 shadow-sm"
    />
  );
}
