import { hasVerifiedPrice } from "@/lib/public-catalogue";
import type { CategoryId, Product, RecommendationResult, RecommendationScore, SpecValue } from "@/types";
import { getBrandName } from "@/lib/data";
import type { Answers } from "@/lib/questionnaires";

/** The result of evaluating one criterion for one product. score is 0..1. */
export interface Eval {
  score: number;
  why?: string;
  strength?: string;
  weakness?: string;
}

export interface Criterion {
  weight: number;
  test: (p: Product) => Eval;
}

const get = (a: Answers, id: string): string | undefined => {
  const v = a[id];
  return typeof v === "string" && v !== "any" && v !== "" ? v : undefined;
};
const list = (a: Answers, id: string): string[] => (Array.isArray(a[id]) ? (a[id] as string[]) : []);
const num = (p: Product, key: string): number | undefined => {
  const v: SpecValue | undefined = p.specs[key];
  return typeof v === "number" ? v : undefined;
};
const bool = (p: Product, key: string): boolean | undefined => {
  const v: SpecValue | undefined = p.specs[key];
  return typeof v === "boolean" ? v : undefined;
};
const str = (p: Product, key: string): string | undefined => {
  const v: SpecValue | undefined = p.specs[key];
  return typeof v === "string" ? v : undefined;
};

/** Score a numeric spec against a required minimum. Missing data scores 0 and is reported as a weakness. */
function atLeast(value: number | undefined, need: number): number {
  if (value === undefined) return 0;
  if (value >= need) return 1;
  return Math.max(0, value / need) * 0.5;
}

function missing(label: string): Eval {
  return { score: 0, weakness: `${label} is not listed in our dataset, so it cannot be confirmed` };
}

/** Whether a display size (inches) is in the range the visitor asked for. */
export function screenMatches(screen: string, size: number): boolean {
  return screen === "compact" ? size < 6.2 : screen === "medium" ? size >= 6.2 && size <= 6.5 : size > 6.5;
}

/**
 * Explicit visitor constraints. Each is an eligibility rule, not a weighted preference: a product that fails it,
 * or whose data cannot confirm it, is not shown. A product is never ranked up for a constraint it does not meet.
 */
export interface ExplicitCheck {
  label: string;
  check: (p: Product) => "pass" | "fail" | "unknown";
}

export function explicitChecks(categoryId: CategoryId, a: Answers): ExplicitCheck[] {
  const out: ExplicitCheck[] = [];
  if (categoryId === "smartphones") {
    const screen = get(a, "screen");
    if (screen) {
      out.push({
        label: "screen size",
        check: (p) => {
          const size = num(p, "display_in");
          if (size === undefined) return "unknown";
          return screenMatches(screen, size) ? "pass" : "fail";
        },
      });
    }
  }
  return out;
}

// ---- Criteria by category -------------------------------------------------

