"use client";

export function PrintReport() {
  return (
    <button type="button" className="secondary" onClick={() => window.print()}>
      Print or save as PDF
    </button>
  );
}
