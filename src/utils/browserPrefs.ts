export function readBrowserPref(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeBrowserPref(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Installation hints and first-run defaults still work for the current session.
  }
}