function smartphoneCriteria(a: Answers): Criterion[] {
  const purpose = get(a, "purpose");
  const priority = get(a, "priority");
  const screen = get(a, "screen");
  const os = get(a, "os");
  const battery = get(a, "battery_expectation");
  const refresh = get(a, "refresh");
  const fiveg = get(a, "fiveg");
  const brands = list(a, "brands");
  const out: Criterion[] = [];

  const perfWeight = priority === "performance" ? 3 : purpose === "work" || purpose === "gaming" ? 2 : 1;
  out.push({ weight: perfWeight, test: (p) => {
    const ram = num(p, "ram_gb");
    const fam = str(p, "processor_family");
    const ramScore = atLeast(ram, 12);
    const famScore = fam === "Apple" || fam === "Snapdragon" ? 1 : fam === "Tensor" ? 0.8 : 0.6;
    const score = 0.6 * ramScore + 0.4 * famScore;
    return {
      score,
      why: score >= 0.8 ? `${str(p, "processor") ?? "Strong processor"} with ${ram ?? "?"} GB RAM for demanding apps` : undefined,
      strength: score >= 0.8 ? "Strong performance headroom" : undefined,
      weakness: score < 0.6 ? "Modest memory or processor for heavy multitasking" : undefined,
    };
  }});

  const camWeight = priority === "camera" ? 3 : purpose === "camera" ? 2.5 : 0.8;
  out.push({ weight: camWeight, test: (p) => {
    const mp = num(p, "main_camera_mp");
    if (mp === undefined) return missing("Camera resolution");
    const score = mp >= 50 ? 1 : mp >= 48 ? 0.85 : 0.5;
    return {
      score,
      why: score >= 0.85 ? `${mp} MP main camera for photos and video` : undefined,
      strength: score >= 0.85 ? `${mp} MP main camera` : undefined,
      weakness: score < 0.6 ? `Main camera is ${mp} MP, below the flagships` : undefined,
    };
  }});

  if (priority === "battery" || battery) {
    const need = battery === "two_day" ? 5000 : battery === "day" ? 4000 : 4500;
    const w = priority === "battery" ? 3 : 2;
    out.push({ weight: w, test: (p) => {
      const mah = num(p, "battery_mah");
      if (mah === undefined) return missing("Battery capacity");
      const score = atLeast(mah, need);
      return {
        score,
        why: score >= 0.9 ? `${mah} mAh battery matches your battery expectations` : undefined,
        strength: score >= 0.9 ? `${mah} mAh battery` : undefined,
        weakness: score < 0.7 ? `${mah} mAh battery may not last as long as you need` : undefined,
      };
    }});
  }

  if (screen && screen !== "any") {
    out.push({ weight: 1.5, test: (p) => {
      const size = num(p, "display_in");
      if (size === undefined) return missing("Screen size");
      const ok = screenMatches(screen, size);
      return {
        score: ok ? 1 : 0.3,
        why: ok ? `${size}-inch screen in the size range you prefer` : undefined,
        strength: ok ? `${size}-inch display` : undefined,
        weakness: ok ? undefined : `${size}-inch screen is outside your preferred size`,
      };
    }});
  }

  if (purpose === "gaming" || priority === "gaming" || refresh === "yes") {
    out.push({ weight: 2, test: (p) => {
      const hz = num(p, "refresh_hz");
      if (hz === undefined) return missing("Refresh rate");
      const score = hz >= 120 ? 1 : 0.4;
      return {
        score,
        why: score === 1 ? `${hz} Hz display for smooth gaming` : undefined,
        strength: score === 1 ? `${hz} Hz refresh rate` : undefined,
        weakness: score < 0.6 ? `${hz} Hz display, not 120 Hz` : undefined,
      };
    }});
  }

  if (brands.length) {
    out.push({ weight: 2, test: (p) => {
      const ok = brands.includes(p.brandId);
      return {
        score: ok ? 1 : 0.3,
        why: ok ? `${getBrandName(p.brandId)} is one of your preferred brands` : undefined,
        weakness: ok ? undefined : `${getBrandName(p.brandId)} is not one of your preferred brands`,
      };
    }});
  }

  if (os) {
    out.push({ weight: 2, test: (p) => {
      const ok = str(p, "os") === os;
      return {
        score: ok ? 1 : 0,
        why: ok ? `Runs ${os}, as you asked` : undefined,
        weakness: ok ? undefined : `Runs ${str(p, "os") ?? "another OS"}, not ${os}`,
      };
    }});
  }

  if (fiveg === "yes") {
    out.push({ weight: 2, test: (p) => {
      const ok = bool(p, "has_5g");
      if (ok === undefined) return missing("5G support");
      return {
        score: ok ? 1 : 0,
        why: ok ? "Supports 5G" : undefined,
        weakness: ok ? undefined : "No 5G support",
      };
    }});
  }
  return out;
}

