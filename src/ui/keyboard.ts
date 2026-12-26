export function bindShortcuts(keyMap: ReadonlyMap<string, () => void>, tick: () => void): void {
  window.addEventListener('keydown', (e) => {
    const el = e.target;
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
    if (el instanceof HTMLElement && el.isContentEditable) return;
    if (el instanceof HTMLInputElement && !['range', 'checkbox'].includes(el.type)) return;
    // Preserve native Space activation, including the click dispatched on keyup.
    if (e.key === ' ' && (el instanceof HTMLButtonElement || (el instanceof HTMLInputElement && el.type === 'checkbox'))) return;
    const run = keyMap.get(e.key.length === 1 ? e.key.toLowerCase() : e.key);
    if (!run) return;
    e.preventDefault();
    if (e.repeat) return; // Keep held shortcuts consumed without toggling again.
    run();
    tick();
  });
}
