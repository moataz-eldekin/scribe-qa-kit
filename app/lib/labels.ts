/** Display labels shared by the screens and the report (browser-safe: no Node modules). */
import type { ConflictField, FactKind, Flag, FlagKind, FlagReview, Severity, SpeakerRole } from "./types";

export const FLAG_LABELS: Record<FlagKind, string> = { invented: "Not said in the visit", conflict: "Contradicts the visit", missed: "Left out of the note" };
export const FIELD_LABELS: Record<ConflictField, string> = {
  value: "number or dose",
  frequency: "how often",
  side: "side",
  status: "has or denies",
  about: "patient or family",
  corrected: "corrected later",
  identity: "name, age or sex",
};
export const SEVERITY_LABELS: Record<Severity, string> = { high: "High", medium: "Medium", low: "Low" };
export const ROLE_LABELS: Record<SpeakerRole, string> = { clinician: "Clinician", patient: "Patient", family: "Family", interpreter: "Interpreter", other: "Other" };
export const KIND_LABELS: Record<FactKind, string> = {
  medication: "Medicine",
  allergy: "Allergy",
  problem: "Problem",
  symptom: "Symptom",
  exam: "Exam",
  vital: "Vital sign",
  result: "Result",
  procedure: "Procedure",
  plan: "Plan",
  history: "History",
  social: "Social",
  identity: "Identity",
};
export const WHY_LABELS: Record<NonNullable<FlagReview["why"]>, string> = {
  covered: "The note says it in other words",
  paraphrase: "The visit says the same thing in other words",
  from_chart: "Comes from the record, not the conversation",
  not_clinical: "Small talk, not for the note",
};

export function flagTitle(f: Flag): string {
  return f.kind === "conflict" && f.field ? `${FLAG_LABELS.conflict}: ${FIELD_LABELS[f.field]}` : FLAG_LABELS[f.kind];
}
