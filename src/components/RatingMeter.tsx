
import type { RetailerRating, QualityRating } from "@/types";

function getRatingColor(score: number) {
  if (score >= 4) return "#16A34A";
  if (score >= 3) return "#EAB308";
  return "#DC2626";
}

function RatingArc({ score }: { score: number }) {
  const radius = 72;
  const circumference = Math.PI * radius;
  const progress = circumference * (1 - score / 5);
  const color = getRatingColor(score);

  return (
    <div className="relative mx-auto w-full max-w-[220px]">
      <svg viewBox="0 0 180 112" className="w-full">
        <path
          d="M 18 92 A 72 72 0 0 1 162 92"
          fill="none"
          stroke="currentColor"
          strokeWidth="12"
          strokeLinecap="round"
          className="text-line"
        />
        <path
          d="M 18 92 A 72 72 0 0 1 162 92"
          fill="none"
          stroke={color}
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={progress}
        />
        <text
          x="90"
          y="78"
          textAnchor="middle"
          fill="currentColor"
          fontSize="27"
          fontWeight="700"
        >
          {score.toFixed(1)}
        </text>
        <text
          x="90"
          y="98"
          textAnchor="middle"
          fill="currentColor"
          fontSize="11"
          opacity="0.7"
        >
          OUT OF 5
        </text>
      </svg>
    </div>
  );
}

/**
 * One retailer listing. A score and a review count are shown only when present. The public
 * catalogue removes both until their reuse is confirmed, so normally only the link is shown.
 */
function RatingCard({
  name,
  score,
  reviewCount,
  productUrl,
}: {
  name: string;
  score: number | null;
  reviewCount?: number | null;
  productUrl?: string;
}) {
  const color = score === null ? undefined : getRatingColor(score);

  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <h3 className="text-center text-base font-bold">{name}</h3>

      {score !== null && (
        <div className="mt-2">
          <RatingArc score={score} />
        </div>
      )}

      {score !== null && reviewCount !== undefined && reviewCount !== null && (
        <p className="text-center text-xs text-muted">
          {reviewCount.toLocaleString("en-IN")} reviews
        </p>
      )}

      {productUrl && (
        <a
          href={productUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 block text-center text-sm font-semibold underline"
        >
          View product listing
        </a>
      )}

      {score !== null && (
        <p className="mt-2 text-center text-xs font-semibold" style={{ color }}>
          {score >= 4 ? "Good" : score >= 3 ? "Average" : "Below average"}
        </p>
      )}
    </div>
  );
}

export function RatingMeter({
  retailerRatings = [],
  qualityRatings = [],
}: {
  retailerRatings?: RetailerRating[];
  qualityRatings?: QualityRating[];
}) {
  return (
    <section className="mt-12" aria-labelledby="rating-meter">
      <h2 id="rating-meter" className="text-xl font-bold">
        Listings & Product Quality
      </h2>

      <p className="mt-1 text-sm text-muted">
        Retailer listings, and category-specific product quality scores where they have been verified.
      </p>

      <div className="mt-6">
        <h3 className="text-base font-bold">
          Retailer listings
        </h3>

        <p className="mt-1 text-xs text-muted">
          Retailer scores and review counts are not shown on GizMatch yet.
        </p>

        {retailerRatings.length === 0 ? (
          <p className="mt-3 rounded-xl border border-line p-4 text-sm text-muted">
            No retailer listings have been checked yet.
          </p>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {retailerRatings.map((rating) => (
              <RatingCard
                key={rating.retailerId}
                name={rating.retailerId}
                score={rating.score}
                reviewCount={rating.reviewCount}
                productUrl={rating.productUrl}
              />
            ))}
          </div>
        )}
      </div>

      <div className="mt-8">
        <h3 className="text-base font-bold">
          Product quality ratings
        </h3>

        {qualityRatings.length === 0 ? (
          <p className="mt-3 rounded-xl border border-line p-4 text-sm text-muted">
            Product quality scores have not been verified yet.
          </p>
        ) : (
          <div className="mt-4 rounded-2xl border border-line bg-surface p-5">
            <div className="space-y-5">
              {qualityRatings.map((item) => (
                <div key={item.label}>
                  <div className="mb-2 flex justify-between text-sm">
                    <span className="font-medium">{item.label}</span>
                    <span className="font-bold">
                      {item.score.toFixed(1)}/5
                    </span>
                  </div>

                  <div className="h-3 overflow-hidden rounded-full bg-surface-2">
                    <div
                      className="h-full rounded-full transition-all"
                      style={{
                        width: `${(item.score / 5) * 100}%`,
                        backgroundColor: getRatingColor(item.score),
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <div className="mt-5 flex flex-wrap gap-4 text-xs text-muted">
        <span className="text-green-600">● 4.0–5.0 Good</span>
        <span className="text-yellow-600">● 3.0–3.9 Average</span>
        <span className="text-red-600">● Below 3.0</span>
      </div>
    </section>
  );
}
