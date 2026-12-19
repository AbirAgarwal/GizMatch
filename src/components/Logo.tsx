/**
 * Approved GizMatch logos. The light-mode master logo is used on light pages and the approved
 * dark-background logo on dark pages. Images are exact crops from the approved board, not redrawn.
 */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <>
      <img
        src="/branding/logo/web/GizMatch_Primary_Light_Exact.webp"
        alt="GizMatch — Find Your Perfect Match."
        width={480}
        height={142}
        decoding="async"
        className={`${className} block dark:hidden`}
      />
      <img
        src="/branding/logo/web/GizMatch_Logo_Dark_Background_Exact.webp"
        alt="GizMatch — Find Your Perfect Match."
        width={480}
        height={200}
        loading="lazy"
        decoding="async"
        className={`${className} hidden rounded-md dark:block`}
      />
    </>
  );
}

/** Standalone G icon for compact spaces, such as the footer and mobile header. */
export function GIcon({ className = "" }: { className?: string }) {
  return (
    <img
      src="/branding/icons/web/GizMatch_Discovery_G_Icon_Exact.webp"
      alt=""
      width={160}
      height={150}
      loading="lazy"
      decoding="async"
      className={className}
    />
  );
}
