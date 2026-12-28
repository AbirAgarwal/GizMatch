
"use client";

import { useState } from "react";
import type { ProductImage } from "@/types";

export function ProductGallery({
  images: imageList,
  productName,
}: {
  images: ProductImage[];
  productName: string;
}) {
  const shown = imageList.filter((image): image is ProductImage & { src: string } => Boolean(image.src));
  const images = shown.map((image) => image.src);
  const [selectedImage, setSelectedImage] = useState(0);
  const current = shown[selectedImage];

  if (images.length === 0) {
    return (
      <div className="aspect-[4/3] rounded-xl bg-surface-2 flex items-center justify-center text-muted">
        No product images available
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="aspect-[4/3] overflow-hidden rounded-xl bg-surface-2">
        <img
          src={images[selectedImage]}
          alt={`${productName} - image ${selectedImage + 1}`}
          className="h-full w-full object-contain p-4"
        />
      </div>

      {current && (current.credit || current.license || current.sourceUrl) && (
        <p className="mt-2 text-xs text-muted">
          {current.credit && <>Photo: {current.credit}</>}
          {current.license && (
            <>
              {" · "}
              {current.licenseUrl ? (
                <a href={current.licenseUrl} rel="license noopener noreferrer" target="_blank" className="underline">{current.license}</a>
              ) : (
                current.license
              )}
            </>
          )}
          {current.sourceUrl && (
            <>
              {" · "}
              <a href={current.sourceUrl} rel="noopener noreferrer" target="_blank" className="underline">Source</a>
            </>
          )}
        </p>
      )}

      <div className="mt-3 grid grid-cols-3 gap-3">
        {images.map((image, index) => (
          <button
            key={image}
            type="button"
            onClick={() => setSelectedImage(index)}
            aria-label={`Show image ${index + 1} of ${productName}`}
            aria-pressed={selectedImage === index}
            className={`aspect-square overflow-hidden rounded-xl border-2 bg-surface-2 p-2 ${
              selectedImage === index
                ? "border-electric"
                : "border-line hover:border-accent"
            }`}
          >
            <img
              src={image}
              alt={`${productName} thumbnail ${index + 1}`}
              className="h-full w-full object-contain"
            />
          </button>
        ))}
      </div>
    </div>
  );
}
