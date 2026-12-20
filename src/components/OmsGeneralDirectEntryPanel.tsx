import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CalendarPlus,
  CheckCircle2,
  Loader2,
  Plus,
  Save,
  ScanLine,
  Trash2,
} from 'lucide-react';
import type { AllocationDatabase } from '../types/allocation';
import type { ActionResult } from '../store/useAllocationStore';
import {
  prepareImageForOcr,
  runAiAllocationOcr,
} from '../shared/aiClient';
import {
  bnToEnDigits,
  formatBnDate,
  formatBnQty,
  parseNum,
  round3,
  toBnDigits,
  todayIsoDate,
} from '../shared/bnUtils';

interface OmsDirectDraftRow {
  rowId: string;
  dealerName: string;
  salesCenter: string;
  unionName: string;
  qtyInput: string;
  unit: 'MT' | 'KG';
  saleDates: string;
  cardCount: number;
}

export interface OmsGeneralDirectEntryPanelProps {
  db: AllocationDatabase;
  ministryList?: AllocationDatabase['ministryAllocations'];
  getMinistryUsage?: (
    category: AllocationDatabase['ministryAllocations'][number]['category'],
    memoNo: string
  ) => { total: number; used: number; remaining: number };
  onSaveOmsDirectAllocation: (payload: {
    memoNo: string;
    memoDate: string;
    issuingOffice: string;
    ministryMemo?: string;
    comment?: string;
    rows: Array<{
      dealerName: string;
      unionName: string;
      salesCenter: string;
      allocationQty: number;
      saleDates?: string;
      cardCount?: number;
    }>;
  }) => ActionResult;
  onDeleteDealerSub?: (id: string) => void;
  onOpenChallanScan?: () => void;
  onOpenDoStep?: () => void;
}

function makeRowId(): string {
  return `omsd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function normalizeNameSimple(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[\s\u200c\u200d.,:;\-—()'"`]/g, '');
}

function matchOmsDealerFromList(
  name: string,
  salesCenter: string,
  dealers: AllocationDatabase['omsDealers']
) {
  const nName = normalizeNameSimple(name);
  const nCenter = normalizeNameSimple(salesCenter);
  if (!nName && !nCenter) return undefined;
  let best: AllocationDatabase['omsDealers'][number] | undefined;
  let bestScore = 0;
  for (const d of dealers) {
    const dn = normalizeNameSimple(d.dealerName);
    const dc = normalizeNameSimple(d.salesCenter);
    let score = 0;
    if (nName && dn === nName) score += 100;
    else if (nName && dn && (dn.includes(nName) || nName.includes(dn))) score += 60;
    if (nCenter && dc === nCenter) score += 45;
    else if (nCenter && dc && (dc.includes(nCenter) || nCenter.includes(dc))) score += 25;
    if (score > bestScore) {
      bestScore = score;
      best = d;
    }
  }
  return bestScore >= 40 ? best : undefined;
}

function appendSaleDateToken(existing: string, isoDate: string): string {
  if (!isoDate) return existing;
  const bnFmt = formatBnDate(isoDate);
  const cur = String(existing || '').trim();
  if (!cur) return bnFmt;
  const existingNorm = cur.split(/[,;\n]+/).map((x) => bnToEnDigits(x.trim()));
  const newNorm = bnToEnDigits(bnFmt);
  if (existingNorm.includes(newNorm)) return cur;
  return `${cur}, ${bnFmt}`;
}

