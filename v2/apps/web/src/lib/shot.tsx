/** A screenshot from public/connect. */
export function Shot({ name, alt }: { name: string; alt: string }) {
  return (
    <img
      src={`/connect/${name}.png`}
      alt={alt}
      className="mt-4 max-h-96 max-w-full rounded-xl border border-line-strong shadow-[0_24px_50px_-28px_rgb(94_20_40/0.45)] transition-transform duration-500 ease-out-soft hover:scale-[1.02]"
    />
  );
}
