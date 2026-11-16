import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const NTUST_STUDENT_EMAIL = /^[a-z0-9]+@mail\.ntust\.edu\.tw$/;

/** Roster IDs must be uppercase so they match the ID derived from the login email. */
export const STUDENT_ID = /^[A-Z0-9]+$/;

export function normalizeStudentId(raw: string): string | null {
  const id = raw.trim().toUpperCase();
  return STUDENT_ID.test(id) ? id : null;
}

export function toStudentEmail(studentId: string): string {
  return `${studentId.toLowerCase()}@mail.ntust.edu.tw`;
}

/**
 * Student ID derived from the signed-in account's email. This mirrors
 * `myStudentId()` in firestore.rules, which is what the server enforces, so
 * use this rather than any client-stored profile field.
 */
export function studentIdFromEmail(email: string | null | undefined): string | null {
  const normalized = (email ?? "").trim().toLowerCase();
  if (!NTUST_STUDENT_EMAIL.test(normalized)) return null;
  return normalized.split("@")[0].toUpperCase();
}