export const OmsGeneralDirectEntryPanel: React.FC<OmsGeneralDirectEntryPanelProps> = ({
  db,
  ministryList,
  getMinistryUsage,
  onSaveOmsDirectAllocation,
  onDeleteDealerSub,
  onOpenChallanScan,
  onOpenDoStep,
}) => {
  const defaultPlace = useMemo(() => {
    const recv = (db.officer.recvPlace || '').trim();
    if (recv) return recv;
    const place = (db.officer.officerPlace || '').trim();
    if (place.includes(',')) return place.split(',').slice(1).join(',').trim();
    return place || 'বরিশাল';
  }, [db.officer.recvPlace, db.officer.officerPlace]);

  const [officeKind, setOfficeKind] = useState<'dfc' | 'rc'>('dfc');
  const [issuingOffice, setIssuingOffice] = useState(
    () => `জেলা খাদ্য নিয়ন্ত্রকের কার্যালয়, ${defaultPlace}`
  );
  const [memoNo, setMemoNo] = useState('');
  const [memoDate, setMemoDate] = useState(() => todayIsoDate());
  const [ministryMemoRef, setMinistryMemoRef] = useState('');
  const [globalSaleDates, setGlobalSaleDates] = useState('');
  const [bulkDatePickerVal, setBulkDatePickerVal] = useState('');
  const [defaultUnit, setDefaultUnit] = useState<'MT' | 'KG'>('MT');
  const [rows, setRows] = useState<OmsDirectDraftRow[]>([]);
  const [scanning, setScanning] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [rowPickerMap, setRowPickerMap] = useState<Record<string, string>>({});
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const selectOfficeKind = (kind: 'dfc' | 'rc') => {
    setOfficeKind(kind);
    setIssuingOffice(
      kind === 'rc'
        ? `আঞ্চলিক খাদ্য নিয়ন্ত্রকের কার্যালয়, ${defaultPlace}`
        : `জেলা খাদ্য নিয়ন্ত্রকের কার্যালয়, ${defaultPlace}`
    );
  };

  const toMt = (rawQty: string, unit: 'MT' | 'KG'): number => {
    const n = parseNum(rawQty);
    if (!(n > 0)) return 0;
    return unit === 'KG' ? round3(n / 1000) : round3(n);
  };

  const totalMt = useMemo(
    () => round3(rows.reduce((sum, r) => sum + toMt(r.qtyInput, r.unit), 0)),
    [rows]
  );

  const handleLoadAllOmsDealers = () => {
    const loaded: OmsDirectDraftRow[] = db.omsDealers.map((d) => ({
      rowId: makeRowId(),
      dealerName: d.dealerName,
      salesCenter: d.salesCenter || '',
      unionName: d.areaType === 'পৌরসভা' ? d.municipality : d.unionName,
      qtyInput: '',
      unit: defaultUnit,
      saleDates: globalSaleDates.trim(),
      cardCount: d.cardCount || 0,
    }));
    setRows(loaded);
    setFeedback({
      ok: true,
      text: `তালিকা থেকে ${toBnDigits(loaded.length)} জন ওএমএস ডিলার লোড করা হয়েছে।`,
    });
  };

  const handleAddEmptyRow = () => {
    setRows((prev) => [
      ...prev,
      {
        rowId: makeRowId(),
        dealerName: '',
        salesCenter: '',
        unionName: '',
        qtyInput: '',
        unit: defaultUnit,
        saleDates: globalSaleDates.trim(),
        cardCount: 0,
      },
    ]);
  };

  const handleDealerNameChange = (rowId: string, name: string) => {
    const matched = db.omsDealers.find((d) => d.dealerName === name);
    setRows((prev) =>
      prev.map((r) =>
        r.rowId === rowId
          ? {
              ...r,
              dealerName: name,
              salesCenter: matched?.salesCenter || r.salesCenter,
              unionName: matched
                ? matched.areaType === 'পৌরসভা'
                  ? matched.municipality
                  : matched.unionName
                : r.unionName,
              cardCount: matched?.cardCount ?? r.cardCount,
            }
          : r
      )
    );
  };

  const handleApplyGlobalDatesToAll = () => {
    const d = globalSaleDates.trim();
    if (!d) return;
    setRows((prev) => prev.map((r) => ({ ...r, saleDates: d })));
    setFeedback({ ok: true, text: 'সব ডিলারের সারিতে বিক্রয়ের তারিখ বসানো হয়েছে।' });
  };

  const handleSwitchAllUnit = (nextUnit: 'MT' | 'KG') => {
    setDefaultUnit(nextUnit);
    setRows((prev) =>
      prev.map((r) => {
        if (r.unit === nextUnit) return r;
        const n = parseNum(r.qtyInput);
        if (!(n > 0)) return { ...r, unit: nextUnit };
        const converted = nextUnit === 'KG' ? Math.round(n * 1000) : round3(n / 1000);
        return {
          ...r,
          unit: nextUnit,
          qtyInput: nextUnit === 'KG' ? String(converted) : converted.toFixed(3),
        };
      })
    );
  };

  const handleScanAllocationLetter = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setScanning(true);
    setFeedback(null);
    try {
      const prepared = await Promise.all(
        Array.from(files)
          .slice(0, 6)
          .map((f) => prepareImageForOcr(f, true))
      );
      const ocrRes = await runAiAllocationOcr({
        images: prepared.map((p) => ({ base64: p.base64, mimeType: p.mimeType })),
        stage: 'ucf',
        category: 'ওএমএস সাধারণ',
        officePlaceHint: defaultPlace,
        unionsList: db.officer.unions || [],
        recipientsList: db.omsDealers.map((d) => ({
          name: d.dealerName,
          unionName: d.areaType === 'পৌরসভা' ? d.municipality : d.unionName,
          salesCenter: d.salesCenter,
        })),
        precision: 'high',
      });

      if (ocrRes.memoNo) setMemoNo(ocrRes.memoNo.trim());
      if (/^\d{4}-\d{2}-\d{2}$/.test((ocrRes.memoDateIso || '').trim())) {
        setMemoDate(ocrRes.memoDateIso.trim());
      }
      if (ocrRes.sourceMemoHint) setMinistryMemoRef(ocrRes.sourceMemoHint.trim());

      const scannedOffice = (ocrRes.issuingOffice || '').trim();
      if (scannedOffice) {
        setIssuingOffice(scannedOffice);
        if (/আঞ্চলিক|rc\s*food/i.test(scannedOffice)) setOfficeKind('rc');
        else if (/জেলা|dfc|dc\s*food/i.test(scannedOffice)) setOfficeKind('dfc');
      }

      const letterSaleDates = (ocrRes.saleDates || '').trim();
      if (letterSaleDates) setGlobalSaleDates(letterSaleDates);

      const parsedRows: OmsDirectDraftRow[] = (ocrRes.allocations || [])
        .filter((a) => (a.recipientName || '').trim() || a.allocationQtyMt > 0)
        .map((a) => {
          const matched = matchOmsDealerFromList(
            a.recipientName || '',
            a.salesCenter || '',
            db.omsDealers
          );
          const qtyMt = round3(Number(a.allocationQtyMt) || 0);
          const displayQty =
            qtyMt > 0
              ? defaultUnit === 'KG'
                ? String(Math.round(qtyMt * 1000))
                : qtyMt.toFixed(3)
              : '';
          return {
            rowId: makeRowId(),
            dealerName: matched?.dealerName || (a.recipientName || '').trim(),
            salesCenter: (a.salesCenter || '').trim() || matched?.salesCenter || '',
            unionName:
              (a.unionName || '').trim() ||
              (matched
                ? matched.areaType === 'পৌরসভা'
                  ? matched.municipality
                  : matched.unionName
                : ''),
            qtyInput: displayQty,
            unit: defaultUnit,
            saleDates: (a.saleDates || '').trim() || letterSaleDates,
            cardCount: Math.round(Number(a.cardCount) || matched?.cardCount || 0),
          };
        });

      if (parsedRows.length > 0) {
        setRows(parsedRows);
        setFeedback({
          ok: true,
          text: `বরাদ্দপত্র স্ক্যান সফল! ${toBnDigits(parsedRows.length)} জন ডিলারের তথ্য পূরণ করা হয়েছে — যাচাই করে «বরাদ্দ সংরক্ষণ করুন» চাপুন।`,
        });
      } else {
        setFeedback({
          ok: true,
          text: 'স্মারক ও তারিখ পূরণ হয়েছে, তবে ডিলার ছক পাওয়া যায়নি — নিচে ম্যানুয়ালি ডিলার যোগ করুন।',
        });
      }
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : 'বরাদ্দপত্র স্ক্যান করা যায়নি।',
      });
    } finally {
      setScanning(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleSave = () => {
    const res = onSaveOmsDirectAllocation({
      memoNo,
      memoDate,
      issuingOffice,
      ministryMemo: ministryMemoRef,
      rows: rows.map((r) => ({
        dealerName: r.dealerName,
        salesCenter: r.salesCenter,
        unionName: r.unionName,
        allocationQty: toMt(r.qtyInput, r.unit),
        saleDates: r.saleDates,
        cardCount: r.cardCount,
      })),
    });
    if (res.ok) {
      setFeedback({ ok: true, text: res.message || 'সংরক্ষিত হয়েছে!' });
      setMemoNo('');
      setMinistryMemoRef('');
      setGlobalSaleDates('');
      setRows([]);
    } else {
      setFeedback({ ok: false, text: res.error || 'সংরক্ষণ করা যায়নি।' });
    }
  };

  const recentDirectOms = useMemo(
    () =>
      db.dealerSuballocations
        .filter((s) => s.category === 'ওএমএস সাধারণ' && (s.issuingOffice || s.saleDates))
        .slice(0, 20),
    [db.dealerSuballocations]
  );

  return (
    <div className="rounded-2xl border-2 border-sky-200 bg-gradient-to-br from-sky-50/80 via-white to-indigo-50/40 p-4 space-y-3.5">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm sm:text-base font-extrabold text-sky-950 flex items-center gap-1.5">
            <Building2 className="h-4 w-4 text-sky-700" />
            <span>ওএমএস (সাধারণ) — আঞ্চলিক / জেলা খাদ্য নিয়ন্ত্রক বরাদ্দ ও AI স্ক্যান</span>
          </h3>
          <p className="text-[11px] text-slate-600 mt-0.5">
            বরাদ্দপত্রের ছবি/PDF স্ক্যান করলেই স্মারক নং, তারিখ, দপ্তর, সকল ডিলারের নাম, বিক্রয় কেন্দ্র, পরিমাণ (মে.টন/কেজি) ও এক বা একাধিক বিক্রয়ের তারিখ স্বয়ংক্রিয়ভাবে পূরণ হবে।
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,application/pdf"
            multiple
            className="hidden"
            onChange={(e) => void handleScanAllocationLetter(e.target.files)}
          />
          <button
            type="button"
            disabled={scanning}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-sky-700 hover:bg-sky-800 disabled:opacity-60 px-4 py-2 text-xs font-extrabold text-white cursor-pointer shadow-sm"
          >
            {scanning ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanLine className="h-4 w-4" />}
            <span>{scanning ? 'স্ক্যান হচ্ছে...' : 'বরাদ্দপত্র AI স্ক্যান'}</span>
          </button>
        </div>
      </div>

      {/* Office selector + Memo & Date */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 items-end">
        <div className="lg:col-span-4 space-y-1">
          <label className="block text-[11px] font-bold text-slate-700">বরাদ্দকারী দপ্তর *</label>
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => selectOfficeKind('rc')}
              className={`flex-1 rounded-lg border px-2 py-1.5 text-[11px] font-bold cursor-pointer ${
                officeKind === 'rc'
                  ? 'border-sky-700 bg-sky-700 text-white'
                  : 'border-sky-200 bg-white text-sky-900 hover:bg-sky-50'
              }`}
            >
              আঞ্চলিক খাদ্য নিয়ন্ত্রক
            </button>
            <button
              type="button"
              onClick={() => selectOfficeKind('dfc')}
              className={`flex-1 rounded-lg border px-2 py-1.5 text-[11px] font-bold cursor-pointer ${
                officeKind === 'dfc'
                  ? 'border-sky-700 bg-sky-700 text-white'
                  : 'border-sky-200 bg-white text-sky-900 hover:bg-sky-50'
              }`}
            >
              জেলা খাদ্য নিয়ন্ত্রক
            </button>
          </div>
          <input
            type="text"
            value={issuingOffice}
            onChange={(e) => setIssuingOffice(e.target.value)}
            placeholder="আঞ্চলিক/জেলা খাদ্য নিয়ন্ত্রকের কার্যালয়, বরিশাল"
            className="w-full rounded-lg border border-sky-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900"
          />
        </div>

        <div className="lg:col-span-3">
          <label className="block text-[11px] font-bold text-slate-700 mb-1">স্মারক নং *</label>
          <input
            type="text"
            value={memoNo}
            onChange={(e) => setMemoNo(e.target.value)}
            placeholder="যেমন: ১৩.০১.০৬০০..."
            className="w-full rounded-lg border border-sky-200 bg-white px-2.5 py-2 text-xs font-semibold"
          />
        </div>

        <div className="lg:col-span-2">
          <label className="block text-[11px] font-bold text-slate-700 mb-1">তারিখ *</label>
          <input
            type="date"
            value={memoDate}
            onChange={(e) => setMemoDate(e.target.value)}
            className="w-full rounded-lg border border-sky-200 bg-white px-2.5 py-2 text-xs font-semibold"
          />
        </div>

        <div className="lg:col-span-3">
          <label className="block text-[11px] font-bold text-slate-700 mb-1">
            মন্ত্রণালয় স্মারক (ধাপ ১ থেকে)
          </label>
          {ministryList && ministryList.length > 0 ? (
            <select
              value={ministryMemoRef}
              onChange={(e) => setMinistryMemoRef(e.target.value)}
              className="w-full rounded-lg border border-sky-200 bg-white px-2.5 py-2 text-xs font-semibold text-slate-900"
            >
              <option value="">মন্ত্রণালয় স্মারক নির্বাচন করুন (ঐচ্ছিক)</option>
              {ministryList.map((m) => {
                const u = getMinistryUsage ? getMinistryUsage('ওএমএস সাধারণ', m.memoNo) : null;
                return (
                  <option key={m.id} value={m.memoNo}>
                    {toBnDigits(m.memoNo)} [{m.grain}]
                    {u ? ` (অবশিষ্ট: ${formatBnQty(u.remaining)} মে.টন)` : ''}
                  </option>
                );
              })}
            </select>
          ) : (
            <input
              type="text"
              value={ministryMemoRef}
              onChange={(e) => setMinistryMemoRef(e.target.value)}
              placeholder="উল্লেখ থাকলে লিখুন"
              className="w-full rounded-lg border border-sky-200 bg-white px-2.5 py-2 text-xs"
            />
          )}
        </div>
      </div>

      {/* Common Sale Dates & Unit Bar */}
      <div className="rounded-xl border border-sky-200/80 bg-white/90 p-2.5 flex flex-wrap items-end gap-2">
        <div className="flex-1 min-w-[210px]">
          <label className="block text-[11px] font-bold text-slate-700 mb-1">
            সবার বিক্রয়ের তারিখ (এক বা একাধিক তারিখ কমা দিয়ে লিখুন)
          </label>
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={globalSaleDates}
              onChange={(e) => setGlobalSaleDates(e.target.value)}
              placeholder="যেমন: ১২/১২/২০২৬, ১৫/১২/২০২৬, ১৮/১২/২০২৬"
              className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
            />
            <input
              type="date"
              value={bulkDatePickerVal}
              onChange={(e) => {
                const v = e.target.value;
                setBulkDatePickerVal('');
                if (v) setGlobalSaleDates((prev) => appendSaleDateToken(prev, v));
              }}
              className="w-[38px] rounded-lg border border-slate-300 px-1 py-1.5 text-xs cursor-pointer"
              title="তারিখ বেছে যোগ করুন"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={handleApplyGlobalDatesToAll}
          className="rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 px-3 py-1.5 text-[11px] font-bold text-sky-900 cursor-pointer"
        >
          সব সারিতে বসান
        </button>

        <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
          <button
            type="button"
            onClick={() => handleSwitchAllUnit('MT')}
            className={`rounded-md px-2.5 py-1 cursor-pointer ${
              defaultUnit === 'MT' ? 'bg-sky-700 text-white' : 'text-slate-700'
            }`}
          >
            মে.টন
          </button>
          <button
            type="button"
            onClick={() => handleSwitchAllUnit('KG')}
            className={`rounded-md px-2.5 py-1 cursor-pointer ${
              defaultUnit === 'KG' ? 'bg-sky-700 text-white' : 'text-slate-700'
            }`}
          >
            কেজি
          </button>
        </div>

        <button
          type="button"
          onClick={handleLoadAllOmsDealers}
          className="rounded-lg border border-slate-300 bg-white hover:bg-slate-50 px-3 py-1.5 text-[11px] font-bold text-slate-800 cursor-pointer"
        >
          ডিলার তালিকা লোড ({toBnDigits(db.omsDealers.length)})
        </button>
        <button
          type="button"
          onClick={handleAddEmptyRow}
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-[11px] font-bold text-emerald-900 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>নতুন সারি</span>
        </button>
      </div>

      {/* Autocomplete datalist for known OMS dealers */}
      <datalist id="oms-direct-dealer-list">
        {db.omsDealers.map((d) => (
          <option key={d.id} value={d.dealerName}>
            {d.salesCenter}
          </option>
        ))}
      </datalist>

      {/* Editable Dealer Table */}
      {rows.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-sky-200 bg-white">
          <table className="w-full text-xs border-collapse min-w-[740px]">
            <thead>
              <tr className="bg-sky-50 border-b border-sky-200 text-sky-950 font-bold">
                <th className="py-2 px-2 text-center w-10">ক্র.</th>
                <th className="py-2 px-2 text-left">ডিলারের নাম</th>
                <th className="py-2 px-2 text-left">বিক্রয় কেন্দ্র</th>
                <th className="py-2 px-2 text-right w-40">বরাদ্দের পরিমাণ</th>
                <th className="py-2 px-2 text-left w-60">বিক্রয়ের তারিখ (এক / একাধিক)</th>
                <th className="py-2 px-2 text-center w-10">বাদ</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, idx) => (
                <tr key={r.rowId} className="border-b border-slate-100 hover:bg-sky-50/30">
                  <td className="py-1.5 px-2 text-center font-bold text-slate-600">
                    {toBnDigits(idx + 1)}
                  </td>
                  <td className="py-1.5 px-2">
                    <input
                      type="text"
                      list="oms-direct-dealer-list"
                      value={r.dealerName}
                      onChange={(e) => handleDealerNameChange(r.rowId, e.target.value)}
                      placeholder="ডিলারের নাম"
                      className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs font-semibold"
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    <input
                      type="text"
                      value={r.salesCenter}
                      onChange={(e) =>
                        setRows((prev) =>
                          prev.map((x) =>
                            x.rowId === r.rowId ? { ...x, salesCenter: e.target.value } : x
                          )
                        )
                      }
                      placeholder="বিক্রয় কেন্দ্র"
                      className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs"
                    />
                  </td>
                  <td className="py-1.5 px-2">
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={r.qtyInput}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x) =>
                              x.rowId === r.rowId ? { ...x, qtyInput: e.target.value } : x
                            )
                          )
                        }
                        placeholder={r.unit === 'KG' ? '৫০০' : '০.৫০০'}
                        className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-right text-xs font-bold tabular-nums"
                      />
                      <select
                        value={r.unit}
                        onChange={(e) => {
                          const nextU = e.target.value === 'KG' ? 'KG' : 'MT';
                          setRows((prev) =>
                            prev.map((x) => {
                              if (x.rowId !== r.rowId || x.unit === nextU) return x;
                              const n = parseNum(x.qtyInput);
                              if (!(n > 0)) return { ...x, unit: nextU };
                              const conv = nextU === 'KG' ? Math.round(n * 1000) : round3(n / 1000);
                              return {
                                ...x,
                                unit: nextU,
                                qtyInput: nextU === 'KG' ? String(conv) : conv.toFixed(3),
                              };
                            })
                          );
                        }}
                        className="rounded-md border border-slate-300 bg-slate-50 px-1 py-1.5 text-[11px] font-bold"
                      >
                        <option value="MT">মে.টন</option>
                        <option value="KG">কেজি</option>
                      </select>
                    </div>
                  </td>
                  <td className="py-1.5 px-2">
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        value={r.saleDates}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x) =>
                              x.rowId === r.rowId ? { ...x, saleDates: e.target.value } : x
                            )
                          )
                        }
                        placeholder="১২/১২/২০২৬, ১৫/১২/২০২৬"
                        className="flex-1 rounded-md border border-slate-300 px-2 py-1.5 text-xs"
                      />
                      <label
                        className="shrink-0 relative inline-flex items-center justify-center w-7 h-7 rounded-md border border-slate-300 bg-slate-50 hover:bg-sky-100 cursor-pointer"
                        title="আরও একটি বিক্রয়ের তারিখ যোগ করুন"
                      >
                        <CalendarPlus className="h-3.5 w-3.5 text-sky-700" />
                        <input
                          type="date"
                          value={rowPickerMap[r.rowId] || ''}
                          onChange={(e) => {
                            const v = e.target.value;
                            setRowPickerMap((p) => ({ ...p, [r.rowId]: '' }));
                            if (v) {
                              setRows((prev) =>
                                prev.map((x) =>
                                  x.rowId === r.rowId
                                    ? { ...x, saleDates: appendSaleDateToken(x.saleDates, v) }
                                    : x
                                )
                              );
                            }
                          }}
                          className="absolute inset-0 opacity-0 cursor-pointer"
                        />
                      </label>
                    </div>
                  </td>
                  <td className="py-1.5 px-2 text-center">
                    <button
                      type="button"
                      onClick={() => setRows((prev) => prev.filter((x) => x.rowId !== r.rowId))}
                      className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                      aria-label="সারি বাদ দিন"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Summary & Save */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="text-xs font-bold text-slate-700">
          মোট ডিলার: <span className="text-sky-900">{toBnDigits(rows.length)} জন</span> · মোট বরাদ্দ:{' '}
          <span className="text-emerald-800">{formatBnQty(totalMt)} মে.টন</span>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={rows.length === 0}
          className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 px-5 py-2 text-xs font-extrabold text-white cursor-pointer shadow-sm"
        >
          <Save className="h-4 w-4" />
          <span>বরাদ্দ সংরক্ষণ করুন</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-3 py-2.5 text-xs font-bold flex flex-wrap items-center justify-between gap-2 ${
            feedback.ok
              ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
              : 'border-rose-300 bg-rose-50 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-1.5">
            {feedback.ok && <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />}
            <span>{feedback.text}</span>
          </div>
          {feedback.ok && (onOpenChallanScan || onOpenDoStep) && (
            <div className="flex flex-wrap items-center gap-1.5">
              {onOpenChallanScan && (
                <button
                  type="button"
                  onClick={onOpenChallanScan}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-white hover:bg-sky-50 px-2.5 py-1 text-[11px] font-extrabold text-sky-900 cursor-pointer"
                >
                  <ScanLine className="h-3.5 w-3.5" />
                  <span>চালান স্ক্যান করুন</span>
                </button>
              )}
              {onOpenDoStep && (
                <button
                  type="button"
                  onClick={onOpenDoStep}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#E2136E] hover:bg-[#B80D58] px-2.5 py-1 text-[11px] font-extrabold text-white cursor-pointer"
                >
                  <span>চালান ও ডিও ইস্যু ধাপ</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
        </div>
      )}

      <div className="rounded-lg border border-sky-200/80 bg-white/80 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-700">
        <span>
          <strong>ওএমএস সাধারণ ধাপ:</strong> মন্ত্রণালয় এন্ট্রি → আঞ্চলিক/জেলা খাদ্য নিয়ন্ত্রক এন্ট্রি → সরাসরি চালান স্ক্যান ও ডিও ইস্যু (কোনো ইউসিএফ এন্ট্রি প্রয়োজন নেই)।
        </span>
        {(onOpenChallanScan || onOpenDoStep) && (
          <div className="flex items-center gap-1.5">
            {onOpenChallanScan && (
              <button
                type="button"
                onClick={onOpenChallanScan}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 hover:bg-sky-100 px-2.5 py-1 font-bold text-sky-900 cursor-pointer"
              >
                <ScanLine className="h-3 w-3" />
                <span>চালান স্ক্যান</span>
              </button>
            )}
            {onOpenDoStep && (
              <button
                type="button"
                onClick={onOpenDoStep}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 font-bold text-[#E2136E] cursor-pointer"
              >
                <span>ডিও ইস্যু →</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Recent Saved RC/DC OMS General Entries */}
      {recentDirectOms.length > 0 && (
        <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
          <div className="px-3 py-2 bg-slate-50 border-b border-slate-200 text-[11px] font-bold text-slate-800">
            সাম্প্রতিক সংরক্ষিত আঞ্চলিক/জেলা খাদ্য বরাদ্দ ({toBnDigits(recentDirectOms.length)}টি)
          </div>
          <div className="overflow-x-auto max-h-60 overflow-y-auto">
            <table className="w-full text-[11px] border-collapse">
              <thead>
                <tr className="bg-slate-50/70 border-b border-slate-200 text-slate-700 font-bold">
                  <th className="py-1.5 px-2 text-left">দপ্তর ও স্মারক</th>
                  <th className="py-1.5 px-2 text-left">ডিলার ও বিক্রয় কেন্দ্র</th>
                  <th className="py-1.5 px-2 text-right">পরিমাণ (MT)</th>
                  <th className="py-1.5 px-2 text-left">বিক্রয়ের তারিখ</th>
                  {onDeleteDealerSub && <th className="py-1.5 px-2 text-center w-10">বাদ</th>}
                </tr>
              </thead>
              <tbody>
                {recentDirectOms.map((s) => (
                  <tr key={s.id} className="border-b border-slate-100">
                    <td className="py-1.5 px-2">
                      <div className="font-bold text-sky-900">{s.issuingOffice || '—'}</div>
                      <div className="text-slate-500">
                        {toBnDigits(s.unoMemo)} · {formatBnDate(s.unoDate)}
                      </div>
                    </td>
                    <td className="py-1.5 px-2">
                      <div className="font-bold text-slate-900">{s.dealerName}</div>
                      <div className="text-slate-500">{s.salesCenter || s.unionName || '—'}</div>
                    </td>
                    <td className="py-1.5 px-2 text-right font-extrabold tabular-nums text-emerald-800">
                      {formatBnQty(s.allocationQty)}
                    </td>
                    <td className="py-1.5 px-2 text-slate-800">
                      {s.saleDates ? toBnDigits(s.saleDates) : '—'}
                    </td>
                    {onDeleteDealerSub && (
                      <td className="py-1.5 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => onDeleteDealerSub(s.id)}
                          className="p-1 text-rose-600 hover:bg-rose-50 rounded cursor-pointer"
                          aria-label="মুছে ফেলুন"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
