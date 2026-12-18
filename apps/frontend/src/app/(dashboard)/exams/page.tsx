'use client';

import PhotoWall from '@/components/landing/PhotoWall';
import LatticeLoader from '@/components/ui/lattice-loader';
import { HoverScrollText } from '@/components/ui/hover-scroll-text';
import { TIMETABLE_COMPONENTS } from '@ems/shared';
import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../../../lib/api-client';
import { useAuthStore } from '../../../store/authStore';
import { useToast } from '../../../hooks/use-toast';
import { useConfirm } from '../../../hooks/use-confirm';
import { useBulkSelection, runBulkDelete } from '../../../hooks/use-bulk-selection';
import { BulkDeleteButton, SelectAllCheckbox } from '../../../components/ui/bulk-delete-button';
import { useProgressiveList } from '../../../hooks/use-progressive-load';
import {
  ProgressiveLoadFooter,
  ProgressiveSlice,
} from '../../../components/ui/progressive-load-footer';
import { UserRole, ApiResponse } from '@ems/shared';
import { AxiosError } from 'axios';
import {
  Calendar,
  Plus,
  Trash2,
  Clock,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  MapPin,
  ClipboardList,
  Send,
  Save,
  Search,
  FileSpreadsheet,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Edit3,
  Check,
  AlertCircle,
  Download,
} from 'lucide-react';
import * as XLSX from 'xlsx';

function parseFlexibleDate(dateVal: any): Date | null {
  if (dateVal === null || dateVal === undefined || dateVal === '') return null;
  if (dateVal instanceof Date && !isNaN(dateVal.getTime())) {
    return dateVal;
  }

  // Handle Excel numeric date serials (e.g., 46310)
  if (typeof dateVal === 'number' && !isNaN(dateVal)) {
    const utcDays = dateVal - 25569;
    const utcValue = utcDays * 86400 * 1000;
    const d = new Date(utcValue);
    if (!isNaN(d.getTime())) return d;
  }

  const str = String(dateVal).trim();
  if (!str) return null;

  // 1. DD-MM-YYYY or DD/MM/YYYY or DD.MM.YYYY (e.g. 15-10-2026, 15/10/2026)
  const ddmmyyyyMatch = str.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/);
  if (ddmmyyyyMatch) {
    const day = parseInt(ddmmyyyyMatch[1], 10);
    const month = parseInt(ddmmyyyyMatch[2], 10);
    const year = parseInt(ddmmyyyyMatch[3], 10);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      const d = new Date(Date.UTC(year, month - 1, day));
      if (!isNaN(d.getTime())) return d;
    }
  }

  // 2. YYYY-MM-DD or YYYY/MM/DD or YYYY.MM.DD (e.g. 2026-10-15, 2026/10/15)
  const yyyymmddMatch = str.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/);
  if (yyyymmddMatch) {
    const year = parseInt(yyyymmddMatch[1], 10);
    const month = parseInt(yyyymmddMatch[2], 10);
    const day = parseInt(yyyymmddMatch[3], 10);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      const d = new Date(Date.UTC(year, month - 1, day));
      if (!isNaN(d.getTime())) return d;
    }
  }

  // 3. Fallback standard parse
  const fallback = new Date(str);
  if (!isNaN(fallback.getTime())) {
    return fallback;
  }
  return null;
}

function formatToDDMMYYYY(dateVal: any): string {
  const d = parseFlexibleDate(dateVal);
  if (!d) return '—';
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const year = d.getUTCFullYear();
  return `${day}/${month}/${year}`;
}

function formatToYYYYMMDD(dateVal: any): string {
  const d = parseFlexibleDate(dateVal);
  if (!d) return '';
  const day = String(d.getUTCDate()).padStart(2, '0');
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const year = d.getUTCFullYear();
  return `${year}-${month}-${day}`;
}

