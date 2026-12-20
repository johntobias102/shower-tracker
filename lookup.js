// lookup.js — the app's one outside request, approved by the user:
// looks up a barcode in Open Beauty Facts (free, no account). Only the barcode
// number is sent, only when you scan, and only if Product lookup is on in Settings.

const API = "https://world.openbeautyfacts.org/api/v2/product/";

// Guess a gear category from Open Beauty Facts category tags and the name.
function guessCategory(tags = [], name = "") {
  const t = (tags.join(" ") + " " + name).toLowerCase();
  if (/shampoo|conditioner|hair/.test(t)) return "hair";
  if (/toothpaste|tooth|dental|mouthwash|oral/.test(t)) return "teeth";
  if (/loofah|loofa|sponge|pouf|puff|scrubber/.test(t)) return "sponge";
  if (/razor|blade|brush/.test(t)) return "tools";
  if (/face|facial|cleanser/.test(t)) return "face";
  if (/moistur|lotion|cream|sunscreen|serum/.test(t)) return "skin";
  if (/shower-gel|body-wash|soap|shower gel|body wash/.test(t)) return "body";
  return "other";
}

// Returns { name, brand, size, category } or null if not found. Throws when offline.
export async function lookupBarcode(code) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7000);
  try {
    const res = await fetch(`${API}${code}.json?fields=product_name,brands,quantity,categories_tags`, { signal: ctrl.signal });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error("Lookup failed");
    const j = await res.json();
    if (j.status !== 1 || !j.product) return null;
    const p = j.product;
    const name = (p.product_name || "").trim();
    if (!name) return null;
    return {
      name,
      brand: (p.brands || "").split(",")[0].trim(),
      size: (p.quantity || "").trim(),
      category: guessCategory(p.categories_tags, name),
    };
  } finally {
    clearTimeout(timer);
  }
}