function laptopCriteria(a: Answers): Criterion[] {
  const purpose = get(a, "purpose");
  const processor = get(a, "processor");
  const ram = get(a, "ram");
  const storage = get(a, "storage");
  const graphics = get(a, "graphics");
  const battery = get(a, "battery_expectation");
  const portability = get(a, "portability");
  const os = get(a, "os");
  const out: Criterion[] = [];

  const heavy = purpose === "coding" || purpose === "editing" || purpose === "gaming";
  out.push({ weight: heavy ? 2 : 1, test: (p) => {
    const r = num(p, "ram_gb");
    const score = atLeast(r, heavy ? 16 : 8);
    return {
      score,
      why: score >= 0.9 ? `${r} GB RAM, enough for ${purpose === "general" ? "everyday" : purpose} work` : undefined,
      strength: score >= 0.9 ? `${r} GB RAM` : undefined,
      weakness: score < 0.6 ? `${r ?? "Unknown"} GB RAM is light for ${purpose ?? "this"} work` : undefined,
    };
  }});

  if (purpose === "gaming" || purpose === "editing" || graphics === "dedicated") {
    const w = purpose === "gaming" ? 3 : graphics === "dedicated" ? 2.5 : 1.5;
    out.push({ weight: w, test: (p) => {
      const dgpu = bool(p, "dedicated_gpu");
      if (dgpu === undefined) return missing("Graphics");
      const score = dgpu ? 1 : 0.15;
      return {
        score,
        why: dgpu ? `Dedicated ${str(p, "graphics") ?? "graphics card"} for ${purpose === "gaming" ? "games" : "rendering"}` : undefined,
        strength: dgpu ? "Dedicated graphics" : undefined,
        weakness: dgpu ? undefined : "Integrated graphics; not suited to demanding games or heavy video rendering",
      };
    }});
  }

  if (processor) {
    out.push({ weight: 1.5, test: (p) => {
      const ok = str(p, "processor_brand") === processor;
      return {
        score: ok ? 1 : 0.4,
        why: ok ? `${processor} processor, as you asked` : undefined,
        weakness: ok ? undefined : `${str(p, "processor_brand") ?? "Different"} processor, not ${processor}`,
      };
    }});
  }

  if (ram) {
    const need = Number(ram);
    out.push({ weight: 2, test: (p) => {
      const r = num(p, "ram_gb");
      if (r === undefined) return missing("RAM");
      const score = r >= need ? 1 : 0.3;
      return {
        score,
        why: score === 1 ? `${r} GB RAM meets your ${need} GB need` : undefined,
        strength: score === 1 ? `${r} GB RAM` : undefined,
        weakness: score < 1 ? `${r} GB RAM is below your ${need} GB need` : undefined,
      };
    }});
  }

  if (storage && storage !== "any") {
    const need = Number(storage);
    out.push({ weight: 1, test: (p) => {
      const s = num(p, "storage_gb");
      if (s === undefined) return missing("Storage");
      const score = s >= need ? 1 : 0.4;
      return {
        score,
        why: score === 1 ? `${s >= 1000 ? "1 TB" : `${s} GB`} storage` : undefined,
        weakness: score < 1 ? `${s} GB storage is below your need` : undefined,
      };
    }});
  }

  if (battery === "all_day" || battery === "moderate") {
    const w = battery === "all_day" ? 2.5 : 1;
    out.push({ weight: w, test: (p) => {
      const wh = num(p, "battery_wh");
      if (wh === undefined) return missing("Battery capacity");
      const score = wh >= 60 ? 1 : wh >= 45 ? 0.7 : 0.35;
      return {
        score,
        why: score >= 0.9 ? `${wh} Wh battery for long unplugged use` : undefined,
        strength: score >= 0.9 ? `${wh} Wh battery` : undefined,
        weakness: score < 0.6 ? `${wh} Wh battery may not last a full day of unplugged use` : undefined,
      };
    }});
  }

  if (portability === "light" || portability === "standard") {
    const limit = portability === "light" ? 1.5 : 1.8;
    out.push({ weight: 2, test: (p) => {
      const kg = num(p, "weight_kg");
      if (kg === undefined) return missing("Weight");
      const score = kg <= limit ? 1 : kg <= limit + 0.4 ? 0.4 : 0.1;
      return {
        score,
        why: score === 1 ? `Only ${kg} kg, easy to carry` : undefined,
        strength: score === 1 ? `Light at ${kg} kg` : undefined,
        weakness: score < 0.6 ? `Heavy at ${kg} kg` : undefined,
      };
    }});
  }

  if (os) {
    out.push({ weight: 1.5, test: (p) => {
      const ok = str(p, "os") === os;
      return {
        score: ok ? 1 : 0.2,
        why: ok ? `Runs ${os}` : undefined,
        weakness: ok ? undefined : `Runs ${str(p, "os") ?? "another OS"}, not ${os}`,
      };
    }});
  }
  return out;
}

