import type { ActiveSeason } from "@whizard/protocol";

/** The crowned W — dressed with a subtle festive touch during Holiday and New Year seasons. */
export function LogoMark({
  className,
  season = null,
}: {
  className?: string;
  season?: ActiveSeason;
}) {
  const src =
    season === "holiday"
      ? "/art/logo-mark-holiday.webp"
      : season === "new_year"
        ? "/art/logo-mark-newyear.webp"
        : "/art/logo-mark.webp";
  return (
    <img
      className={className ? `logo-mark ${className}` : "logo-mark"}
      src={src}
      alt=""
      width={256}
      height={256}
    />
  );
}
