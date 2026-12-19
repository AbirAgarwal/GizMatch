import type { CategoryId, FilterDefinition, Product, SpecValue } from "@/types";

export interface SpecField {
  key: string;
  label: string;
  unit?: string;
}

export interface SpecGroup {
  title: string;
  fields: SpecField[];
}

export interface CategoryConfig {
  id: CategoryId;
  filters: FilterDefinition[];
  specGroups: SpecGroup[];
}

const spec =
  (key: string) =>
  (p: Product): SpecValue | undefined =>
    p.specs[key] ?? undefined;

/** Minimum-threshold filter: keeps products whose value is at least the selected number. */
function minFilter(key: string, label: string, options: number[], unit?: string): FilterDefinition {
  return {
    key,
    label,
    type: "range",
    get: spec(key),
    unit,
    options: options.map((v) => ({ value: v, label: `${v}${unit ? ` ${unit}` : ""}+` })),
  };
}

function selectFilter(key: string, label: string, values: { value: string; label?: string }[]): FilterDefinition {
  return {
    key,
    label,
    type: "select",
    get: spec(key),
    options: values.map((v) => ({ value: v.value, label: v.label ?? v.value })),
  };
}

function boolFilter(key: string, label: string): FilterDefinition {
  return { key, label, type: "boolean", get: spec(key) };
}