function tabletCriteria(a: Answers): Criterion[] {
  const purpose = get(a, "purpose");
  const stylus = get(a, "stylus");
  const keyboard = get(a, "keyboard");
  const os = get(a, "os");
  const storage = get(a, "storage");
  const cellular = get(a, "cellular");
  const out: Criterion[] = [];

  if (purpose === "notes" || stylus === "yes") {
    out.push({ weight: purpose === "notes" ? 2.5 : 2, test: (p) => {
      const ok = bool(p, "stylus_support");
      if (ok === undefined) return missing("Stylus support");
      return { score: ok ? 1 : 0.1, why: ok ? "Stylus support for notes and drawing" : undefined,
        strength: ok ? "Stylus support" : undefined, weakness: ok ? undefined : "No stylus support" };
    }});
  }
  if (purpose === "work" || keyboard === "yes") {
    out.push({ weight: 2, test: (p) => {
      const ok = bool(p, "keyboard_support");
      if (ok === undefined) return missing("Keyboard support");
      return { score: ok ? 1 : 0.4, why: ok ? "Keyboard support for multitasking and typing" : undefined,
        weakness: ok ? undefined : "No dedicated keyboard support" };
    }});
  }
  out.push({ weight: purpose === "work" ? 2 : 1, test: (p) => {
    const ram = num(p, "ram_gb");
    const score = atLeast(ram, purpose === "work" ? 8 : 6);
    return { score, why: score >= 0.9 ? `${ram} GB RAM for smooth multitasking` : undefined,
      weakness: score < 0.6 ? `${ram ?? "Unknown"} GB RAM may slow down heavy multitasking` : undefined };
  }});
  out.push({ weight: 1, test: (p) => {
    const size = num(p, "display_in");
    if (size === undefined) return missing("Display size");
    const score = purpose === "reading" ? (size >= 10.5 ? 1 : 0.7) : 0.8;
    return { score, why: score >= 0.9 ? `${size}-inch display for reading and viewing` : undefined,
      strength: score >= 0.9 ? `${size}-inch screen` : undefined };
  }});
  if (os) {
    out.push({ weight: 2, test: (p) => {
      const ok = str(p, "os") === os;
      return { score: ok ? 1 : 0.2, why: ok ? `Runs ${os}, as you asked` : undefined,
        weakness: ok ? undefined : `Runs ${str(p, "os") ?? "another OS"}` };
    }});
  }
  if (storage && storage !== "any") {
    const need = Number(storage);
    out.push({ weight: 1, test: (p) => {
      const s = num(p, "storage_gb");
      if (s === undefined) return missing("Storage");
      return { score: s >= need ? 1 : 0.4, weakness: s >= need ? undefined : `${s} GB storage is below your need` };
    }});
  }
  if (cellular === "yes") {
    out.push({ weight: 1.5, test: (p) => {
      const ok = bool(p, "cellular_available");
      if (ok === undefined) return missing("Cellular option");
      return { score: ok ? 1 : 0, why: ok ? "Cellular option available" : undefined, weakness: ok ? undefined : "No cellular option" };
    }});
  }
  return out;
}

