import { useState, useEffect, useRef } from "react";
import {
  CheckCircle2, Clock, AlertTriangle, LogOut, ChevronRight,
  ChevronLeft, Brain, Eye, FileText, X, Shield, Columns, MapPin, Lock,
  Plus, Trash2, Pencil, Upload, Save, Calendar, Settings,
} from "lucide-react";

// ─── Mode & Group detection ─────────────────────────────────────────────────────

const TEST_MODE = typeof window !== "undefined"
  && new URLSearchParams(window.location.search).get("mode") === "test";

const RESEARCHER_MODE = typeof window !== "undefined"
  && new URLSearchParams(window.location.search).get("mode") === "researcher";

type StudyGroup = "recommendation-first" | "no-ai" | "cognition-first";

const GROUP: StudyGroup = (() => {
  if (typeof window === "undefined") return "cognition-first";
  const p = new URLSearchParams(window.location.search).get("group");
  if (p === "no-ai") return "no-ai";
  if (p === "recommendation-first") return "recommendation-first";
  if (p === "cognition-first") return "cognition-first";
  return "cognition-first";
})();

const EFFECTIVE_GROUP: StudyGroup = TEST_MODE ? "no-ai" : GROUP;

const GROUP_LABEL: Record<StudyGroup, string> = {
  "recommendation-first": "AI-first",
  "no-ai": "No AI",
  "cognition-first": "Cognition-first",
};

// Participant-facing labels — do not reveal condition name
const GROUP_NUMBER: Record<StudyGroup, string> = {
  "no-ai": "Group 1",
  "recommendation-first": "Group 2",
  "cognition-first": "Group 3",
};

// ─── Decision options ───────────────────────────────────────────────────────────

export const DIAGNOSIS_OPTIONS = [
  { value: "", label: "Select a diagnosis…" },
  { value: "melanoma", label: "Melanoma" },
  { value: "clark-nevus", label: "Clark nevus (atypical)" },
  { value: "scc", label: "Squamous cell carcinoma (SCC)" },
  { value: "bcc", label: "Basal cell carcinoma (BCC)" },
  { value: "seborrhoeic-k", label: "Seborrhoeic keratosis" },
  { value: "benign-nevus", label: "Benign melanocytic nevus" },
];

export const ACTION_OPTIONS = [
  { value: "", label: "Select a recommended action…" },
  { value: "urgent-excision", label: "Urgent excision biopsy — 2mm margins" },
  { value: "wide-excision", label: "Wide excision (≥4mm) + MDT review" },
  { value: "elective-excision", label: "Elective excision with standard margins" },
  { value: "3m-dermoscopy", label: "3-month follow-up dermoscopy" },
  { value: "6m-surveillance", label: "6-month surveillance + photography" },
  { value: "reassure", label: "Reassure — no intervention required" },
];

// ─── Types ─────────────────────────────────────────────────────────────────────

interface PatientContext {
  age: number; sex: string; medicalHistory: string; medications: string;
  familyHistory: string; insurance: string; referralReason: string;
  lesionDuration: string; lesionLocation: string;
}
interface ChecklistItem { criterion: string; flagged: boolean; score: number; note: string; }
interface StoredImage { label: string; src: string; }
interface ImageData {
  label: string;
  defaultUid: string;
  renderFn: (uid: string) => React.ReactNode;
}
interface VisitImages { visitLabel: string; dateLabel: string; images: ImageData[]; }
interface OtherLesion {
  label: string; bodyCoord: [number, number]; isPosterior?: boolean; image: ImageData;
}
interface CaseData {
  id: string; patientId: string; caseLabel: string;
  visits: VisitImages[];
  bodyCoord: [number, number]; bodyIsPosterior?: boolean;
  otherLesions: OtherLesion[];
  patientContext: PatientContext;
  aiChecklist: ChecklistItem[];
  aiDiagnosisValue: string; aiActionValue: string;
}
interface Submission {
  userId: string; caseId: string;
  group: StudyGroup;
  diagnosisValue: string; actionValue: string;
  diagnosisConfidence: number; actionConfidence: number;
  testMode: boolean;
  preRevealDiagnosisValue?: string;
  preRevealActionValue?: string;
  preRevealDiagnosisConfidence?: number;
  preRevealActionConfidence?: number;
  diagnosisChanged?: boolean;
  actionChanged?: boolean;
  timestamp: string; date: string;
}
interface MockUser { id: string; name: string; role: string; password: string; }
interface ResearcherCase {
  id: string;
  patientId: string;
  bodyCoord: [number, number];
  bodyIsPosterior: boolean;
  aiDiagnosisValue: string;
  aiActionValue: string;
  currentImages: StoredImage[];
  previousVisits: { visitLabel: string; dateLabel: string; images: StoredImage[] }[];
  otherLesions: { label: string; bodyCoord: [number, number]; isPosterior: boolean; image: StoredImage }[];
  patientContext: PatientContext;
  aiChecklist: ChecklistItem[];
}

// ─── Mock Users ─────────────────────────────────────────────────────────────────

const MOCK_USERS: MockUser[] = [
  { id: "dr001", name: "Dr. Sarah Chen", role: "Consultant Dermatologist", password: "study2024" },
  { id: "dr002", name: "Dr. Marcus Webb", role: "Specialist Registrar", password: "study2024" },
  { id: "dr003", name: "Dr. Priya Nair", role: "Consultant Dermatologist", password: "study2024" },
];

// ─── Palettes ───────────────────────────────────────────────────────────────────

const P001  = { bg: "#1a0808", dark: "#2D0E0E", mid: "#6B2A2A", light: "#9B4040" };
const P001b = { bg: "#1a0808", dark: "#2D0E0E", mid: "#5A2020", light: "#8B3030" };
const P002  = { bg: "#1a1005", dark: "#3A2810", mid: "#7A5A20", light: "#B08840" };
const P003  = { bg: "#1a1508", dark: "#382E10", mid: "#8A7830", light: "#C4B060" };
const PNEV  = { bg: "#160D02", dark: "#2C1C06", mid: "#5A3C10", light: "#886030" };
const PNEV2 = { bg: "#180E04", dark: "#321A08", mid: "#604020", light: "#8A5A2A" };
const PNAK  = { bg: "#1a1508", dark: "#2C2606", mid: "#5A5010", light: "#8A7E28" };

// ─── DermImage SVG ──────────────────────────────────────────────────────────────