function TimePickerInput({
  value,
  onChange,
  className = '',
}: {
  value: string;
  onChange: (val: string) => void;
  className?: string;
}) {
  const [isOpen, setIsOpen] = React.useState(false);
  const [activeSegment, setActiveSegment] = React.useState<'hours' | 'minutes' | 'period' | null>(
    null,
  );
  const [typedBuffer, setTypedBuffer] = React.useState('');
  const containerRef = React.useRef<HTMLDivElement>(null);
  const hoursRef = React.useRef<HTMLSpanElement>(null);
  const minutesRef = React.useRef<HTMLSpanElement>(null);
  const periodRef = React.useRef<HTMLSpanElement>(null);

  const parseVal = (timeStr: string) => {
    if (!timeStr || timeStr === '--:-- --' || timeStr === '--:--') {
      return { hours: '', minutes: '', period: '' };
    }

    let period = '';
    if (/pm/i.test(timeStr)) period = 'PM';
    else if (/am/i.test(timeStr)) period = 'AM';

    const parts = timeStr.trim().split(/[:.]/);
    let hours = '';
    let minutes = '';

    if (parts.length >= 1) {
      const hClean = parts[0].replace(/\D/g, '');
      if (hClean) {
        let hNum = parseInt(hClean, 10);
        if (!period) {
          if (hNum >= 12) {
            period = 'PM';
            if (hNum > 12) hNum = hNum - 12;
          } else {
            period = 'AM';
            if (hNum === 0) hNum = 12;
          }
        } else {
          if (hNum > 12) hNum = hNum % 12 || 12;
          if (hNum === 0) hNum = 12;
        }
        hours = String(hNum).padStart(2, '0');
      }
    }

    if (parts.length >= 2) {
      const mClean = parts[1].replace(/\D/g, '');
      if (mClean) {
        const mNum = parseInt(mClean, 10);
        minutes = String(mNum % 60).padStart(2, '0');
      }
    }

    return { hours, minutes, period };
  };

  const parsed = parseVal(value);

  const updateSegment = (newH: string, newM: string, newP: string) => {
    const finalH = newH || '--';
    const finalM = newM || '--';
    const finalP = newP || (newH || newM ? 'AM' : '--');

    if (finalH === '--' && finalM === '--' && finalP === '--') {
      onChange('');
    } else {
      onChange(`${finalH}:${finalM} ${finalP}`);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent, segment: 'hours' | 'minutes' | 'period') => {
    if (e.key === 'Tab') {
      if (segment === 'hours') {
        e.preventDefault();
        setActiveSegment('minutes');
        minutesRef.current?.focus();
      } else if (segment === 'minutes') {
        e.preventDefault();
        setActiveSegment('period');
        periodRef.current?.focus();
      } else {
        setActiveSegment(null);
      }
      return;
    }

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (segment === 'hours') {
        setActiveSegment('minutes');
        minutesRef.current?.focus();
      } else if (segment === 'minutes') {
        setActiveSegment('period');
        periodRef.current?.focus();
      }
      return;
    }

    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      if (segment === 'period') {
        setActiveSegment('minutes');
        minutesRef.current?.focus();
      } else if (segment === 'minutes') {
        setActiveSegment('hours');
        hoursRef.current?.focus();
      }
      return;
    }

    if (e.key === 'Backspace' || e.key === 'Delete') {
      e.preventDefault();
      setTypedBuffer('');
      if (segment === 'hours') {
        updateSegment('', parsed.minutes, parsed.period);
      } else if (segment === 'minutes') {
        updateSegment(parsed.hours, '', parsed.period);
      } else if (segment === 'period') {
        updateSegment(parsed.hours, parsed.minutes, '');
      }
      return;
    }

    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const dir = e.key === 'ArrowUp' ? 1 : -1;

      if (segment === 'hours') {
        let curH = parseInt(parsed.hours, 10);
        if (isNaN(curH)) {
          curH = dir === 1 ? 8 : 10;
        }
        let nextH = curH + dir;
        if (nextH > 12) nextH = 1;
        if (nextH < 1) nextH = 12;
        updateSegment(String(nextH).padStart(2, '0'), parsed.minutes, parsed.period);
      } else if (segment === 'minutes') {
        let curM = parseInt(parsed.minutes, 10);
        if (isNaN(curM)) {
          curM = dir === 1 ? -1 : 1;
        }
        const nextM = (curM + dir + 60) % 60;
        updateSegment(parsed.hours, String(nextM).padStart(2, '0'), parsed.period);
      } else if (segment === 'period') {
        const currentP = parsed.period || 'AM';
        const nextP = currentP === 'PM' ? 'AM' : 'PM';
        updateSegment(parsed.hours, parsed.minutes, nextP);
      }
      return;
    }

    if (/^[0-9]$/.test(e.key)) {
      e.preventDefault();
      const digit = e.key;

      if (segment === 'hours') {
        const newBuf = typedBuffer + digit;
        let hNum = parseInt(newBuf, 10);
        if (hNum > 12) {
          hNum = parseInt(digit, 10);
          setTypedBuffer(digit);
        } else {
          setTypedBuffer(newBuf);
        }
        if (hNum === 0) hNum = 12;
        updateSegment(String(hNum).padStart(2, '0'), parsed.minutes, parsed.period);
        if (newBuf.length >= 2 || hNum > 1) {
          setTypedBuffer('');
          setActiveSegment('minutes');
          minutesRef.current?.focus();
        }
      } else if (segment === 'minutes') {
        const newBuf = typedBuffer + digit;
        let mNum = parseInt(newBuf, 10);
        if (mNum > 59) {
          mNum = parseInt(digit, 10);
          setTypedBuffer(digit);
        } else {
          setTypedBuffer(newBuf);
        }
        updateSegment(parsed.hours, String(mNum).padStart(2, '0'), parsed.period);
        if (newBuf.length >= 2) {
          setTypedBuffer('');
          setActiveSegment('period');
          periodRef.current?.focus();
        }
      }
      return;
    }

    if (segment === 'period') {
      if (e.key.toLowerCase() === 'a') {
        e.preventDefault();
        updateSegment(parsed.hours, parsed.minutes, 'AM');
      } else if (e.key.toLowerCase() === 'p') {
        e.preventDefault();
        updateSegment(parsed.hours, parsed.minutes, 'PM');
      }
    }
  };

  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setActiveSegment(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  return (
    <div ref={containerRef} className="relative inline-block select-none">
      <div
        className={`flex items-center gap-0.5 px-2.5 py-1.5 bg-card border border-border/80 rounded-xl text-xs font-mono font-semibold text-foreground focus-within:ring-2 focus-within:ring-primary/60 shadow-xs ${className}`}
      >
        <span
          ref={hoursRef}
          tabIndex={0}
          onFocus={() => {
            setActiveSegment('hours');
            setTypedBuffer('');
          }}
          onClick={() => {
            setActiveSegment('hours');
            setTypedBuffer('');
            hoursRef.current?.focus();
          }}
          onKeyDown={(e) => handleKeyDown(e, 'hours')}
          className={`px-1 py-0.5 rounded cursor-pointer transition outline-none ${
            activeSegment === 'hours'
              ? 'bg-primary text-primary-foreground font-bold'
              : 'hover:bg-secondary text-foreground'
          }`}
          title="Click to change Hours (Use Up/Down arrows)"
        >
          {parsed.hours || '--'}
        </span>

        <span className="text-muted-foreground font-bold">:</span>

        <span
          ref={minutesRef}
          tabIndex={0}
          onFocus={() => {
            setActiveSegment('minutes');
            setTypedBuffer('');
          }}
          onClick={() => {
            setActiveSegment('minutes');
            setTypedBuffer('');
            minutesRef.current?.focus();
          }}
          onKeyDown={(e) => handleKeyDown(e, 'minutes')}
          className={`px-1 py-0.5 rounded cursor-pointer transition outline-none ${
            activeSegment === 'minutes'
              ? 'bg-primary text-primary-foreground font-bold'
              : 'hover:bg-secondary text-foreground'
          }`}
          title="Click to change Minutes (Use Up/Down arrows)"
        >
          {parsed.minutes || '--'}
        </span>

        <span
          ref={periodRef}
          tabIndex={0}
          onFocus={() => {
            setActiveSegment('period');
            setTypedBuffer('');
          }}
          onClick={() => {
            setActiveSegment('period');
            setTypedBuffer('');
            periodRef.current?.focus();
          }}
          onKeyDown={(e) => handleKeyDown(e, 'period')}
          className={`ml-1 px-1 py-0.5 rounded cursor-pointer transition outline-none font-bold ${
            activeSegment === 'period'
              ? 'bg-primary text-primary-foreground'
              : 'hover:bg-secondary text-foreground'
          }`}
          title="Click to change AM/PM (Use Up/Down arrows or A/P keys)"
        >
          {parsed.period || '--'}
        </span>

        <button
          type="button"
          onClick={() => setIsOpen(!isOpen)}
          className="ml-1.5 text-foreground/70 hover:text-primary p-0.5 transition cursor-pointer"
          title="Click to open time picker popover"
        >
          <Clock className="h-3.5 w-3.5" />
        </button>
      </div>

      {isOpen && (
        <div className="absolute top-full left-0 mt-1 z-50 bg-card border border-border/80 rounded-2xl shadow-xl p-3 w-72 space-y-2.5 text-xs">
          <div className="flex items-center justify-between font-bold text-[11px] text-muted-foreground uppercase border-b border-border/40 pb-1.5">
            <span className="flex items-center gap-1 text-primary">
              <Clock className="h-3.5 w-3.5" /> Select Time
            </span>
            <span className="font-mono text-foreground font-bold">
              {parsed.hours || '--'}:{parsed.minutes || '--'} {parsed.period || '--'}
            </span>
          </div>

          <div>
            <div className="text-[10px] font-bold text-muted-foreground uppercase mb-1">Hour:</div>
            <div className="grid grid-cols-6 gap-1">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((h) => {
                const hStr = String(h).padStart(2, '0');
                const isSel = parsed.hours === hStr;
                return (
                  <button
                    data-list-item
                    key={h}
                    type="button"
                    onClick={() => updateSegment(hStr, parsed.minutes, parsed.period)}
                    className={`py-1 rounded-lg text-center font-mono font-bold text-[11px] transition cursor-pointer ${
                      isSel
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-secondary/40 hover:bg-secondary text-foreground'
                    }`}
                  >
                    {hStr}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-[10px] font-bold text-muted-foreground uppercase mb-1">
              <span>Minute (00 - 59):</span>
              <span className="font-mono text-primary font-extrabold">
                :{parsed.minutes || '--'}
              </span>
            </div>
            <div className="max-h-32 overflow-y-auto pr-1 grid grid-cols-6 gap-1">
              {Array.from({ length: 60 }, (_, i) => i).map((m) => {
                const mStr = String(m).padStart(2, '0');
                const isSel = parsed.minutes === mStr;
                return (
                  <button
                    data-list-item
                    key={m}
                    type="button"
                    onClick={() => updateSegment(parsed.hours, mStr, parsed.period)}
                    className={`py-1 rounded-lg text-center font-mono font-bold text-[10px] transition cursor-pointer ${
                      isSel
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-secondary/40 hover:bg-secondary text-foreground'
                    }`}
                  >
                    :{mStr}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div className="text-[10px] font-bold text-muted-foreground uppercase mb-1">
              Period:
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {['AM', 'PM'].map((p) => (
                <button
                  data-list-item
                  key={p}
                  type="button"
                  onClick={() => updateSegment(parsed.hours, parsed.minutes, p)}
                  className={`py-1 rounded-lg font-bold text-xs transition cursor-pointer ${
                    parsed.period === p
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-secondary/40 hover:bg-secondary text-foreground'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const BATCHES = ['20/21', '21/22', '22/23', '23/24', '24/25'];
const SEMESTERS = ['1.1', '1.2', '2.1', '2.2', '3.1', '3.2', '4.1', '4.2'];

export default function ExamsManagementPage() {
  const queryClient = useQueryClient();
  const { user } = useAuthStore();
  const isStudent = user?.role === UserRole.STUDENT;
  const toast = useToast();
  const confirm = useConfirm();
  const [isBulkDeletingTimetable, setIsBulkDeletingTimetable] = useState(false);
  const timetableSelection = useBulkSelection<number>();

  const handleBulkDeleteTimetableEntries = async () => {
    if (timetableSelection.selectedCount === 0) return;
    const confirmed = await confirm({
      title: 'Delete Selected Timetable Entries?',
      message: `Are you sure you want to delete ${timetableSelection.selectedCount} selected exam timetable entry(ies)?`,
      confirmText: `Delete (${timetableSelection.selectedCount})`,
      variant: 'destructive',
    });
    if (!confirmed) return;

    setIsBulkDeletingTimetable(true);
    try {
      const deletedIds: number[] = [];
      const { deletedCount, failedCount, firstErrorMessage } = await runBulkDelete(
        timetableSelection.selectedIds,
        async (id) => {
          await apiClient.delete(`/exams/timetable/entries/${id}`);
          deletedIds.push(id);
        },
      );
      if (deletedCount > 0) {
        toast.success(`${deletedCount} timetable entry(ies) deleted successfully.`);
        timetableSelection.removeFromSelection(deletedIds);
        queryClient.invalidateQueries({ queryKey: ['all-exam-timetables'] });
        queryClient.invalidateQueries({ queryKey: ['publishing-progress-matrix'] });
      }
      if (failedCount > 0) {
        toast.error(
          `${failedCount} entry(ies) failed to delete${firstErrorMessage ? `: ${firstErrorMessage}` : '.'}`,
        );
      }
      if (failedCount === 0) timetableSelection.clear();
    } finally {
      setIsBulkDeletingTimetable(false);
    }
  };

  // Main Section Tab: Timetable vs Results Tracker
  const [activeTab, setActiveTab] = useState<'timetable' | 'tracker'>('timetable');

  // =========================================================================
  // TIMETABLE SECTION FILTERS & SEARCH
  // =========================================================================
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [filterBatch, setFilterBatch] = useState<string>('ALL');
  const [filterSemester, setFilterSemester] = useState<string>('ALL');
  const [filterExamName, setFilterExamName] = useState<string>('ALL');

  // Tracker Filter State
  const [trackerSearch, setTrackerSearch] = useState<string>('');
  const [trackerSemFilter, setTrackerSemFilter] = useState<string>('ALL');
  const [trackerBatchFilter, setTrackerBatchFilter] = useState<string>('ALL');
  const [trackerExamNameFilter, setTrackerExamNameFilter] = useState<string>('ALL');
  const [expandedTrackerKeys, setExpandedTrackerKeys] = useState<Record<string, boolean>>({});

  // Student Calendar & View State
  const [currentCalendarDate, setCurrentCalendarDate] = useState(new Date());
  const [studentTab, setStudentTab] = useState<'my-schedules' | 'full-timetable'>('my-schedules');
  const [studentBatchFilter, setStudentBatchFilter] = useState<string>('ALL');
  const [studentDeptFilters, setStudentDeptFilters] = useState<Record<string, string>>({});

  // =========================================================================
  // ADD NEW EXAM TIMETABLE MODAL WIZARD STATE
  // =========================================================================
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [isEditMode, setIsEditMode] = useState<boolean>(false);
  const [originalEditBatch, setOriginalEditBatch] = useState<string>('');
  const [originalEditSemester, setOriginalEditSemester] = useState<string>('');
  const [wizardBatch, setWizardBatch] = useState<string>('20/21');
  const [wizardSemester, setWizardSemester] = useState<string>('1.1');
  const [wizardExamName, setWizardExamName] = useState<string>('End Semester Examination 2026');
  const [creationMode, setCreationMode] = useState<'excel' | 'manual'>('excel');
  const [publishImmediately, setPublishImmediately] = useState<boolean>(false);

  // Dedicated Excel Live Error Inspector Popup Modal State
  const [showExcelPreviewModal, setShowExcelPreviewModal] = useState<boolean>(false);
  const [excelFile, setExcelFile] = useState<File | null>(null);
  const [validationResult, setValidationResult] = useState<any | null>(null);
  const [isValidatingExcel, setIsValidatingExcel] = useState<boolean>(false);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  // Manual Form State: { [courseId]: { examDate, startTime, endTime, venue } }
  const [manualInputs, setManualInputs] = useState<Record<string, any>>({});

  // ==========================================
  // DATA QUERIES
  // ==========================================

  // 1. Fetch All Active Timetables (Staff)
  const {
    data: timetablesData,
    isLoading: isTimetablesLoading,
    refetch: refetchTimetables,
  } = useQuery({
    queryKey: ['all-timetables'],
    queryFn: async () => {
      const res = await apiClient.get('/exams/timetable/all');
      return res.data?.data || { timetables: [], availableCourses: [], examNames: [], batches: [] };
    },
    enabled: !isStudent,
  });

  // 2. Fetch Selected Batch Info (Publish status / changes check)
  const { data: batchInfo, refetch: refetchBatchInfo } = useQuery({
    queryKey: ['batch-timetable-info', filterBatch],
    queryFn: async () => {
      if (filterBatch === 'ALL') return null;
      const res = await apiClient.get(`/exams/timetable/batch/${encodeURIComponent(filterBatch)}`);
      return res.data?.data || null;
    },
    enabled: !isStudent && filterBatch !== 'ALL',
  });

  // 3. Fetch Student Published Timetable (Student)
  const { data: studentTimetableData } = useQuery({
    queryKey: ['student-published-timetable'],
    queryFn: async () => {
      const res = await apiClient.get('/exams/timetable/my-schedules');
      return res.data?.data || { mySchedules: [], fullTimetable: [], timetables: [] };
    },
    enabled: isStudent,
  });

  const mySchedules: any[] =
    studentTimetableData?.mySchedules ||
    (Array.isArray(studentTimetableData) ? studentTimetableData : []);
  const fullTimetable: any[] = studentTimetableData?.fullTimetable || [];

  // 4. Fetch Publishing Progress Matrix (Staff)
  const {
    data: progressMatrix = [],
    isLoading: isTrackerLoading,
    refetch: refetchTracker,
  } = useQuery({
    queryKey: ['publishing-progress-matrix'],
    queryFn: async () => {
      const res = await apiClient.get('/exams/progress');
      return res.data?.data || [];
    },
    enabled: !isStudent,
  });

  const availableCourses: any[] = timetablesData?.availableCourses || [];

  // ==========================================
  // CLIENT-SIDE LIVE EXCEL PARSER & VALIDATOR
  // ==========================================
  const runLiveExcelValidation = (
    file: File,
    targetBatch: string,
    targetSemester: string,
    targetExamName: string,
  ) => {
    setIsValidatingExcel(true);
    setExcelFile(file);
    setShowExcelPreviewModal(true); // IMMEDIATELY OPEN POPUP MODAL!

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const bstr = evt.target?.result;
        const wb = XLSX.read(bstr, { type: 'binary', cellDates: true });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];

        const rawRows: any[] = XLSX.utils.sheet_to_json(ws, { header: 1 });

        if (rawRows.length === 0) {
          setValidationResult({
            hasHeaderErrors: true,
            headerErrors: ['Spreadsheet contains no data rows.'],
            rows: [],
            totalRows: 0,
            validRowsCount: 0,
            invalidRowsCount: 0,
            hasBlockingErrors: true,
          });
          setIsValidatingExcel(false);
          return;
        }

        const headerRow: string[] = (rawRows[0] || []).map((h: any) => String(h).trim());
        const headerErrors: string[] = [];

        const hasCodeHeader = headerRow.some((h) =>
          /course.*code|subject.*code|course|code/i.test(h),
        );
        const hasDateHeader = headerRow.some((h) => /date/i.test(h));
        const hasStartHeader = headerRow.some((h) => /start/i.test(h));
        const hasEndHeader = headerRow.some((h) => /end/i.test(h));

        if (!hasCodeHeader) headerErrors.push("Missing required column header 'Course Code'");
        if (!hasDateHeader) headerErrors.push("Missing required column header 'Date and Time'");
        if (!hasStartHeader) headerErrors.push("Missing required column header 'Start Time'");
        if (!hasEndHeader) headerErrors.push("Missing required column header 'End Time'");

        const rowsData: any[] = XLSX.utils.sheet_to_json(ws);
        const parsedRows: any[] = [];
        let hasBlockingErrors = headerErrors.length > 0;

        rowsData.forEach((row: any, index: number) => {
          const rowErrors: string[] = [];

          const batchKey = Object.keys(row).find((k) => /batch/i.test(k));
          const semesterKey = Object.keys(row).find((k) => /semester|sem/i.test(k));
          const examNameKey = Object.keys(row).find((k) =>
            /exam.*name|examination|exam_name/i.test(k),
          );
          const codeKey = Object.keys(row).find((k) =>
            /course.*code|subject.*code|course|code/i.test(k),
          );
          const dateKey = Object.keys(row).find((k) => /date/i.test(k));
          const startKey = Object.keys(row).find((k) => /start/i.test(k));
          const endKey = Object.keys(row).find((k) => /end/i.test(k));
          const venueKey = Object.keys(row).find((k) => /venue|hall|location/i.test(k));

          const componentKey = Object.keys(row).find(
            (key) => key.trim().toLowerCase() === 'component',
          );
          const component = String(componentKey ? row[componentKey] || 'Single' : 'Single').trim();
          if (!TIMETABLE_COMPONENTS.some((value) => value === component))
            rowErrors.push('Component must be Single, T, P or T+P.');
          const rawBatch =
            (batchKey && row[batchKey] ? String(row[batchKey]).trim() : '') ||
            targetBatch ||
            '21/22';
          const rawSemester =
            (semesterKey && row[semesterKey] ? String(row[semesterKey]).trim() : '') ||
            targetSemester ||
            '1.1';
          const rawExamName =
            (examNameKey && row[examNameKey] ? String(row[examNameKey]).trim() : '') ||
            targetExamName ||
            'End Semester Examination';

          const rawCode = codeKey ? String(row[codeKey]).trim() : '';
          const rawDate = dateKey ? row[dateKey] : '';
          const rawStart = startKey ? String(row[startKey]).trim() : '09:00 AM';
          const rawEnd = endKey ? String(row[endKey]).trim() : '12:00 PM';
          const rawVenue = venueKey ? String(row[venueKey]).trim() : 'Main Exam Hall';

          const cleanBatch = rawBatch.replace(/^batch\s+/i, '').trim();
          const cleanSemester = rawSemester.replace(/^semester\s+/i, '').trim();

          if (!cleanBatch) {
            rowErrors.push('Batch is missing.');
          }
          if (!cleanSemester) {
            rowErrors.push('Semester is missing.');
          }
          if (!rawExamName) {
            rowErrors.push('Examination Name is missing.');
          }

          let matchedCourse: any = null;

          if (!rawCode) {
            rowErrors.push('Course Code is missing or empty.');
          } else {
            matchedCourse = availableCourses.find(
              (c: any) => c.course_code.toLowerCase() === rawCode.toLowerCase(),
            );
            if (!matchedCourse) {
              rowErrors.push(`Course Code '${rawCode}' does not exist in the system.`);
            }
          }

          if (rawDate === null || rawDate === undefined || rawDate === '') {
            rowErrors.push('Examination Date is missing.');
          } else {
            const parsedDate = parseFlexibleDate(rawDate);
            if (!parsedDate) {
              rowErrors.push(
                `Invalid date format '${rawDate}'. Expected DD-MM-YYYY or YYYY-MM-DD format (e.g. 15-10-2026 or 2026-10-15).`,
              );
            }
          }

          if (rowErrors.length > 0) {
            hasBlockingErrors = true;
          }

          const formattedDisplayDate = formatToDDMMYYYY(rawDate);

          parsedRows.push({
            rowIndex: index + 2,
            batch: cleanBatch || '21/22',
            semester: cleanSemester || (matchedCourse ? matchedCourse.semester : '1.1'),
            examName: rawExamName || 'End Semester Examination 2026',
            component,
            courseCode: rawCode,
            courseName: matchedCourse ? matchedCourse.course_name : 'Unknown Course',
            courseId: matchedCourse ? matchedCourse.course_id : null,
            examDate: formattedDisplayDate !== '—' ? formattedDisplayDate : String(rawDate || ''),
            startTime: rawStart,
            endTime: rawEnd,
            venue: rawVenue,
            errors: rowErrors,
            isValid: rowErrors.length === 0,
          });
        });

        setValidationResult({
          batch: targetBatch || 'ALL',
          semester: targetSemester || 'ALL',
          examName: targetExamName || 'Imported Timetable',
          headerRow,
          headerErrors,
          expectedHeaders: ['Course Code', 'Date and Time', 'Start Time', 'End Time', 'Venue'],
          hasHeaderErrors: headerErrors.length > 0,
          hasBlockingErrors,
          totalRows: parsedRows.length,
          validRowsCount: parsedRows.filter((r) => r.isValid).length,
          invalidRowsCount: parsedRows.filter((r) => !r.isValid).length,
          rows: parsedRows,
        });
      } catch (err: any) {
        toast.error('Failed to parse Excel file. Ensure valid spreadsheet format.');
      } finally {
        setIsValidatingExcel(false);
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleDownloadTemplate = () => {
    const semCourses = availableCourses.filter((c: any) => c.semester === wizardSemester);
    const sampleCourses =
      semCourses.length > 0
        ? semCourses
        : availableCourses.length > 0
          ? availableCourses.slice(0, 4)
          : [{ course_code: 'ICT1101' }, { course_code: 'ICT1102' }];

    const sampleData = sampleCourses.map((course: any, idx: number) => ({
      'Course Code': course.course_code,
      Component: 'Single',
      'Date and Time': idx === 0 ? '15/10/2026' : '17/10/2026',
      'Start Time': idx === 0 ? '09:00 AM' : '01:30 PM',
      'End Time': idx === 0 ? '12:00 PM' : '04:30 PM',
      Venue: idx === 0 ? 'Main Exam Hall A' : 'Auditorium B',
    }));

    const ws = XLSX.utils.json_to_sheet(sampleData);
    ws['!cols'] = [{ wch: 14 }, { wch: 16 }, { wch: 14 }, { wch: 14 }, { wch: 22 }];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Exam Timetable');
    XLSX.writeFile(wb, 'exam_timetable_template.xlsx');
  };

  // ==========================================
  // MUTATIONS (STAFF)
  // ==========================================

  // Helper for human-readable user friendly error messages
  const formatUserFriendlyErrorMessage = (err: any, defaultMsg: string): string => {
    const resMsg = err?.response?.data?.message;
    if (Array.isArray(resMsg)) {
      return resMsg
        .map((m: string) =>
          typeof m === 'string'
            ? m
                .replace(/^items\.\d+\./, '')
                .replace(
                  /must be a valid ISO 8601 date string/i,
                  'must be a valid date format (DD-MM-YYYY)',
                )
                .replace(/must be an integer/i, 'is invalid')
            : String(m),
        )
        .join('. ');
    }
    if (typeof resMsg === 'string' && resMsg.trim().length > 0) {
      const lower = resMsg.toLowerCase();
      if (
        lower.includes('prisma') ||
        lower.includes('invalid date object') ||
        lower.includes('internal server error') ||
        lower.includes('invocation')
      ) {
        return 'Invalid examination date format or missing information. Please ensure dates are selected in DD-MM-YYYY format (e.g. 15-10-2026) and try again.';
      }
      return resMsg;
    }
    return defaultMsg;
  };

  // Save Timetable Batch Mutation
  const saveBatchMutation = useMutation({
    mutationFn: async ({
      batch,
      examName,
      items,
    }: {
      batch: string;
      examName?: string;
      items: any[];
    }) => {
      const res = await apiClient.put(`/exams/timetable/batch/${encodeURIComponent(batch)}`, {
        batch,
        examName,
        items,
      });
      return res.data;
    },
    onSuccess: (_, variables) => {
      toast.success(`Exam timetable for Batch ${variables.batch} saved successfully!`);
      setShowAddModal(false);
      setShowExcelPreviewModal(false);
      setValidationResult(null);
      setExcelFile(null);
      refetchTimetables();
      refetchBatchInfo();
      refetchTracker();
    },
    onError: (err: AxiosError<ApiResponse>) => {
      toast.error(
        formatUserFriendlyErrorMessage(
          err,
          'Failed to save exam timetable. Please check entry dates and try again.',
        ),
      );
    },
  });

  // Commit Excel Import Mutation
  const commitExcelMutation = useMutation({
    mutationFn: async () => {
      if (!validationResult || validationResult.hasBlockingErrors) {
        throw new Error('Spreadsheet has errors and cannot be committed.');
      }

      const itemsToSave = validationResult.rows
        .filter((r: any) => r.isValid && r.courseId)
        .map((r: any) => ({
          batch: wizardBatch || r.batch,
          semester: wizardSemester || r.semester,
          courseId: r.courseId,
          component: r.component,
          examName: wizardExamName || r.examName,
          examDate: r.examDate,
          startTime: r.startTime,
          endTime: r.endTime,
          venue: r.venue,
        }));

      const res = await apiClient.put('/exams/timetable/bulk', {
        items: itemsToSave,
      });

      if (publishImmediately) {
        const uniqueBatches = Array.from(
          new Set(itemsToSave.map((i: any) => i.batch).filter(Boolean)),
        ) as string[];

        for (const b of uniqueBatches) {
          try {
            await apiClient.post(`/exams/timetable/batch/${encodeURIComponent(b)}/publish`);
          } catch (e) {
            // Ignore sub-publish error
          }
        }
      }

      return res.data;
    },
    onSuccess: () => {
      toast.success(
        `Successfully imported & committed ${validationResult?.validRowsCount} timetable entries!${
          publishImmediately ? ' Timetables published to students.' : ''
        }`,
      );
      setShowAddModal(false);
      setShowExcelPreviewModal(false);
      setValidationResult(null);
      setExcelFile(null);
      refetchTimetables();
      refetchBatchInfo();
    },
    onError: (err: AxiosError<ApiResponse>) => {
      toast.error(
        formatUserFriendlyErrorMessage(err, 'Failed to commit spreadsheet timetable to system.'),
      );
    },
  });

  // Publish Batch Timetable Mutation
  const publishBatchMutation = useMutation({
    mutationFn: async (batchToPublish: string) => {
      const res = await apiClient.post(
        `/exams/timetable/batch/${encodeURIComponent(batchToPublish)}/publish`,
      );
      return res.data;
    },
    onSuccess: (data, batchToPublish) => {
      toast.success(
        data.message ||
          `Exam timetable published to students! Notification emails sent to Batch ${batchToPublish}.`,
      );
      refetchTimetables();
      refetchBatchInfo();
    },
    onError: (err: AxiosError<ApiResponse>) => {
      toast.error(formatUserFriendlyErrorMessage(err, 'Failed to publish exam timetable.'));
    },
  });

  // Delete Batch Timetable Mutation
  const deleteBatchMutation = useMutation({
    mutationFn: async ({ batch, semester }: { batch: string; semester?: string }) => {
      const url = semester
        ? `/exams/timetable/batch/${encodeURIComponent(batch)}?semester=${encodeURIComponent(semester)}`
        : `/exams/timetable/batch/${encodeURIComponent(batch)}`;
      const res = await apiClient.delete(url);
      return res.data;
    },
    onSuccess: (data) => {
      toast.success(data.message || 'Exam timetable deleted successfully.');
      refetchTimetables();
      refetchBatchInfo();
      refetchTracker();
    },
    onError: (err: AxiosError<ApiResponse>) => {
      toast.error(formatUserFriendlyErrorMessage(err, 'Failed to delete exam timetable.'));
    },
  });

  // Update Progress Tracker Mutation
  const updateProgressMutation = useMutation({
    mutationFn: async ({ courseId, payload }: { courseId: number; payload: any }) => {
      const res = await apiClient.put(`/exams/progress/${courseId}`, payload);
      return { data: res.data, payload };
    },
    onSuccess: ({ payload }) => {
      refetchTracker();
      refetchTimetables();
      if (payload.examHeld === 'HELD') {
        toast.success(
          'Exam status updated to HELD. Email notification dispatched to 1st Marker to collect papers from AR Office!',
        );
      } else if (payload.firstMarkingReturned === true) {
        toast.success(
          '1st marking papers returned to AR Office. Magic Link email dispatched to 2nd Marker!',
        );
      } else if (payload.firstMarkingCollected === true) {
        toast.success('1st marking paper collection recorded.');
      } else if (payload.secondMarkingCollected === true) {
        toast.success('2nd marking paper collection recorded.');
      } else if (payload.secondMarkingReturned === true) {
        toast.success('2nd marking papers returned to AR Office.');
      } else if (payload.examBoard !== undefined) {
        toast.success(payload.examBoard ? 'Exam Board approved.' : 'Exam Board status updated.');
      } else {
        toast.success('Publishing progress matrix updated.');
      }
    },
    onError: (err: AxiosError<ApiResponse>) => {
      toast.error(err.response?.data?.message || 'Failed to update publishing progress.');
    },
  });

  // Filter Active Timetables
  const allTimetablesList: any[] = timetablesData?.timetables || [];
  const allExamNames: string[] = timetablesData?.examNames || [
    'End Semester Examination 2026',
    'Mid Semester Examination 2026',
  ];

  const filteredTimetables = allTimetablesList.filter((item: any) => {
    const q = searchQuery.toLowerCase().trim();
    const courseCode = item.course?.course_code || '';
    const courseName = item.course?.course_name || '';
    const deptName = item.course?.department?.department_name || '';
    const venue = item.venue || '';
    const examName = item.exam_name || 'End Semester Examination';
    const batch = item.batch || '';
    const semester = item.course?.semester || '';
    const dateStr = item.exam_date ? new Date(item.exam_date).toISOString().split('T')[0] : '';

    const matchesSearch =
      !q ||
      courseCode.toLowerCase().includes(q) ||
      courseName.toLowerCase().includes(q) ||
      deptName.toLowerCase().includes(q) ||
      venue.toLowerCase().includes(q) ||
      examName.toLowerCase().includes(q) ||
      batch.toLowerCase().includes(q) ||
      semester.toLowerCase().includes(q) ||
      dateStr.includes(q);

    const matchesBatch = filterBatch === 'ALL' || batch === filterBatch;
    const matchesSemester = filterSemester === 'ALL' || semester === filterSemester;
    const matchesExamName = filterExamName === 'ALL' || examName === filterExamName;

    return matchesSearch && matchesBatch && matchesSemester && matchesExamName;
  });

  const [expandedGroupKeys, setExpandedGroupKeys] = React.useState<Record<string, boolean>>({});

  const toggleGroupExpand = (key: string) => {
    setExpandedGroupKeys((prev) => ({
      ...prev,
      [key]: prev[key] === undefined ? false : !prev[key],
    }));
  };

  const groupedTimetables = React.useMemo(() => {
    const map = new Map<
      string,
      {
        groupKey: string;
        batch: string;
        semester: string;
        examName: string;
        isPublished: boolean;
        hasUnpublishedChanges: boolean;
        items: any[];
      }
    >();

    filteredTimetables.forEach((item: any) => {
      const batch = item.batch || '20/21';
      const semester = item.course?.semester || '1.1';
      const examName = item.exam_name || 'End Semester Examination 2026';
      const groupKey = `${batch}___${semester}___${examName}`;

      if (!map.has(groupKey)) {
        map.set(groupKey, {
          groupKey,
          batch,
          semester,
          examName,
          isPublished: true,
          hasUnpublishedChanges: false,
          items: [],
        });
      }

      const group = map.get(groupKey)!;
      group.items.push(item);
      if (!item.is_published) {
        group.isPublished = false;
      }
      if (item.is_dirty) {
        group.hasUnpublishedChanges = true;
      }
    });

    const groups = Array.from(map.values());
    groups.sort((a, b) => {
      const numA = parseInt(a.batch?.split('/')[0] || '0', 10);
      const numB = parseInt(b.batch?.split('/')[0] || '0', 10);
      if (!isNaN(numA) && !isNaN(numB) && numA !== numB) {
        return numA - numB;
      }
      const batchComp = (a.batch || '').localeCompare(b.batch || '', undefined, { numeric: true });
      if (batchComp !== 0) return batchComp;
      const semComp = (a.semester || '').localeCompare(b.semester || '', undefined, {
        numeric: true,
      });
      if (semComp !== 0) return semComp;
      return (a.examName || '').localeCompare(b.examName || '');
    });

    return groups;
  }, [filteredTimetables]);

  const isBatchSemDuplicate = React.useMemo(() => {
    if (isEditMode) {
      if (wizardBatch === originalEditBatch && wizardSemester === originalEditSemester) {
        return false;
      }
    }
    return groupedTimetables.some(
      (g: any) => g.batch === wizardBatch && g.semester === wizardSemester,
    );
  }, [
    groupedTimetables,
    wizardBatch,
    wizardSemester,
    isEditMode,
    originalEditBatch,
    originalEditSemester,
  ]);

  const handleEditGroupTimetable = (group: any) => {
    setIsEditMode(true);
    setOriginalEditBatch(group.batch);
    setOriginalEditSemester(group.semester);
    setWizardBatch(group.batch);
    setWizardSemester(group.semester);
    setWizardExamName(group.examName);
    setCreationMode('manual');

    setShowAddModal(true);
  };

  const toggleTrackerExpand = (key: string) => {
    setExpandedTrackerKeys((prev) => ({
      ...prev,
      [key]: prev[key] === undefined ? false : !prev[key],
    }));
  };

  // Filter tracker items
  const filteredProgress = progressMatrix.filter((item: any) => {
    const q = trackerSearch.toLowerCase().trim();
    const matchesSearch =
      !q ||
      item.course_code.toLowerCase().includes(q) ||
      item.course_name.toLowerCase().includes(q) ||
      item.department_name.toLowerCase().includes(q);
    const matchesSem = trackerSemFilter === 'ALL' || item.semester === trackerSemFilter;
    const matchesBatch = trackerBatchFilter === 'ALL' || item.batch === trackerBatchFilter;
    const matchesExam = trackerExamNameFilter === 'ALL' || item.exam_name === trackerExamNameFilter;

    return matchesSearch && matchesSem && matchesBatch && matchesExam;
  });

  const groupedProgressMatrix = React.useMemo(() => {
    const map = new Map<
      string,
      {
        groupKey: string;
        batch: string;
        semester: string;
        examName: string;
        items: any[];
      }
    >();

    filteredProgress.forEach((item: any) => {
      const batch = item.batch || '20/21';
      const semester = item.semester || '1.1';
      const examName = item.exam_name || 'End Semester Examination 2026';
      const groupKey = `${batch}___${semester}___${examName}`;

      if (!map.has(groupKey)) {
        map.set(groupKey, {
          groupKey,
          batch,
          semester,
          examName,
          items: [],
        });
      }

      map.get(groupKey)!.items.push(item);
    });

    const groups = Array.from(map.values());
    groups.sort((a, b) => {
      const numA = parseInt(a.batch?.split('/')[0] || '0', 10);
      const numB = parseInt(b.batch?.split('/')[0] || '0', 10);
      if (!isNaN(numA) && !isNaN(numB) && numA !== numB) {
        return numA - numB;
      }
      const batchComp = (a.batch || '').localeCompare(b.batch || '', undefined, { numeric: true });
      if (batchComp !== 0) return batchComp;
      const semComp = (a.semester || '').localeCompare(b.semester || '', undefined, {
        numeric: true,
      });
      if (semComp !== 0) return semComp;
      return (a.examName || '').localeCompare(b.examName || '');
    });

    return groups;
  }, [filteredProgress]);

  // Calendar calculations for Student
  const year = currentCalendarDate.getFullYear();
  const month = currentCalendarDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOfWeek = new Date(year, month, 1).getDay();
  const monthNames = [
    'January',
    'February',
    'March',
    'April',
    'May',
    'June',
    'July',
    'August',
    'September',
    'October',
    'November',
    'December',
  ];

  // Helper for manual course list population when wizard semester changes
  const wizardCourses = React.useMemo(
    () => availableCourses.filter((c: any) => c.semester === wizardSemester),
    [availableCourses, wizardSemester],
  );

  // Initialize manualInputs when wizard open or semester/batch changes, pre-filling existing entries
  React.useEffect(() => {
    if (showAddModal && wizardCourses.length > 0) {
      const existingItemsForBatchSem = allTimetablesList.filter(
        (item: any) => item.batch === wizardBatch && item.course?.semester === wizardSemester,
      );

      const initial: Record<string, any> = {};
      wizardCourses.forEach((course: any) => {
        const entries = existingItemsForBatchSem.filter(
          (item: any) => item.course_id === course.course_id,
        );
        const theory = entries.find((item: any) => item.component === 'T');
        const first = theory || entries[0];
        const practical = entries.find((item: any) => item.component === 'P');
        const toInput = (entry: any) => ({
          courseId: course.course_id,
          component: entry?.component || 'Single',
          examDate: entry?.exam_date ? formatToYYYYMMDD(entry.exam_date) : '',
          startTime: entry?.start_time || '',
          endTime: entry?.end_time || '',
          venue: entry?.venue || '',
        });
        initial[course.course_id] = toInput(first);
        if (theory && practical) initial[`${course.course_id}:P`] = toInput(practical);
      });
      setManualInputs(initial);
    }
  }, [wizardSemester, wizardBatch, showAddModal, wizardCourses.length]);

  // Handle Excel file drop
  const handleDropFile = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      const file = e.dataTransfer.files[0];
      runLiveExcelValidation(file, wizardBatch, wizardSemester, wizardExamName);
    }
  };

  const studentFullGrouped = React.useMemo(() => {
    const map = new Map<
      string,
      { groupKey: string; batch: string; semester: string; examName: string; items: any[] }
    >();
    const filtered =
      studentBatchFilter === 'ALL'
        ? fullTimetable
        : fullTimetable.filter((t: any) => t.batch === studentBatchFilter);
    filtered.forEach((item: any) => {
      const batch = item.batch || '20/21';
      const semester = item.course?.semester || '1.1';
      const examName = item.exam_name || 'End Semester Examination 2026';
      const groupKey = `${batch}___${semester}___${examName}`;
      if (!map.has(groupKey)) {
        map.set(groupKey, { groupKey, batch, semester, examName, items: [] });
      }
      map.get(groupKey)!.items.push(item);
    });
    const groups = Array.from(map.values());
    groups.sort((a, b) => {
      const numA = parseInt(a.batch?.split('/')[0] || '0', 10);
      const numB = parseInt(b.batch?.split('/')[0] || '0', 10);
      if (!isNaN(numA) && !isNaN(numB) && numA !== numB) {
        return numA - numB;
      }
      const batchComp = (a.batch || '').localeCompare(b.batch || '', undefined, { numeric: true });
      if (batchComp !== 0) return batchComp;
      const semComp = (a.semester || '').localeCompare(b.semester || '', undefined, {
        numeric: true,
      });
      if (semComp !== 0) return semComp;
      return (a.examName || '').localeCompare(b.examName || '');
    });
    return groups;
  }, [fullTimetable, studentBatchFilter]);

  const validationRows = React.useMemo(
    () => (Array.isArray(validationResult?.rows) ? validationResult.rows : []),
    [validationResult],
  );

  const {
    visibleItems: visibleStudentFullGrouped,
    visibleCount: visibleStudentFullGroupedCount,
    totalCount: totalStudentFullGroupedCount,
    hasMore: hasMoreStudentFullGrouped,
  } = useProgressiveList<any>(studentFullGrouped, { resetKey: studentBatchFilter });

  const {
    visibleItems: visibleGroupedTimetables,
    visibleCount: visibleGroupedTimetablesCount,
    totalCount: totalGroupedTimetablesCount,
    hasMore: hasMoreGroupedTimetables,
  } = useProgressiveList<any>(groupedTimetables);

  const {
    visibleItems: visibleGroupedProgress,
    visibleCount: visibleGroupedProgressCount,
    totalCount: totalGroupedProgressCount,
    hasMore: hasMoreGroupedProgress,
  } = useProgressiveList<any>(groupedProgressMatrix);

  const {
    visibleItems: visibleWizardCourses,
    visibleCount: visibleWizardCoursesCount,
    totalCount: totalWizardCoursesCount,
    hasMore: hasMoreWizardCourses,
  } = useProgressiveList<any>(wizardCourses, {
    resetKey: `${wizardSemester}|${showAddModal}`,
  });

  const {
    visibleItems: visibleValidationRows,
    visibleCount: visibleValidationRowsCount,
    totalCount: totalValidationRowsCount,
    hasMore: hasMoreValidationRows,
  } = useProgressiveList<any>(validationRows, {
    resetKey: `${validationResult?.totalRows || 0}|${validationResult?.validRowsCount || 0}`,
  });

  // =========================================================================
  // STUDENT VIEW: EXAM TIMETABLE CALENDAR & FULL TIMETABLE
  // =========================================================================
  if (isStudent) {
    const currentTimetableList =
      studentTab === 'my-schedules'
        ? mySchedules
        : studentBatchFilter === 'ALL'
          ? fullTimetable
          : fullTimetable.filter((t: any) => t.batch === studentBatchFilter);

    return (
      <div className="space-y-6 max-w-7xl mx-auto pb-12 animate-fadeIn">
        {/* Title Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="page-heading">
            <PhotoWall compact />
            <h1 className="text-3xl font-bold tracking-tight">
              {studentTab === 'my-schedules' ? 'My Enrolled Exam Timetable' : 'Full Exam Timetable'}
            </h1>
            <p className="text-muted-foreground mt-1.5 text-sm">
              {studentTab === 'my-schedules'
                ? 'View official examination schedules for your registered subjects.'
                : 'Browse published examination timetables for all batches and semesters.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {studentTab === 'full-timetable' && (
              <div className="flex items-center gap-1.5 mr-2">
                <span className="text-xs font-bold text-muted-foreground uppercase">Batch:</span>
                <select
                  value={studentBatchFilter}
                  onChange={(e) => setStudentBatchFilter(e.target.value)}
                  className="px-3 py-2 bg-secondary/40 border border-border/80 rounded-xl text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/60 cursor-pointer"
                >
                  <option value="ALL">All Batches</option>
                  {BATCHES.map((b) => (
                    <option key={b} value={b}>
                      Batch {b}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              onClick={() => setCurrentCalendarDate(new Date(year, month - 1, 1))}
              className="p-2.5 bg-secondary hover:bg-secondary/80 rounded-xl text-foreground transition cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <span className="font-extrabold text-base min-w-[140px] text-center">
              {monthNames[month]} {year}
            </span>

            <button
              onClick={() => setCurrentCalendarDate(new Date(year, month + 1, 1))}
              className="p-2.5 bg-secondary hover:bg-secondary/80 rounded-xl text-foreground transition cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Student View Mode Tabs */}
        <div className="flex border-b border-border/60 gap-8 text-sm font-semibold">
          <button
            onClick={() => setStudentTab('my-schedules')}
            className={`pb-3 transition flex items-center gap-2 relative cursor-pointer ${
              studentTab === 'my-schedules'
                ? 'text-primary border-b-2 border-primary font-semibold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Calendar className="h-4 w-4" />
            My Enrolled Subjects ({mySchedules.length})
          </button>

          <button
            onClick={() => setStudentTab('full-timetable')}
            className={`pb-3 transition flex items-center gap-2 relative cursor-pointer ${
              studentTab === 'full-timetable'
                ? 'text-primary border-b-2 border-primary font-semibold'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <ClipboardList className="h-4 w-4" />
            Full Timetable (All Batches & Semesters)
          </button>
        </div>

        {/* Monthly Calendar View */}
        <div className="bg-card border border-border/80 rounded-3xl shadow-sm overflow-hidden p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-foreground">
              {studentTab === 'my-schedules' ? 'My Exam Calendar' : 'Full Timetable Calendar'}
            </h3>
          </div>

          <div className="grid grid-cols-7 gap-2 mb-2 text-center font-bold text-xs uppercase tracking-wider text-muted-foreground">
            <div>Sun</div>
            <div>Mon</div>
            <div>Tue</div>
            <div>Wed</div>
            <div>Thu</div>
            <div>Fri</div>
            <div>Sat</div>
          </div>

          <div className="grid grid-cols-7 gap-2">
            {Array.from({ length: firstDayOfWeek }).map((_, i) => (
              <div
                data-list-item
                key={`empty-${i}`}
                className="min-h-[100px] bg-secondary/10 rounded-2xl p-2 opacity-30"
              />
            ))}

            {Array.from({ length: daysInMonth }).map((_, i) => {
              const dayNum = i + 1;
              const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;

              const dayExams = currentTimetableList.filter((t: any) => {
                const d = new Date(t.exam_date).toISOString().split('T')[0];
                return d === dateStr;
              });

              return (
                <div
                  data-list-item
                  key={`day-${dayNum}`}
                  className={`min-h-[100px] border rounded-2xl p-2 transition flex flex-col justify-between ${
                    dayExams.length > 0
                      ? 'bg-primary/10 border-primary/40'
                      : 'bg-card border-border/60 hover:bg-secondary/20'
                  }`}
                >
                  <div className="font-bold text-xs text-foreground flex items-center justify-between">
                    <span>{dayNum}</span>
                    {dayExams.length > 0 && (
                      <span className="h-2 w-2 rounded-full bg-primary animate-pulse" />
                    )}
                  </div>

                  <div className="space-y-1 mt-1">
                    {dayExams.map((exam: any) => (
                      <div
                        data-list-item
                        key={exam.timetable_id}
                        className="p-1.5 bg-background/90 border border-primary/20 rounded-xl text-[10px] space-y-0.5 shadow-sm"
                      >
                        <div className="font-extrabold text-primary truncate flex items-center justify-between">
                          <span>{exam.course?.course_code}</span>
                          {exam.batch && (
                            <span className="text-[9px] text-muted-foreground font-normal">
                              B{exam.batch}
                            </span>
                          )}
                        </div>
                        <div className="text-muted-foreground truncate text-[9px]">
                          {exam.course?.course_name}
                          {exam.component && exam.component !== 'Single' && ` (${exam.component})`}
                        </div>
                        <div className="text-foreground font-mono text-[9px] flex items-center gap-1">
                          <Clock className="h-2.5 w-2.5 text-primary shrink-0" />
                          {exam.start_time} - {exam.end_time}
                        </div>
                        <div className="text-muted-foreground font-mono text-[9px] flex items-center gap-1">
                          <MapPin className="h-2.5 w-2.5 text-emerald-400 shrink-0" />
                          {exam.venue || 'Main Hall'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Full Timetable Categorized List (When viewing Full Timetable tab or My Subjects list) */}
        {studentTab === 'full-timetable' && (
          <div className="space-y-4">
            <h3 className="text-lg font-extrabold text-foreground">
              Categorized Exam Timetables by Batch & Semester
            </h3>

            {studentFullGrouped.length === 0 ? (
              <div className="p-8 text-center bg-card border border-border/80 rounded-3xl text-muted-foreground text-sm">
                No published exam timetables found for the selected batch.
              </div>
            ) : (
              <div className="space-y-4">
                {visibleStudentFullGrouped.map((group) => {
                  const currentDept = studentDeptFilters[group.groupKey] || 'ALL';
                  const groupDepts = Array.from(
                    new Set(
                      group.items
                        .map(
                          (item: any) =>
                            item.course?.department?.department_code ||
                            item.course?.department?.department_name,
                        )
                        .filter(Boolean),
                    ),
                  );
                  const filteredGroupItems = group.items.filter((item: any) => {
                    if (currentDept === 'ALL') return true;
                    const code =
                      item.course?.department?.department_code ||
                      item.course?.department?.department_name;
                    return code === currentDept;
                  });

                  return (
                    <div
                      data-list-item
                      key={group.groupKey}
                      className="bg-card border border-border/80 rounded-3xl overflow-hidden shadow-sm p-5 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3">
                        <div>
                          <span className="px-2.5 py-1 bg-primary/10 text-primary text-xs font-extrabold rounded-lg uppercase tracking-wider mr-2">
                            Batch {group.batch}
                          </span>
                          <span className="px-2.5 py-1 bg-secondary text-foreground text-xs font-bold rounded-lg uppercase tracking-wider">
                            Semester {group.semester}
                          </span>
                          <h4 className="text-base font-bold text-foreground mt-2">
                            {group.examName}
                          </h4>
                        </div>

                        {/* Department Filter for this Timetable Group */}
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-muted-foreground whitespace-nowrap">
                            Department:
                          </span>
                          <select
                            value={currentDept}
                            onChange={(e) =>
                              setStudentDeptFilters((prev) => ({
                                ...prev,
                                [group.groupKey]: e.target.value,
                              }))
                            }
                            className="px-3 py-1.5 bg-secondary/60 border border-border/80 rounded-xl text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/60 cursor-pointer"
                          >
                            <option value="ALL">All Departments</option>
                            {groupDepts.map((d: any) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <ProgressiveSlice
                        items={filteredGroupItems}
                        entityLabel="exam entries"
                        resetKey={`${group.groupKey}___${currentDept}`}
                      >
                        {(visibleGroupItems, groupFooter) => (
                          <div className="overflow-x-auto">
                            <table className="w-full text-left border-collapse text-xs">
                              <thead>
                                <tr className="border-b border-border/60 bg-secondary/30 font-bold uppercase text-muted-foreground">
                                  <th className="py-2.5 px-3 border-r border-border/40 w-10 text-center">
                                    #
                                  </th>
                                  <th className="py-2.5 px-3 border-r border-border/40">
                                    Course Code
                                  </th>
                                  <th className="py-2.5 px-3 border-r border-border/40">
                                    Subject Name
                                  </th>
                                  <th className="py-2.5 px-3 border-r border-border/40">
                                    Exam Date
                                  </th>
                                  <th className="py-2.5 px-3 border-r border-border/40">Time</th>
                                  <th className="py-2.5 px-3">Venue</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/60 font-medium">
                                {visibleGroupItems.map((item: any, idx: number) => (
                                  <tr key={item.timetable_id} className="hover:bg-secondary/10">
                                    <td className="py-2.5 px-3 border-r border-border/40 text-center font-mono text-muted-foreground font-bold">
                                      {idx + 1}
                                    </td>
                                    <td className="py-2.5 px-3 border-r border-border/40 font-mono font-bold text-primary">
                                      {item.course?.course_code}
                                    </td>
                                    <td className="py-2.5 px-3 border-r border-border/40 text-foreground font-semibold">
                                      {item.course?.course_name}
                                      {item.component &&
                                        item.component !== 'Single' &&
                                        ` (${item.component})`}
                                    </td>
                                    <td className="py-2.5 px-3 border-r border-border/40 font-mono text-foreground font-bold">
                                      {formatToDDMMYYYY(item.exam_date)}
                                    </td>
                                    <td className="py-2.5 px-3 border-r border-border/40 font-mono text-muted-foreground">
                                      {item.start_time} - {item.end_time}
                                    </td>
                                    <td className="py-2.5 px-3 font-semibold text-foreground">
                                      {item.venue || 'Main Exam Hall A'}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                            {groupFooter}
                          </div>
                        )}
                      </ProgressiveSlice>
                    </div>
                  );
                })}
                <ProgressiveLoadFooter
                  loadedCount={visibleStudentFullGroupedCount}
                  totalCount={totalStudentFullGroupedCount}
                  isLoadingMore={hasMoreStudentFullGrouped}
                  hasMore={hasMoreStudentFullGrouped}
                  entityLabel="timetable groups"
                  className="rounded-2xl border border-border/60"
                />
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // STAFF VIEW: EXAM MANAGEMENT & RESULTS TRACKER
  // =========================================================================

  const isSelectedBatchPublished = batchInfo?.isPublished || false;
  const hasUnpublishedBatchChanges = batchInfo?.hasUnpublishedChanges || false;

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Title Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="page-heading">
          <PhotoWall compact />
          <h1 className="text-3xl font-bold tracking-tight text-foreground">
            Exams & Results Management
          </h1>
          <p className="text-muted-foreground mt-1.5 text-sm">
            Manage active exam timetables, validate Excel spreadsheet imports, publish student
            notifications, and track paper results.
          </p>
        </div>

        {activeTab === 'timetable' && (
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                setIsEditMode(false);
                setOriginalEditBatch('');
                setOriginalEditSemester('');
                setCreationMode('excel');
                setShowAddModal(true);
                setValidationResult(null);
                setExcelFile(null);
              }}
              className="px-4 py-2.5 bg-primary text-primary-foreground font-semibold rounded-xl hover:bg-primary/95 transition text-xs flex items-center gap-2 shadow-lg shadow-primary/20 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add New Exam Timetable
            </button>
          </div>
        )}
      </div>

      {/* Section Tab Switcher */}
      <div className="flex border-b border-border/60 gap-8 text-sm font-semibold">
        <button
          onClick={() => setActiveTab('timetable')}
          className={`pb-3 transition flex items-center gap-2 relative cursor-pointer ${
            activeTab === 'timetable'
              ? 'text-primary border-b-2 border-primary font-semibold'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Calendar className="h-4 w-4" />
          Exam Timetables Section
        </button>

        <button
          onClick={() => setActiveTab('tracker')}
          className={`pb-3 transition flex items-center gap-2 relative cursor-pointer ${
            activeTab === 'tracker'
              ? 'text-primary border-b-2 border-primary'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <ClipboardList className="h-4 w-4" />
          Results Publishing Workflow Tracker
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: EXAM TIMETABLES SECTION */}
      {/* ========================================================================= */}
      {activeTab === 'timetable' && (
        <div className="space-y-6">
          {/* Filter & Search Bar */}
          <div className="bg-card border border-border/80 p-5 rounded-3xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            {/* Search Input */}
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search course code, title, venue, date, exam name..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-secondary/40 border border-border/80 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary/60 text-foreground"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Filter Dropdowns Row */}
            <div className="flex flex-wrap items-center gap-3">
              {/* Semester Filter */}
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase">
                  Semester:
                </span>
                <select
                  value={filterSemester}
                  onChange={(e) => setFilterSemester(e.target.value)}
                  className="px-3 py-2 bg-secondary/40 border border-border/80 rounded-xl text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/60 cursor-pointer"
                >
                  <option value="ALL">All Semesters</option>
                  {SEMESTERS.map((sem) => (
                    <option key={sem} value={sem}>
                      Semester {sem}
                    </option>
                  ))}
                </select>
              </div>

              {/* Batch Filter */}
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase">
                  Batch:
                </span>
                <select
                  value={filterBatch}
                  onChange={(e) => setFilterBatch(e.target.value)}
                  className="px-3 py-2 bg-secondary/40 border border-border/80 rounded-xl text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/60 cursor-pointer"
                >
                  <option value="ALL">All Batches</option>
                  {BATCHES.map((b) => (
                    <option key={b} value={b}>
                      Batch {b}
                    </option>
                  ))}
                </select>
              </div>

              {/* Exam Name Filter */}
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase">
                  Exam Name:
                </span>
                <select
                  value={filterExamName}
                  onChange={(e) => setFilterExamName(e.target.value)}
                  className="px-3 py-2 bg-secondary/40 border border-border/80 rounded-xl text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/60 max-w-[200px] truncate cursor-pointer"
                >
                  <option value="ALL">All Examinations</option>
                  {allExamNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              {(filterSemester !== 'ALL' ||
                filterBatch !== 'ALL' ||
                filterExamName !== 'ALL' ||
                searchQuery) && (
                <button
                  onClick={() => {
                    setFilterSemester('ALL');
                    setFilterBatch('ALL');
                    setFilterExamName('ALL');
                    setSearchQuery('');
                  }}
                  className="px-3 py-2 bg-secondary text-secondary-foreground text-xs font-bold rounded-xl hover:bg-secondary/80 transition cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Batch Specific Publish Action Header (when batch filter is selected) */}
          {filterBatch !== 'ALL' && (
            <div className="bg-primary/10 border border-primary/20 p-4 rounded-3xl flex items-center justify-between">
              <div>
                <div className="text-xs font-extrabold text-primary uppercase tracking-wider">
                  Batch {filterBatch} Timetable Lifecycle
                </div>
                <div className="text-sm font-bold text-foreground mt-0.5">
                  Status:{' '}
                  {isSelectedBatchPublished ? (
                    hasUnpublishedBatchChanges ? (
                      <span className="text-amber-400 font-extrabold">
                        Published (Unpublished changes exist)
                      </span>
                    ) : (
                      <span className="text-emerald-400 font-extrabold">Published & Active</span>
                    )
                  ) : (
                    <span className="text-muted-foreground italic">Draft / Unpublished</span>
                  )}
                </div>
              </div>

              <button
                onClick={() => publishBatchMutation.mutate(filterBatch)}
                disabled={
                  publishBatchMutation.isPending ||
                  (isSelectedBatchPublished && !hasUnpublishedBatchChanges)
                }
                className={`flex items-center gap-2 px-5 py-2.5 text-xs font-bold rounded-xl shadow-md transition ${
                  isSelectedBatchPublished && !hasUnpublishedBatchChanges
                    ? 'bg-secondary text-muted-foreground opacity-60 cursor-not-allowed'
                    : 'bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer'
                }`}
              >
                {publishBatchMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
                {isSelectedBatchPublished
                  ? hasUnpublishedBatchChanges
                    ? 'Re-Publish Timetable Updates'
                    : 'Published (Up to Date)'
                  : 'Publish Timetable to Students'}
              </button>
            </div>
          )}

          {/* Active Timetables Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-between px-2">
              <div>
                <h3 className="font-bold text-base text-foreground">
                  Current Active Exam Timetables
                </h3>
                <p className="text-xs text-muted-foreground">
                  View and manage scheduled course examinations grouped by Batch, Semester & Exam
                  Name. Click any timetable header to expand subject details.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <BulkDeleteButton
                  count={timetableSelection.selectedCount}
                  isDeleting={isBulkDeletingTimetable}
                  onClick={handleBulkDeleteTimetableEntries}
                />
                <span className="text-xs font-bold text-muted-foreground bg-secondary/60 px-3 py-1 rounded-xl">
                  {groupedTimetables.length} Timetable Groups
                </span>
              </div>
            </div>

            {isTimetablesLoading ? (
              <div className="p-12 text-center text-muted-foreground flex flex-col items-center gap-2 bg-card border border-border/80 rounded-3xl">
                <LatticeLoader />
              </div>
            ) : groupedTimetables.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground bg-card border border-border/80 rounded-3xl">
                No active exam timetables match the selected filters. Click &quot;Add New Exam
                Timetable&quot; to create one.
              </div>
            ) : (
              <div className="space-y-4">
                {visibleGroupedTimetables.map((group) => {
                  const isExpanded = expandedGroupKeys[group.groupKey] !== false; // expanded by default

                  return (
                    <div
                      data-list-item
                      key={group.groupKey}
                      className="bg-card border border-border/80 rounded-3xl shadow-sm overflow-hidden transition"
                    >
                      {/* Expandable Header Card */}
                      <div
                        onClick={() => toggleGroupExpand(group.groupKey)}
                        className="px-6 py-4 bg-secondary/20 hover:bg-secondary/30 transition flex flex-col gap-3 cursor-pointer border-b border-border/40"
                      >
                        {/* Top Line: Exam Name */}
                        <div className="flex items-center gap-3">
                          <div className="p-1 text-muted-foreground hover:text-foreground rounded-lg transition">
                            {isExpanded ? (
                              <ChevronDown className="h-5 w-5 text-primary" />
                            ) : (
                              <ChevronRight className="h-5 w-5 text-muted-foreground" />
                            )}
                          </div>
                          <h4 className="font-bold text-base text-foreground tracking-tight">
                            {group.examName}
                          </h4>
                        </div>

                        {/* Next Line: Left Badges & Right Action Buttons */}
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pl-8">
                          {/* Left Side: Batch, Semester, Published/Unpublished Badges */}
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="px-3 py-1 bg-primary/10 text-primary font-mono font-extrabold rounded-xl border border-primary/20 text-xs">
                              Batch {group.batch}
                            </span>
                            <span className="px-3 py-1 bg-secondary text-foreground font-bold rounded-xl border border-border/60 text-xs">
                              Semester {group.semester}
                            </span>
                            {group.isPublished ? (
                              group.hasUnpublishedChanges ? (
                                <span className="px-2.5 py-1 bg-amber-500/10 text-amber-400 font-bold rounded-lg border border-amber-500/20 text-[11px]">
                                  Published (Modified)
                                </span>
                              ) : (
                                <span className="px-2.5 py-1 bg-emerald-500/10 text-emerald-400 font-bold rounded-lg border border-emerald-500/20 text-[11px]">
                                  Published
                                </span>
                              )
                            ) : (
                              <span className="px-2.5 py-1 bg-secondary/70 text-muted-foreground font-bold rounded-lg border border-border/60 text-[11px]">
                                Unpublished
                              </span>
                            )}
                          </div>

                          {/* Right Side: Edit, Delete & Publish Buttons */}
                          <div
                            className="flex items-center gap-2"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              onClick={() => handleEditGroupTimetable(group)}
                              className="flex items-center gap-1.5 px-3.5 py-1.5 bg-secondary text-foreground hover:bg-secondary/80 text-xs font-bold rounded-xl border border-border/80 transition cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5 text-primary" />
                              Edit
                            </button>

                            <button
                              onClick={async () => {
                                const confirmed = await confirm({
                                  title: 'Delete Timetable?',
                                  message: `Are you sure you want to delete the timetable for Batch ${group.batch} (Semester ${group.semester})? This will remove all timetable entries for this semester.`,
                                  confirmText: 'Delete Timetable',
                                  variant: 'destructive',
                                });
                                if (confirmed) {
                                  deleteBatchMutation.mutate({
                                    batch: group.batch,
                                    semester: group.semester,
                                  });
                                }
                              }}
                              disabled={deleteBatchMutation.isPending}
                              className="flex items-center gap-1.5 px-3 py-1.5 bg-destructive/10 text-destructive hover:bg-destructive/20 text-xs font-bold rounded-xl border border-destructive/20 transition cursor-pointer"
                              title="Delete Timetable"
                            >
                              {deleteBatchMutation.isPending ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" />
                              )}
                              Delete
                            </button>

                            <button
                              onClick={() => publishBatchMutation.mutate(group.batch)}
                              disabled={
                                publishBatchMutation.isPending ||
                                (group.isPublished && !group.hasUnpublishedChanges)
                              }
                              className={`flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold rounded-xl shadow-sm transition ${
                                group.isPublished && !group.hasUnpublishedChanges
                                  ? 'bg-secondary/50 text-muted-foreground opacity-60 cursor-not-allowed border border-border/40'
                                  : 'bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer'
                              }`}
                            >
                              {publishBatchMutation.isPending ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Send className="h-3.5 w-3.5" />
                              )}
                              {group.isPublished
                                ? group.hasUnpublishedChanges
                                  ? 'Re-Publish Updates'
                                  : 'Published'
                                : 'Publish'}
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Expanded Subject List Table */}
                      {isExpanded && (
                        <ProgressiveSlice
                          items={group.items}
                          entityLabel="exam entries"
                          resetKey={group.groupKey}
                        >
                          {(visibleGroupItems, groupFooter) => (
                            <div className="overflow-x-auto">
                              <table className="table-fixed w-full text-left border-collapse">
                                <thead>
                                  <tr className="border-b border-border/60 bg-secondary/30 text-xs font-bold uppercase text-muted-foreground tracking-wider">
                                    <th className="py-3 px-2 border-r border-border/40 text-center w-[4%]">
                                      <SelectAllCheckbox
                                        checked={timetableSelection.isAllSelected(
                                          visibleGroupItems.map((i: any) => i.timetable_id),
                                        )}
                                        indeterminate={timetableSelection.isIndeterminate(
                                          visibleGroupItems.map((i: any) => i.timetable_id),
                                        )}
                                        disabled={visibleGroupItems.length === 0}
                                        onChange={() =>
                                          timetableSelection.toggleAll(
                                            visibleGroupItems.map((i: any) => i.timetable_id),
                                          )
                                        }
                                        ariaLabel={`Select all entries in Batch ${group.batch} Semester ${group.semester}`}
                                      />
                                    </th>
                                    <th className="py-3 px-3 border-r border-border/40 text-center w-[5%]">
                                      #
                                    </th>
                                    <th className="py-3 px-4 border-r border-border/40 w-[26%]">
                                      Course Code & Module
                                    </th>
                                    <th className="py-3 px-4 border-r border-border/40 w-[15%]">
                                      Exam Date
                                    </th>
                                    <th className="py-3 px-4 border-r border-border/40 w-[20%]">
                                      Time (Start - End)
                                    </th>
                                    <th className="py-3 px-4 border-r border-border/40 w-[20%]">
                                      Venue / Hall
                                    </th>
                                    <th className="py-3 px-4 text-center w-[10%]">Status</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-border/60 text-xs font-medium">
                                  {visibleGroupItems.map((item: any, idx: number) => (
                                    <tr
                                      key={item.timetable_id}
                                      className={`hover:bg-secondary/10 transition ${
                                        timetableSelection.isSelected(item.timetable_id)
                                          ? 'bg-primary/5'
                                          : ''
                                      }`}
                                    >
                                      <td className="py-3 px-2 border-r border-border/40 text-center">
                                        <input
                                          type="checkbox"
                                          checked={timetableSelection.isSelected(item.timetable_id)}
                                          onChange={() =>
                                            timetableSelection.toggle(item.timetable_id)
                                          }
                                          aria-label={`Select ${item.course?.course_code || item.timetable_id}`}
                                          className="h-4 w-4 rounded border-border/80 accent-primary cursor-pointer"
                                        />
                                      </td>
                                      <td className="py-3 px-3 border-r border-border/40 text-center font-mono text-muted-foreground font-bold">
                                        {idx + 1}
                                      </td>
                                      <td className="py-3 px-4 border-r border-border/40">
                                        <div className="font-mono font-bold text-primary text-xs">
                                          {item.course?.course_code}
                                        </div>
                                        <div className="text-muted-foreground text-[11px]">
                                          {item.course?.course_name}
                                          {item.component &&
                                            item.component !== 'Single' &&
                                            ` (${item.component})`}
                                        </div>
                                      </td>
                                      <td className="py-3 px-4 border-r border-border/40 font-mono text-foreground font-semibold">
                                        {item.exam_date
                                          ? formatToDDMMYYYY(item.exam_date)
                                          : 'Not set'}
                                      </td>
                                      <td className="py-3 px-4 border-r border-border/40 font-mono text-muted-foreground font-semibold">
                                        {item.start_time} - {item.end_time}
                                      </td>
                                      <td className="py-3 px-4 border-r border-border/40 font-semibold text-foreground">
                                        {item.venue || 'Main Exam Hall A'}
                                      </td>
                                      <td className="py-3 px-4 text-center whitespace-nowrap">
                                        {item.course?.publishing_progress?.exam_held === 'HELD' ||
                                        item.exam_held === 'HELD' ? (
                                          <span className="px-2.5 py-1 bg-emerald-500/10 text-emerald-400 font-extrabold rounded-lg border border-emerald-500/20 text-[10px] inline-flex items-center gap-1 font-mono whitespace-nowrap">
                                            <CheckCircle2 className="h-3 w-3" />
                                            {item.exam_date
                                              ? formatToDDMMYYYY(item.exam_date)
                                              : 'Held'}
                                          </span>
                                        ) : (
                                          <span className="px-2.5 py-1 bg-amber-500/10 text-amber-500 font-extrabold rounded-lg border border-amber-500/20 text-[10px] uppercase whitespace-nowrap">
                                            TBH
                                          </span>
                                        )}
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                              {groupFooter}
                            </div>
                          )}
                        </ProgressiveSlice>
                      )}
                    </div>
                  );
                })}
                <ProgressiveLoadFooter
                  loadedCount={visibleGroupedTimetablesCount}
                  totalCount={totalGroupedTimetablesCount}
                  isLoadingMore={hasMoreGroupedTimetables}
                  hasMore={hasMoreGroupedTimetables}
                  entityLabel="timetable groups"
                  className="rounded-2xl border border-border/60"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: RESULTS PUBLISHING WORKFLOW TRACKER */}
      {/* ========================================================================= */}
      {activeTab === 'tracker' && (
        <div className="space-y-6">
          {/* Filter & Search Bar */}
          <div className="bg-card border border-border/80 p-5 rounded-3xl shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
            {/* Search Input */}
            <div className="relative flex-1 max-w-md">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <input
                type="text"
                placeholder="Search subject code, title, department..."
                value={trackerSearch}
                onChange={(e) => setTrackerSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 bg-secondary/40 border border-border/80 rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary/60 text-foreground"
              />
              {trackerSearch && (
                <button
                  onClick={() => setTrackerSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            {/* Filter Dropdowns Row */}
            <div className="flex flex-wrap items-center gap-3">
              {/* Semester Filter */}
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase">
                  Semester:
                </span>
                <select
                  value={trackerSemFilter}
                  onChange={(e) => setTrackerSemFilter(e.target.value)}
                  className="px-3 py-2 bg-secondary/40 border border-border/80 rounded-xl text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/60 cursor-pointer"
                >
                  <option value="ALL">All Semesters</option>
                  {SEMESTERS.map((sem) => (
                    <option key={sem} value={sem}>
                      Semester {sem}
                    </option>
                  ))}
                </select>
              </div>

              {/* Batch Filter */}
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase">
                  Batch:
                </span>
                <select
                  value={trackerBatchFilter}
                  onChange={(e) => setTrackerBatchFilter(e.target.value)}
                  className="px-3 py-2 bg-secondary/40 border border-border/80 rounded-xl text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/60 cursor-pointer"
                >
                  <option value="ALL">All Batches</option>
                  {BATCHES.map((b) => (
                    <option key={b} value={b}>
                      Batch {b}
                    </option>
                  ))}
                </select>
              </div>

              {/* Exam Name Filter */}
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-muted-foreground uppercase">
                  Exam Name:
                </span>
                <select
                  value={trackerExamNameFilter}
                  onChange={(e) => setTrackerExamNameFilter(e.target.value)}
                  className="px-3 py-2 bg-secondary/40 border border-border/80 rounded-xl text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/60 max-w-[200px] truncate cursor-pointer"
                >
                  <option value="ALL">All Examinations</option>
                  {allExamNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>

              {(trackerSemFilter !== 'ALL' ||
                trackerBatchFilter !== 'ALL' ||
                trackerExamNameFilter !== 'ALL' ||
                trackerSearch) && (
                <button
                  onClick={() => {
                    setTrackerSemFilter('ALL');
                    setTrackerBatchFilter('ALL');
                    setTrackerExamNameFilter('ALL');
                    setTrackerSearch('');
                  }}
                  className="px-3 py-2 bg-secondary text-secondary-foreground text-xs font-bold rounded-xl hover:bg-secondary/80 transition cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Grouped Workflow Matrix Section */}
          <div className="space-y-4">
            <div className="flex items-center justify-between px-2">
              <div>
                <h3 className="font-bold text-base text-foreground">
                  Results Publishing Workflow Matrix
                </h3>
                <p className="text-xs text-muted-foreground">
                  Track paper collection, mark submissions, board approvals, and final result
                  releases categorized by Batch, Semester & Examination.
                </p>
              </div>
              <span className="text-xs font-bold text-muted-foreground bg-secondary/60 px-3 py-1 rounded-xl">
                {groupedProgressMatrix.length} Workflow Groups
              </span>
            </div>

            {isTrackerLoading ? (
              <div className="p-12 text-center text-muted-foreground flex flex-col items-center gap-2 bg-card border border-border/80 rounded-3xl">
                <LatticeLoader />
              </div>
            ) : groupedProgressMatrix.length === 0 ? (
              <div className="p-12 text-center text-muted-foreground bg-card border border-border/80 rounded-3xl">
                No workflow matrix entries match the selected filters.
              </div>
            ) : (
              <div className="space-y-4">
                {visibleGroupedProgress.map((group) => {
                  const isExpanded = expandedTrackerKeys[group.groupKey] !== false; // expanded by default

                  return (
                    <div
                      data-list-item
                      key={group.groupKey}
                      className="bg-card border border-border/80 rounded-3xl shadow-sm overflow-hidden transition"
                    >
                      {/* Expandable Group Header */}
                      <div
                        onClick={() => toggleTrackerExpand(group.groupKey)}
                        className="px-6 py-4 bg-secondary/20 hover:bg-secondary/30 transition flex items-center justify-between gap-4 cursor-pointer border-b border-border/40"
                      >
                        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-3">
                          <div className="p-1 text-muted-foreground hover:text-foreground rounded-lg transition">
                            {isExpanded ? (
                              <ChevronDown className="h-5 w-5 text-primary" />
                            ) : (
                              <ChevronRight className="h-5 w-5 text-muted-foreground" />
                            )}
                          </div>

                          <span className="px-3 py-1 bg-primary/10 text-primary font-mono font-extrabold rounded-xl border border-primary/20 text-xs">
                            Batch {group.batch}
                          </span>
                          <span className="px-3 py-1 bg-secondary text-foreground font-bold rounded-xl border border-border/60 text-xs">
                            Semester {group.semester}
                          </span>
                          <h4 className="min-w-0 flex-1 basis-44 font-bold text-sm md:text-base text-foreground">
                            <HoverScrollText>{group.examName}</HoverScrollText>
                          </h4>
                        </div>

                        <span className="shrink-0 text-xs font-semibold text-muted-foreground bg-secondary/40 px-2.5 py-1 rounded-lg">
                          {group.items.length} {group.items.length === 1 ? 'Course' : 'Courses'}
                        </span>
                      </div>

                      {/* Expanded Workflow Table */}
                      {isExpanded && (
                        <ProgressiveSlice
                          items={group.items}
                          entityLabel="courses"
                          resetKey={group.groupKey}
                        >
                          {(visibleGroupItems, groupFooter) => (
                            <div className="overflow-x-auto">
                              <table className="w-full min-w-[1104px] table-fixed text-left border-collapse">
                                <colgroup>
                                  <col className="w-10" />
                                  <col />
                                  <col className="w-[126px]" />
                                </colgroup>
                                <colgroup>
                                  <col className="w-[81px]" span={2} />
                                  <col className="w-[75px]" />
                                </colgroup>
                                <colgroup>
                                  <col className="w-[81px]" span={2} />
                                  <col className="w-[75px]" />
                                </colgroup>
                                <colgroup>
                                  <col className="w-[81px]" />
                                  <col className="w-[84px]" />
                                </colgroup>
                                <colgroup>
                                  <col className="w-[75px]" />
                                  <col className="w-[104px]" />
                                </colgroup>
                                <thead>
                                  <tr className="border-b border-border/60 bg-secondary/30 text-[11px] font-bold uppercase text-muted-foreground tracking-wider">
                                    <th
                                      className="py-3 px-3 border-r border-border/40 text-center"
                                      rowSpan={2}
                                    >
                                      #
                                    </th>
                                    <th className="py-3 px-4 border-r border-border/40" rowSpan={2}>
                                      Subject
                                    </th>
                                    <th
                                      className="py-3 px-3 border-r border-border/40 text-center"
                                      rowSpan={2}
                                    >
                                      Exam Status
                                    </th>
                                    <th
                                      className="py-2 px-3 border-r border-border/40 text-center"
                                      colSpan={3}
                                    >
                                      1st Marking
                                    </th>
                                    <th
                                      className="py-2 px-3 border-r border-border/40 text-center"
                                      colSpan={3}
                                    >
                                      2nd Marking
                                    </th>
                                    <th
                                      className="py-2 px-3 border-r border-border/40 text-center"
                                      colSpan={2}
                                    >
                                      Final Submission
                                    </th>
                                    <th
                                      className="py-3 px-3 border-r border-border/40 text-center"
                                      rowSpan={2}
                                    >
                                      Exam Board
                                    </th>
                                    <th className="py-3 px-3 text-center" rowSpan={2}>
                                      Results Published
                                    </th>
                                  </tr>

                                  <tr className="border-b border-border/60 bg-secondary/20 text-[10px] font-extrabold uppercase text-muted-foreground tracking-wider text-center">
                                    <th className="py-2 px-2 border-r border-border/40">
                                      Collected
                                    </th>
                                    <th className="py-2 px-2 border-r border-border/40">
                                      Submitted
                                    </th>
                                    <th className="py-2 px-2 border-r border-border/40">
                                      Returned
                                    </th>

                                    <th className="py-2 px-2 border-r border-border/40">
                                      Collected
                                    </th>
                                    <th className="py-2 px-2 border-r border-border/40">
                                      Submitted
                                    </th>
                                    <th className="py-2 px-2 border-r border-border/40">
                                      Returned
                                    </th>

                                    <th className="py-2 px-2 border-r border-border/40">
                                      Submitted
                                    </th>
                                    <th className="py-2 px-2 border-r border-border/40">
                                      Head Approved
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-border/60 text-xs font-medium">
                                  {visibleGroupItems.map((item: any, idx: number) => {
                                    const isHeld = item.exam_held === 'HELD';
                                    const canFirstReturn =
                                      item.first_marking.collected && item.first_marking.submitted;
                                    const canSecondCollect = item.first_marking.returned;
                                    const canSecondReturn =
                                      item.second_marking.collected &&
                                      item.second_marking.submitted;
                                    const canExamBoard = item.first_marking.returned;

                                    return (
                                      <tr
                                        key={item.course_id}
                                        className="hover:bg-secondary/10 transition"
                                      >
                                        <td className="py-3 px-3 border-r border-border/40 text-center font-mono text-muted-foreground font-bold">
                                          {idx + 1}
                                        </td>
                                        <td className="py-3 px-4 border-r border-border/40 font-semibold break-words">
                                          <div className="font-bold text-foreground font-mono text-xs">
                                            {item.course_code}
                                          </div>
                                          <div className="text-[11px] text-muted-foreground">
                                            <HoverScrollText>{item.course_name}</HoverScrollText>
                                          </div>
                                          <div className="text-[10px] text-muted-foreground/80 mt-0.5">
                                            1st Marker: {item.first_marker_name}
                                          </div>
                                          {item.is_first_marker_same_as_in_charge === false &&
                                            item.in_charge_name && (
                                              <div className="text-[10px] text-primary/90 font-semibold mt-0.5">
                                                In-Charge: {item.in_charge_name}
                                              </div>
                                            )}
                                        </td>

                                        {/* EXAM HELD STATUS DROPDOWN */}
                                        <td className="py-3 px-3 border-r border-border/40 text-center">
                                          <select
                                            value={item.exam_held || 'TBH'}
                                            onChange={async (e) => {
                                              const newVal = e.target.value;
                                              const currentVal = item.exam_held || 'TBH';
                                              if (newVal === currentVal) return;

                                              const isSeparateInCharge =
                                                item.is_first_marker_same_as_in_charge === false;
                                              const notifyDetails = isSeparateInCharge
                                                ? `Setting status to HELD will automatically send email notifications to both the 1st Marker (${item.first_marker_name || '1st Marker'}) and the Course In-Charge (${item.in_charge_name || 'Course In-Charge'}).`
                                                : `Setting status to HELD will automatically trigger an email notification to the 1st Marker / In-Charge (${item.first_marker_name || '1st Marker'}) regarding the examination paper packet.`;

                                              const confirmed = await confirm({
                                                title: 'Change Exam Status?',
                                                message: `Are you sure you want to change the Exam Held status for ${item.course_code} (${item.course_name}) to "${newVal}"? ${notifyDetails}`,
                                                confirmText: 'Change Status',
                                                variant: newVal === 'HELD' ? 'primary' : 'warning',
                                              });

                                              if (!confirmed) {
                                                e.target.value = currentVal;
                                                return;
                                              }

                                              updateProgressMutation.mutate({
                                                courseId: item.course_id,
                                                payload: { examHeld: newVal },
                                              });
                                            }}
                                            className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold border focus:outline-none cursor-pointer ${
                                              item.exam_held === 'HELD'
                                                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                                                : item.exam_held === 'POSTPONED'
                                                  ? 'bg-red-500/10 text-red-400 border-red-500/30'
                                                  : 'bg-secondary text-muted-foreground border-border'
                                            }`}
                                          >
                                            <option value="PENDING" className="bg-card">
                                              TBH
                                            </option>
                                            <option value="HELD" className="bg-card">
                                              Held
                                            </option>
                                            <option value="POSTPONED" className="bg-card">
                                              Postponed
                                            </option>
                                          </select>
                                        </td>

                                        {/* 1ST MARKING COLLECTED */}
                                        <td className="py-3 px-2 border-r border-border/40 text-center">
                                          <input
                                            type="checkbox"
                                            checked={item.first_marking.collected}
                                            disabled={!isHeld}
                                            title={
                                              !isHeld
                                                ? 'Exam must be Held before collecting 1st marking papers'
                                                : 'Toggle 1st marking collection'
                                            }
                                            onChange={(e) =>
                                              updateProgressMutation.mutate({
                                                courseId: item.course_id,
                                                payload: {
                                                  firstMarkingCollected: e.target.checked,
                                                },
                                              })
                                            }
                                            className={`h-4 w-4 rounded border-border text-primary focus:ring-primary/60 ${!isHeld ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer'}`}
                                          />
                                        </td>

                                        {/* 1ST MARKING SUBMITTED */}
                                        <td className="py-3 px-2 border-r border-border/40 text-center">
                                          {item.first_marking.submitted ? (
                                            <div className="flex flex-col items-center justify-center gap-0.5">
                                              <span className="inline-flex items-center justify-center p-1 bg-emerald-500/10 text-emerald-400 rounded-md font-bold text-[10px]">
                                                <CheckCircle2 className="h-4 w-4" />
                                              </span>
                                              {item.first_marking.submitted_date && (
                                                <span className="text-[9px] font-mono text-emerald-400 font-semibold whitespace-nowrap">
                                                  {new Date(
                                                    item.first_marking.submitted_date,
                                                  ).toLocaleDateString(undefined, {
                                                    month: 'short',
                                                    day: 'numeric',
                                                  })}
                                                </span>
                                              )}
                                            </div>
                                          ) : (
                                            <span className="text-muted-foreground/40 font-mono">
                                              —
                                            </span>
                                          )}
                                        </td>

                                        {/* 1ST MARKING RETURNED */}
                                        <td className="py-3 px-2 border-r border-border/40 text-center">
                                          <input
                                            type="checkbox"
                                            checked={item.first_marking.returned}
                                            disabled={!canFirstReturn}
                                            title={
                                              !item.first_marking.collected
                                                ? '1st marking papers not collected yet'
                                                : !item.first_marking.submitted
                                                  ? '1st marking marks not submitted by marker yet'
                                                  : 'Toggle 1st marking returned'
                                            }
                                            onChange={(e) =>
                                              updateProgressMutation.mutate({
                                                courseId: item.course_id,
                                                payload: { firstMarkingReturned: e.target.checked },
                                              })
                                            }
                                            className={`h-4 w-4 rounded border-border text-primary focus:ring-primary/60 ${!canFirstReturn ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer'}`}
                                          />
                                        </td>

                                        {/* 2ND MARKING COLLECTED */}
                                        <td className="py-3 px-2 border-r border-border/40 text-center">
                                          <input
                                            type="checkbox"
                                            checked={item.second_marking.collected}
                                            disabled={!canSecondCollect}
                                            title={
                                              !canSecondCollect
                                                ? '1st marking papers must be returned before 2nd marking collection'
                                                : 'Toggle 2nd marking collection'
                                            }
                                            onChange={(e) =>
                                              updateProgressMutation.mutate({
                                                courseId: item.course_id,
                                                payload: {
                                                  secondMarkingCollected: e.target.checked,
                                                },
                                              })
                                            }
                                            className={`h-4 w-4 rounded border-border text-primary focus:ring-primary/60 ${!canSecondCollect ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer'}`}
                                          />
                                        </td>

                                        {/* 2ND MARKING SUBMITTED */}
                                        <td className="py-3 px-2 border-r border-border/40 text-center">
                                          {item.second_marking.submitted ? (
                                            <div className="flex flex-col items-center justify-center gap-0.5">
                                              <span className="inline-flex items-center justify-center p-1 bg-emerald-500/10 text-emerald-400 rounded-md font-bold text-[10px]">
                                                <CheckCircle2 className="h-4 w-4" />
                                              </span>
                                              {item.second_marking.submitted_date && (
                                                <span className="text-[9px] font-mono text-emerald-400 font-semibold whitespace-nowrap">
                                                  {new Date(
                                                    item.second_marking.submitted_date,
                                                  ).toLocaleDateString(undefined, {
                                                    month: 'short',
                                                    day: 'numeric',
                                                  })}
                                                </span>
                                              )}
                                            </div>
                                          ) : (
                                            <span className="text-muted-foreground/40 font-mono">
                                              —
                                            </span>
                                          )}
                                        </td>

                                        {/* 2ND MARKING RETURNED */}
                                        <td className="py-3 px-2 border-r border-border/40 text-center">
                                          <input
                                            type="checkbox"
                                            checked={item.second_marking.returned}
                                            disabled={!canSecondReturn}
                                            title={
                                              !item.second_marking.collected
                                                ? '2nd marking papers not collected yet'
                                                : !item.second_marking.submitted
                                                  ? '2nd marking marks not submitted by 2nd marker yet'
                                                  : 'Toggle 2nd marking returned'
                                            }
                                            onChange={(e) =>
                                              updateProgressMutation.mutate({
                                                courseId: item.course_id,
                                                payload: {
                                                  secondMarkingReturned: e.target.checked,
                                                },
                                              })
                                            }
                                            className={`h-4 w-4 rounded border-border text-primary focus:ring-primary/60 ${!canSecondReturn ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer'}`}
                                          />
                                        </td>

                                        {/* FINAL SUBMISSION SUBMITTED */}
                                        <td className="py-3 px-2 border-r border-border/40 text-center">
                                          {item.final_submission.submitted ? (
                                            <div className="flex flex-col items-center justify-center gap-0.5">
                                              <span className="inline-flex items-center justify-center p-1 bg-emerald-500/10 text-emerald-400 rounded-md font-bold text-[10px]">
                                                <CheckCircle2 className="h-4 w-4" />
                                              </span>
                                              {(item.final_submission.submitted_date ||
                                                item.final_submitted_date) && (
                                                <span
                                                  className="text-[9px] font-mono text-emerald-400 font-semibold whitespace-nowrap"
                                                  title={new Date(
                                                    item.final_submission.submitted_date ||
                                                      item.final_submitted_date,
                                                  ).toLocaleString()}
                                                >
                                                  {new Date(
                                                    item.final_submission.submitted_date ||
                                                      item.final_submitted_date,
                                                  ).toLocaleDateString(undefined, {
                                                    month: 'short',
                                                    day: 'numeric',
                                                  })}
                                                </span>
                                              )}
                                            </div>
                                          ) : (
                                            <span className="text-muted-foreground/40 font-mono">
                                              —
                                            </span>
                                          )}
                                        </td>

                                        {/* HEAD APPROVED */}
                                        <td className="py-3 px-2 border-r border-border/40 text-center">
                                          {item.final_submission.head_approved ? (
                                            <div className="flex flex-col items-center justify-center gap-0.5">
                                              <span className="inline-flex items-center justify-center p-1 bg-emerald-500/10 text-emerald-400 rounded-md font-bold text-[10px]">
                                                <CheckCircle2 className="h-4 w-4" />
                                              </span>
                                              {(item.final_submission.head_approved_date ||
                                                item.head_approved_date) && (
                                                <span
                                                  className="text-[9px] font-mono text-emerald-400 font-semibold whitespace-nowrap"
                                                  title={new Date(
                                                    item.final_submission.head_approved_date ||
                                                      item.head_approved_date,
                                                  ).toLocaleString()}
                                                >
                                                  {new Date(
                                                    item.final_submission.head_approved_date ||
                                                      item.head_approved_date,
                                                  ).toLocaleDateString(undefined, {
                                                    month: 'short',
                                                    day: 'numeric',
                                                  })}
                                                </span>
                                              )}
                                            </div>
                                          ) : (
                                            <span className="text-muted-foreground/40 font-mono">
                                              —
                                            </span>
                                          )}
                                        </td>

                                        {/* EXAM BOARD */}
                                        <td className="py-3 px-3 border-r border-border/40 text-center">
                                          <input
                                            type="checkbox"
                                            checked={item.exam_board}
                                            disabled={!canExamBoard}
                                            title={
                                              !canExamBoard
                                                ? '1st marking papers must be returned before Exam Board approval'
                                                : 'Toggle Exam Board approval'
                                            }
                                            onChange={(e) =>
                                              updateProgressMutation.mutate({
                                                courseId: item.course_id,
                                                payload: { examBoard: e.target.checked },
                                              })
                                            }
                                            className={`h-4 w-4 rounded border-border text-primary focus:ring-primary/60 ${!canExamBoard ? 'opacity-30 cursor-not-allowed' : 'cursor-pointer'}`}
                                          />
                                        </td>

                                        {/* RESULTS PUBLISHED */}
                                        <td className="py-3 px-3 text-center">
                                          {item.results_published ? (
                                            <div className="flex flex-col items-center justify-center gap-0.5">
                                              <span className="px-2.5 py-1 bg-emerald-500/10 text-emerald-400 font-bold rounded-lg border border-emerald-500/20 text-[10px] inline-flex items-center gap-1">
                                                <CheckCircle2 className="h-3 w-3" />
                                                Published
                                              </span>
                                              {(item.results_published_date ||
                                                item.published_date) && (
                                                <span
                                                  className="text-[9px] font-mono text-emerald-400 font-semibold whitespace-nowrap"
                                                  title={new Date(
                                                    item.results_published_date ||
                                                      item.published_date,
                                                  ).toLocaleString()}
                                                >
                                                  {new Date(
                                                    item.results_published_date ||
                                                      item.published_date,
                                                  ).toLocaleDateString(undefined, {
                                                    month: 'short',
                                                    day: 'numeric',
                                                  })}
                                                </span>
                                              )}
                                            </div>
                                          ) : (
                                            <span className="inline-block whitespace-nowrap px-2.5 py-1 bg-secondary text-muted-foreground font-bold rounded-lg text-[10px]">
                                              In Progress
                                            </span>
                                          )}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                              {groupFooter}
                            </div>
                          )}
                        </ProgressiveSlice>
                      )}
                    </div>
                  );
                })}
                <ProgressiveLoadFooter
                  loadedCount={visibleGroupedProgressCount}
                  totalCount={totalGroupedProgressCount}
                  isLoadingMore={hasMoreGroupedProgress}
                  hasMore={hasMoreGroupedProgress}
                  entityLabel="workflow groups"
                  className="rounded-2xl border border-border/60"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1: ADD NEW EXAM TIMETABLE SETUP DIALOG */}
      {/* ========================================================================= */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-background/80 backdrop-blur-md overflow-y-auto !m-0">
          <div className="bg-card border border-border/80 w-full max-w-4xl rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] my-auto">
            {/* Modal Header */}
            <div className="px-6 py-4 md:px-8 md:py-5 border-b border-border/60 flex items-center justify-between shrink-0 bg-secondary/10">
              <div>
                <span className="text-xs font-semibold text-primary uppercase tracking-wider">
                  {isEditMode
                    ? `Batch ${wizardBatch} - Semester ${wizardSemester}`
                    : 'Exam Division Setup'}
                </span>
                <h3 className="text-xl font-bold text-foreground mt-0.5">
                  {isEditMode ? 'Edit Exam Timetable' : 'Add New Exam Timetable'}
                </h3>
              </div>
              <button
                onClick={() => {
                  setShowAddModal(false);
                }}
                className="p-1.5 hover:bg-secondary rounded-xl text-muted-foreground hover:text-foreground transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 md:p-8 space-y-6 overflow-y-auto flex-1">
              {/* STEP 1: Context Selection - Batch, Semester, and Exam Name Inputs */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-secondary/20 p-4 rounded-2xl border border-border/60">
                <div className="space-y-1">
                  <label className="block text-[10px] font-bold text-muted-foreground uppercase">
                    1. Target Batch
                  </label>
                  <select
                    value={wizardBatch}
                    onChange={(e) => setWizardBatch(e.target.value)}
                    className="w-full px-3 py-2 bg-card border border-border/80 rounded-xl text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/60 cursor-pointer"
                  >
                    {BATCHES.map((b) => (
                      <option key={b} value={b}>
                        Batch {b}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-[10px] font-bold text-muted-foreground uppercase">
                    2. Semester
                  </label>
                  <select
                    value={wizardSemester}
                    onChange={(e) => setWizardSemester(e.target.value)}
                    className="w-full px-3 py-2 bg-card border border-border/80 rounded-xl text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/60 cursor-pointer"
                  >
                    {SEMESTERS.map((sem) => (
                      <option key={sem} value={sem}>
                        Semester {sem}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-[10px] font-bold text-muted-foreground uppercase">
                    3. Examination Name
                  </label>
                  <input
                    type="text"
                    value={wizardExamName}
                    onChange={(e) => setWizardExamName(e.target.value)}
                    placeholder="e.g. End Semester Examination 2026"
                    className="w-full px-3 py-2 bg-card border border-border/80 rounded-xl text-xs font-semibold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/60"
                  />
                </div>
              </div>

              {/* DUPLICATE TIMETABLE WARNING */}
              {isBatchSemDuplicate && (
                <div className="p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-2xl flex items-start gap-2.5 text-amber-500 text-xs animate-fadeIn">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-500" />
                  <div>
                    <span className="font-bold">
                      A timetable already exists for Batch {wizardBatch} - Semester {wizardSemester}
                      !
                    </span>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      To prevent duplicate entries for the same batch and semester, please close
                      this dialog and edit the existing timetable from the Active Timetables list
                      below.
                    </p>
                  </div>
                </div>
              )}

              {/* STEP 2: Mode Switcher - Hidden in Edit Mode */}
              {!isEditMode && (
                <div className="flex border-b border-border/60 gap-4 text-xs font-semibold">
                  <button
                    onClick={() => setCreationMode('excel')}
                    className={`pb-2 transition flex items-center gap-2 cursor-pointer ${
                      creationMode === 'excel'
                        ? 'text-primary border-b-2 border-primary font-bold'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <FileSpreadsheet className="h-4 w-4" />
                    Import Spreadsheet
                  </button>

                  <button
                    onClick={() => setCreationMode('manual')}
                    className={`pb-2 transition flex items-center gap-2 cursor-pointer ${
                      creationMode === 'manual'
                        ? 'text-primary border-b-2 border-primary font-bold'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    <Plus className="h-4 w-4" />
                    Manual Course Entry
                  </button>
                </div>
              )}

              {/* MODE A: EXCEL SPREADSHEET DROP / BROWSE */}
              {creationMode === 'excel' && !isEditMode && (
                <div className="space-y-4">
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragOver(true);
                    }}
                    onDragLeave={() => setIsDragOver(false)}
                    onDrop={handleDropFile}
                    className={`border-2 border-dashed rounded-3xl p-8 text-center transition flex flex-col items-center justify-center gap-3 ${
                      isDragOver
                        ? 'border-primary bg-primary/10'
                        : 'border-border/80 bg-secondary/20 hover:border-primary/50'
                    }`}
                  >
                    <FileSpreadsheet className="h-10 w-10 text-primary" />
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        Select or drop your timetable spreadsheet file (`.xlsx` or `.csv`)
                      </p>
                      <p className="text-xs text-muted-foreground mt-1">
                        As soon as you select a file, a live preview popup will display all rows &
                        validate errors in real-time.
                      </p>
                      <p className="text-[11px] text-muted-foreground/80 mt-1 font-semibold">
                        Required column headers: Course Code, Date and Time, Start Time, End Time,
                        Venue. Optionally add Component (Single, T, P or T+P).
                      </p>
                    </div>

                    <input
                      type="file"
                      id="wizardExcelInput"
                      accept=".xlsx,.xls,.csv"
                      disabled={isBatchSemDuplicate}
                      onChange={(e) => {
                        if (isBatchSemDuplicate) {
                          toast.error(
                            `A timetable for Batch ${wizardBatch} (Semester ${wizardSemester}) already exists. Please edit the existing timetable.`,
                          );
                          return;
                        }
                        if (e.target.files && e.target.files[0]) {
                          const file = e.target.files[0];
                          runLiveExcelValidation(file, wizardBatch, wizardSemester, wizardExamName);
                        }
                      }}
                      className="hidden"
                    />

                    <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
                      <label
                        htmlFor="wizardExcelInput"
                        className={`px-5 py-2.5 text-xs font-bold rounded-xl shadow-md transition cursor-pointer ${
                          isBatchSemDuplicate
                            ? 'bg-secondary text-muted-foreground opacity-50 cursor-not-allowed'
                            : 'bg-primary text-primary-foreground hover:bg-primary/90'
                        }`}
                      >
                        Browse Excel Spreadsheet
                      </label>

                      <button
                        type="button"
                        onClick={handleDownloadTemplate}
                        className="px-4 py-2.5 bg-secondary text-secondary-foreground border border-border/80 text-xs font-bold rounded-xl hover:bg-secondary/80 transition cursor-pointer flex items-center gap-1.5"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download Template
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* MODE B: MANUAL COURSE ENTRY */}
              {creationMode === 'manual' && (
                <div className="space-y-4">
                  <div className="text-xs font-semibold text-muted-foreground">
                    Populate timetable dates & locations for Semester {wizardSemester} courses:
                  </div>

                  <div className="max-h-[350px] overflow-x-auto overflow-y-auto border border-border/80 rounded-2xl relative">
                    <table className="table-fixed min-w-[960px] w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-card z-20 border-b border-border/60 font-semibold uppercase text-[10px] text-muted-foreground shadow-xs">
                        <tr>
                          <th className="py-2.5 px-2 border-r border-border/40 text-center w-[45px]">
                            #
                          </th>
                          <th className="py-2.5 px-3 border-r border-border/40 w-[220px]">
                            Course
                          </th>
                          <th className="py-2.5 px-3 border-r border-border/40 w-[150px]">
                            Exam Date
                          </th>
                          <th className="py-2.5 px-3 border-r border-border/40 w-[155px]">
                            Start Time
                          </th>
                          <th className="py-2.5 px-3 border-r border-border/40 w-[155px]">
                            End Time
                          </th>
                          <th className="py-2.5 px-3 border-r border-border/40 w-[165px]">Venue</th>
                          <th className="py-2.5 px-3 text-center w-[70px]">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60 font-medium">
                        {visibleWizardCourses.flatMap((c: any, idx: number) => {
                          const practicalKey = `${c.course_id}:P`;
                          const split = !!manualInputs[practicalKey];
                          return (
                            split ? [String(c.course_id), practicalKey] : [String(c.course_id)]
                          ).map((rowKey) => {
                            const current = manualInputs[rowKey];
                            const isIncluded = Boolean(current);

                            if (!isIncluded) {
                              return (
                                <tr key={rowKey} className="bg-secondary/20 opacity-60">
                                  <td className="py-2 px-2 border-r border-border/40 text-center font-mono text-muted-foreground font-bold">
                                    {idx + 1}
                                  </td>
                                  <td className="py-2 px-3 border-r border-border/40">
                                    <div className="font-mono font-bold text-muted-foreground line-through">
                                      {c.course_code}
                                    </div>
                                    <div className="text-[11px] text-muted-foreground line-through">
                                      {c.course_name}
                                    </div>
                                  </td>
                                  <td
                                    colSpan={4}
                                    className="py-2 px-3 border-r border-border/40 text-xs italic text-muted-foreground"
                                  >
                                    Subject excluded from timetable
                                  </td>
                                  <td className="py-2 px-3 text-center">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setManualInputs((prev) => ({
                                          ...prev,
                                          [rowKey]: {
                                            courseId: c.course_id,
                                            examName: wizardExamName,
                                            examDate: '',
                                            startTime: '',
                                            endTime: '',
                                            venue: '',
                                          },
                                        }))
                                      }
                                      className="px-2.5 py-1 bg-primary/10 text-primary hover:bg-primary/20 text-[11px] font-bold rounded-lg transition cursor-pointer"
                                    >
                                      + Include
                                    </button>
                                  </td>
                                </tr>
                              );
                            }

                            return (
                              <tr key={rowKey} className="hover:bg-secondary/10">
                                <td className="py-2 px-2 border-r border-border/40 text-center font-mono text-muted-foreground font-bold">
                                  {idx + 1}
                                </td>
                                <td className="py-2 px-3 border-r border-border/40">
                                  <div className="font-mono font-bold text-primary">
                                    {c.course_code}
                                  </div>
                                  <div className="text-[11px] text-muted-foreground">
                                    {c.course_name}
                                  </div>
                                  {rowKey === practicalKey ? (
                                    <span>Practical (P)</span>
                                  ) : (
                                    <select
                                      aria-label={`Exam format for ${c.course_code}`}
                                      className="mt-1 rounded border border-border bg-card p-1 text-xs"
                                      value={split ? 'split' : current.component || 'Single'}
                                      onChange={(event) => {
                                        const mode = event.target.value;
                                        setManualInputs((previous) => {
                                          const updated = {
                                            ...previous,
                                            [rowKey]: {
                                              ...previous[rowKey],
                                              component: mode === 'split' ? 'T' : mode,
                                            },
                                          };
                                          if (mode === 'split') {
                                            updated[practicalKey] = {
                                              ...previous[rowKey],
                                              component: 'P',
                                              examDate: '',
                                              startTime: '',
                                              endTime: '',
                                              venue: '',
                                            };
                                          } else {
                                            delete updated[practicalKey];
                                          }
                                          return updated;
                                        });
                                      }}
                                    >
                                      <option value="Single">Single exam</option>
                                      <option value="T">Theory (T)</option>
                                      <option value="P">Practical (P)</option>
                                      <option value="T+P">Theory + practical (one sitting)</option>
                                      <option value="split">
                                        Theory and practical (separate sittings)
                                      </option>
                                    </select>
                                  )}
                                  {split && rowKey !== practicalKey && <div>Theory (T)</div>}
                                </td>
                                <td className="py-2 px-3 border-r border-border/40">
                                  <input
                                    type="date"
                                    value={current.examDate || ''}
                                    onChange={(e) =>
                                      setManualInputs((prev) => ({
                                        ...prev,
                                        [rowKey]: {
                                          ...prev[rowKey],
                                          examDate: e.target.value,
                                        },
                                      }))
                                    }
                                    className="px-2 py-1 bg-card border border-border/80 rounded-lg text-xs font-mono focus:outline-none"
                                  />
                                </td>
                                <td className="py-2 px-3 border-r border-border/40">
                                  <TimePickerInput
                                    value={current.startTime || ''}
                                    onChange={(val) =>
                                      setManualInputs((prev) => ({
                                        ...prev,
                                        [rowKey]: { ...prev[rowKey], startTime: val },
                                      }))
                                    }
                                  />
                                </td>
                                <td className="py-2 px-3 border-r border-border/40">
                                  <TimePickerInput
                                    value={current.endTime || ''}
                                    onChange={(val) =>
                                      setManualInputs((prev) => ({
                                        ...prev,
                                        [rowKey]: { ...prev[rowKey], endTime: val },
                                      }))
                                    }
                                  />
                                </td>
                                <td className="py-2 px-3 border-r border-border/40">
                                  <input
                                    type="text"
                                    value={current.venue || ''}
                                    placeholder="Enter venue..."
                                    onChange={(e) =>
                                      setManualInputs((prev) => ({
                                        ...prev,
                                        [rowKey]: {
                                          ...prev[rowKey],
                                          venue: e.target.value,
                                        },
                                      }))
                                    }
                                    className="w-full px-2 py-1 bg-card border border-border/80 rounded-lg text-xs font-semibold focus:outline-none"
                                  />
                                </td>
                                <td className="py-2 px-3 text-center">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setManualInputs((prev) => {
                                        const copy = { ...prev };
                                        delete copy[rowKey];
                                        if (rowKey !== practicalKey) delete copy[practicalKey];
                                        return copy;
                                      })
                                    }
                                    className="p-1.5 text-destructive hover:bg-destructive/10 rounded-lg transition cursor-pointer"
                                    title="Remove Subject"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                </td>
                              </tr>
                            );
                          });
                        })}
                      </tbody>
                    </table>
                    <ProgressiveLoadFooter
                      loadedCount={visibleWizardCoursesCount}
                      totalCount={totalWizardCoursesCount}
                      isLoadingMore={hasMoreWizardCourses}
                      hasMore={hasMoreWizardCourses}
                      entityLabel="courses"
                    />
                  </div>

                  <div className="flex items-center gap-2 pt-2">
                    <input
                      type="checkbox"
                      id="manualPublishImm"
                      checked={publishImmediately}
                      onChange={(e) => setPublishImmediately(e.target.checked)}
                      className="h-4 w-4 rounded border-border text-primary focus:ring-primary/60 cursor-pointer"
                    />
                    <label
                      htmlFor="manualPublishImm"
                      className="text-xs font-bold text-foreground cursor-pointer"
                    >
                      Publish to students immediately upon saving
                    </label>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-4 border-t border-border/60">
                    <button
                      type="button"
                      disabled={saveBatchMutation.isPending || isBatchSemDuplicate}
                      onClick={async () => {
                        if (isBatchSemDuplicate) {
                          toast.error(
                            `A timetable for Batch ${wizardBatch} (Semester ${wizardSemester}) already exists. Please edit the existing timetable.`,
                          );
                          return;
                        }

                        const incompleteSplit = Object.keys(manualInputs).some(
                          (key) =>
                            key.endsWith(':P') &&
                            (!manualInputs[key].examDate ||
                              !manualInputs[manualInputs[key].courseId]?.examDate),
                        );
                        if (incompleteSplit) {
                          toast.error('Enter an exam date for both theory and practical sittings.');
                          return;
                        }
                        const items = Object.values(manualInputs)
                          .filter(
                            (item: any) => item.examDate && String(item.examDate).trim() !== '',
                          )
                          .map((item: any) => ({
                            ...item,
                            batch: wizardBatch,
                            semester: wizardSemester,
                            examName: wizardExamName || item.examName,
                            startTime:
                              item.startTime && item.startTime !== '--:-- --'
                                ? item.startTime
                                : '09:00 AM',
                            endTime:
                              item.endTime && item.endTime !== '--:-- --'
                                ? item.endTime
                                : '12:00 PM',
                            venue:
                              item.venue && String(item.venue).trim() !== ''
                                ? item.venue
                                : 'Main Exam Hall A',
                          }));

                        if (items.length === 0) {
                          toast.error(
                            'Please select an examination date for at least one course before saving.',
                          );
                          return;
                        }
                        if (
                          (isEditMode || publishImmediately) &&
                          !(await confirm({
                            title: publishImmediately
                              ? 'Save and publish timetable?'
                              : 'Update timetable?',
                            message: `Save ${items.length} scheduled sitting(s) for batch ${wizardBatch}?`,
                            confirmText: publishImmediately ? 'Save and publish' : 'Save changes',
                          }))
                        )
                          return;
                        saveBatchMutation.mutate(
                          {
                            batch: wizardBatch,
                            examName: wizardExamName,
                            items,
                          },
                          {
                            onSuccess: () => {
                              if (publishImmediately) publishBatchMutation.mutate(wizardBatch);
                            },
                          },
                        );
                      }}
                      className="px-6 py-2.5 bg-primary text-primary-foreground font-bold rounded-xl hover:bg-primary/90 transition text-xs disabled:opacity-40 flex items-center gap-2 shadow-md cursor-pointer"
                    >
                      {saveBatchMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="h-4 w-4" />
                      )}
                      Save Timetable
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* POPUP MODAL 2: DEDICATED EXCEL LIVE ERROR INSPECTOR POPUP DIALOG */}
      {/* ========================================================================= */}
      {showExcelPreviewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-background/80 backdrop-blur-md overflow-y-auto !m-0">
          <div className="bg-card border border-border/80 w-full max-w-5xl rounded-3xl shadow-2xl flex flex-col max-h-[85vh] my-auto overflow-hidden relative">
            {/* Modal Header */}
            <div className="px-6 py-4 md:px-8 md:py-5 border-b border-border/60 flex items-center justify-between shrink-0 bg-secondary/10">
              <div>
                <div className="flex items-center gap-2 text-primary font-semibold text-xs tracking-wider uppercase">
                  <FileSpreadsheet className="h-4 w-4" />
                  Spreadsheet Live Error Inspector
                </div>
                <h3 className="text-xl font-bold text-foreground mt-0.5">
                  Import Spreadsheet Preview - {excelFile?.name || 'File Upload'}
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Target: Batch {wizardBatch} | Semester {wizardSemester} | Exam: {wizardExamName}
                </p>
              </div>

              <button
                onClick={() => {
                  setShowExcelPreviewModal(false);
                  setValidationResult(null);
                  setExcelFile(null);
                }}
                className="p-1.5 hover:bg-secondary rounded-xl text-muted-foreground hover:text-foreground transition cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 md:p-8 space-y-6 overflow-y-auto flex-1">
              {/* Validation Loading State */}
              {isValidatingExcel && (
                <div className="p-12 text-center text-muted-foreground flex flex-col items-center gap-3">
                  <LatticeLoader />
                  <p className="text-sm font-semibold text-foreground">
                    Validating column headers & checking course codes in database...
                  </p>
                </div>
              )}

              {/* Validation Results & Preview Table */}
              {validationResult && !isValidatingExcel && (
                <div className="space-y-4">
                  {/* Header Error Warning Banner */}
                  {validationResult.hasHeaderErrors && (
                    <div className="p-4 bg-destructive/10 border border-destructive/30 rounded-2xl text-destructive text-xs space-y-1">
                      <div className="font-bold text-sm flex items-center gap-2">
                        <AlertTriangle className="h-4.5 w-4.5" />
                        Column Header Mismatch Error Detected!
                      </div>
                      <p>
                        Your spreadsheet headers do not match the required format. Found:{' '}
                        <code className="font-mono bg-destructive/20 px-2 py-0.5 rounded font-bold">
                          {validationResult.headerRow?.join(', ')}
                        </code>
                      </p>
                      <p className="font-semibold">
                        Required column headers: Course Code, Date and Time, Start Time, End Time,
                        Venue. Optionally add Component (Single, T, P or T+P).
                      </p>
                    </div>
                  )}

                  {/* Summary Badges Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-secondary/20 p-4 rounded-2xl border border-border/60 text-xs">
                    <div className="flex items-center gap-4">
                      <span className="font-bold text-foreground">
                        Total Rows: {validationResult.totalRows}
                      </span>
                      <span className="px-3 py-1 bg-emerald-500/10 text-emerald-400 font-bold rounded-xl border border-emerald-500/20">
                        Valid Rows: {validationResult.validRowsCount}
                      </span>
                      {validationResult.invalidRowsCount > 0 && (
                        <span className="px-3 py-1 bg-destructive/10 text-destructive font-bold rounded-xl border border-destructive/20">
                          Rows with Errors: {validationResult.invalidRowsCount}
                        </span>
                      )}
                    </div>

                    {validationResult.hasBlockingErrors ? (
                      <div className="text-destructive font-bold text-xs flex items-center gap-1.5 bg-destructive/10 px-3 py-1.5 rounded-xl border border-destructive/20">
                        <AlertCircle className="h-4 w-4 shrink-0" />
                        <span>Spreadsheet contains errors. Cannot commit to system.</span>
                      </div>
                    ) : (
                      <div className="text-emerald-400 font-bold text-xs flex items-center gap-1.5 bg-emerald-500/10 px-3 py-1.5 rounded-xl border border-emerald-500/20">
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                        <span>All rows validated cleanly! Ready to commit.</span>
                      </div>
                    )}
                  </div>

                  {/* DEDICATED PREVIEW TABLE WITH SEPARATE ERROR COLUMN */}
                  <div className="max-h-[380px] overflow-y-auto border border-border/80 rounded-2xl">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="sticky top-0 bg-secondary border-b border-border/60 font-semibold uppercase text-[10px] text-muted-foreground z-10">
                        <tr>
                          <th className="py-3 px-3 border-r border-border/40 w-12">Row #</th>
                          <th className="py-3 px-3 border-r border-border/40 w-24">Batch</th>
                          <th className="py-3 px-3 border-r border-border/40 w-24">Semester</th>
                          <th className="py-3 px-3 border-r border-border/40 w-36">Exam Name</th>
                          <th className="py-3 px-3 border-r border-border/40 w-28">Course Code</th>
                          <th className="py-3 px-3 border-r border-border/40">
                            Course Name (System Match)
                          </th>
                          <th className="py-3 px-3 border-r border-border/40 w-28">Exam Date</th>
                          <th className="py-3 px-3 border-r border-border/40 w-36">Time Range</th>
                          <th className="py-3 px-3 border-r border-border/40 w-28">Venue</th>
                          <th className="py-3 px-4 text-left bg-secondary/90 text-foreground font-bold border-l border-border/40">
                            STATUS
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60 font-medium">
                        {visibleValidationRows.map((row: any) => (
                          <tr
                            key={row.rowIndex}
                            className={
                              !row.isValid
                                ? 'bg-destructive/10 border-l-4 border-l-destructive'
                                : 'hover:bg-secondary/10'
                            }
                          >
                            <td className="py-2.5 px-3 border-r border-border/40 font-mono text-muted-foreground">
                              Row {row.rowIndex}
                            </td>
                            <td className="py-2.5 px-3 border-r border-border/40 font-mono font-bold text-primary">
                              {row.batch || '—'}
                            </td>
                            <td className="py-2.5 px-3 border-r border-border/40 font-mono font-bold text-foreground">
                              Sem {row.semester || '—'}
                            </td>
                            <td className="py-2.5 px-3 border-r border-border/40 text-[11px] font-semibold text-muted-foreground truncate max-w-[150px]">
                              {row.examName || '—'}
                            </td>
                            <td className="py-2.5 px-3 border-r border-border/40 font-mono font-bold text-foreground">
                              {row.courseCode || '—'}
                            </td>
                            <td className="py-2.5 px-3 border-r border-border/40 font-semibold text-muted-foreground">
                              {row.courseName}
                              {row.component !== 'Single' && ` (${row.component})`}
                            </td>
                            <td className="py-2.5 px-3 border-r border-border/40 font-mono">
                              {formatToDDMMYYYY(row.examDate)}
                            </td>
                            <td className="py-2.5 px-3 border-r border-border/40 font-mono text-muted-foreground">
                              {row.startTime} - {row.endTime}
                            </td>
                            <td className="py-2.5 px-3 border-r border-border/40 font-semibold">
                              {row.venue}
                            </td>
                            {/* SEPARATE EXPLICIT ERROR COLUMN */}
                            <td className="py-2.5 px-4 font-semibold border-l border-border/40">
                              {row.isValid ? (
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-500/10 text-emerald-400 font-bold rounded-lg text-[11px] border border-emerald-500/20">
                                  <Check className="h-3.5 w-3.5" /> Valid
                                </span>
                              ) : (
                                <div className="space-y-1">
                                  {row.errors.map((errStr: string, idx: number) => (
                                    <div
                                      data-list-item
                                      key={idx}
                                      className="text-destructive font-bold text-[11px] flex items-start gap-1.5"
                                    >
                                      <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-destructive" />
                                      <span>{errStr}</span>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <ProgressiveLoadFooter
                      loadedCount={visibleValidationRowsCount}
                      totalCount={totalValidationRowsCount}
                      isLoadingMore={hasMoreValidationRows}
                      hasMore={hasMoreValidationRows}
                      entityLabel="rows"
                    />
                  </div>

                  {/* Immediate Publish Checkbox */}
                  <div className="flex items-center gap-2 pt-2">
                    <input
                      type="checkbox"
                      id="popupPublishImm"
                      checked={publishImmediately}
                      onChange={(e) => setPublishImmediately(e.target.checked)}
                      className="h-4 w-4 rounded border-border text-primary focus:ring-primary/60 cursor-pointer"
                    />
                    <label
                      htmlFor="popupPublishImm"
                      className="text-xs font-bold text-foreground cursor-pointer"
                    >
                      Publish timetable to students immediately upon saving
                    </label>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 md:px-8 md:py-4 border-t border-border/60 flex items-center justify-end gap-3 shrink-0 bg-secondary/10">
              <button
                type="button"
                onClick={() => {
                  setShowExcelPreviewModal(false);
                  setValidationResult(null);
                  setExcelFile(null);
                }}
                className="px-4 py-2.5 bg-secondary text-secondary-foreground font-semibold rounded-xl hover:bg-secondary/90 transition text-xs cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="button"
                disabled={
                  !validationResult ||
                  validationResult.hasBlockingErrors ||
                  commitExcelMutation.isPending ||
                  isBatchSemDuplicate
                }
                onClick={() => {
                  if (isBatchSemDuplicate) {
                    toast.error(
                      `A timetable for Batch ${wizardBatch} (Semester ${wizardSemester}) already exists. Please edit the existing timetable.`,
                    );
                    return;
                  }
                  commitExcelMutation.mutate();
                }}
                className="px-6 py-2.5 bg-emerald-600 text-white font-bold rounded-xl hover:bg-emerald-500 transition text-xs disabled:opacity-40 flex items-center gap-2 shadow-md cursor-pointer"
              >
                {commitExcelMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Save className="h-4 w-4" />
                )}
                Save Timetable to System
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
