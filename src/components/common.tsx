
import Link from "next/link";
import type { CategoryId, Product } from "@/types";
import { CategoryIcon } from "@/components/icons";
import { getBrandName, getCategory } from "@/lib/data";

export function ProductVisual({ product, size = "md" }: { product: Product; size?: "sm" | "md" | "lg" }) {
  const box = size === "lg" ? "aspect-[4/3]" : size === "sm" ? "aspect-[16/10]" : "aspect-[4/3]";
  const icon = size === "lg" ? "h-20 w-20" : size === "sm" ? "h-8 w-8" : "h-14 w-14";

  const imageSrc = product.images?.find((image) => image.src)?.src ?? null;

  return (
    <div
      className={`${box} relative flex w-full items-center justify-center overflow-hidden rounded-xl bg-surface-2 text-accent`}
    >
      {imageSrc ? (
        <img
          src={imageSrc}
          alt={product.name}
          className="h-full w-full object-contain p-4"
        />
      ) : (
        <>
          <CategoryIcon
            id={product.categoryId as CategoryId}
            className={`${icon} opacity-80`}
          />
          <span className="absolute bottom-2 left-3 text-[11px] font-medium uppercase tracking-wide text-muted">
            {getBrandName(product.brandId)}
          </span>
        </>
      )}
    </div>
  );
}

export function Stars({ rating }: { rating: Product["verifiedRating"] }) {
  if (!rating) {
    return <span className="text-xs text-muted">Rating not yet verified</span>;
  }
  return (
    <span className="text-xs text-ink">
      <span className="font-semibold">{rating.score.toFixed(1)}</span>
      <span className="text-muted"> / 5 · {rating.source}</span>
    </span>
  );
}

export function CategoryBadge({ categoryId }: { categoryId: CategoryId }) {
  const c = getCategory(categoryId);
  return (
    <Link href={c?.path ?? "/"} className="text-xs font-medium text-accent hover:underline">
      {c?.name}
    </Link>
  );
}

export function SampleNotice({ className = "" }: { className?: string }) {
  return (
    <p className={`rounded-lg border border-line bg-surface px-3 py-2 text-xs text-muted ${className}`}>
      <span className="font-semibold text-ink">Curated sample data.</span> Specifications and reference prices are
      compiled for this version and have not yet been verified against live retailer listings. Prices are not live.
    </p>
  );
}

export function Breadcrumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-muted">
      <ol className="flex flex-wrap items-center gap-1.5">
        {items.map((item, i) => (
          <li key={`${item.label}-${i}`} className="flex items-center gap-1.5">
            {i > 0 && <span aria-hidden="true">/</span>}
            {item.href ? (
              <Link href={item.href} className="hover:text-ink hover:underline">{item.label}</Link>
            ) : (
              <span aria-current="page" className="text-ink">{item.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-dashed border-line bg-surface p-8 text-center">
      <p className="font-semibold text-ink">{title}</p>
      {children && <div className="mt-2 text-sm text-muted">{children}</div>}
    </div>
  );
}

export function ProductCardSkeleton() {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4" aria-hidden="true">
      <div className="skeleton aspect-[4/3] rounded-xl" />
      <div className="skeleton mt-4 h-4 w-1/3 rounded" />
      <div className="skeleton mt-2 h-5 w-4/5 rounded" />
      <div className="skeleton mt-4 h-6 w-1/2 rounded" />
    </div>
  );
}

export function ButtonLink({
  href,
  children,
  variant = "primary",
  className = "",
}: {
  href: string;
  children: React.ReactNode;
  variant?: "primary" | "ghost" | "outline";
  className?: string;
}) {
  const styles = {
    primary: "bg-electric text-white hover:bg-electric/90",
    ghost: "text-ink hover:bg-surface-2",
    outline: "border border-line text-ink hover:border-electric hover:text-accent",
  }[variant];
  return (
    <Link
      href={href}
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 py-2 text-sm font-semibold transition-colors ${styles} ${className}`}
    >
      {children}
    </Link>
  );
}

