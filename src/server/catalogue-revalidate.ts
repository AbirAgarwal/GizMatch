import { revalidatePath, revalidateTag } from "next/cache";
import { CATALOGUE_TAG } from "./public-catalogue-cache";

/**
 * Makes an administrator's catalogue change visible on the public site straight away. Clears the cached read and
 * re-renders the public pages on their next visit. Never throws: a failed refresh is picked up within five minutes.
 */
export function publishCatalogueChange(): void {
  try {
    revalidateTag(CATALOGUE_TAG);
    revalidatePath("/", "layout");
  } catch {
    // Outside a Next request (for example in a unit test) there is nothing to refresh.
  }
}
