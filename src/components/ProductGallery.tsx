
"use client";

import { useState } from "react";

const PRODUCT_IMAGES: Record<string, string[]> = {
  "apple-iphone-16": [
    "/products/smartphones/apple-iphone-16.png",
    "/products/smartphones/apple-iphone-16-2.png",
    "/products/smartphones/apple-iphone-16-3.png",
  ],
  "samsung-galaxy-s25": [
    "/products/smartphones/samsung-galaxy-s25.png",
    "/products/smartphones/samsung-galaxy-s25-2.jpg",
    "/products/smartphones/samsung-galaxy-s25-3.jpg",
  ],
  "google-pixel-9": [
    "/products/smartphones/google-pixel-9.png",
    "/products/smartphones/google-pixel-9-2.png",
    "/products/smartphones/google-pixel-9-3.png",
  ],
  "oneplus-13r": [
    "/products/smartphones/oneplus-13r.png",
    "/products/smartphones/oneplus-13r-2.png",
    "/products/smartphones/oneplus-13r-3.png",
  ],

  // LAPTOPS
  "apple-macbook-air-13-m4": [
    "/products/laptops/apple-macbook-air-13-m4.jpg",
    "/products/laptops/apple-macbook-air-13-m4-2.jpg",
    "/products/laptops/apple-macbook-air-13-m4-3.jpg",
  ],
  "hp-pavilion-15": [
    "/products/laptops/hp-pavilion-15.jpg",
    "/products/laptops/hp-pavilion-15-2.jpg",
    "/products/laptops/hp-pavilion-15-3.png",
  ],
  "lenovo-ideapad-slim-3": [
    "/products/laptops/lenovo-ideapad-slim-3.jpg",
    "/products/laptops/lenovo-ideapad-slim-3-2.jpg",
    "/products/laptops/lenovo-ideapad-slim-3-3.jpg",
  ],
  "asus-rog-strix-g16": [
    "/products/laptops/asus-rog-strix-g16.jpg",
    "/products/laptops/asus-rog-strix-g16-2.jpg",
    "/products/laptops/asus-rog-strix-g16-3.jpg",
  ],

  // TABLETS
  "apple-ipad-air-11-m3": [
    "/products/tablets/apple-ipad-air-11-m3.jpg",
    "/products/tablets/apple-ipad-air-11-m3-2.jpg",
    "/products/tablets/apple-ipad-air-11-m3-3.jpg",
  ],
  "apple-ipad-11": [
    "/products/tablets/apple-ipad-11.jpg",
    "/products/tablets/apple-ipad-11-2.png",
    "/products/tablets/apple-ipad-11-3.jpg",
  ],
  "samsung-galaxy-tab-s9-fe": [
    "/products/tablets/samsung-galaxy-tab-s9-fe.jpg",
    "/products/tablets/samsung-galaxy-tab-s9-fe-2.png",
    "/products/tablets/samsung-galaxy-tab-s9-fe-3.png",
  ],

  // SMARTWATCHES
  "apple-watch-series-10": [
    "/products/smartwatches/apple-watch-series-10.jpg",
    "/products/smartwatches/apple-watch-series-10-2.png",
    "/products/smartwatches/apple-watch-series-10-3.png",
  ],
  "samsung-galaxy-watch-7": [
    "/products/smartwatches/samsung-galaxy-watch-7.jpg",
    "/products/smartwatches/samsung-galaxy-watch-7-2.jpg",
    "/products/smartwatches/samsung-galaxy-watch-7-3.jpg",
  ],
  "garmin-venu-3": [
    "/products/smartwatches/garmin-venu-3.jpg",
    "/products/smartwatches/garmin-venu-3-2.jpg",
    "/products/smartwatches/garmin-venu-3-3.jpg",
  ],

  // AUDIO
  "sony-wh-1000xm5": [
    "/products/audio/sony-wh-1000xm5.jpg",
    "/products/audio/sony-wh-1000xm5-2.jpg",
    "/products/audio/sony-wh-1000xm5-3.jpg",
  ],
  "apple-airpods-pro-2-usb-c": [
    "/products/audio/apple-airpods-pro-2-usb-c.jpg",
    "/products/audio/apple-airpods-pro-2-usb-c-2.jpg",
    "/products/audio/apple-airpods-pro-2-usb-c-3.jpg",
  ],
  "sony-wf-1000xm5": [
    "/products/audio/sony-wf-1000xm5.jpg",
    "/products/audio/sony-wf-1000xm5-2.jpg",
    "/products/audio/sony-wf-1000xm5-3.jpg",
  ],

  // GAMING
  "sony-playstation-5-slim": [
    "/products/gaming/sony-playstation-5-slim.jpg",
    "/products/gaming/sony-playstation-5-slim-2.jpg",
    "/products/gaming/sony-playstation-5-slim-3.jpg",
  ],
  "microsoft-xbox-series-s-512": [
    "/products/gaming/microsoft-xbox-series-s-512.jpg",
    "/products/gaming/microsoft-xbox-series-s-512-2.jpg",
    "/products/gaming/microsoft-xbox-series-s-512-3.png",
  ],
  "nintendo-switch-oled": [
    "/products/gaming/nintendo-switch-oled.jpg",
    "/products/gaming/nintendo-switch-oled-2.png",
    "/products/gaming/nintendo-switch-oled-3.png",
  ],

  // ACCESSORIES
  "logitech-mx-master-3s": [
    "/products/accessories/logitech-mx-master-3s.jpg",
    "/products/accessories/logitech-mx-master-3s-2.jpg",
    "/products/accessories/logitech-mx-master-3s-3.jpg",
  ],
  "logitech-g-pro-x-superlight-2": [
    "/products/accessories/logitech-g-pro-x-superlight-2.jpg",
    "/products/accessories/logitech-g-pro-x-superlight-2-2.jpg",
    "/products/accessories/logitech-g-pro-x-superlight-2-3.jpg",
  ],
  "samsung-t7-portable-ssd-1tb": [
    "/products/accessories/samsung-t7-portable-ssd-1tb.jpg",
    "/products/accessories/samsung-t7-portable-ssd-1tb-2.jpg",
    "/products/accessories/samsung-t7-portable-ssd-1tb-3.jpg",
  ],
};

export function ProductGallery({
  productId,
  productName,
}: {
  productId: string;
  productName: string;
}) {
  const images = PRODUCT_IMAGES[productId] ?? [];
  const [selectedImage, setSelectedImage] = useState(0);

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
