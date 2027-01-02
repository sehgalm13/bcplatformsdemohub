/** Opens a window with a form on its first field: by itself the browser puts the keyboard on the window's first button, "Close". */
export function openDialog(box: HTMLDialogElement | null): void {
  if (!box || box.open) return;
  box.showModal();
  box.querySelector<HTMLElement>("form :is(input:not([type=hidden]), select, textarea, button[type=submit])")?.focus();
}