function watchCriteria(a: Answers): Criterion[] {
  const phone = get(a, "phone");
  const purpose = get(a, "purpose");
  const gps = get(a, "gps");
  const battery = get(a, "battery");
  const ecg = get(a, "ecg");
  const brands = list(a, "brands");
  const out: Criterion[] = [];

  if (phone) {
    out.push({ weight: 3, test: (p) => {
      const c = str(p, "compatibility");
      const ok = phone === "Both" || c === "Both" || c === phone;
      return {
        score: ok ? 1 : 0,
        why: ok ? `Works with ${phone === "Both" ? "your phone" : phone}` : undefined,
        strength: ok ? "Compatible with your phone" : undefined,
        weakness: ok ? undefined : `Works with ${c ?? "a different platform"}, not ${phone}`,
      };
    }});
  }

  if (purpose === "fitness") {
    out.push({ weight: 2.5, test: (p) => {
      const hrs = num(p, "battery_life_hours");
      const gpsOk = bool(p, "gps");
      if (hrs === undefined || gpsOk === undefined) return missing("Battery life or GPS");
      const score = (atLeast(hrs, 40) + (gpsOk ? 1 : 0)) / 2;
      return { score, why: score >= 0.8 ? "Built-in GPS and long battery for workouts" : undefined,
        strength: score >= 0.8 ? "GPS for outdoor activity" : undefined,
        weakness: score < 0.6 ? "Shorter battery or no GPS for long workouts" : undefined };
    }});
  }
  if (purpose === "health") {
    out.push({ weight: 2.5, test: (p) => {
      const e = bool(p, "ecg");
      const s = bool(p, "spo2");
      if (s === undefined) return missing("Blood oxygen sensor");
      const score = ((e ? 1 : 0) + (s ? 1 : 0)) / 2;
      return { score, why: score >= 0.5 ? "Health sensors including heart and oxygen tracking" : undefined,
        strength: score === 1 ? "ECG and SpO2 sensors" : undefined,
        weakness: score < 0.5 ? "Limited health sensors in our dataset" : undefined };
    }});
  }
  if (purpose === "daily") {
    out.push({ weight: 1.5, test: (p) => {
      const aod = bool(p, "always_on_display");
      if (aod === undefined) return missing("Always-on display");
      return { score: aod ? 1 : 0.5, why: aod ? "Always-on display for quick glances at notifications" : undefined };
    }});
  }

  if (gps === "yes") {
    out.push({ weight: 1.5, test: (p) => {
      const ok = bool(p, "gps");
      if (ok === undefined) return missing("GPS");
      return { score: ok ? 1 : 0, why: ok ? "Built-in GPS" : undefined, weakness: ok ? undefined : "No built-in GPS" };
    }});
  }
  if (battery === "multi_day") {
    out.push({ weight: 2, test: (p) => {
      const hrs = num(p, "battery_life_hours");
      if (hrs === undefined) return missing("Battery life");
      const score = atLeast(hrs, 72);
      return { score, why: score >= 0.9 ? `Multi-day battery (about ${Math.round(hrs / 24)} days)` : undefined,
        strength: score >= 0.9 ? "Multi-day battery" : undefined,
        weakness: score < 0.6 ? "Needs charging most days" : undefined };
    }});
  }
  if (ecg === "yes") {
    out.push({ weight: 1, test: (p) => {
      const ok = bool(p, "ecg");
      if (ok === undefined) return missing("ECG");
      return { score: ok ? 1 : 0.3, why: ok ? "ECG sensor" : undefined, weakness: ok ? undefined : "No ECG sensor listed" };
    }});
  }
  if (brands.length) {
    out.push({ weight: 1.5, test: (p) => {
      const ok = brands.includes(p.brandId);
      return { score: ok ? 1 : 0.3, why: ok ? `${getBrandName(p.brandId)} is a preferred brand` : undefined,
        weakness: ok ? undefined : `${getBrandName(p.brandId)} is not a preferred brand` };
    }});
  }
  return out;
}

function audioCriteria(a: Answers): Criterion[] {
  const type = get(a, "type");
  const use = get(a, "use");
  const anc = get(a, "anc");
  const ldac = get(a, "ldac");
  const battery = get(a, "battery");
  const out: Criterion[] = [];

  if (type) {
    out.push({ weight: 2, test: (p) => {
      const ok = str(p, "type") === type;
      return { score: ok ? 1 : 0.2, why: ok ? `${type === "In-ear" ? "Earbuds" : "Over-ear headphones"}, as you asked` : undefined,
        weakness: ok ? undefined : `This is ${str(p, "type") ?? "a different style"}` };
    }});
  }
  if (anc === "yes") {
    out.push({ weight: 2.5, test: (p) => {
      const ok = bool(p, "anc");
      if (ok === undefined) return missing("Noise cancelling");
      return { score: ok ? 1 : 0, why: ok ? "Active noise cancelling" : undefined,
        strength: ok ? "Active noise cancelling" : undefined, weakness: ok ? undefined : "No active noise cancelling" };
    }});
  }
  if (use === "commute") {
    out.push({ weight: 1.5, test: (p) => {
      const ok = bool(p, "anc");
      return { score: ok ? 1 : 0.5, why: ok ? "Good for commuting with noise cancelling" : undefined };
    }});
  }
  if (use === "music" || ldac === "yes") {
    out.push({ weight: use === "music" ? 2 : 1.5, test: (p) => {
      const l = bool(p, "ldac");
      const sp = bool(p, "spatial_audio");
      if (l === undefined) return missing("LDAC codec");
      const score = l ? (sp ? 1 : 0.9) : 0.4;
      return { score, why: l ? "LDAC high-resolution Bluetooth audio" : undefined,
        strength: l ? "LDAC codec" : undefined, weakness: l ? undefined : "No LDAC codec" };
    }});
  }
  if (use === "workout") {
    out.push({ weight: 2, test: (p) => {
      const wr = str(p, "water_resistance");
      const score = wr ? 1 : 0.2;
      return { score, why: wr ? `${wr} water resistance for workouts` : undefined,
        weakness: wr ? undefined : "No water resistance rating listed" };
    }});
  }
  if (use === "work") {
    out.push({ weight: 1.5, test: (p) => {
      const mp = bool(p, "multipoint");
      if (mp === undefined) return missing("Multipoint");
      return { score: mp ? 1 : 0.5, why: mp ? "Multipoint connection for switching between calls and devices" : undefined,
        strength: mp ? "Multipoint" : undefined, weakness: mp ? undefined : "No multipoint connection" };
    }});
  }
  if (battery === "long") {
    out.push({ weight: 1.5, test: (p) => {
      const hrs = num(p, "battery_hours");
      if (hrs === undefined) return missing("Battery life");
      const score = atLeast(hrs, 20);
      return { score, why: score >= 0.9 ? `${hrs} hours claimed battery life` : undefined,
        weakness: score < 0.6 ? `Only ${hrs} hours claimed battery life` : undefined };
    }});
  }
  return out;
}

