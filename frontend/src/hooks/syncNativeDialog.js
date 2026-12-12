export function syncNativeDialog(dialog, isOpen) {
  if (!dialog) return;
  if (isOpen && !dialog.open) dialog.showModal();
  else if (!isOpen && dialog.open) dialog.close();
}
