/**
 * Approved GizMatch logos. The light-mode master logo is used on light pages and the approved
 * dark-background logo on dark pages. Images are exact crops from the approved board, not redrawn.
 */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <>
      <img
        src="/branding/logo/GizMatch_Primary_Light_Exact.png"
        alt="GizMatch — Find Your Perfect Match."
        width={860}
        height={255}
        className={`${className} block dark:hidden`}
      />
      <img
        src="/branding/logo/GizMatch_Logo_Dark_Background_Exact.png"
        alt="GizMatch — Find Your Perfect Match."
        width={860}
        height={255}
        className={`${className} hidden rounded-md dark:block`}
      />
    </>
  );
}

/** Standalone G icon for compact spaces, such as the footer and mobile header. */
export function GIcon({ className = "" }: { className?: string }) {
  return (
    <img
      src="/branding/icons/GizMatch_Discovery_G_Icon_Exact.png"
      alt=""
      width={256}
      height={256}
      className={className}
    />
  );
}