function gamingCriteria(a: Answers): Criterion[] {
  const platform = get(a, "platform");
  const style = get(a, "play_style");
  const disc = get(a, "disc");
  const storage = get(a, "storage");
  const out: Criterion[] = [];

  if (platform) {
    out.push({ weight: 3, test: (p) => {
      const ok = str(p, "console_type") === platform;
      return { score: ok ? 1 : 0.2, why: ok ? `${platform === "Home console" ? "Home console" : "Hybrid / portable console"}, as you asked` : undefined,
        weakness: ok ? undefined : `This is a ${str(p, "console_type") ?? "different"} console` };
    }});
  }
  if (style === "performance") {
    out.push({ weight: 2.5, test: (p) => {
      const fps = num(p, "max_fps");
      const rt = bool(p, "ray_tracing");
      if (fps === undefined || rt === undefined) return missing("Graphics specification");
      const score = (atLeast(fps, 120) + (rt ? 1 : 0)) / 2;
      return { score, why: score >= 0.8 ? `Up to ${fps} fps${rt ? " with ray tracing" : ""} for graphics-heavy games` : undefined,
        strength: score >= 0.8 ? "High frame rates and ray tracing" : undefined,
        weakness: score < 0.6 ? "Lower graphics ceiling than top-end consoles" : undefined };
    }});
  }
  if (style === "family") {
    out.push({ weight: 2, test: (p) => {
      const ok = p.brandId === "nintendo";
      return { score: ok ? 1 : 0.5, why: ok ? "Strong family and party game lineup" : undefined,
        weakness: ok ? undefined : "Family-game lineup is not specifically confirmed in our dataset" };
    }});
  }
  if (style === "portable") {
    out.push({ weight: 2, test: (p) => {
      const ok = str(p, "console_type") === "Hybrid / handheld";
      return { score: ok ? 1 : 0.2, why: ok ? "Plays on the go" : undefined, weakness: ok ? undefined : "Not a portable console" };
    }});
  }
  if (disc === "yes") {
    out.push({ weight: 1.5, test: (p) => {
      const ok = bool(p, "optical_drive");
      if (ok === undefined) return missing("Disc drive");
      return { score: ok ? 1 : 0.2, why: ok ? "Includes a disc drive" : undefined, weakness: ok ? undefined : "No disc drive (digital only)" };
    }});
  }
  if (storage) {
    const need = Number(storage);
    out.push({ weight: 1, test: (p) => {
      const s = num(p, "storage_gb");
      if (s === undefined) return missing("Storage");
      const score = s >= need ? 1 : 0.5;
      return { score, why: score === 1 ? `${s} GB internal storage` : undefined,
        weakness: score < 1 ? `${s} GB storage fills up quickly with large games` : undefined };
    }});
  }
  return out;
}

