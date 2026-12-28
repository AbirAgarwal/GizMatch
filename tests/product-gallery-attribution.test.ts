import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProductGallery } from "../src/components/ProductGallery";

// The component uses the classic JSX runtime here; Next supplies the same global at build time.
(globalThis as { React?: typeof React }).React = React;
import type { ProductImage } from "../src/types";

// A controlled fixture: no image file exists at this path, and nothing is published. It only exercises the caption.
const fixture: ProductImage = {
  src: "/catalogue-images/test-fixture.webp",
  storageBucket: null,
  storagePath: null,
  alt: "Test fixture",
  sourceUrl: "https://commons.wikimedia.org/wiki/File:Test_fixture.jpg",
  credit: "Test Author",
  license: "CC0",
  licenseUrl: "https://creativecommons.org/publicdomain/zero/1.0/",
  reviewStatus: "approved",
};

describe("product gallery attribution caption", () => {
  it("shows the creator, licence link and source link under an image that has them", () => {
    const html = renderToStaticMarkup(createElement(ProductGallery, { images: [fixture], productName: "Fixture Phone" })).replace(/<!-- -->/g, "");
    expect(html).toContain("Photo: Test Author");
    expect(html).toContain('href="https://creativecommons.org/publicdomain/zero/1.0/"');
    expect(html).toContain('href="https://commons.wikimedia.org/wiki/File:Test_fixture.jpg"');
    expect(html).toContain(">CC0<");
  });

  it("omits the caption when the image records no credit or licence", () => {
    const html = renderToStaticMarkup(
      createElement(ProductGallery, { images: [{ ...fixture, credit: null, license: null, licenseUrl: null, sourceUrl: null }], productName: "Fixture Phone" })
    );
    expect(html).not.toContain("Photo");
  });

  it("uses the text fallback when there are no images", () => {
    const html = renderToStaticMarkup(createElement(ProductGallery, { images: [], productName: "Fixture Phone" }));
    expect(html).toContain("No product images available");
  });
});
