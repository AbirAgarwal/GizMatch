import type { Product } from "@/types";
import samsung from "./samsung.json";
import google from "./google.json";
import oneplus from "./oneplus.json";
import sony from "./sony.json";
import nothing from "./nothing.json";
import asus from "./asus.json";
import fairphone from "./fairphone.json";

/**
 * Phone catalogue, one file per manufacturer (src/data/phones/<brand>.json).
 * To add a phone: create or extend its brand file and add the file here.
 */
export const PHONE_PRODUCTS = [
  ...(samsung as unknown as Product[]),
  ...(google as unknown as Product[]),
  ...(oneplus as unknown as Product[]),
  ...(sony as unknown as Product[]),
  ...(nothing as unknown as Product[]),
  ...(asus as unknown as Product[]),
  ...(fairphone as unknown as Product[]),
];