function accessoryCriteria(a: Answers): Criterion[] {
  const type = get(a, "type");
  const use = get(a, "use");
  const wireless = get(a, "wireless");
  const capacity = get(a, "capacity");
  const speed = get(a, "speed");
  const out: Criterion[] = [];

  if (type) {
    out.push({ weight: 3, test: (p) => {
      const ok = str(p, "type") === type;
      return { score: ok ? 1 : 0, why: ok ? `${type}, as you asked` : undefined, weakness: ok ? undefined : `This is ${str(p, "type") ?? "a different accessory"}` };
    }});
  }
  if (use === "office" || use === "creative") {
    out.push({ weight: 2, test: (p) => {
      const w = bool(p, "rechargeable");
      const mass = num(p, "weight_g");
      if (w === undefined || mass === undefined) return missing("Battery type or weight");
      const score = ((w ? 1 : 0.5) + (mass <= 150 ? 1 : 0.5)) / 2;
      return { score, why: score >= 0.8 ? `Light (${mass} g) and rechargeable for everyday desk work` : undefined,
        strength: score >= 0.8 ? "Light and rechargeable" : undefined };
    }});
  }
  if (use === "gaming") {
    out.push({ weight: 2.5, test: (p) => {
      const dpi = num(p, "dpi");
      const mass = num(p, "weight_g");
      if (dpi === undefined || mass === undefined) return missing("Sensor DPI or weight");
      const score = (atLeast(dpi, 16000) + (mass <= 80 ? 1 : 0.4)) / 2;
      return { score, why: score >= 0.8 ? `${dpi} DPI sensor and ${mass} g body for quick, precise aiming` : undefined,
        strength: score >= 0.8 ? "Precise sensor and light weight" : undefined,
        weakness: score < 0.6 ? "Heavier or lower-DPI sensor than competitive-focused mice" : undefined };
    }});
  }
  if (use === "creative") {
    out.push({ weight: 1, test: (p) => {
      const dpi = num(p, "dpi");
      if (dpi === undefined) return missing("Sensor DPI");
      return { score: atLeast(dpi, 8000), why: dpi >= 8000 ? "High-precision sensor for detailed work" : undefined };
    }});
  }
  if (wireless === "yes") {
    out.push({ weight: 1.5, test: (p) => {
      const ok = bool(p, "wireless");
      if (ok === undefined) return missing("Wireless");
      return { score: ok ? 1 : 0, why: ok ? "Wireless" : undefined, weakness: ok ? undefined : "Wired only" };
    }});
  }
  if (capacity && capacity !== "any") {
    const need = Number(capacity);
    out.push({ weight: 2, test: (p) => {
      const c = num(p, "capacity_gb");
      if (c === undefined) return missing("Capacity");
      const score = c >= need ? 1 : 0;
      return { score, why: score === 1 ? `${c >= 1000 ? "1 TB" : `${c} GB`} capacity` : undefined,
        weakness: score === 0 ? `${c} GB is below your capacity need` : undefined };
    }});
  }
  if (speed === "fast") {
    out.push({ weight: 1.5, test: (p) => {
      const r = num(p, "read_mbs");
      if (r === undefined) return missing("Read speed");
      const score = atLeast(r, 1000);
      return { score, why: r >= 1000 ? `Read speeds up to ${r} MB/s` : undefined,
        weakness: r < 1000 ? `Read speed of ${r} MB/s is below top portable SSDs` : undefined };
    }});
  }
  return out;
}

export function buildCriteria(categoryId: CategoryId, a: Answers): Criterion[] {
  switch (categoryId) {
    case "smartphones": return smartphoneCriteria(a);
    case "laptops": return laptopCriteria(a);
    case "tablets": return tabletCriteria(a);
    case "smartwatches": return watchCriteria(a);
    case "audio": return audioCriteria(a);
    case "gaming": return gamingCriteria(a);
    case "accessories": return accessoryCriteria(a);
  }
}

// ---- Engine -----------------------------------------------------------------