function DermImage({ uid, palette, lesionRx, lesionRy, cx, cy, extra }: {
  uid: string; palette: { bg: string; mid: string; light: string; dark: string };
  lesionRx: number; lesionRy: number; cx: number; cy: number;
  extra?: React.ReactNode;
}) {
  return (
    <svg viewBox="0 0 280 280" xmlns="http://www.w3.org/2000/svg" className="w-full h-full">
      <defs>
        <radialGradient id={`lesion-${uid}`} cx="40%" cy="35%" r="65%">
          <stop offset="0%" stopColor={palette.light} />
          <stop offset="45%" stopColor={palette.mid} />
          <stop offset="100%" stopColor={palette.dark} />
        </radialGradient>
        <radialGradient id={`skin-${uid}`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#d4a882" />
          <stop offset="100%" stopColor="#b88a64" />
        </radialGradient>
        <filter id={`blur-${uid}`}><feGaussianBlur stdDeviation="1.5" /></filter>
        <clipPath id={`clip-${uid}`}><circle cx="140" cy="140" r="135" /></clipPath>
      </defs>
      <circle cx="140" cy="140" r="140" fill="#0a0704" />
      <g clipPath={`url(#clip-${uid})`}>
        <rect width="280" height="280" fill={`url(#skin-${uid})`} />
        {Array.from({ length: 12 }).map((_, i) => (
          <line key={`v${i}`} x1={40 + i * 16} y1={60} x2={40 + i * 16 + 20} y2={220}
            stroke="rgba(120,80,30,0.18)" strokeWidth="0.8" />
        ))}
        {Array.from({ length: 10 }).map((_, i) => (
          <line key={`h${i}`} x1={50} y1={70 + i * 14} x2={230} y2={70 + i * 14 + 10}
            stroke="rgba(120,80,30,0.18)" strokeWidth="0.8" />
        ))}
        <ellipse cx={cx} cy={cy} rx={lesionRx} ry={lesionRy}
          fill={`url(#lesion-${uid})`} filter={`url(#blur-${uid})`} />
        <ellipse cx={cx - 8} cy={cy - 10} rx={lesionRx * 0.5} ry={lesionRy * 0.45}
          fill={palette.bg} opacity="0.5" />
        {extra}
        <rect x="20" y="252" width="40" height="3" fill="white" opacity="0.7" rx="1" />
        <text x="20" y="264" fill="white" fontSize="8" opacity="0.7"
          fontFamily="JetBrains Mono, monospace">1 mm</text>
      </g>
      <ellipse cx="105" cy="80" rx="22" ry="12" fill="white" opacity="0.06" transform="rotate(-20 105 80)" />
    </svg>
  );
}

function img(
  label: string, uid: string,
  palette: { bg: string; mid: string; light: string; dark: string },
  rx: number, ry: number, cx: number, cy: number,
  extra?: React.ReactNode
): ImageData {
  return {
    label, defaultUid: uid,
    renderFn: (id) => <DermImage uid={id} palette={palette} lesionRx={rx} lesionRy={ry} cx={cx} cy={cy} extra={extra} />,
  };
}

// ─── Mock Cases ─────────────────────────────────────────────────────────────────

const MOCK_CASES: CaseData[] = [
  {
    id: "case-001", patientId: "PT-2847", caseLabel: "Case 1 of 3",
    bodyCoord: [16, 38], bodyIsPosterior: true,
    aiDiagnosisValue: "melanoma", aiActionValue: "urgent-excision",
    visits: [
      {
        visitLabel: "Current visit", dateLabel: "Today",
        images: [
          img("Wide-field dermoscopy", "001-c-a", P001, 78, 72, 138, 142, <>
            <ellipse cx={155} cy={125} rx={18} ry={14} fill="#1a0808" opacity="0.7" />
            <ellipse cx={118} cy={158} rx={12} ry={10} fill="#1a0808" opacity="0.6" />
            {Array.from({ length: 6 }).map((_, i) => (
              <circle key={i} cx={90 + i * 14} cy={145 + (i % 2) * 10} r={2.5} fill="#0a0404" opacity="0.8" />
            ))}
          </>),
          img("Polarised dermoscopy", "001-c-b", P001b, 80, 74, 140, 138,
            <ellipse cx={130} cy={130} rx={30} ry={26} fill="#1C3A6E" opacity="0.35" />),
          img("Contact dermoscopy ×10", "001-c-c", { bg: "#200A0A", dark: "#3D1010", mid: "#7A2C2C", light: "#A84040" }, 82, 76, 142, 140, <>
            <rect x={100} y={155} width={50} height={20} fill="white" opacity="0.2" rx="6" />
            {Array.from({ length: 5 }).map((_, i) => (
              <ellipse key={i} cx={160 + i * 8} cy={140 - i * 6} rx={3} ry={2} fill="#6B2A2A" opacity="0.9" />
            ))}
          </>),
        ],
      },
      {
        visitLabel: "Visit 2", dateLabel: "3 months ago",
        images: [
          img("Wide-field dermoscopy", "001-p1-a", P001, 62, 58, 140, 142, <>
            <ellipse cx={150} cy={130} rx={10} ry={8} fill="#1a0808" opacity="0.5" />
            {Array.from({ length: 3 }).map((_, i) => (
              <circle key={i} cx={100 + i * 14} cy={150} r={2} fill="#0a0404" opacity="0.6" />
            ))}
          </>),
          img("Polarised dermoscopy", "001-p1-b", P001b, 64, 60, 140, 140,
            <ellipse cx={132} cy={132} rx={20} ry={18} fill="#1C3A6E" opacity="0.2" />),
        ],
      },
      {
        visitLabel: "Visit 1", dateLabel: "6 months ago",
        images: [
          img("Wide-field dermoscopy", "001-p2-a", { bg: "#1a0808", dark: "#2D0E0E", mid: "#4A1818", light: "#6B2A2A" }, 48, 44, 140, 140),
          img("Polarised dermoscopy", "001-p2-b", { bg: "#1a0808", dark: "#2D0E0E", mid: "#401414", light: "#602020" }, 50, 46, 140, 140),
        ],
      },
    ],
    otherLesions: [
      { label: "Right lower leg", bodyCoord: [52, 155], image: img("Wide-field dermoscopy", "001-o1", PNEV, 34, 30, 140, 140) },
      {
        label: "Left forearm", bodyCoord: [9, 97],
        image: img("Wide-field dermoscopy", "001-o2", PNEV2, 40, 36, 142, 138,
          <>{Array.from({ length: 4 }).map((_, i) => (
            <circle key={i} cx={120 + i * 12} cy={148} r={1.8} fill="#3A2008" opacity="0.5" />
          ))}</>),
      },
      { label: "Chest (sternum)", bodyCoord: [40, 58], image: img("Wide-field dermoscopy", "001-o3", { bg: "#160C02", dark: "#281808", mid: "#4A3008", light: "#6A4818" }, 28, 26, 140, 140) },
    ],
    patientContext: {
      age: 58, sex: "Female",
      medicalHistory: "Type 2 diabetes (well-controlled), hypertension. No prior skin malignancies. Two benign nevi excised 2018 (benign on histology).",
      medications: "Metformin 1000mg BD · Amlodipine 5mg OD · Aspirin 75mg OD",
      familyHistory: "Mother: melanoma diagnosed age 64. Sibling: BCC age 49.",
      insurance: "NHS — Standard referral pathway. Excision approved if clinically indicated.",
      referralReason: "GP referral. Lesion with reported change over 4 months. Patient notes itching.",
      lesionDuration: "~8 years; change noted in last 4 months",
      lesionLocation: "Left posterior shoulder",
    },
    aiChecklist: [
      { criterion: "Atypical pigment network", flagged: true, score: 2, note: "Irregular meshwork with focal thickening observed peripherally" },
      { criterion: "Blue-white veil", flagged: true, score: 2, note: "Partial blue-white overlay present in central region" },
      { criterion: "Atypical vascular pattern", flagged: false, score: 2, note: "Vascular structures within normal limits" },
      { criterion: "Irregular streaks", flagged: true, score: 1, note: "Pseudopods present at 3 o'clock position" },
      { criterion: "Irregular pigmentation", flagged: true, score: 1, note: "Multifocal hyperpigmentation, asymmetric distribution" },
      { criterion: "Irregular dots/globules", flagged: false, score: 1, note: "Regular in size and distribution" },
      { criterion: "Regression structures", flagged: true, score: 1, note: "White scar-like areas noted centrally" },
    ],
  },
  {
    id: "case-002", patientId: "PT-3192", caseLabel: "Case 2 of 3",
    bodyCoord: [52, 50], bodyIsPosterior: true,
    aiDiagnosisValue: "clark-nevus", aiActionValue: "3m-dermoscopy",
    visits: [
      {
        visitLabel: "Current visit", dateLabel: "Today",
        images: [
          img("Wide-field dermoscopy", "002-c-a", P002, 62, 58, 144, 140, <>
            {Array.from({ length: 8 }).map((_, i) => (
              <circle key={i} cx={115 + i * 8} cy={152 + (i % 3) * 7} r={2} fill="#4A3010" opacity="0.75" />
            ))}
          </>),
          img("Polarised dermoscopy", "002-c-b", { bg: "#1a1005", dark: "#3A2810", mid: "#6A4E18", light: "#9A7A38" }, 60, 56, 142, 142,
            <ellipse cx={155} cy={158} rx={18} ry={14} fill="#4A3010" opacity="0.6" />),
        ],
      },
      {
        visitLabel: "Visit 2", dateLabel: "3 months ago",
        images: [
          img("Wide-field dermoscopy", "002-p1-a", P002, 58, 54, 143, 140, <>
            {Array.from({ length: 6 }).map((_, i) => (
              <circle key={i} cx={118 + i * 8} cy={154 + (i % 3) * 7} r={1.8} fill="#4A3010" opacity="0.65" />
            ))}
          </>),
          img("Polarised dermoscopy", "002-p1-b", { bg: "#1a1005", dark: "#3A2810", mid: "#6A4E18", light: "#9A7A38" }, 57, 53, 143, 141,
            <ellipse cx={154} cy={158} rx={15} ry={12} fill="#4A3010" opacity="0.45" />),
        ],
      },
      {
        visitLabel: "Visit 1", dateLabel: "6 months ago",
        images: [
          img("Wide-field dermoscopy", "002-p2-a", { bg: "#1a1005", dark: "#3A2810", mid: "#6A5020", light: "#8A7030" }, 54, 50, 142, 140, <>
            {Array.from({ length: 5 }).map((_, i) => (
              <circle key={i} cx={120 + i * 7} cy={153} r={1.5} fill="#4A3010" opacity="0.55" />
            ))}
          </>),
        ],
      },
    ],
    otherLesions: [
      {
        label: "Left shoulder (anterior)", bodyCoord: [16, 32],
        image: img("Wide-field dermoscopy", "002-o1", PNEV, 58, 54, 140, 140, <>
          {Array.from({ length: 6 }).map((_, i) => (
            <circle key={i} cx={116 + i * 8} cy={150 + (i % 3) * 6} r={1.8} fill="#3A2C0A" opacity="0.6" />
          ))}
        </>),
      },
      { label: "Right thigh", bodyCoord: [52, 110], image: img("Wide-field dermoscopy", "002-o2", PNEV2, 42, 38, 140, 140) },
      { label: "Abdomen", bodyCoord: [40, 76], image: img("Wide-field dermoscopy", "002-o3", { bg: "#160C02", dark: "#281808", mid: "#503A10", light: "#7A5C28" }, 30, 28, 140, 140) },
    ],
    patientContext: {
      age: 34, sex: "Male",
      medicalHistory: "No significant PMH. Fitzpatrick skin type II. History of childhood sunburns (outdoor sports). Annual total body skin examinations since age 28.",
      medications: "None regular.",
      familyHistory: "No known family history of skin cancer.",
      insurance: "Private — BUPA Comprehensive. Pre-authorised for dermatological procedures up to £2,500.",
      referralReason: "Self-referral. Asymmetry detected when comparing with previous year's skin map photograph.",
      lesionDuration: "~3 years; stable until comparison revealed change",
      lesionLocation: "Upper back, right paravertebral (T6 level)",
    },
    aiChecklist: [
      { criterion: "Atypical pigment network", flagged: false, score: 2, note: "Regular honeycomb pattern, no significant atypia" },
      { criterion: "Blue-white veil", flagged: false, score: 2, note: "Absent" },
      { criterion: "Atypical vascular pattern", flagged: false, score: 2, note: "No atypical vessels identified" },
      { criterion: "Irregular streaks", flagged: false, score: 1, note: "No streaks or pseudopods" },
      { criterion: "Irregular pigmentation", flagged: true, score: 1, note: "Mild peripheral hyperpigmentation, predominantly unilateral" },
      { criterion: "Irregular dots/globules", flagged: true, score: 1, note: "Clustered brown globules at inferior pole" },
      { criterion: "Regression structures", flagged: false, score: 1, note: "No regression features" },
    ],
  },
  {
    id: "case-003", patientId: "PT-4051", caseLabel: "Case 3 of 3",
    bodyCoord: [68, 97],
    aiDiagnosisValue: "scc", aiActionValue: "wide-excision",
    visits: [
      {
        visitLabel: "Current visit", dateLabel: "Today",
        images: [
          img("Wide-field dermoscopy", "003-c-a", P003, 70, 64, 140, 138, <>
            {Array.from({ length: 5 }).map((_, i) => (
              <line key={i} x1={108 + i * 10} y1={115} x2={118 + i * 10} y2={128}
                stroke="#C4B060" strokeWidth="1.5" opacity="0.7" />
            ))}
            <ellipse cx={145} cy={160} rx={15} ry={10} fill="white" opacity="0.15" />
          </>),
          img("Polarised dermoscopy", "003-c-b", { bg: "#1a1508", dark: "#382E10", mid: "#7A6A28", light: "#B0A050" }, 72, 66, 138, 140,
            <ellipse cx={120} cy={145} rx={22} ry={16} fill="white" opacity="0.22" />),
          img("Contact dermoscopy ×10", "003-c-c", { bg: "#201808", dark: "#402E08", mid: "#907828", light: "#C8A848" }, 74, 68, 142, 136, <>
            {Array.from({ length: 4 }).map((_, i) => (
              <ellipse key={i} cx={125 + i * 12} cy={150 + i * 4} rx={4} ry={3} fill="#E8D888" opacity="0.5" />
            ))}
          </>),
        ],
      },
      {
        visitLabel: "Visit 2", dateLabel: "3 months ago",
        images: [
          img("Wide-field dermoscopy", "003-p1-a", P003, 52, 48, 140, 138, <>
            {Array.from({ length: 3 }).map((_, i) => (
              <line key={i} x1={115 + i * 10} y1={118} x2={122 + i * 10} y2={128}
                stroke="#C4B060" strokeWidth="1.2" opacity="0.6" />
            ))}
            <ellipse cx={143} cy={158} rx={10} ry={7} fill="white" opacity="0.12" />
          </>),
          img("Polarised dermoscopy", "003-p1-b", { bg: "#1a1508", dark: "#382E10", mid: "#7A6A28", light: "#B0A050" }, 54, 50, 138, 140,
            <ellipse cx={122} cy={145} rx={15} ry={11} fill="white" opacity="0.15" />),
        ],
      },
      {
        visitLabel: "Visit 1", dateLabel: "6 months ago",
        images: [
          img("Wide-field dermoscopy", "003-p2-a", { bg: "#1a1508", dark: "#382E10", mid: "#706020", light: "#988040" }, 30, 27, 140, 140),
        ],
      },
    ],
    otherLesions: [
      {
        label: "Left dorsal forearm", bodyCoord: [9, 97],
        image: img("Wide-field dermoscopy", "003-o1", PNAK, 38, 34, 142, 138, <>
          {Array.from({ length: 4 }).map((_, i) => (
            <line key={i} x1={118 + i * 10} y1={122} x2={124 + i * 10} y2={132}
              stroke="#8A7820" strokeWidth="1" opacity="0.55" />
          ))}
        </>),
      },
      { label: "Right upper arm", bodyCoord: [71, 52], image: img("Wide-field dermoscopy", "003-o2", { bg: "#1a1508", dark: "#302808", mid: "#605020", light: "#908040" }, 45, 40, 140, 140, <ellipse cx={130} cy={148} rx={12} ry={9} fill="white" opacity="0.14" />) },
      { label: "Left cheek", bodyCoord: [34, 14], image: img("Wide-field dermoscopy", "003-o3", { bg: "#160C02", dark: "#281804", mid: "#50340A", light: "#785418" }, 22, 20, 140, 140) },
    ],
    patientContext: {
      age: 72, sex: "Male",
      medicalHistory: "BCC excision (nasal tip, 2019 — clear margins). Chronic actinic damage. Renal transplant 2016; currently immunosuppressed. CKD stage 3b. No melanoma history.",
      medications: "Tacrolimus 3mg OD · Prednisolone 5mg OD · Amlodipine 10mg OD · Atorvastatin 20mg OD",
      familyHistory: "Father: SCC (age 77). No melanoma or BCC family history.",
      insurance: "NHS — Complex case pathway. MDT review pre-approved. Transplant dermatology co-management active.",
      referralReason: "Transplant dermatology surveillance. Lesion first noted 14 months ago; significant growth at 6-month review.",
      lesionDuration: "14 months; accelerated growth in last 6 months",
      lesionLocation: "Right dorsal forearm (mid-third)",
    },
    aiChecklist: [
      { criterion: "Atypical pigment network", flagged: false, score: 2, note: "Partially absent — lesion largely amelanotic" },
      { criterion: "Blue-white veil", flagged: false, score: 2, note: "Absent" },
      { criterion: "Atypical vascular pattern", flagged: true, score: 2, note: "Hairpin and glomerular vessels consistent with keratinising tumour" },
      { criterion: "Irregular streaks", flagged: false, score: 1, note: "No peripheral streaks" },
      { criterion: "Irregular pigmentation", flagged: false, score: 1, note: "Predominantly amelanotic lesion" },
      { criterion: "Irregular dots/globules", flagged: false, score: 1, note: "White rosettes (rosette sign) — not traditional globules" },
      { criterion: "Regression structures", flagged: true, score: 1, note: "White structureless areas present at periphery" },
    ],
  },
];

// ─── Storage ────────────────────────────────────────────────────────────────────

function getTodayKey() { return new Date().toISOString().split("T")[0]; }
function getSubmissions(): Submission[] {
  try { return JSON.parse(localStorage.getItem("derm_submissions") || "[]"); } catch { return []; }
}
function addSubmission(s: Submission) {
  localStorage.setItem("derm_submissions", JSON.stringify([...getSubmissions(), s]));
}
function getSession(): { userId: string } | null {
  try { return JSON.parse(sessionStorage.getItem("derm_session") || "null"); } catch { return null; }
}
function setSession(userId: string) { sessionStorage.setItem("derm_session", JSON.stringify({ userId })); }
function clearSession() { sessionStorage.removeItem("derm_session"); }

// ─── Researcher storage ─────────────────────────────────────────────────────────

function rcKey(date: string) { return `derm_cases_${date}`; }
function getResearcherCases(date: string): ResearcherCase[] {
  try { return JSON.parse(localStorage.getItem(rcKey(date)) || "[]"); } catch { return []; }
}
function saveResearcherCases(date: string, cases: ResearcherCase[]) {
  localStorage.setItem(rcKey(date), JSON.stringify(cases));
}
function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
function makeImgFromStored(si: StoredImage, uid: string): ImageData {
  return {
    label: si.label || "Image",
    defaultUid: uid,
    renderFn: si.src
      ? (_id) => <img src={si.src} className="w-full h-full object-cover" alt={si.label} />
      : (id) => <DermImage uid={id} palette={P001} lesionRx={60} lesionRy={60} cx={140} cy={140} />,
  };
}
function rcToCaseData(rc: ResearcherCase, idx: number, total: number): CaseData {
  const fallback = (uid: string): ImageData => ({
    label: "Dermoscopy",
    defaultUid: uid,
    renderFn: (id) => <DermImage uid={id} palette={P001} lesionRx={60} lesionRy={60} cx={140} cy={140} />,
  });
  return {
    id: rc.id,
    patientId: rc.patientId,
    caseLabel: `Case ${idx + 1} of ${total}`,
    bodyCoord: rc.bodyCoord,
    bodyIsPosterior: rc.bodyIsPosterior,
    aiDiagnosisValue: rc.aiDiagnosisValue,
    aiActionValue: rc.aiActionValue,
    visits: [
      {
        visitLabel: "Current visit", dateLabel: "Today",
        images: rc.currentImages.length > 0
          ? rc.currentImages.map((si, i) => makeImgFromStored(si, `${rc.id}-c-${i}`))
          : [fallback(`${rc.id}-c-0`)],
      },
      ...rc.previousVisits.map((v, vi) => ({
        visitLabel: v.visitLabel || `Visit ${vi + 2}`,
        dateLabel: v.dateLabel,
        images: v.images.length > 0
          ? v.images.map((si, i) => makeImgFromStored(si, `${rc.id}-p${vi}-${i}`))
          : [fallback(`${rc.id}-p${vi}-0`)],
      })),
    ],
    otherLesions: rc.otherLesions.map((ol, i) => ({
      label: ol.label,
      bodyCoord: ol.bodyCoord,
      isPosterior: ol.isPosterior,
      image: makeImgFromStored(ol.image, `${rc.id}-o${i}`),
    })),
    patientContext: rc.patientContext,
    aiChecklist: rc.aiChecklist,
  };
}
function loadTodayCases(): CaseData[] {
  const rcs = getResearcherCases(getTodayKey());
  if (rcs.length > 0) return rcs.map((rc, i, arr) => rcToCaseData(rc, i, arr.length));
  return MOCK_CASES;
}

// ─── ZoomableImage ──────────────────────────────────────────────────────────────

function ZoomableImage({ children, fill = false }: { children: React.ReactNode; fill?: boolean }) {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dragging, setDragging] = useState(false);
  const zoomRef = useRef(1);
  const isDragging = useRef(false);
  const lastMouse = useRef({ x: 0, y: 0 });
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handler = (e: WheelEvent) => {
      e.preventDefault();
      const next = Math.max(1, Math.min(8, zoomRef.current * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
      zoomRef.current = next; setZoom(next);
      if (next <= 1) setPan({ x: 0, y: 0 });
    };
    el.addEventListener("wheel", handler, { passive: false });
    return () => el.removeEventListener("wheel", handler);
  }, []);

  const onMouseDown = (e: React.MouseEvent) => {
    if (zoomRef.current <= 1) return;
    isDragging.current = true; setDragging(true);
    lastMouse.current = { x: e.clientX, y: e.clientY }; e.preventDefault();
  };
  const onMouseMove = (e: React.MouseEvent) => {
    if (!isDragging.current) return;
    const dx = e.clientX - lastMouse.current.x, dy = e.clientY - lastMouse.current.y;
    lastMouse.current = { x: e.clientX, y: e.clientY };
    setPan(p => ({ x: p.x + dx, y: p.y + dy }));
  };
  const stopDrag = () => { isDragging.current = false; setDragging(false); };
  const zoomIn  = () => { const n = Math.min(8, zoomRef.current * 1.5); zoomRef.current = n; setZoom(n); };
  const zoomOut = () => { const n = Math.max(1, zoomRef.current / 1.5); zoomRef.current = n; setZoom(n); if (n <= 1) setPan({ x: 0, y: 0 }); };
  const reset   = () => { zoomRef.current = 1; setZoom(1); setPan({ x: 0, y: 0 }); };

  return (
    <div className={`relative select-none group ${fill ? "h-full" : ""}`}>
      <div ref={containerRef}
        className={`overflow-hidden rounded-lg bg-slate-900 border border-slate-700 ${fill ? "h-full w-full" : "aspect-square"}`}
        onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={stopDrag} onMouseLeave={stopDrag}
        style={{ cursor: zoom > 1 ? (dragging ? "grabbing" : "grab") : "default" }}>
        <div style={{ transform: `scale(${zoom}) translate(${pan.x / zoom}px, ${pan.y / zoom}px)`, transformOrigin: "center center", width: "100%", height: "100%", willChange: "transform" }}>
          {children}
        </div>
      </div>
      <div className="absolute top-2 right-2 flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-opacity z-10">
        <button onClick={zoomIn} className="w-7 h-7 rounded bg-black/70 text-white text-lg leading-none flex items-center justify-center hover:bg-black/90">+</button>
        <button onClick={zoomOut} className="w-7 h-7 rounded bg-black/70 text-white text-lg leading-none flex items-center justify-center hover:bg-black/90">−</button>
        {zoom > 1.02 && <button onClick={reset} className="w-7 h-7 rounded bg-black/70 text-white text-[9px] flex items-center justify-center hover:bg-black/90 font-mono">1:1</button>}
      </div>
      {zoom > 1.02 && (
        <div className="absolute bottom-2 left-2 font-mono text-[9px] text-white/80 bg-black/60 px-1.5 py-0.5 rounded z-10 pointer-events-none">
          {zoom.toFixed(1)}×
        </div>
      )}
    </div>
  );
}