export const CATEGORY_CONFIG: Record<CategoryId, CategoryConfig> = {
  smartphones: {
    id: "smartphones",
    filters: [
      minFilter("ram_gb", "RAM", [6, 8, 12, 16], "GB"),
      minFilter("storage_gb", "Storage", [128, 256, 512], "GB"),
      selectFilter("processor_family", "Processor", [
        { value: "Apple" }, { value: "Snapdragon" }, { value: "Tensor" }, { value: "Exynos" }, { value: "MediaTek" },
      ]),
      minFilter("main_camera_mp", "Main camera", [48, 50, 200], "MP"),
      minFilter("battery_mah", "Battery", [4000, 4500, 5000, 6000], "mAh"),
      minFilter("display_in", "Display size", [6, 6.2, 6.5, 6.7], "in"),
      boolFilter("has_5g", "5G support"),
      selectFilter("os", "Operating system", [{ value: "Android" }, { value: "iOS" }]),
    ],
    specGroups: [
      { title: "Display", fields: [
        { key: "display_in", label: "Screen size", unit: "in" },
        { key: "display_type", label: "Panel type" },
        { key: "refresh_hz", label: "Refresh rate", unit: "Hz" },
      ]},
      { title: "Processor & memory", fields: [
        { key: "processor", label: "Processor" },
        { key: "ram_gb", label: "RAM", unit: "GB" },
        { key: "storage_gb", label: "Storage (base)", unit: "GB" },
      ]},
      { title: "Camera", fields: [{ key: "main_camera_mp", label: "Main camera", unit: "MP" }]},
      { title: "Battery & charging", fields: [
        { key: "battery_mah", label: "Battery", unit: "mAh" },
        { key: "charging_w", label: "Wired charging", unit: "W" },
        { key: "wireless_charging", label: "Wireless charging" },
      ]},
      { title: "Connectivity & software", fields: [
        { key: "has_5g", label: "5G" },
        { key: "os", label: "Operating system" },
      ]},
      { title: "Build", fields: [
        { key: "weight_g", label: "Weight", unit: "g" },
        { key: "ip_rating", label: "Water & dust rating" },
      ]},
    ],
  },
  laptops: {
    id: "laptops",
    filters: [
      minFilter("ram_gb", "RAM", [8, 16, 32], "GB"),
      minFilter("storage_gb", "Storage", [256, 512, 1000], "GB"),
      selectFilter("processor_brand", "Processor brand", [
        { value: "Intel" }, { value: "AMD" }, { value: "Apple" },
      ]),
      boolFilter("dedicated_gpu", "Dedicated graphics"),
      minFilter("display_in", "Display size", [13, 14, 15], "in"),
      minFilter("refresh_hz", "Refresh rate", [60, 120, 165], "Hz"),
      selectFilter("os", "Operating system", [{ value: "Windows 11" }, { value: "macOS" }]),
      selectFilter("laptop_type", "Laptop type", [
        { value: "Ultraportable" }, { value: "Everyday" }, { value: "Gaming" },
      ]),
    ],
    specGroups: [
      { title: "Processor & graphics", fields: [
        { key: "processor", label: "Processor" },
        { key: "graphics", label: "Graphics" },
        { key: "dedicated_gpu", label: "Dedicated GPU" },
      ]},
      { title: "Memory & storage", fields: [
        { key: "ram_gb", label: "RAM", unit: "GB" },
        { key: "storage_gb", label: "Storage", unit: "GB" },
      ]},
      { title: "Display", fields: [
        { key: "display_in", label: "Screen size", unit: "in" },
        { key: "display_type", label: "Panel type" },
        { key: "refresh_hz", label: "Refresh rate", unit: "Hz" },
        { key: "touchscreen", label: "Touchscreen" },
      ]},
      { title: "Battery", fields: [{ key: "battery_wh", label: "Battery capacity", unit: "Wh" }]},
      { title: "Build & software", fields: [
        { key: "weight_kg", label: "Weight", unit: "kg" },
        { key: "os", label: "Operating system" },
        { key: "laptop_type", label: "Laptop type" },
        { key: "backlit_keyboard", label: "Backlit keyboard" },
      ]},
    ],
  },
  tablets: {
    id: "tablets",
    filters: [
      minFilter("ram_gb", "RAM", [6, 8], "GB"),
      minFilter("storage_gb", "Storage", [128, 256], "GB"),
      minFilter("display_in", "Display size", [10, 11], "in"),
      selectFilter("os", "Operating system", [{ value: "iPadOS" }, { value: "Android" }]),
      boolFilter("stylus_support", "Stylus support"),
      boolFilter("keyboard_support", "Keyboard support"),
      boolFilter("cellular_available", "Cellular (5G/LTE) option"),
    ],
    specGroups: [
      { title: "Display", fields: [
        { key: "display_in", label: "Screen size", unit: "in" },
        { key: "display_type", label: "Panel type" },
        { key: "refresh_hz", label: "Refresh rate", unit: "Hz" },
      ]},
      { title: "Performance", fields: [
        { key: "processor", label: "Processor" },
        { key: "ram_gb", label: "RAM", unit: "GB" },
        { key: "storage_gb", label: "Storage", unit: "GB" },
      ]},
      { title: "Accessories & connectivity", fields: [
        { key: "stylus_support", label: "Stylus support" },
        { key: "keyboard_support", label: "Keyboard support" },
        { key: "cellular_available", label: "Cellular option" },
      ]},
      { title: "Build & software", fields: [
        { key: "weight_g", label: "Weight", unit: "g" },
        { key: "os", label: "Operating system" },
      ]},
    ],
  },
  smartwatches: {
    id: "smartwatches",
    filters: [
      minFilter("battery_life_hours", "Battery life", [24, 48, 168], "h"),
      boolFilter("gps", "GPS"),
      boolFilter("ecg", "ECG"),
      boolFilter("spo2", "Blood oxygen (SpO2)"),
      selectFilter("compatibility", "Phone compatibility", [
        { value: "iPhone" }, { value: "Android" }, { value: "Both" },
      ]),
      boolFilter("always_on_display", "Always-on display"),
    ],
    specGroups: [
      { title: "Display", fields: [
        { key: "display_in", label: "Screen size", unit: "in" },
        { key: "display_type", label: "Panel type" },
        { key: "always_on_display", label: "Always-on display" },
      ]},
      { title: "Battery & health", fields: [
        { key: "battery_life_hours", label: "Battery life (typical)", unit: "h" },
        { key: "gps", label: "GPS" },
        { key: "ecg", label: "ECG" },
        { key: "spo2", label: "Blood oxygen (SpO2)" },
        { key: "health_tracking", label: "Health tracking" },
      ]},
      { title: "Compatibility & build", fields: [
        { key: "compatibility", label: "Works with" },
        { key: "os", label: "Operating system" },
        { key: "water_resistance_atm", label: "Water resistance", unit: "ATM" },
      ]},
    ],
  },
  audio: {
    id: "audio",
    filters: [
      selectFilter("type", "Type", [{ value: "In-ear" }, { value: "Over-ear" }]),
      boolFilter("anc", "Active noise cancelling"),
      minFilter("battery_hours", "Battery life", [6, 20, 30], "h"),
      boolFilter("ldac", "LDAC codec"),
      boolFilter("multipoint", "Multipoint"),
      boolFilter("usb_c", "USB-C charging"),
    ],
    specGroups: [
      { title: "Type & sound", fields: [
        { key: "type", label: "Type" },
        { key: "ldac", label: "LDAC codec" },
        { key: "spatial_audio", label: "Spatial audio" },
      ]},
      { title: "Noise & comfort", fields: [
        { key: "anc", label: "Active noise cancelling" },
        { key: "weight_g", label: "Weight", unit: "g" },
      ]},
      { title: "Battery & connectivity", fields: [
        { key: "battery_hours", label: "Battery life (claimed)", unit: "h" },
        { key: "bluetooth", label: "Bluetooth" },
        { key: "multipoint", label: "Multipoint" },
        { key: "usb_c", label: "USB-C" },
        { key: "water_resistance", label: "Water resistance" },
      ]},
    ],
  },
  gaming: {
    id: "gaming",
    filters: [
      selectFilter("console_type", "Console type", [{ value: "Home console" }, { value: "Hybrid / handheld" }]),
      minFilter("storage_gb", "Storage", [64, 512, 1000], "GB"),
      boolFilter("optical_drive", "Disc drive"),
      boolFilter("ray_tracing", "Ray tracing"),
      minFilter("max_fps", "Max frame rate", [60, 120], "fps"),
    ],
    specGroups: [
      { title: "Console", fields: [
        { key: "console_type", label: "Type" },
        { key: "storage_gb", label: "Internal storage", unit: "GB" },
        { key: "optical_drive", label: "Disc drive" },
        { key: "wifi", label: "Wi-Fi" },
      ]},
      { title: "Graphics & output", fields: [
        { key: "max_resolution", label: "Max resolution" },
        { key: "max_fps", label: "Max frame rate", unit: "fps" },
        { key: "ray_tracing", label: "Ray tracing" },
      ]},
      { title: "Build", fields: [{ key: "weight_kg", label: "Weight", unit: "kg" }]},
    ],
  },
  accessories: {
    id: "accessories",
    filters: [
      selectFilter("type", "Accessory type", [{ value: "Mouse" }, { value: "External SSD" }]),
      boolFilter("wireless", "Wireless"),
      boolFilter("rechargeable", "Rechargeable"),
      minFilter("dpi", "Sensor DPI", [8000, 16000, 32000]),
      minFilter("capacity_gb", "Capacity", [512, 1000], "GB"),
    ],
    specGroups: [
      { title: "Type & connectivity", fields: [
        { key: "type", label: "Type" },
        { key: "connectivity", label: "Connectivity" },
        { key: "wireless", label: "Wireless" },
        { key: "rechargeable", label: "Rechargeable" },
      ]},
      { title: "Performance", fields: [
        { key: "dpi", label: "Sensor DPI" },
        { key: "capacity_gb", label: "Capacity", unit: "GB" },
        { key: "read_mbs", label: "Read speed", unit: "MB/s" },
        { key: "interface", label: "Interface" },
      ]},
      { title: "Build", fields: [{ key: "weight_g", label: "Weight", unit: "g" }]},
    ],
  },
};

export function getCategoryConfig(id: CategoryId): CategoryConfig {
  return CATEGORY_CONFIG[id];
}

/** Common filters every category offers. Brand, status and rating are handled in the filter engine. */
export const SORT_OPTIONS = [
  { value: "popularity", label: "Popularity" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "price-desc", label: "Price: high to low" },
  { value: "newest", label: "Newest" },
  { value: "rating", label: "Highest rated" },
] as const;

export type SortValue = (typeof SORT_OPTIONS)[number]["value"];