export function scoreProduct(p: Product, criteria: Criterion[]): RecommendationScore {
  let total = 0;
  let weight = 0;
  const why: string[] = [];
  const strengths: string[] = [];
  const weaknesses: string[] = [];
  for (const c of criteria) {
    const r = c.test(p);
    total += r.score * c.weight;
    weight += c.weight;
    if (r.why && r.score >= 0.75) why.push(r.why);
    if (r.strength && r.score >= 0.75) strengths.push(r.strength);
    if (r.weakness && r.score < 0.6) weaknesses.push(r.weakness);
  }
  const matchPercent = weight ? Math.round((total / weight) * 100) : 0;
  return {
    productId: p.id,
    matchPercent,
    why: why.slice(0, 4),
    strengths: [...new Set(strengths)].slice(0, 4),
    weaknesses: [...new Set(weaknesses)].slice(0, 4),
    withinBudget: true,
  };
}

/**
 * Recommend up to three products in a category. Only products whose starting price
 * is within the budget are considered. If fewer than three qualify, the result says so.
 */
export function recommend(categoryId: CategoryId, answers: Answers, products: Product[]): RecommendationResult {
  const budgetMax = Number(get(answers, "budget") ?? Number.POSITIVE_INFINITY);
  const inCategory = products.filter((p) => p.categoryId === categoryId);
  // A budget can only be checked against verified prices. When the category has none, the budget is not
  // applied (no product is excluded or ranked by price) and the result says so. No price is ever estimated.
  const pricedCount = inCategory.filter((p) => hasVerifiedPrice(p)).length;
  const budgetChecked = Number.isFinite(budgetMax) && pricedCount > 0;
  const budgetNotApplied = Number.isFinite(budgetMax) && pricedCount === 0;
  const afterBudget = inCategory.filter(
    (p) =>
      !budgetChecked ||
      (p.startingPriceINR !== null && p.startingPriceINR <= budgetMax)
  );
  if (afterBudget.length === 0) {
    return {
      ok: false,
      message: `No ${categoryId} in our catalogue start at or below your budget. Try a higher budget or browse the category directly.`,
      results: [],
    };
  }
  // Explicit constraints are eligibility rules. Unknown data fails them too, because the visitor asked for it.
  const checks = explicitChecks(categoryId, answers);
  const candidates = afterBudget.filter((p) => checks.every((c) => c.check(p) === "pass"));
  if (candidates.length === 0) {
    return {
      ok: false,
      message: `No ${categoryId} in our catalogue match your ${checks.map((c) => c.label).join(" and ")} preference. Try a different preference or browse the category directly.`,
      results: [],
    };
  }
  const excludedByConstraint = afterBudget.length - candidates.length;
  const criteria = buildCriteria(categoryId, answers);
  if (budgetChecked && budgetMax > 0) {
    // Value within the stated budget: products well under the ceiling score higher. Only a
    // verified price is compared. Candidates above were already limited to products with one.
    criteria.push({
      weight: 0.7,
      test: (p) => {
        if (p.startingPriceINR === null) return { score: 0.4 };
        const price = p.startingPriceINR;
        const headroom = Math.max(0, Math.min(1, (budgetMax - price) / budgetMax));
        const score = 0.4 + 0.6 * headroom;
        return {
          score,
          why: score >= 0.75 ? "Comfortably within your budget" : undefined,
          strength: score >= 0.75 ? "Good value within your budget" : undefined,
        };
      },
    });
  }
  const scored = candidates
    .map((p) => scoreProduct(p, criteria))
    .sort((a, b) => b.matchPercent - a.matchPercent || popularity(products, a.productId) - popularity(products, b.productId));
  const top = scored.slice(0, 3);
  const notes: string[] = [];
  if (excludedByConstraint > 0) {
    notes.push(`${excludedByConstraint} ${excludedByConstraint === 1 ? "product was" : "products were"} left out because ${excludedByConstraint === 1 ? "it does" : "they do"} not match your ${checks.map((c) => c.label).join(" and ")} preference or the data cannot confirm it.`);
  }
  if (budgetNotApplied) {
    notes.push(`Your budget was not applied: verified prices are not published for ${categoryId} yet. These matches are ranked on specifications only.`);
  }
  if (top.length < 3) {
    notes.push(`Only ${top.length} ${top.length === 1 ? "product" : "products"} in our catalogue fit your answers in this category. We are showing ${top.length === 1 ? "it" : "them"} rather than padding the list.`);
  }
  return { ok: true, message: notes.length ? notes.join(" ") : undefined, results: top };
}

function popularity(products: Product[], id: string): number {
  return products.find((p) => p.id === id)?.popularityRank ?? 999;
}
