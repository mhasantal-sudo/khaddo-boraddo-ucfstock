export interface StandaloneOfficeExportOptions {
  officeName?: string;
  officeLine1?: string;
  lsdName?: string;
  ownerEmail?: string;
  spreadsheetId?: string;
  appsScriptUrl?: string;
  serverUrl?: string;
}

export interface StandaloneOfficeBundle {
  safeSlug: string;
  defaultPackageName: string;
  defaultAppName: string;
  officeName: string;
  officeLine1: string;
  lsdName: string;
  ownerEmail: string;
  spreadsheetId: string;
  appsScriptUrl: string;
  serverUrl: string;
  envProductionContent: string;
  envTemplateContent: string;
  setupGuideMd: string;
}

export function sanitizeStandaloneEnvVal(raw: unknown, maxLen = 200): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\r\n"'`$\\]/g, '').trim().slice(0, maxLen);
}

export function sanitizeStandaloneHttpsUrl(raw: unknown): string {
  const val = sanitizeStandaloneEnvVal(raw, 400);
  if (!val) return '';
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' ? parsed.toString().replace(/\/+$/, '') : '';
  } catch {
    return '';
  }
}

export function sanitizeStandaloneSheetId(raw: unknown): string {
  const val = sanitizeStandaloneEnvVal(raw, 300);
  if (!val) return '';
  const match = val.match(/\/d\/([a-zA-Z0-9-_]+)/);
  const candidate = match ? match[1] : val;
  return /^[a-zA-Z0-9-_]{10,120}$/.test(candidate) ? candidate : '';
}

export function sanitizeStandaloneEmail(raw: unknown): string {
  const val = sanitizeStandaloneEnvVal(raw, 180).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val) ? val : '';
}

export function computeStandaloneSlug(officeName: string, ownerEmail: string): string {
  const fromOffice = officeName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  if (fromOffice.length >= 2) return fromOffice;

  const emailLocal = ownerEmail.split('@')[0] || '';
  const fromEmail = emailLocal
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  if (fromEmail.length >= 2) return fromEmail;

  return 'office';
}

export function computeStandalonePackageName(slug: string): string {
  const compact = slug.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24);
  const seg = !compact
    ? 'office'
    : /^[a-z]/.test(compact)
      ? compact
      : `o${compact}`;
  return `com.foodalloc.${seg}`;
}

