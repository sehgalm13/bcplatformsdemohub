"use client";

import { useEffect, useState } from "react";

/** Shows or hides the presenter notes (`.su-notes`); the choice is remembered on this browser. */
export function NotesToggle() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const v = localStorage.getItem("su-notes") === "on";
    setOn(v);
    document.documentElement.dataset.suNotes = v ? "on" : "off";
  }, []);
  const toggle = () => {
    const v = !on;
    setOn(v);
    localStorage.setItem("su-notes", v ? "on" : "off");
    document.documentElement.dataset.suNotes = v ? "on" : "off";
  };
  return (
    <button type="button" className="secondary ps-notes-toggle" aria-pressed={on} onClick={toggle} data-testid="su-notes-toggle">
      Presenter notes {on ? "on" : "off"}
    </button>
  );
}
