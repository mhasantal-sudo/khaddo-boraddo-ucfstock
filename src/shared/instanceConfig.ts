import {
  DEFAULT_LSD_NAMES,
  DEFAULT_OFFICER_PROFILE,
  DEFAULT_UNIONS,
  type OfficerProfileSettings,
} from '../types/allocation';
import {
  DEFAULT_ALLOCATION_APPS_SCRIPT_URL,
  DEFAULT_ALLOCATION_SPREADSHEET_ID,
  SOURCE_DATA_SPREADSHEET_ID,
} from '../types/grain';

function readEnv(key: string): string {
  try {
    const meta = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    return String(meta?.[key] || '').trim();
  } catch {
    return '';
  }
}

function extractSheetIdLite(raw: string): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const m = s.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (m && m[1]) return m[1];
  return /^[a-zA-Z0-9-_]{15,}$/.test(s) ? s : '';
}

const rawStandaloneFlag = readEnv('VITE_STANDALONE_MODE').toLowerCase();
export const IS_STANDALONE_INSTANCE =
  rawStandaloneFlag === 'true' || rawStandaloneFlag === '1' || rawStandaloneFlag === 'yes';

export const INSTANCE_CONFIG = {
  standalone: IS_STANDALONE_INSTANCE,
  officeName: readEnv('VITE_OFFICE_NAME'),
  officeLine1: readEnv('VITE_OFFICE_LINE1') || 'উপজেলা খাদ্য নিয়ন্ত্রকের কার্যালয়',
  officePlace: readEnv('VITE_OFFICE_PLACE') || readEnv('VITE_OFFICE_NAME'),
  lsdName: readEnv('VITE_LSD_NAME'),
  ownerEmail: readEnv('VITE_OWNER_EMAIL').toLowerCase(),
  defaultSpreadsheetId: extractSheetIdLite(readEnv('VITE_DEFAULT_SPREADSHEET_ID')),
  defaultAppsScriptUrl: readEnv('VITE_DEFAULT_APPS_SCRIPT_URL'),
  sourceSpreadsheetId: extractSheetIdLite(readEnv('VITE_SOURCE_SPREADSHEET_ID')),
  apiServerUrl: readEnv('VITE_API_SERVER_URL').replace(/\/+$/, ''),
} as const;

export function isStandaloneInstance(): boolean {
  return IS_STANDALONE_INSTANCE;
}

export function getInstanceOwnerEmail(): string {
  return INSTANCE_CONFIG.ownerEmail;
}

export function getInstanceApiServerUrl(): string {
  const url = INSTANCE_CONFIG.apiServerUrl;
  if (!url) return '';
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
      ? `${parsed.origin}${parsed.pathname === '/' ? '' : parsed.pathname}`.replace(/\/+$/, '')
      : '';
  } catch {
    return '';
  }
}

export function getInstanceDefaultSpreadsheetId(): string {
  if (IS_STANDALONE_INSTANCE) {
    return INSTANCE_CONFIG.defaultSpreadsheetId;
  }
  return INSTANCE_CONFIG.defaultSpreadsheetId || DEFAULT_ALLOCATION_SPREADSHEET_ID;
}

export function getInstanceDefaultAppsScriptUrl(): string {
  if (IS_STANDALONE_INSTANCE) {
    return INSTANCE_CONFIG.defaultAppsScriptUrl;
  }
  return INSTANCE_CONFIG.defaultAppsScriptUrl || DEFAULT_ALLOCATION_APPS_SCRIPT_URL;
}

export function getInstanceSourceSpreadsheetId(): string {
  if (IS_STANDALONE_INSTANCE) {
    return INSTANCE_CONFIG.sourceSpreadsheetId;
  }
  return INSTANCE_CONFIG.sourceSpreadsheetId || SOURCE_DATA_SPREADSHEET_ID;
}

export function getInstanceDefaultOfficerProfile(): OfficerProfileSettings {
  if (!IS_STANDALONE_INSTANCE) {
    return {
      ...DEFAULT_OFFICER_PROFILE,
      unions: [...DEFAULT_UNIONS],
      lsdNames: [...DEFAULT_LSD_NAMES],
    };
  }
  const place = (INSTANCE_CONFIG.officePlace || INSTANCE_CONFIG.officeName || '').trim();
  const shortPlace = place.split(',')[0].trim();
  const district = place.includes(',') ? place.split(',').slice(1).join(',').trim() : '';
  const primaryLsd =
    INSTANCE_CONFIG.lsdName || (shortPlace ? `${shortPlace} এলএসডি` : 'এলএসডি');
  return {
    ...DEFAULT_OFFICER_PROFILE,
    officeLine1: INSTANCE_CONFIG.officeLine1,
    officeLine2: place,
    officeLine3: '',
    officerName: '',
    officerPlace: place,
    recvPlace: district || DEFAULT_OFFICER_PROFILE.recvPlace,
    signatureImageUrl: '',
    unions: [],
    lsdNames: [primaryLsd],
  };
}
