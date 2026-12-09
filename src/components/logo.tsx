// Renders both the light- and dark-mode logo artwork stacked on top of
// each other, with globals.css's .theme-logo-light/.theme-logo-dark
// rules (the same data-theme/prefers-color-scheme mechanism as the rest
// of the app's theming) showing only the one that matches — a plain CSS
// filter invert() isn't usable here since the artwork has real brand
// colors, not grey line art, and inverting those would discolor it
// rather than adapt it.
export function Logo({
  width,
  height,
  className,
}: {
  width: number;
  height: number;
  className?: string;
}) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- a small,
          static logo isn't worth next/image's overhead */}
      <img
        src="/logo.svg"
        alt=""
        width={width}
        height={height}
        className={`theme-logo-light ${className ?? ""}`}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo-dark.svg"
        alt=""
        width={width}
        height={height}
        className={`theme-logo-dark ${className ?? ""}`}
      />
    </>
  );
}