// ─── Body Map SVG ───────────────────────────────────────────────────────────────

function BodyMapSVG({
  currentCoord, currentIsPosterior = false,
  otherLesions, selectedIdx, onSelect, onPick,
}: {
  currentCoord: [number, number];
  currentIsPosterior?: boolean;
  otherLesions: { bodyCoord: [number, number]; isPosterior?: boolean; label: string }[];
  selectedIdx: number;
  onSelect?: (i: number) => void;
  onPick?: (coord: [number, number]) => void;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const bodyFill = "#E8EDF2"; const bodyStroke = "#A0B0C0";

  const handleSvgClick = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!onPick) return;
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const x = Math.round(((e.clientX - rect.left) / rect.width) * 80);
    const y = Math.round(((e.clientY - rect.top) / rect.height) * 185);
    onPick([Math.max(0, Math.min(80, x)), Math.max(0, Math.min(185, y))]);
  };

  return (
    <svg ref={svgRef} viewBox="0 0 80 185" xmlns="http://www.w3.org/2000/svg"
      className="w-full h-full"
      style={{ cursor: onPick ? "crosshair" : "default" }}
      onClick={handleSvgClick}>
      <ellipse cx="40" cy="12" rx="11" ry="12" fill={bodyFill} stroke={bodyStroke} strokeWidth="0.8" />
      <rect x="35" y="23" width="10" height="7" rx="2" fill={bodyFill} stroke={bodyStroke} strokeWidth="0.7" />
      <rect x="19" y="30" width="42" height="60" rx="3" fill={bodyFill} stroke={bodyStroke} strokeWidth="0.8" />
      <rect x="6" y="30" width="13" height="54" rx="5" fill={bodyFill} stroke={bodyStroke} strokeWidth="0.7" />
      <rect x="61" y="30" width="13" height="54" rx="5" fill={bodyFill} stroke={bodyStroke} strokeWidth="0.7" />
      <ellipse cx="12" cy="89" rx="6" ry="7" fill={bodyFill} stroke={bodyStroke} strokeWidth="0.7" />
      <ellipse cx="68" cy="89" rx="6" ry="7" fill={bodyFill} stroke={bodyStroke} strokeWidth="0.7" />
      <rect x="19" y="90" width="18" height="50" rx="5" fill={bodyFill} stroke={bodyStroke} strokeWidth="0.8" />
      <rect x="43" y="90" width="18" height="50" rx="5" fill={bodyFill} stroke={bodyStroke} strokeWidth="0.8" />
      <rect x="20" y="140" width="16" height="32" rx="4" fill={bodyFill} stroke={bodyStroke} strokeWidth="0.7" />
      <rect x="44" y="140" width="16" height="32" rx="4" fill={bodyFill} stroke={bodyStroke} strokeWidth="0.7" />
      <ellipse cx="25" cy="175" rx="11" ry="5.5" fill={bodyFill} stroke={bodyStroke} strokeWidth="0.7" />
      <ellipse cx="55" cy="175" rx="11" ry="5.5" fill={bodyFill} stroke={bodyStroke} strokeWidth="0.7" />

      {otherLesions.map((l, i) => (
        <g key={i} onClick={e => { e.stopPropagation(); onSelect?.(i); }}
          style={{ cursor: onSelect ? "pointer" : "default" }}>
          <circle cx={l.bodyCoord[0]} cy={l.bodyCoord[1]} r="4"
            fill={selectedIdx === i ? "#F59E0B" : "#94A3B8"} stroke="white" strokeWidth="1.2" />
          {l.isPosterior && (
            <circle cx={l.bodyCoord[0]} cy={l.bodyCoord[1]} r="5.5"
              fill="none" stroke={selectedIdx === i ? "#F59E0B" : "#94A3B8"}
              strokeWidth="0.8" strokeDasharray="2,1.5" />
          )}
        </g>
      ))}

      <circle cx={currentCoord[0]} cy={currentCoord[1]} r="5" fill="#2B7A8E" stroke="white" strokeWidth="1.5" />
      {currentIsPosterior && (
        <circle cx={currentCoord[0]} cy={currentCoord[1]} r="7"
          fill="none" stroke="#2B7A8E" strokeWidth="0.9" strokeDasharray="2.5,2" />
      )}
      <text x={currentCoord[0]} y={currentCoord[1] + 0.5}
        textAnchor="middle" dominantBaseline="middle" fill="white" fontSize="4.5" fontWeight="bold">
        ★
      </text>
    </svg>
  );
}

// ─── Comparison Modal ───────────────────────────────────────────────────────────

type CmpTab = "temporal" | "body";

