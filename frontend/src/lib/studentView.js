"use client";

// "Student view": a teacher (often also a parent) looks at the student side
// on the same terms as a free student. Remembered on this device only.
import { useSyncExternalStore } from "react";

const KEY = "ss-student-view";
const EVT = "ss-student-view";

export function isStudentView() {
  try { return typeof window !== "undefined" && localStorage.getItem(KEY) === "1"; }
  catch { return false; }
}

export function setStudentView(on) {
  try { if (on) localStorage.setItem(KEY, "1"); else localStorage.removeItem(KEY); } catch {}
  if (typeof window !== "undefined") window.dispatchEvent(new Event(EVT));
}

function subscribe(cb) {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => { window.removeEventListener(EVT, cb); window.removeEventListener("storage", cb); };
}

export function useStudentView() {
  return useSyncExternalStore(subscribe, isStudentView, () => false);
}

/** True when this signed-in teacher is looking at the student side. */
export function teacherInStudentView(user) {
  return user?.role === "teacher" && isStudentView();
}
