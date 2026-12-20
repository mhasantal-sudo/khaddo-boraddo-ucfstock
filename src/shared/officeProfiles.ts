export const DEFAULT_OFFICE_ID = 'default';

export const STORAGE_OFFICES_REGISTRY_KEY = 'khaddo_boraddo_offices_v1';
export const STORAGE_ACTIVE_OFFICE_KEY = 'khaddo_boraddo_active_office_v1';

export interface OfficeProfile {
  id: string;
  name: string;
  officeLine1?: string;
  spreadsheetId?: string;
  spreadsheetName?: string;
  appsScriptUrl?: string;
  createdAt: string;
  lastSyncedAt?: string;
  isDefault?: boolean;
}

export function sanitizeOfficeId(raw: string): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned || DEFAULT_OFFICE_ID;
}

export function getOfficeStorageKey(baseKey: string, officeId?: string): string {
  const id = sanitizeOfficeId(officeId || getActiveOfficeId());
  if (id === DEFAULT_OFFICE_ID) {
    return baseKey;
  }
  return `${baseKey}__office_${id}`;
}

export function getActiveOfficeId(): string {
  try {
    if (typeof localStorage === 'undefined') return DEFAULT_OFFICE_ID;
    const raw = localStorage.getItem(STORAGE_ACTIVE_OFFICE_KEY);
    if (!raw || !raw.trim()) return DEFAULT_OFFICE_ID;
    return sanitizeOfficeId(raw);
  } catch {
    return DEFAULT_OFFICE_ID;
  }
}

export function setActiveOfficeIdStorage(officeId: string): string {
  const clean = sanitizeOfficeId(officeId);
  try {
    if (typeof localStorage !== 'undefined') {
      if (clean === DEFAULT_OFFICE_ID) {
        localStorage.removeItem(STORAGE_ACTIVE_OFFICE_KEY);
      } else {
        localStorage.setItem(STORAGE_ACTIVE_OFFICE_KEY, clean);
      }
    }
  } catch {
    // ignore storage access issues
  }
  return clean;
}

function buildDefaultOfficeProfile(seed?: Partial<OfficeProfile>): OfficeProfile {
  return {
    id: DEFAULT_OFFICE_ID,
    name: (seed?.name || 'মূল অফিস').trim() || 'মূল অফিস',
    officeLine1: (seed?.officeLine1 || 'উপজেলা খাদ্য নিয়ন্ত্রকের কার্যালয়').trim(),
    spreadsheetId: seed?.spreadsheetId || '',
    spreadsheetName: seed?.spreadsheetName || '',
    appsScriptUrl: seed?.appsScriptUrl || '',
    createdAt: seed?.createdAt || new Date().toISOString(),
    lastSyncedAt: seed?.lastSyncedAt,
    isDefault: true,
  };
}

export function loadOfficeProfiles(defaultSeed?: Partial<OfficeProfile>): OfficeProfile[] {
  let list: OfficeProfile[] = [];
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(STORAGE_OFFICES_REGISTRY_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          list = parsed
            .filter(
              (item): item is OfficeProfile =>
                Boolean(item) && typeof item === 'object' && typeof item.id === 'string' && item.id.trim().length > 0
            )
            .map((item) => ({
              ...item,
              id: sanitizeOfficeId(item.id),
              name: String(item.name || '').trim() || (item.id === DEFAULT_OFFICE_ID ? 'মূল অফিস' : 'অতিরিক্ত অফিস'),
              isDefault: item.id === DEFAULT_OFFICE_ID ? true : Boolean(item.isDefault),
              createdAt: item.createdAt || new Date().toISOString(),
            }));
        }
      }
    }
  } catch {
    list = [];
  }

  const seen = new Set<string>();
  const deduped: OfficeProfile[] = [];
  for (const item of list) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    deduped.push(item);
  }

  if (!seen.has(DEFAULT_OFFICE_ID)) {
    deduped.unshift(buildDefaultOfficeProfile(defaultSeed));
  } else {
    const idx = deduped.findIndex((o) => o.id === DEFAULT_OFFICE_ID);
    if (idx > 0) {
      const [def] = deduped.splice(idx, 1);
      deduped.unshift({ ...def, isDefault: true });
    }
  }

  return deduped;
}

export function saveOfficeProfiles(profiles: OfficeProfile[]): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(STORAGE_OFFICES_REGISTRY_KEY, JSON.stringify(profiles));
  } catch {
    // ignore quota errors
  }
}

export function createOfficeProfileEntry(input: {
  name: string;
  officeLine1?: string;
  spreadsheetId?: string;
  spreadsheetName?: string;
  appsScriptUrl?: string;
}): OfficeProfile {
  const cleanName = input.name.trim() || 'নতুন অফিস';
  const id = `off_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  return {
    id,
    name: cleanName,
    officeLine1: (input.officeLine1 || 'উপজেলা খাদ্য নিয়ন্ত্রকের কার্যালয়').trim(),
    spreadsheetId: (input.spreadsheetId || '').trim(),
    spreadsheetName: (input.spreadsheetName || '').trim(),
    appsScriptUrl: (input.appsScriptUrl || '').trim(),
    createdAt: new Date().toISOString(),
    isDefault: false,
  };
}

export function clearOfficeLocalStorageKeys(officeId: string, baseKeys: string[]): void {
  const clean = sanitizeOfficeId(officeId);
  if (clean === DEFAULT_OFFICE_ID) return;
  try {
    if (typeof localStorage === 'undefined') return;
    for (const baseKey of baseKeys) {
      localStorage.removeItem(getOfficeStorageKey(baseKey, clean));
    }
  } catch {
    // ignore
  }
}
