import React, { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  ExternalLink,
  Link2,
  Pencil,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { DEFAULT_OFFICE_ID, type OfficeProfile } from '../shared/officeProfiles';
import { toBnDigits } from '../shared/bnUtils';
import type { ActionResult } from '../store/useAllocationStore';

interface OfficeSwitcherModalProps {
  open: boolean;
  offices: OfficeProfile[];
  activeOfficeId: string;
  onClose: () => void;
  onSwitchOffice: (officeId: string) => ActionResult;
  onCreateOffice: (input: {
    name: string;
    officeLine1?: string;
    switchImmediately?: boolean;
  }) => { ok: boolean; office?: OfficeProfile; error?: string };
  onUpdateOffice: (
    officeId: string,
    patch: Partial<Pick<OfficeProfile, 'name' | 'officeLine1'>>
  ) => ActionResult;
  onDeleteOffice: (officeId: string) => ActionResult;
  onGoToLinkSheet: (officeId?: string) => void;
}

export const OfficeSwitcherModal: React.FC<OfficeSwitcherModalProps> = ({
  open,
  offices,
  activeOfficeId,
  onClose,
  onSwitchOffice,
  onCreateOffice,
  onUpdateOffice,
  onDeleteOffice,
  onGoToLinkSheet,
}) => {
  const [showCreate, setShowCreate] = useState(false);
  const [newName, setNewName] = useState('');
  const [newOfficeLine1, setNewOfficeLine1] = useState('উপজেলা খাদ্য নিয়ন্ত্রকের কার্যালয়');
  const [openSheetAfterCreate, setOpenSheetAfterCreate] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editLine1, setEditLine1] = useState('');
  const [confirmDeleteOffice, setConfirmDeleteOffice] = useState<OfficeProfile | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  if (!open) return null;

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onCreateOffice({
      name: newName,
      officeLine1: newOfficeLine1,
      switchImmediately: true,
    });
    if (!res.ok) {
      setNotice({ ok: false, text: res.error || 'অফিস তৈরি করা যায়নি।' });
      return;
    }
    setNewName('');
    setNewOfficeLine1('উপজেলা খাদ্য নিয়ন্ত্রকের কার্যালয়');
    setShowCreate(false);
    setNotice({
      ok: true,
      text: `"${res.office?.name || 'নতুন অফিস'}" তৈরি ও চালু হয়েছে।`,
    });
    if (openSheetAfterCreate && res.office?.id) {
      onClose();
      onGoToLinkSheet(res.office.id);
    }
  };

  const handleSaveEdit = (officeId: string) => {
    const res = onUpdateOffice(officeId, { name: editName, officeLine1: editLine1 });
    if (!res.ok) {
      setNotice({ ok: false, text: res.error || 'আপডেট করা যায়নি।' });
      return;
    }
    setEditingId(null);
    setNotice({ ok: true, text: res.message || 'অফিসের নাম আপডেট হয়েছে।' });
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-900/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4 font-nikosh"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl border border-slate-200 max-h-[90vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 bg-gradient-to-r from-[#E2136E] to-[#B80D58] text-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-2xl bg-white/20 flex items-center justify-center shrink-0">
              <Building2 className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold leading-tight truncate">
                অফিস পরিবর্তন ও নতুন অফিস ({toBnDigits(offices.length)}টি)
              </h2>
              <p className="text-[11px] text-rose-100 leading-tight mt-0.5">
                প্রতিটি অফিসের ডেটা ও Google Sheet সম্পূর্ণ আলাদা থাকবে
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="h-9 w-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3.5">
          {notice && (
            <div
              className={`rounded-xl border px-3 py-2 text-xs font-bold flex items-center gap-2 ${
                notice.ok
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
              }`}
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{notice.text}</span>
            </div>
          )}

          {/* Office List */}
          <div className="space-y-2.5">
            {offices.map((office) => {
              const isActive = office.id === activeOfficeId;
              const isDefault = office.id === DEFAULT_OFFICE_ID;
              const isEditing = editingId === office.id;
              const sheetUrl = office.spreadsheetId
                ? `https://docs.google.com/spreadsheets/d/${encodeURIComponent(office.spreadsheetId)}/edit`
                : '';

              return (
                <div
                  key={office.id}
                  className={`rounded-2xl border p-3.5 transition-colors ${
                    isActive
                      ? 'border-[#E2136E] bg-rose-50/60 shadow-xs'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-2">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                          অফিসের নাম / উপজেলা:
                        </label>
                        <input
                          type="text"
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold"
                          placeholder="যেমন: বানারীপাড়া, বরিশাল"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-0.5">
                          কার্যালয়ের শিরোনাম:
                        </label>
                        <input
                          type="text"
                          value={editLine1}
                          onChange={(e) => setEditLine1(e.target.value)}
                          className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
                          placeholder="উপজেলা খাদ্য নিয়ন্ত্রকের কার্যালয়"
                        />
                      </div>
                      <div className="flex items-center justify-end gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="min-h-[36px] rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
                        >
                          বাতিল
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSaveEdit(office.id)}
                          className="min-h-[36px] rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                        >
                          সেভ করুন
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            if (!isActive) {
                              const r = onSwitchOffice(office.id);
                              setNotice({
                                ok: r.ok,
                                text: r.message || r.error || '',
                              });
                            }
                            onClose();
                          }}
                          className="flex-1 text-left cursor-pointer min-w-0"
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-sm font-bold text-slate-900 truncate">
                              {office.name}
                            </span>
                            {isActive && (
                              <span className="rounded-md bg-[#E2136E] text-white px-1.5 py-0.5 text-[10px] font-bold">
                                সক্রিয়
                              </span>
                            )}
                            {isDefault && (
                              <span className="rounded-md bg-slate-100 text-slate-600 px-1.5 py-0.5 text-[10px] font-bold border border-slate-200">
                                মূল অফিস
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-600 mt-0.5 truncate">
                            {office.officeLine1 || 'উপজেলা খাদ্য নিয়ন্ত্রকের কার্যালয়'}
                          </div>
                          <div className="mt-1.5 text-[11px] flex items-center gap-1.5 flex-wrap">
                            {office.spreadsheetId ? (
                              <span className="text-emerald-800 font-semibold">
                                শিট সংযুক্ত: {office.spreadsheetName || `${office.spreadsheetId.slice(0, 12)}...`}
                              </span>
                            ) : (
                              <span className="text-amber-700 font-semibold">
                                এখনো কোনো Google Sheet লিংক করা হয়নি
                              </span>
                            )}
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            title="নাম পরিবর্তন করুন"
                            aria-label="নাম পরিবর্তন করুন"
                            onClick={() => {
                              setEditingId(office.id);
                              setEditName(office.name);
                              setEditLine1(
                                office.officeLine1 || 'উপজেলা খাদ্য নিয়ন্ত্রকের কার্যালয়'
                              );
                            }}
                            className="h-9 w-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 flex items-center justify-center text-slate-600 cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {!isDefault && (
                            <button
                              type="button"
                              title="অফিস মুছুন"
                              aria-label="অফিস মুছুন"
                              onClick={() => setConfirmDeleteOffice(office)}
                              className="h-9 w-9 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 flex items-center justify-center text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200/70">
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => {
                              onSwitchOffice(office.id);
                              onClose();
                            }}
                            className="min-h-[38px] rounded-xl bg-slate-900 hover:bg-slate-800 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                          >
                            এই অফিসে যান
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (!isActive) onSwitchOffice(office.id);
                            onClose();
                            onGoToLinkSheet(office.id);
                          }}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-rose-300 bg-white hover:bg-rose-50 px-3 py-1.5 text-xs font-bold text-[#E2136E] cursor-pointer"
                        >
                          <Link2 className="h-3.5 w-3.5" />
                          <span>{office.spreadsheetId ? 'শিট পরিবর্তন / সেটিংস' : 'শিট লিংক করুন'}</span>
                        </button>
                        {sheetUrl && (
                          <a
                            href={sheetUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-900"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            <span>শিট খুলুন</span>
                          </a>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Add New Office Form */}
          {!showCreate ? (
            <button
              type="button"
              onClick={() => {
                setShowCreate(true);
                setNotice(null);
              }}
              className="w-full min-h-[46px] inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-rose-300 bg-rose-50/50 hover:bg-rose-50 px-4 py-3 text-xs sm:text-sm font-bold text-[#E2136E] cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>নতুন অফিস যোগ করুন (অতিরিক্ত দায়িত্ব)</span>
            </button>
          ) : (
            <form
              onSubmit={handleCreate}
              className="rounded-2xl border border-rose-200 bg-rose-50/50 p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                  নতুন অফিস তৈরি করুন
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  className="text-xs font-bold text-slate-500 hover:text-slate-800 cursor-pointer"
                >
                  বাতিল
                </button>
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-800 mb-1">
                  অফিসের নাম / উপজেলা (যেমন: বানারীপাড়া, বরিশাল): *
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="অতিরিক্ত দায়িত্বের অফিসের নাম লিখুন"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-800 mb-1">
                  কার্যালয়ের নাম:
                </label>
                <input
                  type="text"
                  value={newOfficeLine1}
                  onChange={(e) => setNewOfficeLine1(e.target.value)}
                  placeholder="উপজেলা খাদ্য নিয়ন্ত্রকের কার্যালয়"
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={openSheetAfterCreate}
                  onChange={(e) => setOpenSheetAfterCreate(e.target.checked)}
                  className="h-4 w-4 accent-[#E2136E]"
                />
                <span>তৈরির পর সরাসরি এই অফিসের «শিট লিংক করুন» পেজে যান</span>
              </label>
              <button
                type="submit"
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#E2136E] hover:bg-[#B80D58] px-4 py-2.5 text-xs sm:text-sm font-bold text-white cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>অফিস তৈরি করে চালু করুন</span>
              </button>
            </form>
          )}
        </div>

        {/* Delete Confirmation Inner Modal */}
        {confirmDeleteOffice && (
          <div
            className="fixed inset-0 z-[90] bg-black/50 flex items-center justify-center p-4"
            onClick={() => setConfirmDeleteOffice(null)}
          >
            <div
              className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl border border-slate-200 space-y-3"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="text-sm font-bold text-slate-900">
                "{confirmDeleteOffice.name}" অফিসটি মুছে ফেলবেন?
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                এই অফিসের স্থানীয় (অফলাইন) ডেটা এই ডিভাইস থেকে মুছে যাবে। তবে Google Sheet-এর মূল ফাইলটি নিরাপদ থাকবে। মূল অফিসের কোনো ডেটা প্রভাবিত হবে না।
              </p>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOffice(null)}
                  className="min-h-[40px] rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 cursor-pointer"
                >
                  না, রাখুন
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const r = onDeleteOffice(confirmDeleteOffice.id);
                    setNotice({ ok: r.ok, text: r.message || r.error || '' });
                    setConfirmDeleteOffice(null);
                  }}
                  className="min-h-[40px] rounded-xl bg-rose-600 hover:bg-rose-700 px-4 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  হ্যাঁ, মুছে ফেলুন
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