export function buildStandaloneOfficeBundle(
  raw?: StandaloneOfficeExportOptions
): StandaloneOfficeBundle {
  const officeName = sanitizeStandaloneEnvVal(raw?.officeName, 120);
  const officeLine1 =
    sanitizeStandaloneEnvVal(raw?.officeLine1, 160) || 'উপজেলা খাদ্য নিয়ন্ত্রকের কার্যালয়';
  const lsdName = sanitizeStandaloneEnvVal(raw?.lsdName, 120);
  const ownerEmail = sanitizeStandaloneEmail(raw?.ownerEmail);
  const spreadsheetId = sanitizeStandaloneSheetId(raw?.spreadsheetId);
  const appsScriptUrl = sanitizeStandaloneHttpsUrl(raw?.appsScriptUrl);
  const serverUrl = sanitizeStandaloneHttpsUrl(raw?.serverUrl);

  const safeSlug = computeStandaloneSlug(officeName, ownerEmail);
  const defaultPackageName = computeStandalonePackageName(safeSlug);
  const defaultAppName = officeName ? `${officeName} — খাদ্য বরাদ্দ` : 'নতুন অফিস — খাদ্য বরাদ্দ';

  // Public Vite build config only (NEVER include API keys or secrets here)
  const envProductionLines = [
    '# Public client build configuration for standalone office APK/Web build.',
    '# Do NOT place GEMINI_API_KEY, ADMIN_PASSCODE, or secrets in this file.',
    'VITE_STANDALONE_MODE=true',
    `VITE_OFFICE_NAME=${officeName}`,
    `VITE_OFFICE_LINE1=${officeLine1}`,
    `VITE_OFFICE_PLACE=${officeName}`,
    `VITE_LSD_NAME=${lsdName}`,
    `VITE_OWNER_EMAIL=${ownerEmail}`,
    `VITE_DEFAULT_SPREADSHEET_ID=${spreadsheetId}`,
    `VITE_DEFAULT_APPS_SCRIPT_URL=${appsScriptUrl}`,
    'VITE_SOURCE_SPREADSHEET_ID=',
    `VITE_API_SERVER_URL=${serverUrl}`,
    '',
  ];

  const envTemplateLines = [
    '# ============================================================================',
    '# স্বতন্ত্র অফিস ইনস্ট্যান্স কনফিগারেশন (.env হিসেবে রিনেম করে ব্যবহার করুন)',
    '# সতর্কতা: কোনো API Key বা পাসওয়ার্ড শেয়ার/কমিট করবেন না।',
    '# ============================================================================',
    'VITE_STANDALONE_MODE=true',
    `VITE_OFFICE_NAME=${officeName}`,
    `VITE_OFFICE_LINE1=${officeLine1}`,
    `VITE_OFFICE_PLACE=${officeName}`,
    `VITE_LSD_NAME=${lsdName}`,
    `VITE_OWNER_EMAIL=${ownerEmail}`,
    `VITE_DEFAULT_SPREADSHEET_ID=${spreadsheetId}`,
    `VITE_DEFAULT_APPS_SCRIPT_URL=${appsScriptUrl}`,
    'VITE_SOURCE_SPREADSHEET_ID=',
    `VITE_API_SERVER_URL=${serverUrl}`,
    '',
    '# সার্ভার-সাইড মালিক লক ও আলাদা ডেটা ফোল্ডার (অন্য অফিসের সাথে কখনো ডেটা মিশবে না)',
    `INSTANCE_OWNER_EMAIL=${ownerEmail}`,
    `INSTANCE_DATA_DIR=./data-${safeSlug}`,
    '',
    '# নিচের মানগুলো নতুন সার্ভারে নিজে সেট করুন (এখানে কোনো গোপন তথ্য নেই):',
    'GEMINI_API_KEY=',
    'ADMIN_PASSCODE=',
    'COLLAB_SESSION_SECRET=',
    '',
  ];

  const setupGuideMd = [
    `# ${defaultAppName} — স্বতন্ত্র অফিস অ্যাপ ও APK`,
    '',
    'এই রিপোজিটরিটি সম্পূর্ণ স্বাধীন একটি অফিসের জন্য প্রস্তুত। এতে মূল অফিসের কোনো ডেটা, শিট লিংক, পাসওয়ার্ড বা গোপন API Key নেই।',
    '',
    `- **Package ID**: \`${defaultPackageName}\``,
    `- **মালিক ইমেইল**: ${ownerEmail ? `\`${ownerEmail}\`` : 'সেট করা হয়নি (প্রথম সেটআপে যুক্ত করুন)'}`,
    `- **সংযুক্ত শিট ID**: ${spreadsheetId ? `\`${spreadsheetId}\`` : 'অ্যাপের সেটিংস থেকে যুক্ত করুন'}`,
    '',
    '## ধাপ ১: GitHub Actions থেকে APK ডাউনলোড ও ইনস্টল',
    '1. এই GitHub রিপোজিটরির **Actions** ট্যাবে যান।',
    '2. **Build Android APK** রানটি শেষ হলে (সবুজ টিক চিহ্ন) সেটিতে ক্লিক করুন।',
    '3. নিচে **Artifacts** অংশ থেকে `debug-apk` ফাইলটি ডাউনলোড করুন, Unzip করুন এবং ফোনে `.apk` ইনস্টল করুন।',
    '   - `.env.production` ফাইলে শুধু এই অফিসের পাবলিক সেটিংস থাকায় GitHub Actions সরাসরি স্বতন্ত্র APK তৈরি করে।',
    '   - Package ID আলাদা থাকায় মূল অফিসের APK-এর পাশাপাশি একই ফোনে আলাদা অ্যাপ হিসেবে ইনস্টল করা যাবে।',
    '',
    '## ধাপ ২: আলাদা সার্ভার চালু করা (AI স্ক্যান ও মাল্টি-ইউজার সিঙ্কের জন্য)',
    '1. `.env.standalone.template` ফাইলটি কপি করে `.env` নামে সেভ করুন।',
    '2. `.env` ফাইলে নিজের `GEMINI_API_KEY`, `ADMIN_PASSCODE`, এবং `COLLAB_SESSION_SECRET` বসান।',
    '3. সার্ভারে রান করুন:',
    '   ```bash',
    '   npm install',
    '   npm run build',
    '   npm start',
    '   ```',
    '',
    '## ধাপ ৩: নতুন Google Sheet ও Apps Script সংযোগ (Google Sign-In ছাড়াই)',
    '1. নতুন অফিসের Gmail অ্যাকাউন্টে একটি নতুন Google Sheet খুলুন এবং সেটির লিংক অ্যাপের **সেটিংস → Google Sheet ও ব্যাকআপ** ট্যাবের **১ নং বক্সে** বসান।',
    '2. ওই একই ট্যাবের **৪ নং বক্সে** থাকা **«Apps Script কোড দেখুন ও কপি করুন»** → **«নতুন আলাদা প্রজেক্ট»** কোডটি কপি করুন।',
    '3. নতুন Google Sheet-এর মেনু থেকে **Extensions → Apps Script** খুলে আগের খালি কোড মুছে কপি করা কোডটি পেস্ট করে **Save** করুন।',
    '4. **Deploy → New deployment → Web app** বেছে **Execute as: Me** ও **Who has access: Anyone** দিয়ে Deploy করে পাওয়া `/exec` লিংকটি অ্যাপের **৪ নং বক্সে** বসান এবং **সিঙ্ক** চাপুন — সব ট্যাব ও হেডার অটো তৈরি হয়ে যাবে।',
    '',
    '## নিরাপত্তা ও বিচ্ছিন্নতা',
    '- `INSTANCE_OWNER_EMAIL` সেট করা থাকলে অন্য কোনো Gmail অ্যাডমিন হিসেবে লগইন করতে পারবে না।',
    '- `INSTANCE_DATA_DIR` আলাদা থাকায় প্রতিটি অফিসের সার্ভার ডেটা সম্পূর্ণ বিচ্ছিন্ন থাকে।',
    '- কোনো `data/` ফাইল বা গোপন কী এই রিপোজিটরিতে যুক্ত করা হয়নি।',
    '',
  ].join('\n');

  return {
    safeSlug,
    defaultPackageName,
    defaultAppName,
    officeName,
    officeLine1,
    lsdName,
    ownerEmail,
    spreadsheetId,
    appsScriptUrl,
    serverUrl,
    envProductionContent: envProductionLines.join('\n'),
    envTemplateContent: envTemplateLines.join('\n'),
    setupGuideMd,
  };
}
