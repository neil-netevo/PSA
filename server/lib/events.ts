// In-process event bus: entity changes fan out to realtime subscribers and workflow triggers.

export type ChangeEvent = {
  type: "create" | "update" | "delete";
  entity: string;
  id: string;
  data: any;          // record after the change (before, for delete)
  old_data?: any;     // record before an update
  changed_fields?: string[];
  user?: { id: string; email: string } | null;
};

type Listener = (e: ChangeEvent) => void | Promise<void>;
const listeners: Listener[] = [];

export function onChange(fn: Listener) {
  listeners.push(fn);
}

export function emitChange(e: ChangeEvent) {
  for (const fn of listeners) {
    queueMicrotask(async () => {
      try { await fn(e); } catch (err) { console.error("change listener failed", err); }
    });
  }
}

export function changedFields(oldData: any, newData: any): string[] {
  const keys = new Set([...Object.keys(oldData ?? {}), ...Object.keys(newData ?? {})]);
  const skip = new Set(["updated_date"]);
  return [...keys].filter((k) => !skip.has(k) && JSON.stringify(oldData?.[k]) !== JSON.stringify(newData?.[k]));
}
