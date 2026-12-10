// Bundle-local in-memory replacement for the host's `uiStore`. The image
// editor uses it for ephemeral UI prefs (selected preset slot, panel
// collapsed states). View-state persistence will be a future enhancement
// — for v1 we keep values in-memory per session.

const store = new Map<string, Map<string, string>>();

function ns(name: string): Map<string, string> {
  let m = store.get(name);
  if (!m) {
    m = new Map();
    store.set(name, m);
  }
  return m;
}

export const uiStore = {
  get(namespace: string, key: string): string | null {
    return ns(namespace).get(key) ?? null;
  },
  set(namespace: string, key: string, value: string): void {
    ns(namespace).set(key, value);
  },
  remove(namespace: string, key: string): void {
    ns(namespace).delete(key);
  },
};
