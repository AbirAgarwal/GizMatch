import type { CategoryId } from "@/types";

export type Answers = Record<string, string | string[] | undefined>;

export interface QuestionOption {
  value: string;
  label: string;
  hint?: string;
}

export interface Question {
  id: string;
  prompt: string;
  help?: string;
  /** single: pick one. multi: pick many. budget: maximum budget in INR. brand: multi from category brands. */
  kind: "single" | "multi" | "budget" | "brand";
  optional?: boolean;
  options?: QuestionOption[];
  /** Conditional questions are shown only when this returns true. */
  showIf?: (a: Answers) => boolean;
}

export interface CategoryQuestionnaire {
  categoryId: CategoryId;
  intro: string;
  questions: Question[];
}

const ANY = { value: "any", label: "No preference" };

function budgetOptions(points: [number, string][]): QuestionOption[] {
  return points.map(([v, label]) => ({ value: String(v), label }));
}

const ONE_CRORE = 1_000_000_000;

export const QUESTIONNAIRES: Record<CategoryId, CategoryQuestionnaire> = {
  smartphones: {
    categoryId: "smartphones",
    intro: "Tell me how you use your phone and I will shortlist the three best fits from our catalogue.",
    questions: [
      { id: "budget", kind: "budget", prompt: "What is your budget?", help: "Maximum you would spend on the phone.",
        options: budgetOptions([[30000, "Under ₹30,000"], [50000, "₹30,000 – ₹50,000"], [80000, "₹50,000 – ₹80,000"], [120000, "₹80,000 – ₹1,20,000"], [ONE_CRORE, "No limit"]]) },
      { id: "purpose", kind: "single", prompt: "What will you mainly use the phone for?",
        options: [
          { value: "everyday", label: "Calls, social and everyday apps" },
          { value: "camera", label: "Photography and video" },
          { value: "gaming", label: "Mobile gaming" },
          { value: "work", label: "Work and multitasking" },
        ] },
      { id: "priority", kind: "single", prompt: "What matters most to you?",
        options: [
          { value: "camera", label: "Camera" },
          { value: "battery", label: "Battery" },
          { value: "performance", label: "Performance" },
          { value: "gaming", label: "Gaming" },
          { value: "overall", label: "Overall experience" },
        ] },
      { id: "screen", kind: "single", prompt: "Preferred screen size?",
        options: [
          { value: "compact", label: "Compact (under 6.2 in)" },
          { value: "medium", label: "Medium (6.2 – 6.5 in)" },
          { value: "large", label: "Large (6.5 in and above)" },
          ANY,
        ] },
      { id: "brands", kind: "brand", optional: true, prompt: "Any preferred brands?", help: "Optional. Select one or more, or skip." },
      { id: "os", kind: "single", prompt: "Android or iOS?",
        options: [{ value: "Android", label: "Android" }, { value: "iOS", label: "iOS" }, ANY] },
      { id: "battery_expectation", kind: "single", prompt: "What are your battery expectations?",
        options: [
          { value: "day", label: "Lasts a full day with heavy use" },
          { value: "two_day", label: "Two days with moderate use" },
          ANY,
        ] },
      { id: "refresh", kind: "single", optional: true, prompt: "Do you need a high refresh-rate display (120 Hz) for games?",
        showIf: (a) => a.purpose === "gaming" || a.priority === "gaming",
        options: [{ value: "yes", label: "Yes, 120 Hz or above" }, { value: "no", label: "Not important" }] },
      { id: "fiveg", kind: "single", optional: true, prompt: "Is 5G support essential?",
        options: [{ value: "yes", label: "Yes, required" }, { value: "no", label: "Not essential" }] },
    ],
  },
  laptops: {
    categoryId: "laptops",
    intro: "A few questions about how you work and play, and I will match you to the right laptops.",
    questions: [
      { id: "budget", kind: "budget", prompt: "What is your budget?",
        options: budgetOptions([[50000, "Under ₹50,000"], [100000, "₹50,000 – ₹1,00,000"], [150000, "₹1,00,000 – ₹1,50,000"], [250000, "₹1,50,000 – ₹2,50,000"], [ONE_CRORE, "No limit"]]) },
      { id: "purpose", kind: "single", prompt: "What is your main purpose?",
        options: [
          { value: "coding", label: "Coding and development" },
          { value: "studying", label: "Studying and note-taking" },
          { value: "office", label: "Office and browsing" },
          { value: "editing", label: "Photo and video editing" },
          { value: "gaming", label: "Gaming" },
          { value: "general", label: "General use" },
        ] },
      { id: "processor", kind: "single", prompt: "Preferred processor?",
        options: [{ value: "Intel", label: "Intel" }, { value: "AMD", label: "AMD" }, { value: "Apple", label: "Apple silicon" }, ANY] },
      { id: "ram", kind: "single", prompt: "How much RAM do you need?",
        options: [{ value: "8", label: "8 GB is fine" }, { value: "16", label: "16 GB" }, { value: "32", label: "32 GB or more" }, ANY] },
      { id: "storage", kind: "single", prompt: "How much storage do you need?",
        options: [{ value: "256", label: "256 GB is enough" }, { value: "512", label: "512 GB" }, { value: "1000", label: "1 TB or more" }, ANY] },
      { id: "graphics", kind: "single", prompt: "Graphics requirements?", help: "Needed for gaming and heavy video editing.",
        showIf: (a) => a.purpose === "gaming" || a.purpose === "editing",
        options: [
          { value: "dedicated", label: "Dedicated graphics card required" },
          { value: "integrated", label: "Integrated graphics are fine" },
        ] },
      { id: "battery_expectation", kind: "single", prompt: "Battery expectations?",
        options: [{ value: "all_day", label: "All-day, unplugged" }, { value: "moderate", label: "A few hours is fine" }, ANY] },
      { id: "portability", kind: "single", prompt: "Portability preference?",
        options: [
          { value: "light", label: "Very light (under 1.5 kg)" },
          { value: "standard", label: "Standard (up to 1.8 kg)" },
          { value: "any", label: "Weight does not matter" },
        ] },
      { id: "os", kind: "single", optional: true, prompt: "Operating system?",
        options: [{ value: "Windows 11", label: "Windows" }, { value: "macOS", label: "macOS" }, ANY] },
    ],
  },
  tablets: {
    categoryId: "tablets",
    intro: "Let's find the tablet that fits how you read, draw, study or work.",
    questions: [
      { id: "budget", kind: "budget", prompt: "What is your budget?",
        options: budgetOptions([[30000, "Under ₹30,000"], [60000, "₹30,000 – ₹60,000"], [100000, "₹60,000 – ₹1,00,000"], [ONE_CRORE, "No limit"]]) },
      { id: "purpose", kind: "single", prompt: "What will you mainly use it for?",
        options: [
          { value: "reading", label: "Reading, video and browsing" },
          { value: "notes", label: "Notes and drawing" },
          { value: "work", label: "Work and multitasking" },
          { value: "study", label: "School or study" },
        ] },
      { id: "stylus", kind: "single", prompt: "Do you need stylus support?",
        showIf: (a) => a.purpose === "notes" || a.purpose === "study",
        options: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }] },
      { id: "keyboard", kind: "single", prompt: "Do you want keyboard support?",
        showIf: (a) => a.purpose === "work",
        options: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }] },
      { id: "os", kind: "single", prompt: "Preferred operating system?",
        options: [{ value: "iPadOS", label: "iPadOS" }, { value: "Android", label: "Android" }, ANY] },
      { id: "storage", kind: "single", prompt: "Storage needed?",
        options: [{ value: "128", label: "128 GB is enough" }, { value: "256", label: "256 GB or more" }, ANY] },
      { id: "cellular", kind: "single", optional: true, prompt: "Do you need a cellular (5G/LTE) option?",
        options: [{ value: "yes", label: "Yes" }, { value: "no", label: "No" }] },
    ],
  },
  smartwatches: {
    categoryId: "smartwatches",
    intro: "A smartwatch only works well with the right phone and the right features. Let's check both.",
    questions: [
      { id: "budget", kind: "budget", prompt: "What is your budget?",
        options: budgetOptions([[15000, "Under ₹15,000"], [30000, "₹15,000 – ₹30,000"], [50000, "₹30,000 – ₹50,000"], [ONE_CRORE, "No limit"]]) },
      { id: "phone", kind: "single", prompt: "Which phone will you pair it with?",
        options: [{ value: "iPhone", label: "iPhone" }, { value: "Android", label: "Android" }, { value: "Both", label: "Both / not sure" }] },
      { id: "purpose", kind: "single", prompt: "What will you mainly use it for?",
        options: [
          { value: "fitness", label: "Fitness, running and workouts" },
          { value: "health", label: "Health monitoring" },
          { value: "daily", label: "Notifications, payments and everyday use" },
        ] },
      { id: "gps", kind: "single", prompt: "Do you need built-in GPS for outdoor activities?",
        options: [{ value: "yes", label: "Yes" }, { value: "no", label: "Not needed" }] },
      { id: "battery", kind: "single", prompt: "Battery expectations?",
        options: [
          { value: "multi_day", label: "Multiple days" },
          { value: "daily", label: "A day is fine" },
          ANY,
        ] },
      { id: "ecg", kind: "single", optional: true, prompt: "Do you want ECG or blood oxygen (SpO2) sensors?",
        showIf: (a) => a.purpose === "health",
        options: [{ value: "yes", label: "Yes, both" }, { value: "no", label: "Not important" }] },
      { id: "brands", kind: "brand", optional: true, prompt: "Any preferred brands?" },
    ],
  },
  audio: {
    categoryId: "audio",
    intro: "Earbuds or headphones? Tell me where you listen and I will compare the options.",
    questions: [
      { id: "budget", kind: "budget", prompt: "What is your budget?",
        options: budgetOptions([[5000, "Under ₹5,000"], [10000, "₹5,000 – ₹10,000"], [25000, "₹10,000 – ₹25,000"], [ONE_CRORE, "No limit"]]) },
      { id: "type", kind: "single", prompt: "Earbuds or headphones?",
        options: [{ value: "In-ear", label: "Earbuds (in-ear)" }, { value: "Over-ear", label: "Over-ear headphones" }, ANY] },
      { id: "use", kind: "single", prompt: "Where will you mostly use them?",
        options: [
          { value: "commute", label: "Commuting and travel" },
          { value: "work", label: "Calls and work" },
          { value: "music", label: "Music and movies" },
          { value: "workout", label: "Workouts" },
        ] },
      { id: "anc", kind: "single", prompt: "Do you need active noise cancelling?",
        options: [{ value: "yes", label: "Yes" }, { value: "no", label: "Not needed" }] },
      { id: "ldac", kind: "single", optional: true, prompt: "Do you want high-resolution Bluetooth audio (LDAC)?",
        showIf: (a) => a.use === "music",
        options: [{ value: "yes", label: "Yes" }, { value: "no", label: "Not important" }] },
      { id: "battery", kind: "single", prompt: "Battery expectations?",
        options: [{ value: "long", label: "Long, 20+ hours total" }, ANY] },
    ],
  },
  gaming: {
    categoryId: "gaming",
    intro: "Consoles are about the games you want to play. Let's narrow down the platform first.",
    questions: [
      { id: "budget", kind: "budget", prompt: "What is your budget?",
        options: budgetOptions([[15000, "Under ₹15,000"], [30000, "₹15,000 – ₹30,000"], [50000, "₹30,000 – ₹50,000"], [ONE_CRORE, "No limit"]]) },
      { id: "platform", kind: "single", prompt: "What kind of console?",
        options: [
          { value: "Home console", label: "Home console on a TV" },
          { value: "Hybrid / handheld", label: "Portable and TV (hybrid)" },
          ANY,
        ] },
      { id: "play_style", kind: "single", prompt: "What do you mostly play?",
        options: [
          { value: "performance", label: "Action, shooters and graphics-heavy games" },
          { value: "family", label: "Family and party games" },
          { value: "portable", label: "Portable and casual play" },
        ] },
      { id: "disc", kind: "single", optional: true, prompt: "Do you want a disc drive for physical games?",
        showIf: (a) => a.platform !== "Hybrid / handheld",
        options: [{ value: "yes", label: "Yes" }, { value: "no", label: "Digital is fine" }] },
      { id: "storage", kind: "single", prompt: "How much internal storage do you need?",
        options: [{ value: "512", label: "512 GB or more" }, { value: "64", label: "Basic is fine" }, ANY] },
    ],
  },
  accessories: {
    categoryId: "accessories",
    intro: "Tell me what you need the accessory for and I will suggest the best matches.",
    questions: [
      { id: "budget", kind: "budget", prompt: "What is your budget?",
        options: budgetOptions([[5000, "Under ₹5,000"], [10000, "₹5,000 – ₹10,000"], [25000, "₹10,000 – ₹25,000"], [ONE_CRORE, "No limit"]]) },
      { id: "type", kind: "single", prompt: "What are you looking for?",
        options: [{ value: "Mouse", label: "A mouse" }, { value: "External SSD", label: "An external SSD" }] },
      { id: "use", kind: "single", prompt: "Mainly for?", showIf: (a) => a.type === "Mouse",
        options: [
          { value: "office", label: "Office and productivity" },
          { value: "gaming", label: "Gaming" },
          { value: "creative", label: "Design and creative work" },
        ] },
      { id: "wireless", kind: "single", prompt: "Wireless or wired?", showIf: (a) => a.type === "Mouse",
        options: [{ value: "yes", label: "Wireless" }, { value: "no", label: "Wired is fine" }, ANY] },
      { id: "capacity", kind: "single", prompt: "How much capacity do you need?", showIf: (a) => a.type === "External SSD",
        options: [{ value: "512", label: "512 GB or more" }, { value: "1000", label: "1 TB or more" }, ANY] },
      { id: "speed", kind: "single", prompt: "Is fast transfer speed important?", showIf: (a) => a.type === "External SSD",
        options: [{ value: "fast", label: "Yes, as fast as possible" }, { value: "normal", label: "Standard speed is fine" }] },
    ],
  },
};

export function visibleQuestions(q: CategoryQuestionnaire, answers: Answers): Question[] {
  return q.questions.filter((question) => !question.showIf || question.showIf(answers));
}
