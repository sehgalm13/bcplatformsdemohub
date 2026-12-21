"use client";

import { useEffect } from "react";

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const fieldsOf = (form: HTMLFormElement) =>
  [...form.elements].filter(
    (e): e is Field => (e instanceof HTMLInputElement && (!["hidden", "file", "submit", "button"].includes(e.type) || (e.type === "hidden" && !!e.dataset.keep))) || e instanceof HTMLTextAreaElement || e instanceof HTMLSelectElement,
  );

/**
 * Keeps what was typed in a form when the server refuses to save it (the page comes back with
 * ?error=…): the fields are copied to this browser tab's sessionStorage as they change and put back
 * after a refusal. A successful save (?msg=…) forgets the copy. Nothing leaves the browser. Hidden
 * fields marked `data-keep` (the code chips) are kept too; the form then gets a "fz-draft-restored"
 * event so components holding state can read them back. Render it after those components.
 */
export function KeepDraft({ formId }: { formId: string }) {
  useEffect(() => {
    const form = document.getElementById(formId);
    if (!(form instanceof HTMLFormElement)) return;
    const key = `fz-draft:${location.pathname}:${formId}`;
    const q = new URLSearchParams(location.search);
    if (q.has("msg")) sessionStorage.removeItem(key);
    else if (q.has("error")) {
      try {
        const saved = JSON.parse(sessionStorage.getItem(key) ?? "null") as (string | boolean)[] | null;
        if (saved)
          fieldsOf(form).forEach((el, i) => {
            const v = saved[i];
            if (v === undefined) return;
            if (el instanceof HTMLInputElement && (el.type === "radio" || el.type === "checkbox")) el.checked = v === true;
            else if (typeof v === "string") el.value = v;
          });
        form.dispatchEvent(new Event("fz-draft-restored"));
      } catch {
        /* a broken copy is ignored */
      }
    }
    const save = () => sessionStorage.setItem(key, JSON.stringify(fieldsOf(form).map((el) => (el instanceof HTMLInputElement && (el.type === "radio" || el.type === "checkbox") ? el.checked : el.value))));
    form.addEventListener("input", save);
    form.addEventListener("change", save);
    return () => {
      form.removeEventListener("input", save);
      form.removeEventListener("change", save);
    };
  }, [formId]);
  return null;
}