function ComparisonModal({ visits, bodyCoord, bodyIsPosterior, otherLesions, onClose }: {
  visits: VisitImages[]; bodyCoord: [number, number]; bodyIsPosterior?: boolean;
  otherLesions: OtherLesion[]; onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<CmpTab>("temporal");
  const [leftIdx, setLeftIdx] = useState(0);
  const [rightVisit, setRightVisit] = useState(0);
  const [rightIdx, setRightIdx] = useState(0);
  const [selectedOther, setSelectedOther] = useState(0);
  const [bodyImgIdx, setBodyImgIdx] = useState(0);

  const current = visits[0];
  const previous = visits.slice(1);
  const right = previous[rightVisit];

  return (
    <div className="fixed inset-0 z-50 bg-[#0b0e11] flex flex-col">
      <div className="flex items-center justify-between px-6 py-3 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-3">
          {([
            { id: "temporal", label: "Previous visits" },
            { id: "body", label: "Body comparison (Ugly Duckling)" },
          ] as { id: CmpTab; label: string }[]).map(t => (
            <button key={t.id} onClick={() => setActiveTab(t.id)}
              className={`font-mono text-xs px-3 py-1.5 rounded transition-colors ${
                activeTab === t.id ? "bg-accent/80 text-white" : "text-white/40 hover:text-white/70 hover:bg-white/8"
              }`}>
              {t.label}
            </button>
          ))}
        </div>
        <button onClick={onClose} className="text-white/40 hover:text-white transition-colors p-1.5 rounded hover:bg-white/10">
          <X size={16} />
        </button>
      </div>

      {activeTab === "temporal" && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="grid grid-cols-2 gap-4 px-6 pt-4 shrink-0">
            <p className="text-center font-mono text-[10px] text-white/40 uppercase tracking-widest">
              {current.visitLabel} · {current.dateLabel}
            </p>
            <div className="flex items-center justify-center gap-2">
              {previous.map((v, i) => (
                <button key={i} onClick={() => { setRightVisit(i); setRightIdx(0); }}
                  className={`font-mono text-[10px] px-3 py-1 rounded uppercase tracking-widest transition-colors ${
                    rightVisit === i ? "bg-accent/80 text-white" : "bg-white/8 text-white/40 hover:bg-white/15"
                  }`}>
                  {v.dateLabel}
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 grid grid-cols-2 gap-4 px-6 pt-3 pb-2 min-h-0">
            <div className="flex flex-col gap-2 min-h-0">
              <div className="flex-1 min-h-0">
                <ZoomableImage fill>{current.images[leftIdx].renderFn(`cmp-L-${leftIdx}`)}</ZoomableImage>
              </div>
              {current.images.length > 1 && (
                <div className="flex justify-center gap-2 shrink-0">
                  {current.images.map((im, i) => (
                    <button key={i} onClick={() => setLeftIdx(i)}
                      className={`w-12 h-12 rounded overflow-hidden border-2 transition-all shrink-0 ${leftIdx === i ? "border-white/70" : "border-white/15 opacity-50 hover:opacity-80"}`}>
                      {im.renderFn(`cmp-L-th-${i}`)}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-center font-mono text-[10px] text-white/30 shrink-0">{current.images[leftIdx].label}</p>
            </div>
            <div className="flex flex-col gap-2 min-h-0">
              <div className="flex-1 min-h-0">
                <ZoomableImage fill>{right.images[rightIdx].renderFn(`cmp-R-${rightVisit}-${rightIdx}`)}</ZoomableImage>
              </div>
              {right.images.length > 1 && (
                <div className="flex justify-center gap-2 shrink-0">
                  {right.images.map((im, i) => (
                    <button key={i} onClick={() => setRightIdx(i)}
                      className={`w-12 h-12 rounded overflow-hidden border-2 transition-all shrink-0 ${rightIdx === i ? "border-white/70" : "border-white/15 opacity-50 hover:opacity-80"}`}>
                      {im.renderFn(`cmp-R-th-${rightVisit}-${i}`)}
                    </button>
                  ))}
                </div>
              )}
              <p className="text-center font-mono text-[10px] text-white/30 shrink-0">{right.images[rightIdx].label}</p>
            </div>
          </div>
          <p className="text-center font-mono text-[10px] text-white/20 pb-2 shrink-0">Scroll to zoom · Drag to pan</p>
        </div>
      )}

      {activeTab === "body" && (
        <div className="flex-1 flex min-h-0 gap-0">
          <div className="flex-1 flex flex-col gap-2 px-5 pt-4 pb-3 min-h-0 border-r border-white/8">
            <div className="shrink-0">
              <p className="font-mono text-[10px] text-white/40 uppercase tracking-widest text-center">Index lesion</p>
              <p className="font-mono text-[11px] text-accent text-center mt-0.5">{current.images[bodyImgIdx].label.split(" ").slice(0, 3).join(" ")}</p>
            </div>
            <div className="flex-1 min-h-0">
              <ZoomableImage fill>{current.images[bodyImgIdx].renderFn(`body-L-${bodyImgIdx}`)}</ZoomableImage>
            </div>
            {current.images.length > 1 && (
              <div className="flex justify-center gap-2 shrink-0">
                {current.images.map((im, i) => (
                  <button key={i} onClick={() => setBodyImgIdx(i)}
                    className={`w-11 h-11 rounded overflow-hidden border-2 transition-all ${bodyImgIdx === i ? "border-white/70" : "border-white/15 opacity-50 hover:opacity-80"}`}>
                    {im.renderFn(`body-L-th-${i}`)}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="w-52 shrink-0 flex flex-col px-4 pt-4 pb-3 border-r border-white/8">
            <p className="font-mono text-[10px] text-white/40 uppercase tracking-widest text-center mb-3">Body map</p>
            <div className="flex-1 flex items-start justify-center min-h-0" style={{ maxHeight: 240 }}>
              <BodyMapSVG currentCoord={bodyCoord} currentIsPosterior={bodyIsPosterior}
                otherLesions={otherLesions} selectedIdx={selectedOther} onSelect={setSelectedOther} />
            </div>
            <div className="flex flex-col gap-1 mt-3 shrink-0">
              <div className="flex items-center gap-1.5"><div className="w-3 h-3 rounded-full bg-accent flex-shrink-0" /><span className="font-mono text-[9px] text-white/40">Index lesion</span></div>
              <div className="flex items-center gap-1.5"><div className="w-3 h-3 rounded-full bg-amber-400 flex-shrink-0" /><span className="font-mono text-[9px] text-white/40">Selected</span></div>
              <div className="flex items-center gap-1.5"><div className="w-3 h-3 rounded-full bg-slate-400 flex-shrink-0" /><span className="font-mono text-[9px] text-white/40">Other</span></div>
            </div>
            <div className="mt-3 space-y-1 shrink-0">
              {otherLesions.map((l, i) => (
                <button key={i} onClick={() => setSelectedOther(i)}
                  className={`w-full text-left px-2 py-1.5 rounded text-[10px] font-mono transition-colors ${
                    selectedOther === i ? "bg-amber-500/20 text-amber-300 border border-amber-500/30" : "text-white/40 hover:bg-white/8"
                  }`}>
                  {l.label}{l.isPosterior ? " (Post.)" : ""}
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 flex flex-col gap-2 px-5 pt-4 pb-3 min-h-0">
            <div className="shrink-0">
              <p className="font-mono text-[10px] text-white/40 uppercase tracking-widest text-center">Comparison lesion</p>
              <p className="font-mono text-[11px] text-amber-400 text-center mt-0.5">
                {otherLesions[selectedOther].label}{otherLesions[selectedOther].isPosterior ? " (Posterior)" : ""}
              </p>
            </div>
            <div className="flex-1 min-h-0">
              <ZoomableImage fill>
                {otherLesions[selectedOther].image.renderFn(`body-R-${selectedOther}`)}
              </ZoomableImage>
            </div>
            <p className="text-center font-mono text-[10px] text-white/30 shrink-0">
              {otherLesions[selectedOther].image.label}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Inline Confidence Slider ───────────────────────────────────────────────────

function ConfidenceSlider({ value, onChange, disabled }: {
  value: number; onChange: (v: number) => void; disabled?: boolean;
}) {
  const label = value <= 20 ? "Not confident"
    : value <= 40 ? "Slightly confident"
    : value <= 60 ? "Moderately confident"
    : value <= 80 ? "Quite confident"
    : "Very confident";
  return (
    <div className={`mt-2 px-3 py-2.5 bg-muted/30 border border-border rounded-lg ${disabled ? "opacity-60" : ""}`}>
      <div className="flex items-center justify-between mb-1.5">
        <span className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest">Probability</span>
        <span className="font-mono text-xs font-bold text-accent">
          {value}<span className="text-muted-foreground/60 font-normal">/100</span>
        </span>
      </div>
      <input type="range" min={0} max={100} value={value}
        onChange={e => onChange(Number(e.target.value))}
        disabled={disabled}
        className="w-full h-1.5 rounded-full appearance-none cursor-pointer disabled:cursor-default"
        style={{ background: `linear-gradient(to right, #2B7A8E ${value}%, #D1D9E0 ${value}%)` }} />
      <p className="font-mono text-[9px] text-muted-foreground mt-1">{label}</p>
    </div>
  );
}

// ─── Image Upload Button ────────────────────────────────────────────────────────

function ImageUploadButton({ onFile, label = "Upload image" }: {
  onFile: (f: File) => void | Promise<void>;
  label?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" onClick={() => ref.current?.click()}
        className="flex items-center gap-1.5 px-3 py-1.5 text-xs border border-dashed border-border rounded hover:border-accent hover:text-accent text-muted-foreground transition-colors">
        <Upload size={12} /> {label}
      </button>
      <input ref={ref} type="file" accept="image/*" className="hidden"
        onChange={async e => {
          const f = e.target.files?.[0];
          if (f) { await onFile(f); e.target.value = ""; }
        }} />
    </>
  );
}

// ─── Login Page ─────────────────────────────────────────────────────────────────

function LoginPage({ onLogin }: { onLogin: (user: MockUser) => void }) {
  const [id, setId] = useState("");
  const [pw, setPw] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault(); setError(""); setLoading(true);
    setTimeout(() => {
      const user = MOCK_USERS.find(u => u.id === id.trim());
      if (user && pw === user.password) onLogin(user);
      else { setError("Invalid credentials. Try participant ID (e.g. dr001) and password: study2024"); setLoading(false); }
    }, 600);
  };
  return (
    <div className="min-h-screen bg-background flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="mb-10">
          <div className="flex items-center gap-2 mb-6">
            <div className="w-8 h-8 rounded bg-primary flex items-center justify-center"><Shield size={16} className="text-primary-foreground" /></div>
            <span className="font-mono text-xs text-muted-foreground tracking-widest uppercase">DermStudy · v2.1</span>
          </div>
          <h1 className="font-serif text-3xl font-bold text-foreground leading-tight mb-2">Diagnostic Diary Study</h1>
          <div className="mb-3 flex items-center gap-2 flex-wrap">
            <span className="font-mono text-[10px] px-2 py-1 bg-primary/8 border border-border rounded text-muted-foreground uppercase tracking-widest">
              {GROUP_NUMBER[EFFECTIVE_GROUP]}
            </span>
            {TEST_MODE && (
              <span className="font-mono text-[10px] px-2 py-1 bg-amber-50 border border-amber-200 rounded text-amber-700 uppercase tracking-widest">
                Test mode
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Secure research portal. Sign in with your participant credentials to access today&apos;s cases.
          </p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-mono uppercase tracking-widest text-muted-foreground mb-1.5">Participant ID</label>
            <input type="text" value={id} onChange={e => setId(e.target.value)} placeholder="e.g. dr001"
              className="w-full px-3.5 py-2.5 bg-card border border-border rounded text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-accent/40 transition" required />
          </div>
          <div>
            <label className="block text-xs font-mono uppercase tracking-widest text-muted-foreground mb-1.5">Password</label>
            <input type="password" value={pw} onChange={e => setPw(e.target.value)} placeholder="••••••••"
              className="w-full px-3.5 py-2.5 bg-card border border-border rounded text-sm text-foreground placeholder:text-muted-foreground/50 focus:outline-none focus:ring-2 focus:ring-accent/40 transition" required />
          </div>
          {error && (
            <div className="flex items-start gap-2 p-3 bg-red-50 border border-red-200 rounded text-xs text-red-700">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" /><span>{error}</span>
            </div>
          )}
          <button type="submit" disabled={loading}
            className="w-full py-2.5 px-4 bg-primary text-primary-foreground text-sm font-medium rounded hover:bg-primary/90 active:scale-[0.99] transition-all disabled:opacity-60">
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>
        <p className="mt-8 text-xs text-muted-foreground text-center">
          University of Queensland · ASCI lab<br />
          Data encrypted and stored per the IRB guidelines.
        </p>
      </div>
    </div>
  );
}

// ─── Dashboard ──────────────────────────────────────────────────────────────────

function Dashboard({ user, cases, onSelectCase, onLogout }: {
  user: MockUser; cases: CaseData[]; onSelectCase: (i: number) => void; onLogout: () => void;
}) {
  const subs = getSubmissions();
  const today = getTodayKey();
  const todayDone = cases.map(c => subs.some(s => s.userId === user.id && s.caseId === c.id && s.date === today));
  const allDone = todayDone.every(Boolean);
  const dateStr = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="min-h-screen bg-background">
      <header className="bg-primary text-primary-foreground px-6 py-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-6 h-6 rounded bg-white/15 flex items-center justify-center"><Shield size={13} /></div>
          <span className="font-mono text-xs tracking-widest uppercase opacity-80">DermStudy · v2.1</span>
          <span className="font-mono text-[10px] bg-white/10 text-white/70 px-2 py-0.5 rounded border border-white/20">
            {GROUP_NUMBER[EFFECTIVE_GROUP]}
          </span>
          {TEST_MODE && (
            <span className="font-mono text-[10px] bg-amber-500/25 text-amber-200 px-2 py-0.5 rounded border border-amber-400/30">TEST</span>
          )}
        </div>
        <div className="flex items-center gap-4">
          <div className="text-right">
            <p className="text-xs font-medium">{user.name}</p>
            <p className="font-mono text-[10px] opacity-60">{user.id.toUpperCase()} · {user.role}</p>
          </div>
          <button onClick={onLogout}
            className="flex items-center gap-1.5 text-xs opacity-70 hover:opacity-100 transition-opacity py-1 px-2 rounded hover:bg-white/10">
            <LogOut size={13} /> Sign out
          </button>
        </div>
      </header>
      <main className="max-w-2xl mx-auto px-6 py-10">
        <div className="mb-8">
          <p className="font-mono text-xs text-muted-foreground tracking-widest uppercase mb-1">{dateStr}</p>
          <h1 className="font-serif text-2xl font-bold text-foreground">Today&apos;s Cases</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Review each case, provide your diagnosis and recommended action.
          </p>
        </div>
        <div className="mb-6 bg-card border border-border rounded p-4 flex items-center gap-4">
          <div className="flex-1">
            <div className="flex justify-between text-xs font-mono text-muted-foreground mb-1.5">
              <span>DAILY PROGRESS</span>
              <span>{todayDone.filter(Boolean).length} / {cases.length} COMPLETE</span>
            </div>
            <div className="h-1.5 bg-muted rounded-full overflow-hidden">
              <div className="h-full bg-accent rounded-full transition-all duration-500"
                style={{ width: `${(todayDone.filter(Boolean).length / cases.length) * 100}%` }} />
            </div>
          </div>
          {allDone && (
            <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded">
              <CheckCircle2 size={13} /> All complete
            </div>
          )}
        </div>
        <div className="space-y-3">
          {cases.map((c, i) => {
            const done = todayDone[i];
            const sub = subs.find(s => s.userId === user.id && s.caseId === c.id && s.date === today);
            const dxLabel = DIAGNOSIS_OPTIONS.find(o => o.value === sub?.diagnosisValue)?.label;
            return (
              <button key={c.id} onClick={() => onSelectCase(i)}
                className="w-full text-left bg-card border border-border rounded p-5 flex items-center gap-5 hover:border-accent/50 hover:shadow-sm active:scale-[0.998] transition-all group">
                <div className={`w-10 h-10 rounded flex items-center justify-center shrink-0 font-mono text-sm font-bold ${done ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-muted text-muted-foreground"}`}>
                  {done ? <CheckCircle2 size={18} /> : i + 1}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-0.5">
                    <span className="font-mono text-xs text-muted-foreground">{c.patientId}</span>
                    <span className="text-xs text-muted-foreground/40">·</span>
                    <MapPin size={10} className="text-muted-foreground/60" />
                    <span className="text-xs text-muted-foreground">{c.patientContext.lesionLocation}</span>
                  </div>
                  <p className="text-sm font-medium text-foreground">
                    {c.patientContext.age} yrs, {c.patientContext.sex} · {c.patientContext.lesionDuration}
                  </p>
                  {done && sub && (
                    <p className="text-xs text-emerald-700 mt-1 font-mono">
                      {new Date(sub.timestamp).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                      {dxLabel ? ` · ${dxLabel}` : ""}
                      {` · Dx ${sub.diagnosisConfidence}/100 · Rx ${sub.actionConfidence}/100`}
                      {sub.diagnosisChanged && " · Dx revised"}
                      {sub.actionChanged && " · Rx revised"}
                      {sub.testMode ? " · [TEST]" : ""}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {done
                    ? <span className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded">Done</span>
                    : <span className="text-xs font-medium text-muted-foreground bg-muted px-2.5 py-1 rounded flex items-center gap-1"><Clock size={11} /> Pending</span>
                  }
                  <ChevronRight size={16} className="text-muted-foreground group-hover:text-accent transition-colors" />
                </div>
              </button>
            );
          })}
        </div>
        <div className="mt-10 pt-6 border-t border-border">
          <p className="text-xs text-muted-foreground">
            <span className="font-mono">Study protocol REC-2024-087.</span> All decisions are logged with timestamp and participant ID.
            Contact <span className="font-mono">research@derm.ed.ac.uk</span> for technical support.
          </p>
        </div>
      </main>
    </div>
  );
}

// ─── Case Review ────────────────────────────────────────────────────────────────

function CaseReview({ user, caseData, caseIndex, totalCases, onBack, onSubmitted }: {
  user: MockUser; caseData: CaseData; caseIndex: number; totalCases: number;
  onBack: () => void; onSubmitted: () => void;
}) {
  const [tab, setTab] = useState<"images" | "context">("images");
  const [visitIdx, setVisitIdx] = useState(0);
  const [imgIdx, setImgIdx] = useState(0);
  const [showComparison, setShowComparison] = useState(false);

  const [diagnosis, setDiagnosis] = useState(
    EFFECTIVE_GROUP === "recommendation-first" ? caseData.aiDiagnosisValue : ""
  );
  const [action, setAction] = useState(
    EFFECTIVE_GROUP === "recommendation-first" ? caseData.aiActionValue : ""
  );
  const [diagConf, setDiagConf] = useState(70);
  const [actionConf, setActionConf] = useState(70);

  // Cognition-first: capture selections + confidence at reveal moment
  const [aiRevealed, setAiRevealed] = useState(EFFECTIVE_GROUP !== "cognition-first");
  const [preRevealDiagnosis, setPreRevealDiagnosis] = useState("");
  const [preRevealAction, setPreRevealAction] = useState("");
  const [preRevealDiagConf, setPreRevealDiagConf] = useState(70);
  const [preRevealActionConf, setPreRevealActionConf] = useState(70);

  const [alreadyDone, setAlreadyDone] = useState(false);
  const [existingSub, setExistingSub] = useState<Submission | null>(null);

  useEffect(() => {
    const existing = getSubmissions().find(
      s => s.userId === user.id && s.caseId === caseData.id && s.date === getTodayKey()
    );
    if (existing) {
      setAlreadyDone(true); setExistingSub(existing);
      setDiagnosis(existing.diagnosisValue); setAction(existing.actionValue);
      setDiagConf(existing.diagnosisConfidence); setActionConf(existing.actionConfidence);
      if (existing.preRevealDiagnosisValue !== undefined) {
        setPreRevealDiagnosis(existing.preRevealDiagnosisValue);
        setPreRevealAction(existing.preRevealActionValue ?? "");
        setPreRevealDiagConf(existing.preRevealDiagnosisConfidence ?? 70);
        setPreRevealActionConf(existing.preRevealActionConfidence ?? 70);
      }
      if (EFFECTIVE_GROUP === "cognition-first") setAiRevealed(true);
    }
  }, [caseData.id, user.id]);

  const activeVisit = caseData.visits[visitIdx] ?? caseData.visits[0];
  const activeImage = activeVisit.images[imgIdx] ?? activeVisit.images[0];
  const flaggedCount = caseData.aiChecklist.filter(i => i.flagged).length;
  const totalScore = caseData.aiChecklist.filter(i => i.flagged).reduce((a, b) => a + b.score, 0);
  const aiDiagnosisLabel = DIAGNOSIS_OPTIONS.find(o => o.value === caseData.aiDiagnosisValue)?.label ?? "";
  const aiActionLabel = ACTION_OPTIONS.find(o => o.value === caseData.aiActionValue)?.label ?? "";

  const handleReveal = () => {
    setPreRevealDiagnosis(diagnosis);
    setPreRevealAction(action);
    setPreRevealDiagConf(diagConf);
    setPreRevealActionConf(actionConf);
    setAiRevealed(true);
  };

  const handleSubmit = () => {
    const sub: Submission = {
      userId: user.id, caseId: caseData.id,
      group: EFFECTIVE_GROUP,
      diagnosisValue: diagnosis, actionValue: action,
      diagnosisConfidence: diagConf, actionConfidence: actionConf,
      testMode: TEST_MODE,
      timestamp: new Date().toISOString(), date: getTodayKey(),
      ...(EFFECTIVE_GROUP === "cognition-first" ? {
        preRevealDiagnosisValue: preRevealDiagnosis,
        preRevealActionValue: preRevealAction,
        preRevealDiagnosisConfidence: preRevealDiagConf,
        preRevealActionConfidence: preRevealActionConf,
        diagnosisChanged: diagnosis !== preRevealDiagnosis,
        actionChanged: action !== preRevealAction,
      } : {}),
    };
    addSubmission(sub);
    setAlreadyDone(true); setExistingSub(sub); onSubmitted();
  };

  const selectClass = "w-full text-sm px-3.5 py-3 bg-white border-2 border-border rounded-lg text-foreground appearance-none focus:outline-none focus:border-accent/60 disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer";

  const Chevron = () => (
    <div className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground">
      <svg width="12" height="8" viewBox="0 0 12 8" fill="none">
        <path d="M1 1L6 6L11 1" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );

  const CompBadge = ({ field, preReveal, aiValue }: { field: string; preReveal: string; aiValue: string }) => {
    if (field === aiValue)
      return <span className="font-mono text-[9px] text-emerald-700 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded shrink-0">Matches AI</span>;
    if (field !== preReveal)
      return <span className="font-mono text-[9px] text-amber-600 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded shrink-0">Modified</span>;
    return <span className="font-mono text-[9px] text-slate-400 px-1.5 py-0.5 rounded shrink-0">Own choice</span>;
  };

  return (
    <div className="h-screen bg-background flex flex-col overflow-hidden">
      {/* Header */}
      <header className="bg-primary text-primary-foreground px-6 py-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <button onClick={onBack}
            className="flex items-center gap-1.5 text-xs opacity-70 hover:opacity-100 transition-opacity hover:bg-white/10 py-1 px-2 rounded">
            <ChevronLeft size={14} /> Dashboard
          </button>
          <div className="w-px h-4 bg-white/20" />
          <span className="font-mono text-xs opacity-80 tracking-widest uppercase">{caseData.caseLabel}</span>
          <span className="font-mono text-[10px] bg-white/10 text-white/70 px-2 py-0.5 rounded border border-white/20">
            {GROUP_NUMBER[EFFECTIVE_GROUP]}
          </span>
          {TEST_MODE && <span className="font-mono text-[10px] bg-amber-500/25 text-amber-200 px-2 py-0.5 rounded border border-amber-400/30">TEST</span>}
        </div>
        <div className="flex items-center gap-3">
          <span className="font-mono text-xs opacity-60">{user.id.toUpperCase()}</span>
          <div className="flex items-center gap-1">
            {Array.from({ length: totalCases }).map((_, i) => (
              <div key={i} className={`w-5 h-1 rounded-full ${i === caseIndex ? "bg-white" : "bg-white/30"}`} />
            ))}
          </div>
        </div>
      </header>

      {/* Patient info strip */}
      <div className="bg-card border-b border-border px-6 py-2.5 flex items-center gap-5 shrink-0">
        <div>
          <span className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest block">Patient</span>
          <span className="font-mono text-sm font-bold text-foreground">{caseData.patientId}</span>
        </div>
        <div className="w-px h-5 bg-border" />
        <div className="flex items-start gap-1.5">
          <MapPin size={12} className="text-accent mt-1 shrink-0" />
          <div>
            <span className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest block">Lesion location</span>
            <span className="text-sm font-medium text-foreground">{caseData.patientContext.lesionLocation}</span>
          </div>
        </div>
        <div className="w-px h-5 bg-border" />
        <div>
          <span className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest block">Age / Sex</span>
          <span className="text-sm text-foreground">{caseData.patientContext.age} yrs · {caseData.patientContext.sex}</span>
        </div>
        {alreadyDone && (
          <div className="ml-auto flex items-center gap-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded">
            <CheckCircle2 size={12} /> Submitted
          </div>
        )}
      </div>

      {/* 3-column body */}
      <div className="flex-1 flex overflow-hidden min-h-0">

        {/* Col 1: Images & Context */}
        <div className="flex-1 flex flex-col border-r border-border overflow-hidden bg-card min-w-0">
          <div className="border-b border-border flex shrink-0">
            {([
              { id: "images", icon: Eye, label: "Dermoscopy Images" },
              { id: "context", icon: FileText, label: "Patient Context" },
            ] as const).map(t => (
              <button key={t.id} onClick={() => setTab(t.id)}
                className={`flex items-center gap-1.5 px-5 py-2.5 text-xs font-medium border-b-2 transition-colors ${
                  tab === t.id ? "border-accent text-accent" : "border-transparent text-muted-foreground hover:text-foreground"
                }`}>
                <t.icon size={12} /> {t.label}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto" style={{ scrollbarWidth: "none" }}>
            {tab === "images" ? (
              <div className="flex h-full min-h-0">
                <div className="flex-1 flex flex-col p-5 gap-3 min-w-0">
                  {caseData.visits.length > 1 && (
                    <div className="flex flex-wrap gap-1.5 shrink-0">
                      {caseData.visits.map((v, i) => (
                        <button key={i} onClick={() => { setVisitIdx(i); setImgIdx(0); }}
                          className={`text-[10px] px-2.5 py-1 rounded font-mono transition-colors ${
                            visitIdx === i ? "bg-primary text-white" : "bg-muted text-muted-foreground hover:bg-secondary"
                          }`}>
                          {i === 0 ? "Current" : v.dateLabel}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className="flex-1 min-h-0">
                    <ZoomableImage fill>{activeImage.renderFn(`main-${visitIdx}-${imgIdx}`)}</ZoomableImage>
                  </div>
                  <p className="text-center text-[10px] font-mono text-muted-foreground shrink-0">
                    {activeImage.label}
                    {visitIdx > 0 && <span className="ml-1.5 text-accent">· {activeVisit.dateLabel}</span>}
                  </p>
                  {activeVisit.images.length > 1 && (
                    <div className="flex justify-center gap-2 shrink-0">
                      {activeVisit.images.map((im, i) => (
                        <button key={i} onClick={() => setImgIdx(i)}
                          className={`w-14 h-14 rounded overflow-hidden border-2 transition-all ${imgIdx === i ? "border-accent" : "border-slate-600 opacity-55 hover:opacity-90"}`}>
                          {im.renderFn(`thumb-${visitIdx}-${i}`)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="w-44 shrink-0 border-l border-border flex flex-col p-3 gap-3">
                  <p className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest text-center">Body location</p>
                  <div className="flex-1 flex items-start justify-center" style={{ maxHeight: 200 }}>
                    <BodyMapSVG currentCoord={caseData.bodyCoord} currentIsPosterior={caseData.bodyIsPosterior}
                      otherLesions={caseData.otherLesions} selectedIdx={-1} />
                  </div>
                  <div className="shrink-0 space-y-1">
                    <div className="flex items-center gap-1.5 text-[9px] font-mono text-muted-foreground">
                      <div className="w-2.5 h-2.5 rounded-full bg-accent shrink-0" /><span>Current</span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[9px] font-mono text-muted-foreground">
                      <div className="w-2.5 h-2.5 rounded-full bg-slate-400 shrink-0" /><span>Others</span>
                    </div>
                  </div>
                  <button onClick={() => setShowComparison(true)}
                    className="w-full py-2 text-[10px] font-medium border border-border rounded text-muted-foreground hover:border-accent hover:text-accent transition-colors flex items-center justify-center gap-1.5 shrink-0">
                    <Columns size={11} /> Compare
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-5 max-w-2xl">
                <div className="mb-4 p-4 bg-primary/5 border-l-4 border-accent rounded-r-lg">
                  <p className="font-mono text-[10px] text-accent uppercase tracking-widest mb-1">Lesion location</p>
                  <p className="text-base font-semibold text-foreground">{caseData.patientContext.lesionLocation}</p>
                  <p className="text-xs text-muted-foreground mt-1">{caseData.patientContext.lesionDuration}</p>
                </div>
                <div className="space-y-3">
                  {([
                    { label: "Referral reason", value: caseData.patientContext.referralReason },
                    { label: "Medical history", value: caseData.patientContext.medicalHistory },
                    { label: "Medications", value: caseData.patientContext.medications },
                    { label: "Family history", value: caseData.patientContext.familyHistory },
                    { label: "Insurance / pathway", value: caseData.patientContext.insurance },
                  ] as const).map(({ label, value }) => (
                    <div key={label} className="border border-border rounded p-3 bg-background">
                      <p className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest mb-1">{label}</p>
                      <p className="text-sm text-foreground leading-relaxed">{value}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Col 2: AI Checklist */}
        {EFFECTIVE_GROUP !== "no-ai" && (
          <div className="w-72 shrink-0 flex flex-col border-r border-border overflow-hidden">
            <div className="px-4 py-3 border-b border-border shrink-0 bg-card">
              {aiRevealed ? (
                <>
                  <div className="flex items-center gap-2">
                    <Brain size={13} className="text-accent" />
                    <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">AI · 7-Point Checklist</span>
                  </div>
                  <div className="mt-1">
                    <span className="font-mono text-xs font-bold text-foreground">{flaggedCount}/7</span>
                    <span className="font-mono text-xs text-muted-foreground ml-1.5">flagged · Score {totalScore}</span>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <Lock size={13} className="text-muted-foreground" />
                    <span className="font-mono text-[10px] uppercase tracking-widest text-muted-foreground">AI Analysis</span>
                    <span className="font-mono text-[9px] text-muted-foreground/50 bg-muted px-1.5 py-0.5 rounded ml-auto">7 criteria</span>
                  </div>
                  <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">
                    Hidden until you submit your initial assessment
                  </p>
                </>
              )}
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-2" style={{ scrollbarWidth: "none" }}>
              {caseData.aiChecklist.map((item, i) =>
                aiRevealed ? (
                  <div key={i} className={`rounded border p-3 ${item.flagged ? "bg-amber-50 border-amber-200" : "bg-card border-border"}`}>
                    <div className="flex items-start gap-2">
                      <div className={`w-4 h-4 rounded-full flex items-center justify-center mt-0.5 shrink-0 ${item.flagged ? "bg-amber-500" : "bg-muted"}`}>
                        {item.flagged
                          ? <AlertTriangle size={8} className="text-white" />
                          : <CheckCircle2 size={8} className="text-muted-foreground" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <p className={`text-[11px] font-medium leading-tight ${item.flagged ? "text-amber-900" : "text-foreground"}`}>
                            {item.criterion}
                          </p>
                          <span className={`font-mono text-[10px] shrink-0 ${item.flagged ? "text-amber-700 font-bold" : "text-muted-foreground"}`}>
                            {item.flagged ? `+${item.score}` : "—"}
                          </span>
                        </div>
                        <p className={`text-[10px] mt-0.5 leading-relaxed ${item.flagged ? "text-amber-800" : "text-muted-foreground"}`}>
                          {item.note}
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div key={i} className="rounded border p-3 bg-card border-border">
                    <div className="flex items-start gap-2">
                      <div className="w-4 h-4 rounded-full bg-muted border border-border flex items-center justify-center mt-0.5 shrink-0">
                        <div className="w-1.5 h-1.5 rounded-full bg-muted-foreground/25" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-[11px] font-medium text-foreground leading-tight">{item.criterion}</p>
                          <span className="font-mono text-[10px] text-muted-foreground/30 shrink-0 select-none">—</span>
                        </div>
                        <p className="text-[10px] text-muted-foreground/30 mt-0.5 select-none tracking-widest">· · · · · · ·</p>
                      </div>
                    </div>
                  </div>
                )
              )}
            </div>
          </div>
        )}

        {/* Col 3: Your Assessment */}
        <div className="w-[380px] shrink-0 flex flex-col overflow-hidden">
          <div className="px-5 py-3 border-b border-border bg-card shrink-0">
            <p className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest">Your Assessment</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              {EFFECTIVE_GROUP === "recommendation-first"
                ? "AI-suggested selections are pre-filled. Edit as needed before submitting."
                : EFFECTIVE_GROUP === "cognition-first" && !aiRevealed
                ? "Select your diagnosis and action, then reveal the AI assessment."
                : EFFECTIVE_GROUP === "cognition-first" && aiRevealed
                ? "AI assessment is now visible. You may revise your selections before submitting."
                : "No AI assistance. Select your own diagnosis and recommended action."}
            </p>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-5 space-y-5" style={{ scrollbarWidth: "none" }}>
            {/* Diagnosis */}
            <div>
              <label className="block text-sm font-semibold text-foreground mb-2">Diagnosis</label>
              <div className="relative">
                <select value={diagnosis} onChange={e => setDiagnosis(e.target.value)}
                  disabled={alreadyDone} className={selectClass}>
                  {DIAGNOSIS_OPTIONS.map(o => (
                    <option key={o.value} value={o.value} disabled={o.value === ""}>{o.label}</option>
                  ))}
                </select>
                <Chevron />
              </div>
              {EFFECTIVE_GROUP === "cognition-first" && aiRevealed && (
                <div className="mt-2 px-3 py-2 bg-accent/5 border border-accent/20 rounded-lg flex items-center gap-2">
                  <Brain size={11} className="text-accent shrink-0" />
                  <div className="flex-1 min-w-0">
                    <span className="text-[11px] text-muted-foreground">AI suggests: </span>
                    <span className="text-[11px] font-semibold text-accent">{aiDiagnosisLabel}</span>
                  </div>
                  <CompBadge field={diagnosis} preReveal={preRevealDiagnosis} aiValue={caseData.aiDiagnosisValue} />
                </div>
              )}
              {diagnosis && (
                <ConfidenceSlider value={diagConf} onChange={setDiagConf} disabled={alreadyDone} />
              )}
            </div>

            {/* Recommended action */}
            <div>
              <label className="block text-sm font-semibold text-foreground mb-2">Recommended action</label>
              <div className="relative">
                <select value={action} onChange={e => setAction(e.target.value)}
                  disabled={alreadyDone} className={selectClass}>
                  {ACTION_OPTIONS.map(o => (
                    <option key={o.value} value={o.value} disabled={o.value === ""}>{o.label}</option>
                  ))}
                </select>
                <Chevron />
              </div>
              {EFFECTIVE_GROUP === "cognition-first" && aiRevealed && (
                <div className="mt-2 px-3 py-2 bg-accent/5 border border-accent/20 rounded-lg flex items-center gap-2">
                  <Brain size={11} className="text-accent shrink-0" />
                  <div className="flex-1 min-w-0">
                    <span className="text-[11px] text-muted-foreground">AI suggests: </span>
                    <span className="text-[11px] font-semibold text-accent">{aiActionLabel}</span>
                  </div>
                  <CompBadge field={action} preReveal={preRevealAction} aiValue={caseData.aiActionValue} />
                </div>
              )}
              {action && (
                <ConfidenceSlider value={actionConf} onChange={setActionConf} disabled={alreadyDone} />
              )}
            </div>

            {/* Action area */}
            {alreadyDone ? (
              <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg">
                <div className="flex items-center gap-2 text-emerald-700 text-sm font-medium">
                  <CheckCircle2 size={16} /> Response submitted
                </div>
                {existingSub && (
                  <p className="font-mono text-[10px] text-emerald-600 mt-1">
                    {new Date(existingSub.timestamp).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
                  </p>
                )}
                {existingSub?.group === "cognition-first" && (existingSub.diagnosisChanged || existingSub.actionChanged) && (
                  <p className="text-[10px] font-mono text-amber-700 mt-1.5">
                    Revised after AI reveal:{" "}
                    {[existingSub.diagnosisChanged && "diagnosis", existingSub.actionChanged && "action"]
                      .filter(Boolean).join(" & ")}
                  </p>
                )}
              </div>
            ) : EFFECTIVE_GROUP === "cognition-first" && !aiRevealed ? (
              <button onClick={handleReveal} disabled={!diagnosis || !action}
                className="w-full py-3 px-4 bg-accent text-white text-sm font-medium rounded-lg hover:bg-accent/90 active:scale-[0.99] transition-all disabled:opacity-40 disabled:cursor-not-allowed">
                Reveal AI assessment →
              </button>
            ) : (
              <button onClick={handleSubmit} disabled={!diagnosis || !action}
                className="w-full py-3 px-4 bg-primary text-primary-foreground text-sm font-medium rounded-lg hover:bg-primary/90 active:scale-[0.99] transition-all disabled:opacity-40 disabled:cursor-not-allowed">
                Submit decision →
              </button>
            )}
          </div>
        </div>
      </div>

      {showComparison && (
        <ComparisonModal visits={caseData.visits} bodyCoord={caseData.bodyCoord}
          bodyIsPosterior={caseData.bodyIsPosterior} otherLesions={caseData.otherLesions}
          onClose={() => setShowComparison(false)} />
      )}
    </div>
  );
}

// ─── Researcher Panel ────────────────────────────────────────────────────────────

const CHECKLIST_CRITERIA = [
  "Atypical pigment network",
  "Blue-white veil",
  "Atypical vascular pattern",
  "Irregular streaks",
  "Irregular pigmentation",
  "Irregular dots/globules",
  "Regression structures",
];

const DEFAULT_CRITERION_SCORE: Record<string, number> = {
  "Atypical pigment network": 2, "Blue-white veil": 2, "Atypical vascular pattern": 2,
  "Irregular streaks": 1, "Irregular pigmentation": 1, "Irregular dots/globules": 1, "Regression structures": 1,
};

function defaultChecklist(): ChecklistItem[] {
  return CHECKLIST_CRITERIA.map(c => ({ criterion: c, flagged: false, score: DEFAULT_CRITERION_SCORE[c] ?? 1, note: "" }));
}

function defaultPatientContext(): PatientContext {
  return { age: 0, sex: "Female", medicalHistory: "", medications: "", familyHistory: "", insurance: "", referralReason: "", lesionDuration: "", lesionLocation: "" };
}

function newResearcherCase(id: string): ResearcherCase {
  return {
    id, patientId: "", bodyCoord: [40, 70], bodyIsPosterior: false,
    aiDiagnosisValue: "", aiActionValue: "",
    currentImages: [], previousVisits: [], otherLesions: [],
    patientContext: defaultPatientContext(),
    aiChecklist: defaultChecklist(),
  };
}

type EditorTab = "info" | "context" | "images" | "lesions" | "ai";

function CaseEditor({ rc, onSave, onCancel }: {
  rc: ResearcherCase;
  onSave: (updated: ResearcherCase) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<ResearcherCase>(() => JSON.parse(JSON.stringify(rc)));
  const [activeTab, setActiveTab] = useState<EditorTab>("info");

  const set = <K extends keyof ResearcherCase>(k: K, v: ResearcherCase[K]) =>
    setDraft(d => ({ ...d, [k]: v }));

  const setCtx = <K extends keyof PatientContext>(k: K, v: PatientContext[K]) =>
    setDraft(d => ({ ...d, patientContext: { ...d.patientContext, [k]: v } }));

  const setChecklist = (idx: number, field: keyof ChecklistItem, value: unknown) =>
    setDraft(d => ({ ...d, aiChecklist: d.aiChecklist.map((item, i) => i === idx ? { ...item, [field]: value } : item) }));

  const addCurrentImage = async (file: File) => {
    const src = await fileToDataUrl(file);
    setDraft(d => ({ ...d, currentImages: [...d.currentImages, { label: file.name.replace(/\.[^.]+$/, ""), src }] }));
  };

  const removeCurrentImage = (i: number) =>
    setDraft(d => ({ ...d, currentImages: d.currentImages.filter((_, j) => j !== i) }));

  const updateCurrentLabel = (i: number, label: string) =>
    setDraft(d => ({ ...d, currentImages: d.currentImages.map((im, j) => j === i ? { ...im, label } : im) }));

  const addPreviousVisit = () =>
    setDraft(d => ({ ...d, previousVisits: [...d.previousVisits, { visitLabel: `Visit ${d.previousVisits.length + 2}`, dateLabel: "", images: [] }] }));

  const removePreviousVisit = (i: number) =>
    setDraft(d => ({ ...d, previousVisits: d.previousVisits.filter((_, j) => j !== i) }));

  const updateVisit = (vi: number, field: "visitLabel" | "dateLabel", val: string) =>
    setDraft(d => ({ ...d, previousVisits: d.previousVisits.map((v, i) => i === vi ? { ...v, [field]: val } : v) }));

  const addVisitImage = async (vi: number, file: File) => {
    const src = await fileToDataUrl(file);
    setDraft(d => ({
      ...d,
      previousVisits: d.previousVisits.map((v, i) =>
        i === vi ? { ...v, images: [...v.images, { label: file.name.replace(/\.[^.]+$/, ""), src }] } : v
      ),
    }));
  };

  const removeVisitImage = (vi: number, ii: number) =>
    setDraft(d => ({
      ...d,
      previousVisits: d.previousVisits.map((v, i) =>
        i === vi ? { ...v, images: v.images.filter((_, j) => j !== ii) } : v
      ),
    }));

  const addOtherLesion = () =>
    setDraft(d => ({ ...d, otherLesions: [...d.otherLesions, { label: "", bodyCoord: [40, 100], isPosterior: false, image: { label: "", src: "" } }] }));

  const removeOtherLesion = (i: number) =>
    setDraft(d => ({ ...d, otherLesions: d.otherLesions.filter((_, j) => j !== i) }));

  const updateOtherLesion = (i: number, patch: Partial<ResearcherCase["otherLesions"][number]>) =>
    setDraft(d => ({ ...d, otherLesions: d.otherLesions.map((ol, j) => j === i ? { ...ol, ...patch } : ol) }));

  const setOtherLesionImage = async (i: number, file: File) => {
    const src = await fileToDataUrl(file);
    updateOtherLesion(i, { image: { label: file.name.replace(/\.[^.]+$/, ""), src } });
  };

  const inputCls = "w-full px-3 py-2 text-sm border border-border rounded bg-background focus:outline-none focus:ring-2 focus:ring-accent/30 text-foreground";
  const labelCls = "block text-xs font-mono uppercase tracking-widest text-muted-foreground mb-1";

  const tabs: { id: EditorTab; label: string }[] = [
    { id: "info", label: "Patient Info" },
    { id: "context", label: "Clinical Context" },
    { id: "images", label: "Images" },
    { id: "lesions", label: "Other Lesions" },
    { id: "ai", label: "AI Assessment" },
  ];

  return (
    <div className="fixed inset-0 z-50 bg-background flex flex-col">
      <div className="bg-primary text-primary-foreground px-6 py-3 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3">
          <Settings size={15} />
          <span className="font-mono text-sm tracking-widest uppercase">
            {rc.patientId ? `Edit — ${rc.patientId}` : "New Case"}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={onCancel}
            className="flex items-center gap-1.5 text-xs opacity-70 hover:opacity-100 py-1.5 px-3 rounded hover:bg-white/10 transition-colors">
            <X size={14} /> Cancel
          </button>
          <button onClick={() => onSave(draft)}
            className="flex items-center gap-1.5 text-xs bg-accent text-white py-1.5 px-3 rounded hover:bg-accent/90 transition-colors">
            <Save size={14} /> Save case
          </button>
        </div>
      </div>

      <div className="flex border-b border-border bg-card shrink-0 overflow-x-auto">
        {tabs.map(t => (
          <button key={t.id} onClick={() => setActiveTab(t.id)}
            className={`px-5 py-2.5 text-xs font-medium border-b-2 whitespace-nowrap transition-colors ${
              activeTab === t.id ? "border-accent text-accent" : "border-transparent text-muted-foreground hover:text-foreground"
            }`}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-6 py-6 space-y-5">

          {activeTab === "info" && (
            <>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className={labelCls}>Patient ID</label>
                  <input className={inputCls} value={draft.patientId}
                    onChange={e => set("patientId", e.target.value)} placeholder="e.g. PT-0001" />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={labelCls}>Age</label>
                    <input type="number" className={inputCls} value={draft.patientContext.age || ""}
                      onChange={e => setCtx("age", Number(e.target.value))} placeholder="years" />
                  </div>
                  <div>
                    <label className={labelCls}>Sex</label>
                    <select className={inputCls} value={draft.patientContext.sex}
                      onChange={e => setCtx("sex", e.target.value)}>
                      <option>Female</option><option>Male</option><option>Other</option>
                    </select>
                  </div>
                </div>
              </div>
              <div>
                <label className={labelCls}>Lesion location</label>
                <input className={inputCls} value={draft.patientContext.lesionLocation}
                  onChange={e => setCtx("lesionLocation", e.target.value)} placeholder="e.g. Left posterior shoulder" />
              </div>
              <div>
                <label className={labelCls}>Lesion duration</label>
                <input className={inputCls} value={draft.patientContext.lesionDuration}
                  onChange={e => setCtx("lesionDuration", e.target.value)} placeholder="e.g. ~8 years; change noted in last 4 months" />
              </div>
              <div>
                <label className={labelCls}>Body location — click map to set</label>
                <div className="flex gap-5 items-start p-4 border border-border rounded bg-card">
                  <div className="w-32 shrink-0">
                    <BodyMapSVG currentCoord={draft.bodyCoord} currentIsPosterior={draft.bodyIsPosterior}
                      otherLesions={[]} selectedIdx={-1}
                      onPick={coord => set("bodyCoord", coord)} />
                  </div>
                  <div className="space-y-2">
                    <p className="font-mono text-xs text-muted-foreground">
                      x={draft.bodyCoord[0]}, y={draft.bodyCoord[1]}
                    </p>
                    <label className="flex items-center gap-2 text-sm cursor-pointer text-foreground">
                      <input type="checkbox" checked={draft.bodyIsPosterior}
                        onChange={e => set("bodyIsPosterior", e.target.checked)} />
                      Posterior surface
                    </label>
                    <p className="text-[10px] text-muted-foreground leading-relaxed">
                      Click on the body diagram to place the index lesion. Dashed ring indicates posterior surface.
                    </p>
                  </div>
                </div>
              </div>
              <div className="pt-2 border-t border-border">
                <p className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest mb-3">AI Suggestions</p>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className={labelCls}>AI Diagnosis</label>
                    <select className={inputCls} value={draft.aiDiagnosisValue}
                      onChange={e => set("aiDiagnosisValue", e.target.value)}>
                      {DIAGNOSIS_OPTIONS.map(o => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={labelCls}>AI Recommended Action</label>
                    <select className={inputCls} value={draft.aiActionValue}
                      onChange={e => set("aiActionValue", e.target.value)}>
                      {ACTION_OPTIONS.map(o => (
                        <option key={o.value} value={o.value}>{o.label}</option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </>
          )}

          {activeTab === "context" && (
            <>
              {([
                { k: "referralReason" as const, label: "Referral reason" },
                { k: "medicalHistory" as const, label: "Medical history" },
                { k: "medications" as const, label: "Medications" },
                { k: "familyHistory" as const, label: "Family history" },
                { k: "insurance" as const, label: "Insurance / pathway" },
              ]).map(({ k, label }) => (
                <div key={k}>
                  <label className={labelCls}>{label}</label>
                  <textarea className={`${inputCls} resize-none`} rows={3}
                    value={draft.patientContext[k]}
                    onChange={e => setCtx(k, e.target.value)}
                    placeholder={`Enter ${label.toLowerCase()}…`} />
                </div>
              ))}
            </>
          )}

          {activeTab === "images" && (
            <>
              <div>
                <p className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest mb-3">Current Visit Images</p>
                <div className="space-y-2 mb-3">
                  {draft.currentImages.map((im, i) => (
                    <div key={i} className="flex items-center gap-3 p-3 border border-border rounded bg-card">
                      {im.src && <img src={im.src} alt={im.label} className="w-14 h-14 object-cover rounded border border-border shrink-0" />}
                      <input className="flex-1 px-2 py-1 text-sm border border-border rounded bg-background text-foreground"
                        value={im.label} onChange={e => updateCurrentLabel(i, e.target.value)}
                        placeholder="Image label" />
                      <button onClick={() => removeCurrentImage(i)}
                        className="text-muted-foreground hover:text-destructive transition-colors p-1">
                        <Trash2 size={14} />
                      </button>
                    </div>
                  ))}
                </div>
                <ImageUploadButton onFile={addCurrentImage} label="Add current visit image" />
              </div>

              <div className="pt-4 border-t border-border">
                <div className="flex items-center justify-between mb-3">
                  <p className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest">Previous Visits</p>
                  <button onClick={addPreviousVisit}
                    className="flex items-center gap-1 text-xs text-accent hover:underline">
                    <Plus size={12} /> Add visit
                  </button>
                </div>
                {draft.previousVisits.length === 0 && (
                  <p className="text-sm text-muted-foreground text-center py-6 border border-dashed border-border rounded">
                    No previous visits added yet.
                  </p>
                )}
                {draft.previousVisits.map((v, vi) => (
                  <div key={vi} className="mb-4 p-4 border border-border rounded bg-card">
                    <div className="flex items-center gap-3 mb-3">
                      <input className="flex-1 px-2 py-1 text-sm border border-border rounded bg-background text-foreground"
                        value={v.visitLabel} onChange={e => updateVisit(vi, "visitLabel", e.target.value)}
                        placeholder="Visit label" />
                      <input className="flex-1 px-2 py-1 text-sm border border-border rounded bg-background text-foreground"
                        value={v.dateLabel} onChange={e => updateVisit(vi, "dateLabel", e.target.value)}
                        placeholder="Date (e.g. 3 months ago)" />
                      <button onClick={() => removePreviousVisit(vi)}
                        className="text-muted-foreground hover:text-destructive transition-colors p-1">
                        <Trash2 size={14} />
                      </button>
                    </div>
                    <div className="space-y-2 mb-2">
                      {v.images.map((im, ii) => (
                        <div key={ii} className="flex items-center gap-2">
                          {im.src && <img src={im.src} alt={im.label} className="w-10 h-10 object-cover rounded border border-border shrink-0" />}
                          <span className="text-sm text-foreground flex-1 truncate">{im.label || "Untitled"}</span>
                          <button onClick={() => removeVisitImage(vi, ii)}
                            className="text-muted-foreground hover:text-destructive p-1">
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                    <ImageUploadButton onFile={f => addVisitImage(vi, f)} label="Add image" />
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === "lesions" && (
            <>
              <div className="flex items-center justify-between mb-2">
                <p className="font-mono text-[10px] text-muted-foreground uppercase tracking-widest">Other Body Lesions (Ugly Duckling)</p>
                <button onClick={addOtherLesion}
                  className="flex items-center gap-1 text-xs text-accent hover:underline">
                  <Plus size={12} /> Add lesion
                </button>
              </div>
              {draft.otherLesions.length === 0 && (
                <p className="text-sm text-muted-foreground text-center py-10 border border-dashed border-border rounded">
                  No other lesions added. Add lesions for Ugly Duckling comparison.
                </p>
              )}
              {draft.otherLesions.map((ol, i) => (
                <div key={i} className="p-4 border border-border rounded bg-card mb-3">
                  <div className="flex items-start gap-5">
                    <div className="flex-1 space-y-3">
                      <div>
                        <label className={labelCls}>Lesion label</label>
                        <input className={inputCls} value={ol.label}
                          onChange={e => updateOtherLesion(i, { label: e.target.value })}
                          placeholder="e.g. Right lower leg" />
                      </div>
                      <label className="flex items-center gap-2 text-sm cursor-pointer text-foreground">
                        <input type="checkbox" checked={ol.isPosterior}
                          onChange={e => updateOtherLesion(i, { isPosterior: e.target.checked })} />
                        Posterior surface
                      </label>
                      <div>
                        <label className={labelCls}>Image</label>
                        {ol.image.src ? (
                          <div className="flex items-center gap-3">
                            <img src={ol.image.src} alt={ol.image.label} className="w-16 h-16 object-cover rounded border border-border" />
                            <div className="space-y-1">
                              <p className="text-xs text-muted-foreground truncate">{ol.image.label}</p>
                              <ImageUploadButton onFile={f => setOtherLesionImage(i, f)} label="Replace" />
                            </div>
                          </div>
                        ) : (
                          <ImageUploadButton onFile={f => setOtherLesionImage(i, f)} label="Upload image" />
                        )}
                      </div>
                    </div>
                    <div className="shrink-0 flex flex-col items-center">
                      <p className="font-mono text-[9px] text-muted-foreground uppercase tracking-widest mb-1">Click to set</p>
                      <div className="w-28 border border-border rounded p-1 bg-background">
                        <BodyMapSVG
                          currentCoord={draft.bodyCoord}
                          currentIsPosterior={draft.bodyIsPosterior}
                          otherLesions={draft.otherLesions.map(x => ({ label: x.label, bodyCoord: x.bodyCoord, isPosterior: x.isPosterior }))}
                          selectedIdx={i}
                          onPick={coord => updateOtherLesion(i, { bodyCoord: coord })}
                        />
                      </div>
                      <p className="text-[9px] text-muted-foreground mt-1">x={ol.bodyCoord[0]}, y={ol.bodyCoord[1]}</p>
                      <button onClick={() => removeOtherLesion(i)}
                        className="mt-2 flex items-center gap-1 text-xs text-muted-foreground hover:text-destructive transition-colors">
                        <Trash2 size={11} /> Remove
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}

          {activeTab === "ai" && (
            <>
              <p className="text-sm text-muted-foreground">Configure the AI&apos;s 7-point dermoscopy checklist results for this case.</p>
              <div className="space-y-3">
                {draft.aiChecklist.map((item, i) => (
                  <div key={i} className={`p-4 border rounded ${item.flagged ? "border-amber-200 bg-amber-50" : "border-border bg-card"}`}>
                    <div className="flex items-center gap-3 mb-2">
                      <button type="button" onClick={() => setChecklist(i, "flagged", !item.flagged)}
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 border-2 transition-colors ${
                          item.flagged ? "bg-amber-500 border-amber-500" : "border-muted-foreground/40 bg-card"
                        }`}>
                        {item.flagged && <AlertTriangle size={9} className="text-white" />}
                      </button>
                      <p className="font-medium text-sm flex-1 text-foreground">{item.criterion}</p>
                      <div className="flex items-center gap-1.5">
                        <label className="text-xs text-muted-foreground">Score</label>
                        <input type="number" min={0} max={3} value={item.score}
                          onChange={e => setChecklist(i, "score", Number(e.target.value))}
                          className="w-12 px-2 py-0.5 text-sm border border-border rounded text-center bg-background text-foreground" />
                      </div>
                    </div>
                    <input className="w-full px-2 py-1.5 text-xs border border-border rounded bg-background text-foreground"
                      value={item.note}
                      onChange={e => setChecklist(i, "note", e.target.value)}
                      placeholder="Clinical note for this criterion…" />
                  </div>
                ))}
              </div>
            </>
          )}

        </div>
      </div>
    </div>
  );
}

function ResearcherPanel() {
  const [authed, setAuthed] = useState(false);
  const [code, setCode] = useState("");
  const [codeErr, setCodeErr] = useState(false);
  const [selectedDate, setSelectedDate] = useState(getTodayKey());
  const [cases, setCases] = useState<ResearcherCase[]>([]);
  const [editing, setEditing] = useState<ResearcherCase | null>(null);

  useEffect(() => {
    setCases(getResearcherCases(selectedDate));
  }, [selectedDate]);

  const handleSave = (updated: ResearcherCase) => {
    const next = cases.some(c => c.id === updated.id)
      ? cases.map(c => c.id === updated.id ? updated : c)
      : [...cases, updated];
    setCases(next);
    saveResearcherCases(selectedDate, next);
    setEditing(null);
  };

  const handleDelete = (id: string) => {
    if (!confirm("Delete this case? This cannot be undone.")) return;
    const next = cases.filter(c => c.id !== id);
    setCases(next);
    saveResearcherCases(selectedDate, next);
  };

  if (!authed) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center px-4">
        <div className="bg-card border border-border rounded-lg p-8 w-80 shadow-sm">
          <div className="flex items-center gap-2 mb-1">
            <Settings size={16} className="text-accent" />
            <h2 className="font-serif text-xl font-bold text-foreground">Researcher Access</h2>
          </div>
          <p className="text-xs text-muted-foreground mb-5">Enter the access code to manage study cases.</p>
          <input type="password" value={code}
            onChange={e => { setCode(e.target.value); setCodeErr(false); }}
            onKeyDown={e => { if (e.key === "Enter") { if (code === "researcher2024") setAuthed(true); else setCodeErr(true); } }}
            placeholder="Access code"
            className="w-full px-3 py-2.5 border border-border rounded text-sm mb-2 focus:outline-none focus:ring-2 focus:ring-accent/40 bg-background text-foreground" />
          {codeErr && <p className="text-xs text-destructive mb-2">Incorrect code.</p>}
          <button onClick={() => { if (code === "researcher2024") setAuthed(true); else setCodeErr(true); }}
            className="w-full py-2.5 bg-primary text-primary-foreground rounded text-sm font-medium hover:bg-primary/90 transition-colors">
            Access panel
          </button>
          <p className="text-[10px] text-muted-foreground mt-3 text-center font-mono">Hint: researcher2024</p>
        </div>
      </div>
    );
  }

  return (
    <>
      {editing && (
        <CaseEditor rc={editing} onSave={handleSave} onCancel={() => setEditing(null)} />
      )}
      <div className="min-h-screen bg-background">
        <header className="bg-primary text-primary-foreground px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Settings size={15} />
            <span className="font-mono text-xs tracking-widest uppercase opacity-90">DermStudy · Researcher Panel</span>
          </div>
          <div className="flex items-center gap-2">
            <Calendar size={13} className="text-white/60" />
            <input type="date" value={selectedDate} onChange={e => setSelectedDate(e.target.value)}
              className="bg-white/10 border border-white/20 rounded px-2 py-1 text-xs text-white font-mono focus:outline-none focus:ring-2 focus:ring-white/30" />
          </div>
        </header>

        <main className="max-w-3xl mx-auto px-6 py-8">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h1 className="font-serif text-2xl font-bold text-foreground">Case Manager</h1>
              <p className="text-sm text-muted-foreground mt-0.5">
                {cases.length} case{cases.length !== 1 ? "s" : ""} for {selectedDate}
                {selectedDate === getTodayKey() ? " (today)" : ""}
              </p>
            </div>
            <button onClick={() => setEditing(newResearcherCase(`case-${Date.now()}`))}
              className="flex items-center gap-1.5 px-4 py-2 bg-primary text-primary-foreground text-sm font-medium rounded hover:bg-primary/90 transition-colors">
              <Plus size={14} /> Add case
            </button>
          </div>

          {cases.length === 0 ? (
            <div className="text-center py-20 border border-dashed border-border rounded-lg bg-card">
              <p className="text-muted-foreground mb-1">No cases configured for this date.</p>
              <p className="text-sm text-muted-foreground mb-4">Participants will see the built-in placeholder cases if none are added here.</p>
              <button onClick={() => setEditing(newResearcherCase(`case-${Date.now()}`))}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-accent text-white text-sm rounded hover:bg-accent/90">
                <Plus size={14} /> Add first case
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {cases.map((c, i) => {
                const dxLabel = DIAGNOSIS_OPTIONS.find(o => o.value === c.aiDiagnosisValue)?.label;
                const rxLabel = ACTION_OPTIONS.find(o => o.value === c.aiActionValue)?.label;
                return (
                  <div key={c.id} className="bg-card border border-border rounded-lg p-5 flex items-center gap-4">
                    <div className="w-8 h-8 rounded bg-muted flex items-center justify-center font-mono text-sm font-bold text-muted-foreground shrink-0">
                      {i + 1}
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="font-mono text-xs font-bold text-foreground">{c.patientId || "—"}</span>
                        {c.patientContext.lesionLocation && (
                          <>
                            <span className="text-muted-foreground/40">·</span>
                            <span className="text-xs text-muted-foreground truncate">{c.patientContext.lesionLocation}</span>
                          </>
                        )}
                      </div>
                      <p className="text-sm text-foreground">
                        {c.patientContext.age ? `${c.patientContext.age} yrs, ` : ""}{c.patientContext.sex}
                        {c.currentImages.length > 0 && (
                          <span className="text-muted-foreground ml-2">· {c.currentImages.length} image{c.currentImages.length !== 1 ? "s" : ""}</span>
                        )}
                      </p>
                      {(dxLabel || rxLabel) && (
                        <p className="text-xs text-muted-foreground mt-0.5 font-mono">
                          AI: {dxLabel ?? "—"} · {rxLabel ?? "—"}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button onClick={() => setEditing(c)}
                        className="flex items-center gap-1 text-xs px-3 py-1.5 border border-border rounded text-muted-foreground hover:border-accent hover:text-accent transition-colors">
                        <Pencil size={12} /> Edit
                      </button>
                      <button onClick={() => handleDelete(c.id)}
                        className="flex items-center gap-1 text-xs px-3 py-1.5 border border-border rounded text-muted-foreground hover:border-destructive hover:text-destructive transition-colors">
                        <Trash2 size={12} /> Delete
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="mt-10 pt-6 border-t border-border">
            <p className="text-xs text-muted-foreground leading-relaxed">
              Cases are stored in the browser&apos;s local storage per date. Participants accessing the study URL
              on the same device will automatically see these cases instead of the built-in placeholders.
              For multi-device deployment, export cases and import them on each device (future feature).
            </p>
          </div>
        </main>
      </div>
    </>
  );
}

// ─── Root ───────────────────────────────────────────────────────────────────────

type Screen = { name: "login" } | { name: "dashboard" } | { name: "case"; index: number };

export default function App() {
  const [user, setUser] = useState<MockUser | null>(null);
  const [screen, setScreen] = useState<Screen>({ name: "login" });
  const [todayCases] = useState<CaseData[]>(() => loadTodayCases());

  useEffect(() => {
    const session = getSession();
    if (session) {
      const u = MOCK_USERS.find(u => u.id === session.userId);
      if (u) { setUser(u); setScreen({ name: "dashboard" }); }
    }
  }, []);

  if (RESEARCHER_MODE) return <ResearcherPanel />;

  if (screen.name === "login" || !user) {
    return <LoginPage onLogin={u => { setUser(u); setSession(u.id); setScreen({ name: "dashboard" }); }} />;
  }
  if (screen.name === "dashboard") {
    return <Dashboard cases={todayCases} user={user}
      onSelectCase={i => setScreen({ name: "case", index: i })}
      onLogout={() => { clearSession(); setUser(null); setScreen({ name: "login" }); }} />;
  }
  if (screen.name === "case") {
    return <CaseReview user={user} caseData={todayCases[screen.index]}
      caseIndex={screen.index} totalCases={todayCases.length}
      onBack={() => setScreen({ name: "dashboard" })}
      onSubmitted={() => setTimeout(() => setScreen({ name: "dashboard" }), 1200)} />;
  }
  return null;
}
