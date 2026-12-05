import { useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { legacyQrKey, legacyQrLearners } from './legacyQrLearners';
import { cutTemplate, matchTemplate, maxMatchCost, softenGray, toGray } from './arTracker';
import type { Template } from './arTracker';
import { QRCodeSVG } from 'qrcode.react';
import { jsPDF } from 'jspdf';
import * as XLSX from 'xlsx';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import {
  Camera,
  Users,
  ClipboardList,
  Plus,
  Search,
  Download,
  QrCode,
  X,
  CheckCircle2,
  AlertCircle,
  Trash2,
  ScanLine,
  ImagePlus,
  CalendarDays,
  FileUp,
  Lock,
  Unlock,
} from 'lucide-react';
import * as React from 'react';

type Learner = {
  id: string;
  name: string;
  className: string;
  photo: string;
  sex?: 'Male' | 'Female';
  createdAt: string;
  enrollmentStatus?: 'original' | 'late' | 'trans-in' | 'trans-out' | 'drop-out' | 'nls';
  enrollmentDate?: string;
  transferOutDate?: string;
  transferSchoolName?: string;
  nlsReasonCode?: string;
};
type Holiday = { date: string; reason: string };
type Attendance = {
  id: string;
  learnerId: string;
  name: string;
  className: string;
  date: string;
  time: string;
  session?: 'AM' | 'PM';
  manualMark?: 'P' | 'X' | 'H';
};
type AttendanceMode = 'whole-day' | 'am-pm';
type FinalizedDay = { date: string; finalizedAt: string; sectionName?: string };
const LEARNERS_KEY = 'qr-record-learners-v1';
const ATTENDANCE_KEY = 'qr-record-attendance-v1';
const WORKSPACES_KEY = 'qr-record-workspaces-v1';
const ACTIVE_WORKSPACE_KEY = 'qr-record-active-workspace-v1';
const appStartDateKey = (workspaceId: string) =>
  'qr-record-app-start-date-' + workspaceId;

type Workspace = {
  id: string;
  name: string;
  createdAt: string;
};
type Section = {
  id: string;
  name: string;
  attendanceMode?: AttendanceMode;
};
type ImportPreview = {
  headers: string[];
  rows: string[][];
  nameCol: number;
  sexCol: number;
  sectionCol: number;
  defaultSection: string;
  fileName: string;
};

const workspaceKey = (
  workspaceId: string,
  type:
    | 'learners'
    | 'attendance'
    | 'sections'
    | 'attendance-mode'
    | 'attendance-mode-confirmed'
    | 'finalized-days'
    | 'holidays'
) => 'qr-record-' + workspaceId + '-' + type;
const read = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const today = () => {
  const date = new Date();
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
};
const makeId = () =>
  'STU-' + Math.random().toString(36).slice(2, 8).toUpperCase();
const makeWorkspaceId = () =>
  'teacher-' + Math.random().toString(36).slice(2, 10);

const ensureWorkspaces = (): Workspace[] => {
  let initial = read<Workspace[]>(WORKSPACES_KEY, []);

  if (!initial.length) {
    // Preserve the current owner's existing data in their first workspace.
    const id = 'teacher-main';
    const oldLearners = read<Learner[]>(LEARNERS_KEY, []);
    const oldAttendance = read<Attendance[]>(ATTENDANCE_KEY, []);
    const oldSections = Array.from(
      new Set(
        oldLearners.map(learner => learner.className.trim()).filter(Boolean)
      )
    ).map(name => ({
      id: 'section-' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      name,
    }));

    localStorage.setItem(
      workspaceKey(id, 'learners'),
      JSON.stringify(oldLearners)
    );
    localStorage.setItem(
      workspaceKey(id, 'attendance'),
      JSON.stringify(oldAttendance)
    );
    localStorage.setItem(
      workspaceKey(id, 'sections'),
      JSON.stringify(oldSections)
    );

    initial = [
      { id, name: 'My Workspace', createdAt: new Date().toISOString() },
    ];
    localStorage.setItem(WORKSPACES_KEY, JSON.stringify(initial));
    if (!localStorage.getItem(ACTIVE_WORKSPACE_KEY)) {
      localStorage.setItem(ACTIVE_WORKSPACE_KEY, id);
    }
  }

  // New devices and new workspaces always start empty. No learner roster is
  // built into the app; each teacher uploads their own masterlist.
  return initial;
};
const qrValue = (id: string) => 'QRAR:' + id;
const visibleManualMark = (mark?: 'P' | 'X' | 'H') => mark === 'P' ? '✓' : mark || '';

const tutorialSteps = [
  {
    title: 'Welcome to SKimmy Scanner',
    body: 'This short guide explains the main buttons. Your learners, sections and attendance are saved in this browser on this device.',
    tip: 'You can skip this guide now and open it again anytime using the Help button.',
  },
  {
    title: 'Workspace and + New',
    body: 'The Workspace selector switches between separate teacher workspaces. Tap + New to create a fresh workspace for another teacher. A new workspace starts with no sections, learners or attendance records.',
    tip: 'Each teacher should use their own workspace and preferably their own device/browser.',
  },
  {
    title: 'Sections',
    body: 'Open Sections, then tap Create Section. Add your class or section names first. The section list shows how many learners are enrolled in each section.',
    tip: 'Create a section before adding learners.',
  },
  {
    title: 'Learners inside each section',
    body: 'Open Sections and choose the correct class. The learners enrolled in that section appear inside it. Tap Add Learner there; the section is assigned automatically, then choose Male or Female and save the profile.',
    tip: 'You must open a section before adding or importing learners, so they are placed in the correct class.',
  },
  {
    title: 'Scan',
    body: 'Open Scan and tap Start Camera. Allow camera permission, then place the learner’s QR code inside the scanner frame. The learner’s name and photo appear after a successful scan.',
    tip: 'Duplicate scans for the same learner on the same day are prevented.',
  },
  {
    title: 'Records and Export',
    body: 'Open Records to choose a date, search attendance entries and review who was marked present. Tap Export Excel to download the attendance list for the selected date as an .xlsx workbook.',
    tip: 'Export files belong to the active workspace. Check the workspace name before exporting.',
  },
  {
    title: 'Offline use and privacy',
    body: 'After the app and required files have loaded once, attendance data can be kept locally on the device. Workspaces on the same device are separated, but data does not automatically sync to another phone.',
    tip: 'Do not clear browser storage unless you have backed up important records. Tap Finish to close this guide.',
  },
];

function playSuccessBell() {
  try {
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) return;
    const audioContext = new AudioContextClass();
    const startAt = audioContext.currentTime;

    // Three clear, alternating alarm-style beeps to make a successful scan
    // noticeable in a busy classroom.
    [0, 0.38, 0.76].forEach((offset, index) => {
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      const beepStart = startAt + offset;
      const frequency = index % 2 === 0 ? 1046.5 : 784;

      oscillator.type = 'square';
      oscillator.frequency.setValueAtTime(frequency, beepStart);
      gain.gain.setValueAtTime(0.0001, beepStart);
      gain.gain.exponentialRampToValueAtTime(0.32, beepStart + 0.025);
      gain.gain.setValueAtTime(0.32, beepStart + 0.22);
      gain.gain.exponentialRampToValueAtTime(0.0001, beepStart + 0.29);

      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start(beepStart);
      oscillator.stop(beepStart + 0.3);
    });

    window.setTimeout(() => {
      void audioContext.close();
    }, 1300);
  } catch {
    // Sound is optional; attendance recording must continue if audio is unavailable.
  }
}

function App() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>(() =>
    ensureWorkspaces()
  );
  const [workspaceId, setWorkspaceId] = useState(() => {
    const available = ensureWorkspaces();
    const active = localStorage.getItem(ACTIVE_WORKSPACE_KEY);
    return available.some(item => item.id === active)
      ? active!
      : available[0].id;
  });
  const [learners, setLearners] = useState<Learner[]>(() =>
    read(workspaceKey(workspaceId, 'learners'), [])
  );
  const [attendance, setAttendance] = useState<Attendance[]>(() =>
    read(workspaceKey(workspaceId, 'attendance'), [])
  );
  const [sections, setSections] = useState<Section[]>(() =>
    read(workspaceKey(workspaceId, 'sections'), [])
  );
  const [presentSummaryOpen, setPresentSummaryOpen] = useState(false);
  const [presentSummarySection, setPresentSummarySection] = useState('');
  // Lock all earlier days in the virtual record to prevent accidental edits.
  const pastLockKey = 'qr-record-past-days-locked-' + workspaceId;
  const [pastDaysLocked, setPastDaysLocked] = useState(
    () => localStorage.getItem(pastLockKey) === 'yes'
  );
  useEffect(() => {
    setPastDaysLocked(localStorage.getItem(pastLockKey) === 'yes');
  }, [pastLockKey]);
  const updatePastDaysLocked = (locked: boolean) => {
    if (!locked && !window.confirm('Unlock earlier days so their attendance can be changed?')) return;
    localStorage.setItem(pastLockKey, locked ? 'yes' : 'no');
    setPastDaysLocked(locked);
  };
  const [attendanceMode, setAttendanceMode] = useState<AttendanceMode>(() =>
    read(workspaceKey(workspaceId, 'attendance-mode'), 'whole-day')
  );
  const [finalizedDays, setFinalizedDays] = useState<FinalizedDay[]>(() =>
    read(workspaceKey(workspaceId, 'finalized-days'), [])
  );
  const [holidays, setHolidays] = useState<Holiday[]>(() =>
    read(workspaceKey(workspaceId, 'holidays'), [])
  );
  const [monthlySchoolDays, setMonthlySchoolDays] = useState<Record<string, number>>(() =>
    read(workspaceKey(workspaceId, 'monthly-school-days'), {})
  );
  const [schoolDaysDraft, setSchoolDaysDraft] = useState<Record<string, string>>({});
  const [calendarMonth, setCalendarMonth] = useState(today().slice(0, 7));
  const [sf2Section, setSf2Section] = useState('');
  const [sf2SchoolName, setSf2SchoolName] = useState(
    () => localStorage.getItem('sf2-school-name-' + workspaceId) || ''
  );
  const [sf2SchoolId, setSf2SchoolId] = useState(
    () => localStorage.getItem('sf2-school-id-' + workspaceId) || ''
  );
  const [sf2Grade, setSf2Grade] = useState(
    () => localStorage.getItem('sf2-grade-' + workspaceId) || ''
  );
  const [sf2SchoolYear, setSf2SchoolYear] = useState(
    () => localStorage.getItem('sf2-school-year-' + workspaceId) || '2026-2027'
  );
  const [sf2AdviserName, setSf2AdviserName] = useState(
    () => localStorage.getItem('sf2-adviser-name-' + workspaceId) || ''
  );
  const [sf2SchoolHeadName, setSf2SchoolHeadName] = useState(
    () => localStorage.getItem('sf2-school-head-name-' + workspaceId) || ''
  );
  useEffect(() => {
    setSf2SchoolName(localStorage.getItem('sf2-school-name-' + workspaceId) || '');
    setSf2SchoolId(localStorage.getItem('sf2-school-id-' + workspaceId) || '');
    setSf2Grade(localStorage.getItem('sf2-grade-' + workspaceId) || '');
    setSf2SchoolYear(localStorage.getItem('sf2-school-year-' + workspaceId) || '2026-2027');
    setSf2AdviserName(localStorage.getItem('sf2-adviser-name-' + workspaceId) || '');
    setSf2SchoolHeadName(localStorage.getItem('sf2-school-head-name-' + workspaceId) || '');
    setSf2Section('');
  }, [workspaceId]);
  const [sf2Busy, setSf2Busy] = useState(false);
  const [sf2EnrollMale, setSf2EnrollMale] = useState('');
  const [sf2EnrollFemale, setSf2EnrollFemale] = useState('');
  const [sf2ShowEnroll, setSf2ShowEnroll] = useState(false);
  const [tab, setTab] = useState<'scan' | 'records' | 'sections' | 'calendar'>(
    'sections'
  );
  const [activeSection, setActiveSection] = useState<Section | null>(null);
  const [virtualAttendanceOpen, setVirtualAttendanceOpen] = useState(false);
  const [virtualMonth, setVirtualMonth] = useState(today().slice(0, 7));
  const [sectionActionTarget, setSectionActionTarget] = useState<string | null>(
    null
  );
  const [sectionDetailsOpen, setSectionDetailsOpen] = useState(false);
  const sectionLongPressTimer = useRef<number | null>(null);
  const suppressSectionClickRef = useRef(false);
  const [query, setQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [className, setClassName] = useState('');
  const [photo, setPhoto] = useState('');
  const [sex, setSex] = useState<'Male' | 'Female' | ''>('');
  const [importPreview, setImportPreview] = useState<ImportPreview | null>(
    null
  );
  const [importError, setImportError] = useState('');
  const [importBusy, setImportBusy] = useState(false);
  const importFileRef = useRef<HTMLInputElement>(null);
  const [editingQr, setEditingQr] = useState<Learner | null>(null);
  const [editingPhotoLearner, setEditingPhotoLearner] =
    useState<Learner | null>(null);
  const [replacementPhoto, setReplacementPhoto] = useState('');
  const editPhotoRef = useRef<HTMLInputElement>(null);
  const [bulkQrBusy, setBulkQrBusy] = useState(false);
  const [scanned, setScanned] = useState<Learner | null>(null);
  const [scanMessage, setScanMessage] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [cameraOn, setCameraOn] = useState(false);
  const [scanMode, setScanMode] = useState<'rapid' | 'multiple'>('rapid');
  const [arOverlays, setArOverlays] = useState<Array<{ id: string; name: string; x: number; y: number; width: number; height: number }>>([]);
  const [recordDate, setRecordDate] = useState(today());
  const [tutorialOpen, setTutorialOpen] = useState(
    () => localStorage.getItem('qr-record-tutorial-complete-v1') !== 'yes'
  );
  const [tutorialStep, setTutorialStep] = useState(0);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef('');
  const processedAttendanceRef = useRef<Set<string>>(new Set());
  const fileRef = useRef<HTMLInputElement>(null);

  const navigateTo = (
    nextTab: 'scan' | 'records' | 'sections' | 'calendar',
    nextSection: Section | null = null
  ) => {
    window.history.pushState(
      {
        qrAttendance: true,
        workspaceId,
        tab: nextTab,
        sectionId: nextSection?.id || null,
      },
      ''
    );
    void stopCamera();
    setTab(nextTab);
    setActiveSection(nextSection);
    setVirtualAttendanceOpen(false);
    setQuery('');
    setShowForm(false);
    setImportPreview(null);
    setImportError('');
  };

  useEffect(() => {
    if (!window.history.state?.qrAttendance) {
      window.history.replaceState(
        { qrAttendance: true, workspaceId, tab, sectionId: null },
        ''
      );
    }
    const handleAppBack = (event: PopStateEvent) => {
      const destination = event.state;
      if (!destination?.qrAttendance) return;
      void stopCamera();
      const nextWorkspaceId = destination.workspaceId || workspaceId;
      setWorkspaceId(nextWorkspaceId);
      setWorkspaces(ensureWorkspaces());
      setLearners(read(workspaceKey(nextWorkspaceId, 'learners'), []));
      setAttendance(read(workspaceKey(nextWorkspaceId, 'attendance'), []));
      const nextSections = read<Section[]>(
        workspaceKey(nextWorkspaceId, 'sections'),
        []
      );
      setSections(nextSections);
      setAttendanceMode(
        read(workspaceKey(nextWorkspaceId, 'attendance-mode'), 'whole-day')
      );
      setFinalizedDays(
        read(workspaceKey(nextWorkspaceId, 'finalized-days'), [])
      );
      setHolidays(read(workspaceKey(nextWorkspaceId, 'holidays'), []));
      setMonthlySchoolDays(read(workspaceKey(nextWorkspaceId, 'monthly-school-days'), {}));
      setTab(destination.tab || 'sections');
      setActiveSection(
        nextSections.find(section => section.id === destination.sectionId) ||
          null
      );
      setVirtualAttendanceOpen(false);
      setQuery('');
      setShowForm(false);
      setImportPreview(null);
      setImportError('');
      setEditingQr(null);
      setEditingPhotoLearner(null);
      setReplacementPhoto('');
      setTutorialOpen(false);
      setScanned(null);
      setScanMessage('');
    };
    window.addEventListener('popstate', handleAppBack);
    return () => window.removeEventListener('popstate', handleAppBack);
  }, []);

  useEffect(() => {
    localStorage.setItem(WORKSPACES_KEY, JSON.stringify(workspaces));
  }, [workspaces]);
  useEffect(() => {
    localStorage.setItem(ACTIVE_WORKSPACE_KEY, workspaceId);
    localStorage.setItem(
      workspaceKey(workspaceId, 'learners'),
      JSON.stringify(learners)
    );
    localStorage.setItem(
      workspaceKey(workspaceId, 'attendance'),
      JSON.stringify(attendance)
    );
    localStorage.setItem(
      workspaceKey(workspaceId, 'sections'),
      JSON.stringify(sections)
    );
    localStorage.setItem(
      workspaceKey(workspaceId, 'attendance-mode'),
      JSON.stringify(attendanceMode)
    );
    localStorage.setItem(
      workspaceKey(workspaceId, 'finalized-days'),
      JSON.stringify(finalizedDays)
    );
    localStorage.setItem(
      workspaceKey(workspaceId, 'holidays'),
      JSON.stringify(holidays)
    );
    localStorage.setItem(
      workspaceKey(workspaceId, 'monthly-school-days'),
      JSON.stringify(monthlySchoolDays)
    );
  }, [
    workspaceId,
    learners,
    attendance,
    sections,
    attendanceMode,
    finalizedDays,
    holidays,
    monthlySchoolDays,
  ]);

  useEffect(() => {
    const seen = new Set<string>();
    const uniqueAttendance = attendance.filter(item => {
      const section = sections.find(entry => entry.name === item.className);
      const mode = section?.attendanceMode || attendanceMode;
      const sessionKey = mode === 'whole-day' ? 'DAY' : item.session;
      // Taps and scans are kept separately so a tap never deletes a scan.
      const key =
        item.learnerId + '|' + item.date + '|' + sessionKey + '|' +
        (item.manualMark ? 'tap' : 'scan');
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    if (uniqueAttendance.length !== attendance.length) {
      setAttendance(uniqueAttendance);
    }
  }, [attendance, sections, attendanceMode]);

  const filteredLearners = useMemo(
    () =>
      learners.filter(
        l =>
          (!activeSection || l.className === activeSection.name) &&
          (l.name + ' ' + l.className + ' ' + l.id)
            .toLowerCase()
            .includes(query.toLowerCase())
      ),
    [learners, query, activeSection]
  );
  const filteredRecords = useMemo(
    () =>
      attendance.filter(
        a =>
          a.date === recordDate &&
          (a.name + ' ' + a.className)
            .toLowerCase()
            .includes(query.toLowerCase())
      ),
    [attendance, recordDate, query]
  );
  const switchWorkspace = (nextId: string) => {
    if (nextId === workspaceId) return;
    window.history.pushState(
      {
        qrAttendance: true,
        workspaceId: nextId,
        tab: 'sections',
        sectionId: null,
      },
      ''
    );
    void stopCamera();
    setWorkspaceId(nextId);
    setLearners(read(workspaceKey(nextId, 'learners'), []));
    setAttendance(read(workspaceKey(nextId, 'attendance'), []));
    setSections(read(workspaceKey(nextId, 'sections'), []));
    setAttendanceMode(
      read(workspaceKey(nextId, 'attendance-mode'), 'whole-day')
    );
    setFinalizedDays(read(workspaceKey(nextId, 'finalized-days'), []));
    setHolidays(read(workspaceKey(nextId, 'holidays'), []));
    setScanned(null);
    setScanMessage('');
    setShowForm(false);
    setActiveSection(null);
    setTab('sections');
  };

  const createWorkspace = () => {
    const name = window.prompt('Enter the teacher or workspace name:');
    if (!name?.trim()) return;
    const workspace: Workspace = {
      id: makeWorkspaceId(),
      name: name.trim(),
      createdAt: new Date().toISOString(),
    };
    setWorkspaces(prev => [...prev, workspace]);
    setWorkspaceId(workspace.id);
    setLearners([]);
    setAttendance([]);
    setSections([]);
    setAttendanceMode('whole-day');
    setFinalizedDays([]);
    setHolidays([]);
    setScanned(null);
    setShowForm(false);
    setQuery('');
    setTab('sections');
    window.history.pushState(
      {
        qrAttendance: true,
        workspaceId: workspace.id,
        tab: 'sections',
        sectionId: null,
      },
      ''
    );
  };

  const createSection = () => {
    const sectionName = window.prompt(
      'Enter section name (for example, Grade 7 - Rizal):'
    );
    if (!sectionName?.trim()) return;
    if (
      sections.some(
        section =>
          section.name.toLowerCase() === sectionName.trim().toLowerCase()
      )
    ) {
      window.alert('This section already exists in this workspace.');
      return;
    }
    setSections(prev => [
      ...prev,
      {
        id: 'SEC-' + Math.random().toString(36).slice(2, 9).toUpperCase(),
        name: sectionName.trim(),
      },
    ]);
  };

  const openSectionActions = (section: Section) => {
    suppressSectionClickRef.current = true;
    setSectionActionTarget(section.id);
    setSectionDetailsOpen(false);
  };
  const clearSectionLongPress = () => {
    if (sectionLongPressTimer.current !== null) {
      window.clearTimeout(sectionLongPressTimer.current);
      sectionLongPressTimer.current = null;
    }
  };

  const deleteSection = (section: Section) => {
    if (learners.some(learner => learner.className === section.name)) {
      window.alert(
        'Move or delete the learners in this section before deleting it.'
      );
      return;
    }
    if (window.confirm('Delete section ' + section.name + '?')) {
      setSections(prev => prev.filter(item => item.id !== section.id));
    }
  };

  const multiStreamRef = useRef<MediaStream | null>(null);
  const multiFrameRef = useRef<number | null>(null);
  const multiSeenRef = useRef<Set<string>>(new Set());
  // AR labels stay briefly when a QR is lost for a frame, to avoid flicker.
  // AR tracking: t* = last measured box, x/y/w/h = smoothed box drawn on
  // screen, vx/vy = velocity (px per ms) used to predict motion between
  // detections so labels keep up with moving cards.
  type ArTrack = {
    id: string;
    name: string;
    tx: number;
    ty: number;
    tw: number;
    th: number;
    vx: number;
    vy: number;
    x: number;
    y: number;
    w: number;
    h: number;
    measuredAt: number;
    seen: number;
    below: boolean;
    // Visual lock-on: template of the code and its centre in the small
    // tracking frame, with per-frame velocity there.
    tpl: Template | null;
    scx: number;
    scy: number;
    svx: number;
    svy: number;
    trackedAt: number;
    wide: boolean;
  };
  const arTrackRef = useRef<Map<string, ArTrack>>(new Map());
  const arElementsRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const arRenderRef = useRef<number | null>(null);

  const stopCamera = async () => {
    const scanner = scannerRef.current;
    if (scanner) {
      try {
        if (scanner.isScanning) await scanner.stop();
      } catch {
        /* camera may already be stopped */
      }
      try {
        scanner.clear();
      } catch {
        /* ignore cleanup */
      }
      scannerRef.current = null;
    }
    if (multiFrameRef.current !== null) {
      cancelAnimationFrame(multiFrameRef.current);
      multiFrameRef.current = null;
      arTrackRef.current.clear();
    }
    if (arRenderRef.current !== null) {
      cancelAnimationFrame(arRenderRef.current);
      arRenderRef.current = null;
    }
    if (multiStreamRef.current) {
      multiStreamRef.current.getTracks().forEach(track => track.stop());
      multiStreamRef.current = null;
    }
    setArOverlays([]);
    setCameraOn(false);
  };
  useEffect(
    () => () => {
      void stopCamera();
    },
    []
  );

  useEffect(() => {
    if (!scanned) return;
    const overlayTimer = window.setTimeout(() => {
      setScanned(null);
      setScanMessage('');
    }, 3200);
    return () => window.clearTimeout(overlayTimer);
  }, [scanned]);

  const getAppStartDate = () =>
    localStorage.getItem(appStartDateKey(workspaceId)) ||
    localStorage.getItem('qr-record-last-open-' + workspaceId) ||
    today();
  const isHoliday = (date: string) => holidays.some(item => item.date === date);
  const getCalculatedSchoolDays = (monthKey: string) => {
    if (!/^\\d{4}-\\d{2}$/.test(monthKey)) return 0;
    const [year, month] = monthKey.split('-').map(Number);
    const daysInMonth = new Date(year, month, 0).getDate();
    let count = 0;
    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(year, month - 1, day);
      const dateKey = monthKey + '-' + String(day).padStart(2, '0');
      if (date.getDay() !== 0 && date.getDay() !== 6 && !isHoliday(dateKey)) count++;
    }
    return count;
  };
  const getSchoolDaysForMonth = (monthKey: string) => {
    // Official class-day counts supplied by the user for SY 2026-2027.
    // AQ9 is the top-left cell of the merged AQ9:AQ10 display area.
    const officialClassDays: Record<string, number> = {
      '2026-06': 16,
      '2026-07': 23,
      '2026-08': 19,
      '2026-09': 11,
      '2026-10': 22,
      '2026-11': 19,
      '2026-12': 13,
      '2027-01': 20,
      '2027-02': 20,
      '2027-03': 21,
      '2027-04': 6,
    };
    // A manually saved month value takes priority over the reference defaults.
    return monthlySchoolDays[monthKey] ?? officialClassDays[monthKey] ?? getCalculatedSchoolDays(monthKey);
  };
  const setSchoolDaysForMonth = (monthKey: string, value: number) => {
    setMonthlySchoolDays(previous => ({
      ...previous,
      [monthKey]: Math.max(0, Math.min(31, Math.floor(value))),
    }));
  };
  const isSectionFinalizedForExport = (date: string) =>
    // Dates before this device's app-start marker are historical dates already
    // represented in the selected Form 2 month. Treat them as closed so saved
    // scans become present and dates without scans become absent, rather than
    // silently omitting them from AF/AG.
    date < getAppStartDate() ||
    finalizedDays.some(
      item =>
        item.date === date &&
        (!item.sectionName || item.sectionName === sf2Section)
    );
  // True when the section took attendance on this date: at least one learner
  // was QR-scanned or tapped Present. X / H taps affect only the tapped learner
  // and never count as the section taking attendance. If nobody in the section has any record for the
  // day, attendance was not checked and every learner counts as Present.
  const sectionAttendanceTaken = (
    date: string,
    sectionName: string,
    session?: 'AM' | 'PM'
  ) =>
    attendance.some(
      item =>
        item.date === date &&
        (item.manualMark
          ? item.manualMark === 'P' && (!session || !item.session || item.session === session)
          : !session || item.session === session) &&
        learners.some(
          learner =>
            learner.id === item.learnerId && learner.className === sectionName
        )
    );
  // True when at least one learner in the section was QR-scanned on this date
  // (and session, for Option 2). Such earlier days lock for every learner.
  const sectionScanned = (date: string, sectionName: string, session?: 'AM' | 'PM') =>
    attendance.some(
      item =>
        item.date === date &&
        !item.manualMark &&
        (!session || item.session === session) &&
        learners.some(
          learner => learner.id === item.learnerId && learner.className === sectionName
        )
    );
  const baselineKey = 'qr-record-original-masterlist-' + workspaceId;
  // Original-masterlist learners count as enrolled for the whole school year,
  // matching the Form 2 export.
  const baselineLearnerIds = useMemo(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(baselineKey) || '[]') as Array<{ id: string }>;
      return new Set(saved.map(item => item.id));
    } catch {
      return new Set<string>();
    }
  }, [baselineKey, learners]);
  useEffect(() => {
    if (!localStorage.getItem(baselineKey) && learners.length) {
      localStorage.setItem(
        baselineKey,
        JSON.stringify(
          learners.map(item => ({
            id: item.id,
            className: item.className,
            sex: item.sex,
          }))
        )
      );
    }
  }, [workspaceId, learners]);
  const updateEnrollment = (
    learner: Learner,
    status: 'original' | 'late' | 'trans-in' | 'trans-out' | 'drop-out' | 'nls',
    effectiveDate: string,
    transferSchoolName?: string,
    nlsReasonCode?: string
  ) => {
    setLearners(previous =>
      previous.map(item =>
        item.id !== learner.id
          ? item
          : {
              ...item,
              enrollmentStatus: status,
              enrollmentDate:
                status === 'late' || status === 'trans-in'
                  ? effectiveDate
                  : item.enrollmentDate || item.createdAt.slice(0, 10),
              transferOutDate:
                status === 'trans-out' || status === 'drop-out' || status === 'nls' ? effectiveDate : undefined,
              transferSchoolName:
                status === 'trans-in' || status === 'trans-out'
                  ? transferSchoolName || item.transferSchoolName || ''
                  : undefined,
              nlsReasonCode:
                status === 'nls' || status === 'drop-out'
                  ? nlsReasonCode || item.nlsReasonCode || ''
                  : undefined,
            }
      )
    );
  };
  const changeEnrollmentStatus = (
    learner: Learner,
    status: 'original' | 'late' | 'trans-in' | 'trans-out' | 'drop-out' | 'nls'
  ) => {
    let schoolName = '';
    if (status === 'trans-in' || status === 'trans-out') {
      const direction = status === 'trans-in' ? 'FROM' : 'TO';
      const answer = window.prompt(
        'Enter the name of the school the learner is transferring ' +
          direction +
          ':'
      );
      if (answer === null || !answer.trim()) {
        if (answer !== null)
          window.alert(
            'Please enter the school name before saving the transfer status.'
          );
        return;
      }
      schoolName = answer.trim();
    }
    if (status === 'drop-out') status = 'nls';
    updateEnrollment(learner, status, today(), schoolName, learner.nlsReasonCode);
  };
  const updateNlsReason = (learner: Learner, code: string) => {
    setLearners(previous => previous.map(item =>
      item.id === learner.id ? { ...item, nlsReasonCode: code } : item
    ));
  };

  const toggleHoliday = (date: string) => {
    const existing = holidays.find(item => item.date === date);
    if (existing) {
      setHolidays(previous => previous.filter(item => item.date !== date));
      return;
    }
    const reason = window.prompt(
      'Holiday / no-class reason for ' + date + ':',
      'Holiday'
    );
    if (reason === null) return;
    if (
      attendance.some(item => item.date === date) &&
      !window.confirm(
        'This date has attendance scans. Marking it as a holiday will remove those scans. Continue?'
      )
    )
      return;
    setAttendance(previous => previous.filter(item => item.date !== date));
    setFinalizedDays(previous => previous.filter(item => item.date !== date));
    setHolidays(previous => [
      ...previous,
      { date, reason: reason.trim() || 'Holiday' },
    ]);
  };
  const isFinalized = (date: string, sectionName?: string) =>
    date >= getAppStartDate() &&
    finalizedDays.some(
      day =>
        day.date === date &&
        (!day.sectionName || !sectionName || day.sectionName === sectionName)
    );
  const toggleVirtualAttendance = (
    learner: Learner,
    date: string,
    session: 'AM' | 'PM' = 'AM',
    currentDisplay = ''
  ) => {
    // Any past or current school day can be edited, including dates before
    // the app was first used (those have no scans, so they are all editable).
    if (!activeSection || date > today() || isHoliday(date)) return;
    if (pastDaysLocked && date < today()) return;
    const sessionMode = (activeSection.attendanceMode || attendanceMode) === 'am-pm';
    // A QR-scanned record locks from the next day. Earlier days can only be
    // changed for learners who were not scanned (missed scans).
    if (date < today() && sectionScanned(date, learner.className, sessionMode ? session : undefined))
      return;
    // Start the cycle from what the cell currently shows.
    const shownMark: 'P' | 'X' | 'H' | null =
      currentDisplay === '✓' ? 'P' : currentDisplay === 'X' ? 'X' : currentDisplay === 'H' ? 'H' : null;
    setAttendance(previous => {
      if (sessionMode) {
        // Option 2: AM and PM are marked separately (✓ Present ↔ X Absent).
        const existingSessionMark = previous.find(
          item => item.learnerId === learner.id && item.date === date && item.manualMark && item.session === session
        );
        const hasSessionScan = previous.some(
          item => item.learnerId === learner.id && item.date === date && !item.manualMark && item.session === session
        );
        const currentSessionMark = existingSessionMark?.manualMark || (hasSessionScan ? 'P' : shownMark);
        const nextSessionMark: 'P' | 'X' = currentSessionMark === 'P' ? 'X' : 'P';
        const withoutOldSessionMark = previous.filter(
          item => !(
            item.learnerId === learner.id &&
            item.date === date &&
            item.manualMark &&
            (item.session === session || !item.session)
          )
        );
        return [
          {
            id: crypto.randomUUID(),
            learnerId: learner.id,
            name: learner.name,
            className: learner.className,
            date,
            time: 'Manual',
            session,
            manualMark: nextSessionMark,
          },
          ...withoutOldSessionMark,
        ];
      }
      const existingMark = previous.find(item => item.learnerId === learner.id && item.date === date && item.manualMark);
      const hasScannedPresence = previous.some(item => item.learnerId === learner.id && item.date === date && !item.manualMark && (activeSection.attendanceMode !== 'am-pm' || item.session === session));
      const currentMark = existingMark?.manualMark || (hasScannedPresence ? 'P' : shownMark);
      const nextMark: 'P' | 'X' | 'H' = currentMark === 'P' ? 'X' : currentMark === 'X' ? 'H' : 'P';
      const withoutOldMark = previous.filter(item => !(item.learnerId === learner.id && item.date === date && item.manualMark));
      return [{ id: crypto.randomUUID(), learnerId: learner.id, name: learner.name, className: learner.className, date, time: 'Manual', manualMark: nextMark }, ...withoutOldMark];
    });
  };
  const toggleFinalizeDay = (date: string, sectionName: string) => {
    if (
      !date ||
      !sectionName ||
      date < getAppStartDate() ||
      date > today() ||
      isHoliday(date)
    )
      return;
    if (isFinalized(date, sectionName)) {
      if (
        !window.confirm(
          'Unfinalize attendance for ' +
            sectionName +
            ' on ' +
            date +
            '? You can edit this section’s attendance again.'
        )
      )
        return;
      setFinalizedDays(previous => {
        const hasWorkspaceWideRecord = previous.some(
          day => day.date === date && !day.sectionName
        );
        const retained = previous.filter(
          day =>
            day.date !== date ||
            Boolean(day.sectionName && day.sectionName !== sectionName)
        );
        if (!hasWorkspaceWideRecord) return retained;
        const retainedSections = new Set(
          retained.filter(day => day.date === date).map(day => day.sectionName)
        );
        const otherSectionLocks = sections
          .filter(
            section =>
              section.name !== sectionName &&
              !retainedSections.has(section.name)
          )
          .map(section => ({
            date,
            sectionName: section.name,
            finalizedAt: new Date().toISOString(),
          }));
        return [...retained, ...otherSectionLocks];
      });
      return;
    }
    setFinalizedDays(previous => [
      ...previous,
      { date, sectionName, finalizedAt: new Date().toISOString() },
    ]);
  };
  useEffect(() => {
    const todayKey = today();
    const lastOpenKey = localStorage.getItem(
      'qr-record-last-open-' + workspaceId
    );
    const startKey = appStartDateKey(workspaceId);
    const appStartDate =
      localStorage.getItem(startKey) || lastOpenKey || todayKey;
    if (!localStorage.getItem(startKey))
      localStorage.setItem(startKey, appStartDate);
    const cursor = new Date(
      (lastOpenKey && lastOpenKey >= appStartDate
        ? lastOpenKey
        : appStartDate) + 'T12:00:00'
    );
    cursor.setDate(cursor.getDate() + 1);
    const missing: FinalizedDay[] = [];
    const known = new Set(finalizedDays.map(item => item.date));
    for (
      let day = new Date(cursor);
      day < new Date(todayKey + 'T12:00:00');
      day.setDate(day.getDate() + 1)
    ) {
      const key = [
        day.getFullYear(),
        String(day.getMonth() + 1).padStart(2, '0'),
        String(day.getDate()).padStart(2, '0'),
      ].join('-');
      if (
        key >= appStartDate &&
        day.getDay() !== 0 &&
        day.getDay() !== 6 &&
        !known.has(key) &&
        !holidays.some(item => item.date === key)
      )
        missing.push({ date: key, finalizedAt: new Date().toISOString() });
    }
    if (missing.length) setFinalizedDays(previous => [...previous, ...missing]);
    localStorage.setItem('qr-record-last-open-' + workspaceId, todayKey);
  }, [workspaceId, holidays]);

  const handleDecodedQr = (decoded: string) => {
    if (!decoded || multiSeenRef.current.has(decoded)) return;
    multiSeenRef.current.add(decoded);
    window.setTimeout(() => multiSeenRef.current.delete(decoded), 2800);
    if (decoded === lastScanRef.current) return;
    lastScanRef.current = decoded;
    let rawId = decoded.trim();
    try {
      const legacyPayload = JSON.parse(rawId);
      if (legacyPayload && typeof legacyPayload === 'object' && typeof legacyPayload.id === 'string') {
        rawId = legacyPayload.id;
      }
    } catch {
      // Continue with plain or prefixed learner IDs.
    }
    const id = rawId.replace(/^QRAR\s*:/i, '').trim().toUpperCase();
    const legacyRecord = legacyQrLearners.find(
      record => record.id.trim().toUpperCase() === id
    );
    const found = learners.find(
      learner => learner.id.trim().toUpperCase() === id
    ) || (legacyRecord
      ? learners.find(
          learner => legacyQrKey(learner.name, learner.className) === legacyRecord.key
        )
      : undefined
    );
    if (!found) {
      setScanMessage('QR code not recognized. Please use a QR code from this app.');
      window.setTimeout(() => { lastScanRef.current = ''; }, 500);
      return;
    }
    setScanned(found);
    const date = today();
    const now = new Date();
    if (isHoliday(date)) {
      setScanMessage('Today is marked as a holiday / no-class day. Attendance was not recorded.');
    } else if (isFinalized(date, found.className)) {
      setScanMessage('Attendance for ' + found.className + ' has already been finalized today.');
    } else {
      const session: 'AM' | 'PM' = now.getHours() < 12 ? 'AM' : 'PM';
      const learnerSection = sections.find(section => section.name === found.className);
      const learnerMode = learnerSection?.attendanceMode || attendanceMode;
      const sessionKey = learnerMode === 'whole-day' ? 'DAY' : session;
      const attendanceKey = workspaceId + '|' + found.id + '|' + date + '|' + sessionKey;
      const alreadyProcessed = processedAttendanceRef.current.has(attendanceKey);
      const existing = attendance.some(a =>
        a.learnerId === found.id && a.date === date &&
        (learnerMode === 'whole-day' || (a.session === session && !a.manualMark))
      );
      if (alreadyProcessed || existing) {
        setScanMessage(learnerMode === 'whole-day'
          ? 'Already marked present today.'
          : 'Already marked present for ' + session + '.');
      } else {
        processedAttendanceRef.current.add(attendanceKey);
        setAttendance(prev => {
          const alreadySaved = prev.some(a =>
            a.learnerId === found.id && a.date === date &&
            (learnerMode === 'whole-day' || (a.session === session && !a.manualMark))
          );
          if (alreadySaved) return prev;
          return [{
            id: crypto.randomUUID(),
            learnerId: found.id,
            name: found.name,
            className: found.className,
            date,
            time: now.toLocaleTimeString([], {
              hour: '2-digit', minute: '2-digit', second: '2-digit',
            }),
            session,
          }, ...prev];
        });
        playSuccessBell();
        setScanMessage('Attendance recorded successfully · ' +
          (learnerMode === 'am-pm' ? session : 'Whole Day'));
      }
    }
    window.setTimeout(() => { lastScanRef.current = ''; }, 450);
  };

  const startCamera = async () => {
    setCameraError('');
    setScanMessage('');
    try {
      if (scanMode === 'rapid') {
        if (!document.getElementById('qr-reader')) return;
        const scanner = new Html5Qrcode('qr-reader');
        scannerRef.current = scanner;
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 12, qrbox: { width: 320, height: 320 }, aspectRatio: 1 },
          handleDecodedQr,
          () => {}
        );
      } else {
        const Detector = (window as any).BarcodeDetector;
        if (!Detector) {
          throw new Error('Multiple Scan is not supported by this browser. Please use Rapid Scan or open this app in an updated Chrome browser.');
        }
        const detector = new Detector({ formats: ['qr_code'] });
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        });
        multiStreamRef.current = stream;
        const host = document.getElementById('qr-reader');
        if (!host) throw new Error('Scanner area is not available.');
        host.innerHTML = '';
        const video = document.createElement('video');
        video.autoplay = true;
        video.muted = true;
        video.playsInline = true;
        video.style.width = '100%';
        video.style.height = '100%';
        video.style.objectFit = 'cover';
        host.appendChild(video);
        video.srcObject = stream;
        await video.play();
        // Detect on a smaller copy of the frame for speed; every 4th frame uses
        // the full frame so small or distant QR codes are still found.
        const detectCanvas = document.createElement('canvas');
        const detectContext = detectCanvas.getContext('2d');
        // Small grayscale frames for the visual lock-on tracker.
        const TRACK_WIDTH = 320;
        const trackCanvas = document.createElement('canvas');
        const trackContext = trackCanvas.getContext('2d', { willReadFrequently: true });
        const grabGray = () => {
          const vw = video.videoWidth || 0;
          const vh = video.videoHeight || 0;
          if (!trackContext || !vw || !vh) return null;
          const trackHeight = Math.round((TRACK_WIDTH * vh) / vw);
          if (trackCanvas.width !== TRACK_WIDTH || trackCanvas.height !== trackHeight) {
            trackCanvas.width = TRACK_WIDTH;
            trackCanvas.height = trackHeight;
          }
          trackContext.drawImage(video, 0, 0, TRACK_WIDTH, trackHeight);
          const image = trackContext.getImageData(0, 0, TRACK_WIDTH, trackHeight);
          return softenGray(toGray(image.data, TRACK_WIDTH, trackHeight));
        };
        // Maps tracking-frame coordinates onto the on-screen AR layer.
        const screenMap = () => {
          const hostRect = host.getBoundingClientRect();
          const wrapperRect = host.closest('.scanner-wrap')?.getBoundingClientRect();
          const vw = video.videoWidth || 1;
          const vh = video.videoHeight || 1;
          const fit = Math.max(hostRect.width / vw, hostRect.height / vh);
          return {
            factor: (vw / TRACK_WIDTH) * fit,
            offsetX: (hostRect.width - vw * fit) / 2 + (wrapperRect ? hostRect.left - wrapperRect.left : 0),
            offsetY: (hostRect.height - vh * fit) / 2 + (wrapperRect ? hostRect.top - wrapperRect.top : 0),
          };
        };
        let frameCount = 0;
        let detecting = false;
        const scanFrame = async () => {
          if (!multiStreamRef.current || !video.isConnected) return;
          if (!detecting && video.readyState >= 2) {
            detecting = true;
            try {
              const capturedAt = performance.now();
              // Snapshot of the same moment, used to (re)build lock-on templates.
              const detectGray = grabGray();
              frameCount += 1;
              const sourceWidth = video.videoWidth || 0;
              const sourceHeight = video.videoHeight || 0;
              let detectScale = 1;
              let detectSource: HTMLVideoElement | HTMLCanvasElement = video;
              if (frameCount % 4 !== 0 && sourceWidth > 720 && detectContext) {
                detectScale = 720 / sourceWidth;
                detectCanvas.width = Math.round(sourceWidth * detectScale);
                detectCanvas.height = Math.round(sourceHeight * detectScale);
                detectContext.drawImage(video, 0, 0, detectCanvas.width, detectCanvas.height);
                detectSource = detectCanvas;
              }
              const results = await detector.detect(detectSource);
              const hostRect = host.getBoundingClientRect();
              const wrapperRect = host.closest('.scanner-wrap')?.getBoundingClientRect();
              const hostOffsetX = wrapperRect ? hostRect.left - wrapperRect.left : 0;
              const hostOffsetY = wrapperRect ? hostRect.top - wrapperRect.top : 0;
              const overlayWidth = wrapperRect?.width || hostRect.width;
              const overlayHeight = wrapperRect?.height || hostRect.height;
              const videoWidth = video.videoWidth || 0;
              const videoHeight = video.videoHeight || 0;
              const scale = videoWidth && videoHeight
                ? Math.max(hostRect.width / videoWidth, hostRect.height / videoHeight)
                : 1;
              const cropX = (hostRect.width - videoWidth * scale) / 2;
              const cropY = (hostRect.height - videoHeight * scale) / 2;
              let membershipChanged = false;
              results.forEach((result: { rawValue?: string; boundingBox?: { x: number; y: number; width: number; height: number } }) => {
                if (!result.rawValue) return;
                handleDecodedQr(result.rawValue);
                const box = result.boundingBox;
                if (!box || !videoWidth || !videoHeight) return;
                let rawId = result.rawValue.trim();
                try {
                  const payload = JSON.parse(rawId);
                  if (payload && typeof payload === 'object' && typeof payload.id === 'string') rawId = payload.id;
                } catch { /* plain or QRAR-prefixed ID */ }
                const id = rawId.replace(/^QRAR\s*:/i, '').trim().toUpperCase();
                const legacyRecord = legacyQrLearners.find(record => record.id.trim().toUpperCase() === id);
                const learner = learners.find(item => item.id.trim().toUpperCase() === id) || (legacyRecord
                  ? learners.find(item => legacyQrKey(item.name, item.className) === legacyRecord.key)
                  : undefined);
                if (!learner) return;
                // Detector coordinates are relative to the video element.
                // The AR layer covers the full scanner wrapper, so include the
                // video host's offset to keep each label anchored to its QR.
                const x = (box.x / detectScale) * scale + cropX + hostOffsetX;
                const y = (box.y / detectScale) * scale + cropY + hostOffsetY;
                const width = (box.width / detectScale) * scale;
                const height = (box.height / detectScale) * scale;
                if (x + width < 0 || y + height < 0 || x > overlayWidth || y > overlayHeight) return;
                const toTrack = TRACK_WIDTH / videoWidth;
                const smallCx = ((box.x + box.width / 2) / detectScale) * toTrack;
                const smallCy = ((box.y + box.height / 2) / detectScale) * toTrack;
                const smallSize = (box.width / detectScale) * toTrack;
                const freshTpl =
                  detectGray && smallSize >= 14
                    ? cutTemplate(
                        detectGray,
                        smallCx,
                        smallCy,
                        Math.max(12, Math.min(32, Math.round(smallSize * 0.7)))
                      )
                    : null;
                const track = arTrackRef.current.get(learner.id);
                if (track) {
                  if (freshTpl) {
                    // Re-anchor the lock-on to the freshly decoded code.
                    track.tpl = freshTpl;
                    track.scx = smallCx;
                    track.scy = smallCy;
                    track.wide = true;
                  }
                  track.tw = width;
                  track.th = height;
                  if (track.tpl && capturedAt - track.trackedAt < 200) {
                    // The visual tracker is live and more up to date than this
                    // decode, so only refresh identity and size here.
                    track.seen = capturedAt;
                    return;
                  }
                }
                if (!track) {
                  arTrackRef.current.set(learner.id, {
                    id: learner.id,
                    name: learner.name,
                    tx: x, ty: y, tw: width, th: height,
                    vx: 0, vy: 0,
                    x, y, w: width, h: height,
                    measuredAt: capturedAt,
                    seen: capturedAt,
                    below: y < 70,
                    tpl: freshTpl,
                    scx: smallCx,
                    scy: smallCy,
                    svx: 0,
                    svy: 0,
                    trackedAt: 0,
                    wide: true,
                  });
                  membershipChanged = true;
                  return;
                }
                const dt = Math.max(16, capturedAt - track.measuredAt);
                const bigJump =
                  Math.hypot(x - track.tx, y - track.ty) > Math.max(track.tw, track.th) * 3;
                if (bigJump || capturedAt - track.seen > 700) {
                  // Re-acquired after a gap: start fresh at the new spot.
                  track.tx = x; track.ty = y; track.tw = width; track.th = height;
                  track.x = x; track.y = y; track.w = width; track.h = height;
                  track.vx = 0; track.vy = 0;
                } else {
                  track.vx = track.vx * 0.3 + ((x - track.tx) / dt) * 0.7;
                  track.vy = track.vy * 0.3 + ((y - track.ty) / dt) * 0.7;
                  track.tx = x; track.ty = y; track.tw = width; track.th = height;
                }
                track.measuredAt = capturedAt;
                track.seen = capturedAt;
              });
              const now = performance.now();
              arTrackRef.current.forEach((entry, key) => {
                // Keep a label through brief missed detections (motion blur,
                // glare); it fades out and is removed only after 1 second.
                if (now - entry.seen > 1000) {
                  arTrackRef.current.delete(key);
                  membershipChanged = true;
                }
              });
              if (membershipChanged) {
                setArOverlays(
                  Array.from(arTrackRef.current.values()).map(track => ({
                    id: track.id,
                    name: track.name,
                    x: track.x,
                    y: track.y,
                    width: track.w,
                    height: track.h,
                  }))
                );
              }
            } catch {
              // Keep scanning subsequent frames if one frame cannot be decoded.
            } finally {
              detecting = false;
            }
          }
          if (multiStreamRef.current) {
            multiFrameRef.current = requestAnimationFrame(() => { void scanFrame(); });
          }
        };
        multiFrameRef.current = requestAnimationFrame(() => { void scanFrame(); });
        // Draw AR labels every display frame, predicting motion between
        // detections and easing toward the prediction for smooth tracking.
        let lastRender = performance.now();
        let lastVideoTime = -1;
        const renderAr = () => {
          const now = performance.now();
          const frameDt = Math.min(50, now - lastRender);
          lastRender = now;
          // Lock-on: on each new camera frame, find every locked code again by
          // matching its template near where it was (no QR decoding needed).
          if (arTrackRef.current.size && video.currentTime !== lastVideoTime) {
            lastVideoTime = video.currentTime;
            const gray = grabGray();
            if (gray) {
              const map = screenMap();
              arTrackRef.current.forEach(track => {
                if (!track.tpl) return;
                const radius = track.wide
                  ? 32
                  : Math.round(16 + Math.min(24, Math.hypot(track.svx, track.svy)));
                const guessX = track.wide ? track.scx : track.scx + track.svx;
                const guessY = track.wide ? track.scy : track.scy + track.svy;
                const match = matchTemplate(gray, track.tpl, guessX, guessY, radius);
                if (!match || match.cost > maxMatchCost(track.tpl)) {
                  track.svx *= 0.5;
                  track.svy *= 0.5;
                  return;
                }
                if (track.wide) {
                  track.svx = 0;
                  track.svy = 0;
                } else {
                  track.svx = track.svx * 0.3 + (match.cx - track.scx) * 0.7;
                  track.svy = track.svy * 0.3 + (match.cy - track.scy) * 0.7;
                }
                track.wide = false;
                track.scx = match.cx;
                track.scy = match.cy;
                const screenX = match.cx * map.factor + map.offsetX - track.tw / 2;
                const screenY = match.cy * map.factor + map.offsetY - track.th / 2;
                const dt = Math.max(16, now - track.measuredAt);
                if (now - track.trackedAt < 200) {
                  track.vx = track.vx * 0.3 + ((screenX - track.tx) / dt) * 0.7;
                  track.vy = track.vy * 0.3 + ((screenY - track.ty) / dt) * 0.7;
                } else {
                  track.vx = 0;
                  track.vy = 0;
                }
                track.tx = screenX;
                track.ty = screenY;
                track.measuredAt = now;
                track.seen = now;
                track.trackedAt = now;
              });
            }
          }
          const follow = 1 - Math.exp(-frameDt / 16);
          arTrackRef.current.forEach(track => {
            const ahead = Math.min(160, now - track.measuredAt);
            const predictedX = track.tx + track.vx * ahead;
            const predictedY = track.ty + track.vy * ahead;
            track.x += (predictedX - track.x) * follow;
            track.y += (predictedY - track.y) * follow;
            track.w += (track.tw - track.w) * follow;
            track.h += (track.th - track.h) * follow;
            const element = arElementsRef.current.get(track.id);
            if (element) {
              element.style.transform =
                'translate3d(' + track.x.toFixed(1) + 'px, ' + track.y.toFixed(1) + 'px, 0)';
              element.style.width = track.w.toFixed(1) + 'px';
              element.style.height = track.h.toFixed(1) + 'px';
              // Hysteresis so the card does not flip above/below near the top.
              if (track.y < 60) track.below = true;
              else if (track.y > 90) track.below = false;
              element.classList.toggle('below', track.below);
              const age = now - track.seen;
              element.style.opacity =
                age <= 500 ? '1' : String(Math.max(0, 1 - (age - 500) / 500));
            }
          });
          if (multiStreamRef.current) arRenderRef.current = requestAnimationFrame(renderAr);
        };
        arRenderRef.current = requestAnimationFrame(renderAr);
      }
      setCameraOn(true);
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Unable to start camera. Please allow camera access and use HTTPS.'
      );
      await stopCamera();
    }
  };

  const resetForm = () => {
    setName('');
    setClassName('');
    setPhoto('');
    setSex('');
    setShowForm(false);
  };
  const compressPhoto = (file: File) =>
    new Promise<string>((resolve, reject) => {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const scale = Math.min(480 / img.width, 480 / img.height, 1);
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          reject(new Error('Could not process photo'));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error('Invalid image'));
      };
      img.src = url;
    });
  const handleMasterlistFile = async (file?: File) => {
    if (!file) return;
    setImportError('');
    setImportPreview(null);
    setImportBusy(true);
    try {
      const extension = file.name.toLowerCase().split('.').pop();
      if (!['xlsx', 'xls', 'csv'].includes(extension || '')) {
        throw new Error(
          'Please choose an Excel (.xlsx or .xls) or CSV (.csv) file.'
        );
      }
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      if (!workbook.SheetNames.length)
        throw new Error('The selected file has no readable worksheet.');

      // DepEd-style E-Class Record: names are stored on INPUT DATA,
      // with boys in K and girls in N; section/grade are in E26/E25.
      const inputSheetName = workbook.SheetNames.find(
        name => name.trim().toLowerCase() === 'input data'
      );
      if (inputSheetName) {
        const inputSheet = workbook.Sheets[inputSheetName];
        const cellText = (address: string) => {
          const cell = inputSheet[address];
          return String(cell?.w ?? cell?.v ?? '').trim();
        };
        const sourceGrade = cellText('E25');
        const sourceSection = cellText('E26');
        const normalizeSection = (value: string) =>
          value
            .toLowerCase()
            .normalize('NFKD')
            .replace(/[\u0300-\u036f]/g, '')
            .replace(/^grade\s*\d+\s*[-–:]?\s*/, '')
            .replace(/[^a-z0-9]+/g, '');
        // Grade and section metadata are optional. When importing from inside
        // a section, that open section is the destination and the source file
        // does not need to contain either field.
        if (activeSection && sourceSection) {
          const selectedSection = normalizeSection(activeSection.name);
          const fileSection = normalizeSection(sourceSection);
          if (selectedSection !== fileSection) {
            throw new Error(
              'This E-Class Record is labelled ' +
                sourceSection +
                '. You currently opened ' +
                activeSection.name +
                '. Open the intended section before importing.'
            );
          }
        }
        if (
          activeSection &&
          sourceGrade &&
          /^grade\s*\d+/i.test(activeSection.name)
        ) {
          const selectedGrade =
            activeSection.name.match(/^grade\s*(\d+)/i)?.[1];
          if (selectedGrade && selectedGrade !== sourceGrade) {
            throw new Error(
              'This file is labelled Grade ' +
                sourceGrade +
                '. You currently opened ' +
                activeSection.name +
                '.'
            );
          }
        }
        const range = XLSX.utils.decode_range(inputSheet['!ref'] || 'A1:N60');
        const destinationSection =
          activeSection?.name ||
          sections.find(
            section =>
              sourceSection &&
              normalizeSection(section.name) === normalizeSection(sourceSection)
          )?.name ||
          sourceSection;
        if (!destinationSection) {
          throw new Error(
            'Open the section where these learners should be enrolled, then import the file. The Excel file does not need a section name.'
          );
        }
        const dataRows: string[][] = [];
        const addNames = (column: number, learnerSex: string) => {
          for (let rowIndex = 10; rowIndex <= range.e.r; rowIndex++) {
            const address = XLSX.utils.encode_cell({ r: rowIndex, c: column });
            const cell = inputSheet[address];
            const learnerName = String(cell?.w ?? cell?.v ?? '').trim();
            if (!learnerName) continue;
            if (/^(male|female|learners'? names|name)$/i.test(learnerName))
              continue;
            dataRows.push([learnerName, learnerSex, destinationSection]);
          }
        };
        addNames(10, 'Male');
        addNames(13, 'Female');
        if (!dataRows.length) {
          throw new Error(
            'I found the E-Class Record INPUT DATA sheet, but no learner names were found in columns K (Male) or N (Female).'
          );
        }
        setImportPreview({
          headers: ['Learner Name', 'Sex', 'Section'],
          rows: dataRows,
          nameCol: 0,
          sexCol: 1,
          sectionCol: 2,
          defaultSection: destinationSection,
          fileName: file.name,
        });
        return;
      }

      // Standard Excel/CSV masterlist fallback.
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!firstSheet)
        throw new Error('The selected file has no readable worksheet.');
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(firstSheet, {
        header: 1,
        defval: '',
        raw: false,
      });
      if (!matrix.length) throw new Error('No rows were found in this file.');
      const keyword = (value: unknown) =>
        String(value ?? '')
          .trim()
          .toLowerCase();
      // Support simple two-column class lists headed Male/Boys and Female/Girls.
      // The active section supplies the class; neither grade nor section columns are needed.
      const normalizedHeader = (value: unknown) =>
        keyword(value).replace(/[^a-z]/g, '');
      let groupedHeaderIndex = -1;
      let maleColumn = -1;
      let femaleColumn = -1;
      matrix.slice(0, 20).forEach((row, rowIndex) => {
        const values = (row || []).map(normalizedHeader);
        const m = values.findIndex(value =>
          ['male', 'boys', 'boy', 'malenames', 'boysnames'].includes(value)
        );
        const f = values.findIndex(value =>
          ['female', 'girls', 'girl', 'femalenames', 'girlsnames'].includes(
            value
          )
        );
        if (m >= 0 && f >= 0 && m !== f) {
          groupedHeaderIndex = rowIndex;
          maleColumn = m;
          femaleColumn = f;
        }
      });
      if (groupedHeaderIndex >= 0) {
        const groupedRows: string[][] = [];
        for (const row of matrix.slice(groupedHeaderIndex + 1)) {
          const maleName = String((row || [])[maleColumn] ?? '').trim();
          const femaleName = String((row || [])[femaleColumn] ?? '').trim();
          if (maleName)
            groupedRows.push([maleName, 'Male', activeSection?.name || '']);
          if (femaleName)
            groupedRows.push([femaleName, 'Female', activeSection?.name || '']);
        }
        if (!groupedRows.length)
          throw new Error(
            'Male and Female headings were found, but no learner names were listed below them.'
          );
        if (!activeSection)
          throw new Error(
            'Open the section where these learners should be enrolled before importing. The file can contain only Male and Female name lists.'
          );
        setImportPreview({
          headers: ['Learner Name', 'Sex', 'Section'],
          rows: groupedRows,
          nameCol: 0,
          sexCol: 1,
          sectionCol: 2,
          defaultSection: activeSection.name,
          fileName: file.name,
        });
        return;
      }
      const headerTerms = [
        'name',
        'learner',
        'student',
        'pupil',
        'sex',
        'gender',
        'section',
        'class',
        'grade',
      ];
      let headerIndex = -1;
      let bestScore = 0;
      matrix.slice(0, 12).forEach((row, index) => {
        const score = (row || []).filter(cell =>
          headerTerms.some(term => keyword(cell).includes(term))
        ).length;
        if (score > bestScore) {
          bestScore = score;
          headerIndex = index;
        }
      });
      const hasHeader = headerIndex >= 0 && bestScore > 0;
      const rawHeaders = hasHeader
        ? matrix[headerIndex] || []
        : matrix[0] || [];
      const width = Math.max(1, ...matrix.map(row => (row || []).length));
      const headers = Array.from({ length: width }, (_, index) => {
        const value = String(rawHeaders[index] ?? '').trim();
        return value || 'Column ' + (index + 1);
      });
      const findColumn = (terms: string[]) =>
        headers.findIndex(header =>
          terms.some(term => header.toLowerCase().includes(term))
        );
      const nameCol = findColumn([
        'learner name',
        'student name',
        'pupil name',
        'full name',
        'name',
      ]);
      if (hasHeader && nameCol < 0)
        throw new Error(
          'I could not identify a Name column. Please use a column heading such as Learner Name or Student Name.'
        );
      const dataRows = matrix
        .slice(hasHeader ? headerIndex + 1 : 0)
        .map(row =>
          Array.from({ length: width }, (_, index) =>
            String((row || [])[index] ?? '').trim()
          )
        )
        .filter(
          row => row.some(Boolean) && Boolean(row[nameCol >= 0 ? nameCol : 0])
        );
      if (!dataRows.length)
        throw new Error(
          'No learner names were found. Check that the file has a name column and data rows.'
        );
      setImportPreview({
        headers,
        rows: dataRows,
        nameCol: nameCol >= 0 ? nameCol : 0,
        sexCol: findColumn(['sex', 'gender']),
        sectionCol: findColumn(['section', 'class']),
        defaultSection: activeSection?.name || sections[0]?.name || '',
        fileName: file.name,
      });
    } catch (error) {
      setImportError(
        error instanceof Error
          ? error.message
          : 'Unable to read this masterlist.'
      );
    } finally {
      setImportBusy(false);
      if (importFileRef.current) importFileRef.current.value = '';
    }
  };
  const updateImportMapping = (
    field: 'nameCol' | 'sexCol' | 'sectionCol',
    value: string
  ) => {
    setImportPreview(current =>
      current ? { ...current, [field]: Number(value) } : current
    );
  };
  const confirmMasterlistImport = () => {
    if (!importPreview) return;
    const imported: Learner[] = [];
    let skipped = 0;
    importPreview.rows.forEach(row => {
      const learnerName = String(row[importPreview.nameCol] || '').trim();
      if (!learnerName) {
        skipped++;
        return;
      }
      const rawSex =
        importPreview.sexCol >= 0
          ? String(row[importPreview.sexCol] || '')
              .trim()
              .toLowerCase()
          : '';
      const learnerSex =
        rawSex === 'm' || rawSex === 'male'
          ? 'Male'
          : rawSex === 'f' || rawSex === 'female'
            ? 'Female'
            : undefined;
      const sectionValue =
        importPreview.sectionCol >= 0
          ? String(row[importPreview.sectionCol] || '').trim()
          : '';
      const matchedSection = sections.find(
        section => section.name.toLowerCase() === sectionValue.toLowerCase()
      );
      const learnerSection =
        activeSection?.name ||
        matchedSection?.name ||
        importPreview.defaultSection;
      if (!learnerSection) {
        skipped++;
        return;
      }
      const duplicate = [...learners, ...imported].some(
        existing =>
          existing.name.trim().toLowerCase() === learnerName.toLowerCase() &&
          existing.className.trim().toLowerCase() ===
            learnerSection.toLowerCase()
      );
      if (duplicate) {
        skipped++;
        return;
      }
      const importedAt = new Date().toISOString();
      const sectionAlreadyHasLearners = learners.some(
        existing => existing.className.trim().toLowerCase() === learnerSection.toLowerCase()
      );
      const schoolYearStartForImport = Number(
        String(sf2SchoolYear || '').match(/\d{4}/)?.[0] ||
          new Date(importedAt).getFullYear()
      );
      imported.push({
        id: makeId(),
        name: learnerName,
        className: learnerSection,
        photo: '',
        sex: learnerSex,
        createdAt: importedAt,
        enrollmentStatus: sectionAlreadyHasLearners ? 'late' : 'original',
        enrollmentDate: sectionAlreadyHasLearners
          ? importedAt.slice(0, 10)
          : schoolYearStartForImport + '-06-01',
      });
    });
    if (!imported.length) {
      setImportError(
        'No new learners were imported. Check the name and section columns, or create the section first.'
      );
      return;
    }
    setLearners(previous => [...imported, ...previous]);
    setImportPreview(null);
    setImportError('');
    window.alert(
      imported.length +
        ' learner(s) imported into ' +
        (activeSection?.name || importPreview.defaultSection || 'the selected section') +
        '. ' +
        skipped +
        ' row(s) skipped because of duplicates, blank names, or missing sections.' +
        '\\n\\nREMINDER: Review this section’s masterlist and tag learners, as applicable, as Late Enrolled, Trans-in, Trans-out, Drop-out, or NLS (No Longer in School). Set the correct effective date for each tagged learner. This reminder appears after every successful masterlist upload.'
    );
  };
  const saveLearner = () => {
    if (!name.trim()) return;
    const learnerSection = activeSection?.name || className.trim();
    const createdAt = new Date().toISOString();
    const sectionAlreadyHasLearners = learners.some(
      existing => existing.className.trim().toLowerCase() === learnerSection.toLowerCase()
    );
    const learner: Learner = {
      id: makeId(),
      name: name.trim(),
      className: learnerSection,
      photo,
      sex,
      createdAt,
      enrollmentStatus: sectionAlreadyHasLearners ? 'late' : 'original',
      enrollmentDate: sectionAlreadyHasLearners
        ? createdAt.slice(0, 10)
        : Number(String(sf2SchoolYear || '').match(/\d{4}/)?.[0] || new Date(createdAt).getFullYear()) + '-06-01',
    };
    setLearners(prev => [learner, ...prev]);
    resetForm();
  };
  const saveReplacementPhoto = () => {
    if (!editingPhotoLearner || !replacementPhoto) return;
    setLearners(previous =>
      previous.map(learner =>
        learner.id === editingPhotoLearner.id
          ? { ...learner, photo: replacementPhoto }
          : learner
      )
    );
    setEditingPhotoLearner(current =>
      current ? { ...current, photo: replacementPhoto } : null
    );
    setReplacementPhoto('');
  };
  const closePhotoViewer = () => {
    setEditingPhotoLearner(null);
    setReplacementPhoto('');
    if (editPhotoRef.current) editPhotoRef.current.value = '';
  };
  const deleteLearner = (id: string) => {
    if (
      !window.confirm(
        'Delete this learner profile? Existing attendance records will be kept.'
      )
    )
      return;
    setLearners(prev => prev.filter(l => l.id !== id));
  };
  const exportSF2 = async () => {
    if (!sf2Section) {
      window.alert('Choose a section first.');
      return;
    }
    const missingSex = learners.filter(
      learner => learner.className === sf2Section && !learner.sex
    );
    if (missingSex.length) {
      window.alert(
        'Please set Male or Female for: ' +
          missingSex.map(item => item.name).join(', ')
      );
      return;
    }
    setSf2Busy(true);
    try {
      const response = await fetch('./resources/form2-new-template.xlsx');
      if (!response.ok) {
        throw new Error('The uploaded original automated SF2 template could not be loaded.');
      }
      const buffer = await response.arrayBuffer();
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);
      // The uploaded workbook already contains the June-April monthly sheets.
      // Match those existing sheets and never create, delete, rename, or reorder them.
      const schoolYearStart = Number(
        String(sf2SchoolYear || '').match(/\d{4}/)?.[0] ||
          new Date(recordDate + 'T12:00:00').getFullYear()
      );
      const monthlySheets = new Map<number, ExcelJS.Worksheet>();
      const usedSheets = new Set<ExcelJS.Worksheet>();
      for (let monthOffset = 0; monthOffset < 11; monthOffset++) {
        const monthDate = new Date(schoolYearStart, 5 + monthOffset, 1, 12);
        const monthName = monthDate.toLocaleString('en-US', { month: 'long' }).toUpperCase();
        const monthShort = monthDate.toLocaleString('en-US', { month: 'short' }).toUpperCase();
        const sheet = workbook.worksheets.find(candidate => {
          const nameToken = candidate.name.toUpperCase().replace(/[^A-Z]/g, '');
          const headerValue = candidate.getCell('AA6').value;
          const headerToken = typeof headerValue === 'string'
            ? headerValue.toUpperCase().replace(/[^A-Z]/g, '')
            : '';
          return [nameToken, headerToken].some(token =>
            token === monthName || token === monthShort || token.startsWith(monthShort)
          );
        });
        if (!sheet || usedSheets.has(sheet)) {
          throw new Error(
            'The uploaded June-April workbook must contain one existing worksheet for ' +
            monthName + '. No worksheets were added, deleted, renamed, or duplicated.'
          );
        }
        monthlySheets.set(monthOffset, sheet);
        usedSheets.add(sheet);
      }
      const baseline = JSON.parse(localStorage.getItem(baselineKey) || '[]') as Array<{
        id: string; className: string; sex?: string;
      }>;
      const baselineIds = new Set(
        baseline.filter(item => item.className === sf2Section).map(item => item.id)
      );
      const schoolYearFirstDay = schoolYearStart + '-06-01';
      const getEnrollmentDate = (learner: Learner) =>
        baselineIds.has(learner.id) || (!learner.enrollmentStatus || learner.enrollmentStatus === 'original')
          ? schoolYearFirstDay
          : learner.enrollmentDate || learner.createdAt.slice(0, 10);
      const sectionLearners = learners.filter(learner => learner.className === sf2Section);
      const males = sectionLearners.filter(learner => learner.sex === 'Male')
        .sort((a, b) => a.name.localeCompare(b.name));
      const females = sectionLearners.filter(learner => learner.sex === 'Female')
        .sort((a, b) => a.name.localeCompare(b.name));
      const firstFriday = new Date(schoolYearStart, 5, 1, 12);
      while (firstFriday.getDay() !== 5) firstFriday.setDate(firstFriday.getDate() + 1);
      const firstFridayKey = [
        firstFriday.getFullYear(),
        String(firstFriday.getMonth() + 1).padStart(2, '0'),
        String(firstFriday.getDate()).padStart(2, '0'),
      ].join('-');
      const enrolledAsOfFirstFriday = sectionLearners.filter(learner =>
        getEnrollmentDate(learner) <= firstFridayKey &&
        (!learner.transferOutDate || learner.transferOutDate > firstFridayKey)
      );
      const maleEnrollmentAsOfFirstFriday = enrolledAsOfFirstFriday.filter(
        learner => learner.sex === 'Male'
      ).length;
      const femaleEnrollmentAsOfFirstFriday = enrolledAsOfFirstFriday.filter(
        learner => learner.sex === 'Female'
      ).length;
      if (males.length > 50 || females.length > 50) {
        throw new Error('The original SF2 template supports up to 50 male and 50 female learners.');
      }
      // Snapshot every formula in the original workbook before writing any input.
      const formulaSnapshot = new Map<string, string>();
      const formulaDescriptor = (cell: ExcelJS.Cell): string | null => {
        const value = cell.value as unknown;
        const model = cell.model as unknown as {
          formula?: string;
          sharedFormula?: string;
          arrayFormula?: string;
        };
        if (value && typeof value === 'object' &&
          ('formula' in value || 'sharedFormula' in value || 'arrayFormula' in value)) {
          return JSON.stringify(value);
        }
        if (typeof value === 'string' && value.startsWith('=')) return value;
        if (model?.formula || model?.sharedFormula || model?.arrayFormula) {
          return JSON.stringify({
            formula: model.formula,
            sharedFormula: model.sharedFormula,
            arrayFormula: model.arrayFormula,
          });
        }
        return null;
      };
      for (const originalSheet of workbook.worksheets) {
        for (let rowNumber = 1; rowNumber <= originalSheet.rowCount; rowNumber++) {
          const row = originalSheet.getRow(rowNumber);
          for (let columnNumber = 1; columnNumber <= originalSheet.columnCount; columnNumber++) {
            const cell = row.getCell(columnNumber);
            const formula = formulaDescriptor(cell);
            if (formula !== null) {
              formulaSnapshot.set(originalSheet.name + '!' + cell.address, formula);
            }
          }
        }
      }
      // Cell writes are collected and applied directly to the template's XML so that
      // every formula, shared formula, style and print setting stays byte-for-byte intact.
      const pendingWrites: Array<{ sheet: string; address: string; value: string | number | null }> = [];
      const letterColumn = (letters: string) =>
        letters.split('').reduce((total, ch) => total * 26 + ch.charCodeAt(0) - 64, 0);
      const findSchoolDaysCell = (sheet: ExcelJS.Worksheet): string => {
        for (let r = 1; r <= sheet.rowCount; r++) {
          const labelRow = sheet.getRow(r);
          for (let c = 1; c <= sheet.columnCount; c++) {
            if (!/no\.?\s*of\s*days\s*of\s*classes/i.test(templateValue(labelRow.getCell(c)))) continue;
            for (let next = c + 1; next <= sheet.columnCount; next++) {
              const target = labelRow.getCell(next);
              const raw = target.value as unknown;
              if (typeof raw === 'number') return target.address;
              if (raw && typeof raw === 'object' && 'formula' in raw) {
                const text = String((raw as { formula?: string }).formula || '').replace(/^=/, '').trim();
                const link = /^\$?([A-Z]{1,3})\$?(\d+)$/.exec(text);
                return link ? link[1] + link[2] : target.address;
              }
            }
          }
        }
        return 'AQ9';
      };
      const patchWorkbookXml = async (
        source: ArrayBuffer,
        writes: Array<{ sheet: string; address: string; value: string | number | null }>
      ) => {
        const zip = await JSZip.loadAsync(source);
        const parser = new DOMParser();
        const serializer = new XMLSerializer();
        const readXml = async (path: string) => {
          const file = zip.file(path);
          if (!file) throw new Error('Template part missing: ' + path);
          return parser.parseFromString(await file.async('string'), 'application/xml');
        };
        const writeXml = (path: string, doc: Document) => {
          zip.file(
            path,
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' +
              serializer.serializeToString(doc).replace(/^<\?xml[^>]*\?>\s*/, '')
          );
        };
        const workbookDoc = await readXml('xl/workbook.xml');
        const relsDoc = await readXml('xl/_rels/workbook.xml.rels');
        const targets = new Map<string, string>();
        Array.from(relsDoc.getElementsByTagName('Relationship')).forEach(rel => {
          targets.set(rel.getAttribute('Id') || '', rel.getAttribute('Target') || '');
        });
        const sheetPaths = new Map<string, string>();
        Array.from(workbookDoc.getElementsByTagName('sheet')).forEach(sheetNode => {
          const target = targets.get(sheetNode.getAttribute('r:id') || '') || '';
          sheetPaths.set(
            sheetNode.getAttribute('name') || '',
            target.startsWith('/') ? target.slice(1) : 'xl/' + target
          );
        });
        const bySheet = new Map<string, typeof writes>();
        writes.forEach(item => {
          const list = bySheet.get(item.sheet) || [];
          list.push(item);
          bySheet.set(item.sheet, list);
        });
        for (const [sheetName, items] of bySheet) {
          const path = sheetPaths.get(sheetName);
          if (!path) throw new Error('Worksheet not found in template: ' + sheetName);
          const doc = await readXml(path);
          const ns = doc.documentElement.namespaceURI;
          const sheetData = doc.getElementsByTagName('sheetData')[0];
          const rowMap = new Map<number, Element>();
          Array.from(sheetData.children).forEach(rowNode =>
            rowMap.set(Number(rowNode.getAttribute('r')), rowNode)
          );
          for (const item of items) {
            const parts = /^([A-Z]+)(\d+)$/.exec(item.address);
            if (!parts) continue;
            const rowNumber = Number(parts[2]);
            const colNumber = letterColumn(parts[1]);
            let rowNode = rowMap.get(rowNumber);
            if (!rowNode) {
              rowNode = doc.createElementNS(ns, 'row');
              rowNode.setAttribute('r', String(rowNumber));
              const afterRow = Array.from(sheetData.children).find(
                node => Number(node.getAttribute('r')) > rowNumber
              );
              sheetData.insertBefore(rowNode, afterRow || null);
              rowMap.set(rowNumber, rowNode);
            }
            let cellNode = Array.from(rowNode.children).find(
              node => node.getAttribute('r') === item.address
            );
            if (!cellNode) {
              cellNode = doc.createElementNS(ns, 'c');
              cellNode.setAttribute('r', item.address);
              const afterCell = Array.from(rowNode.children).find(
                node => letterColumn((node.getAttribute('r') || '').replace(/\d+/g, '')) > colNumber
              );
              rowNode.insertBefore(cellNode, afterCell || null);
            }
            if (cellNode.getElementsByTagName('f').length) {
              throw new Error(
                'Export stopped safely: ' + sheetName + '!' + item.address +
                ' contains an original formula. Formula cells cannot be edited.'
              );
            }
            while (cellNode.firstChild) cellNode.removeChild(cellNode.firstChild);
            cellNode.removeAttribute('t');
            if (typeof item.value === 'number') {
              const valueNode = doc.createElementNS(ns, 'v');
              valueNode.textContent = String(item.value);
              cellNode.appendChild(valueNode);
            } else if (item.value !== null && item.value !== '') {
              cellNode.setAttribute('t', 'inlineStr');
              const inlineNode = doc.createElementNS(ns, 'is');
              const textNode = doc.createElementNS(ns, 't');
              textNode.setAttributeNS('http://www.w3.org/XML/1998/namespace', 'xml:space', 'preserve');
              textNode.textContent = item.value;
              inlineNode.appendChild(textNode);
              cellNode.appendChild(inlineNode);
            }
          }
          // Drop stale cached results of the untouched formulas so Excel / WPS recompute them.
          Array.from(doc.getElementsByTagName('f')).forEach(formulaNode => {
            const holder = formulaNode.parentNode as Element | null;
            if (!holder) return;
            Array.from(holder.getElementsByTagName('v')).forEach(valueNode =>
              holder.removeChild(valueNode)
            );
            holder.removeAttribute('t');
          });
          writeXml(path, doc);
        }
        // Ask Excel / WPS to recalculate the untouched formulas when the file is opened.
        const calc = workbookDoc.getElementsByTagName('calcPr')[0];
        if (calc) {
          calc.setAttribute('fullCalcOnLoad', '1');
        } else {
          const calcNode = workbookDoc.createElementNS(workbookDoc.documentElement.namespaceURI, 'calcPr');
          calcNode.setAttribute('fullCalcOnLoad', '1');
          const anchor =
            workbookDoc.getElementsByTagName('definedNames')[0] ||
            workbookDoc.getElementsByTagName('sheets')[0];
          anchor.parentNode?.insertBefore(calcNode, anchor.nextSibling);
        }
        writeXml('xl/workbook.xml', workbookDoc);
        return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' });
      };
      const setInputCell = (cell: ExcelJS.Cell, value: string | number | null) => {
        if (formulaDescriptor(cell) !== null) {
          throw new Error(
            'Export stopped safely: ' + cell.worksheet.name + '!' + cell.address +
            ' contains an original formula. Formula cells cannot be edited.'
          );
        }
        pendingWrites.push({ sheet: cell.worksheet.name, address: cell.address, value });
      };
      const templateValue = (cell: ExcelJS.Cell) => {
        const value = cell.value;
        if (typeof value === 'string' || typeof value === 'number') return String(value).trim();
        if (value && typeof value === 'object' && 'richText' in value) {
          return (value as { richText: Array<{ text: string }> }).richText
            .map(part => part.text).join('').trim();
        }
        return '';
      };
      // Build the Form 2 roster directly from the selected section in the app.
      // The template's sample learner names must never determine the exported roster.
      const rowLearner = new Map<number, Learner>();
      males.forEach((learner, index) => rowLearner.set(13 + index, learner));
      females.forEach((learner, index) => rowLearner.set(64 + index, learner));
      for (let monthOffset = 0; monthOffset < 11; monthOffset++) {
        const monthDate = new Date(schoolYearStart, 5 + monthOffset, 1, 12);
        const year = monthDate.getFullYear();
        const month = monthDate.getMonth();
        const monthName = monthDate.toLocaleString('en-US', { month: 'long' }).toUpperCase();
        const sheet = monthlySheets.get(monthOffset);
        if (!sheet) throw new Error('Missing existing worksheet for ' + monthName + '.');
        // Only the approved identifying fields and month/date headings are updated.
        setInputCell(sheet.getCell('G6'), sf2SchoolId);
        setInputCell(sheet.getCell('N6'), sf2SchoolYear || year + '-' + (year + 1));
        setInputCell(sheet.getCell('AA6'), monthName);
        setInputCell(sheet.getCell('G7'), sf2SchoolName);
        setInputCell(sheet.getCell('AA7'), sf2Grade || sf2Section.match(/grade\s*(\d+)/i)?.[1] || '');
        setInputCell(sheet.getCell('AF7'), sf2Section);
        // Write the selected month's school-day total into the actual Form 2 field.
        // June keeps its configured 16; other months use their month-specific count.
        const monthKey = year + '-' + String(month + 1).padStart(2, '0');
        const schoolDaysForThisMonth = getSchoolDaysForMonth(monthKey);
        setInputCell(sheet.getCell(findSchoolDaysCell(sheet)), schoolDaysForThisMonth);
        // The original AJ117 formula links to AQ9; preserve it unchanged.
        setInputCell(
          sheet.getCell('AK119'),
          sf2EnrollMale.trim() !== '' && Number.isFinite(Number(sf2EnrollMale))
            ? Math.max(0, Math.floor(Number(sf2EnrollMale)))
            : maleEnrollmentAsOfFirstFriday
        );
        setInputCell(
          sheet.getCell('AL119'),
          sf2EnrollFemale.trim() !== '' && Number.isFinite(Number(sf2EnrollFemale))
            ? Math.max(0, Math.floor(Number(sf2EnrollFemale)))
            : femaleEnrollmentAsOfFirstFriday
        );
        // AM119 remains the original formula that totals male and female enrollment.
        // Replace the template roster with the current app roster for this section.
        // Clear unused name rows so no names from the sample workbook remain.
        for (let index = 0; index < 50; index++) {
          const maleRow = 13 + index;
          const femaleRow = 64 + index;
          const male = males[index];
          const female = females[index];
          setInputCell(sheet.getCell('B' + maleRow), male ? male.name.trim() : null);
          setInputCell(sheet.getCell('B' + femaleRow), female ? female.name.trim() : null);
          const learnerRemark = (learner: Learner | undefined) => {
            if (!learner) return null;
            if (learner.enrollmentStatus === 'nls' || learner.enrollmentStatus === 'drop-out') {
              return learner.nlsReasonCode ? 'NLS - ' + learner.nlsReasonCode : 'NLS';
            }
            if (learner.enrollmentStatus === 'trans-in') {
              return 'Transferred In' + (learner.transferSchoolName ? ' - ' + learner.transferSchoolName : '');
            }
            if (learner.enrollmentStatus === 'trans-out') {
              return 'Transferred Out' + (learner.transferSchoolName ? ' - ' + learner.transferSchoolName : '');
            }
            return null;
          };
          setInputCell(sheet.getCell('AH' + maleRow), learnerRemark(male));
          setInputCell(sheet.getCell('AH' + femaleRow), learnerRemark(female));
        }
        const signatureLabels = [
          { match: /signature of adviser/i, name: sf2AdviserName },
          { match: /signature of school head/i, name: sf2SchoolHeadName },
        ];
        for (let rowNumber = 1; rowNumber <= sheet.rowCount; rowNumber++) {
          for (let columnNumber = 1; columnNumber <= sheet.columnCount; columnNumber++) {
            const cell = sheet.getRow(rowNumber).getCell(columnNumber);
            const raw = cell.value;
            const label = typeof raw === 'string' || typeof raw === 'number'
              ? String(raw)
              : raw && typeof raw === 'object' && 'richText' in raw
                ? (raw as { richText: Array<{ text: string }> }).richText.map(part => part.text).join('')
                : '';
            const signature = signatureLabels.find(item => signatureLabels.length && item.match.test(label));
            if (signature) {
              setInputCell(
                sheet.getRow(Math.max(1, rowNumber - 1)).getCell(columnNumber),
                signature.name.trim()
              );
            }
          }
        }
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        const lastDay = schoolYearStart === 2026 && year === 2027 && month === 3
          ? 8 : daysInMonth;
        const calendarDates: string[] = [];
        for (let day = 1; day <= lastDay; day++) {
          const date = new Date(year, month, day);
          const dateKey = [year, String(month + 1).padStart(2, '0'), String(day).padStart(2, '0')].join('-');
          if (date.getDay() !== 0 && date.getDay() !== 6 && !isHoliday(dateKey)) {
            calendarDates.push(dateKey);
          }
        }
        for (let index = 0; index < 25; index++) {
          const col = 7 + index;
          const dateKey = calendarDates[index];
          const headerDate = sheet.getRow(10).getCell(col);
          const headerDay = sheet.getRow(11).getCell(col);
          setInputCell(headerDate, dateKey ? new Date(dateKey + 'T12:00:00').getDate() : null);
          setInputCell(
            headerDay,
            dateKey
              ? new Date(dateKey + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()
              : null
          );
          for (const row of [...Array(50)].map((_, i) => 13 + i).concat([...Array(50)].map((_, i) => 64 + i))) {
            const cell = sheet.getRow(row).getCell(col);
            // Daily attendance cells only: blank=Present, X=Absent, H=Half-day.
            setInputCell(cell, null);
            if (!dateKey) continue;
            const learner = rowLearner.get(row);
            if (!learner) continue;
            const activeOnDate = getEnrollmentDate(learner) <= dateKey &&
              (!learner.transferOutDate || dateKey < learner.transferOutDate);
            if (!activeOnDate) continue;
            // Dates before first app use have no scans; only marks entered in the
            // virtual attendance record appear there (otherwise blank = Present).
            const dayRecords = attendance.filter(item => item.learnerId === learner.id && item.date === dateKey);
            // Whole-day manual marks have no session; Option 2 AM/PM marks carry one.
            const manualMark = dayRecords.find(item => item.manualMark && !item.session)?.manualMark;
            const scans = dayRecords.filter(item => !item.manualMark);
            let mark = '';
            if (manualMark) mark = manualMark === 'P' ? '' : manualMark;
            else {
              const learnerSection = sections.find(section => section.name === learner.className);
              const mode = learnerSection?.attendanceMode || attendanceMode;
              // If the section took attendance that day, a learner with no scan
              // is absent (X). If nobody in the section has a record for the day,
              // attendance was not checked and every learner stays Present (blank).
              // Today counts as closed from 6 PM onward.
              const finalized =
                isSectionFinalizedForExport(dateKey) ||
                dateKey < today() ||
                (dateKey === today() && new Date().getHours() >= 17);
              if (mode === 'whole-day') {
                mark = !finalized || scans.length
                  ? ''
                  : sectionAttendanceTaken(dateKey, sf2Section)
                    ? 'X'
                    : '';
              } else {
                // A manual AM/PM mark from the virtual record decides that session.
                // Otherwise a scan means present, and a missing scan is absent only
                // when the day is closed and the section checked that session.
                const missedSession = (session: 'AM' | 'PM') => {
                  const sessionMark = dayRecords.find(
                    item => item.manualMark && item.session === session
                  )?.manualMark;
                  if (sessionMark) return sessionMark === 'X';
                  if (scans.some(item => item.session === session)) return false;
                  return finalized && sectionAttendanceTaken(dateKey, sf2Section, session);
                };
                const missedAM = missedSession('AM');
                // If the section recorded no afternoon attendance, PM copies the AM
                // record once the day is closed (after 6 PM or on later days).
                const pmRecorded =
                  dayRecords.some(item => item.session === 'PM') ||
                  sectionAttendanceTaken(dateKey, sf2Section, 'PM');
                // PM copies AM only from 5 PM (or on later days), never earlier,
                // even if the day was finalized.
                const pmCopyReady =
                  dateKey < today() || (dateKey === today() && new Date().getHours() >= 17);
                const missedPM = pmRecorded || !pmCopyReady ? missedSession('PM') : missedAM;
                mark = missedAM && missedPM ? 'X' : missedAM || missedPM ? 'H' : '';
              }
            }
            if (mark === 'X' || mark === 'H') setInputCell(cell, mark);
          }
        }
      }
      // Verify that every original formula remains present and unchanged.
      for (const checkSheet of workbook.worksheets) {
        for (let rowNumber = 1; rowNumber <= checkSheet.rowCount; rowNumber++) {
          const row = checkSheet.getRow(rowNumber);
          for (let columnNumber = 1; columnNumber <= checkSheet.columnCount; columnNumber++) {
            const cell = row.getCell(columnNumber);
            const key = checkSheet.name + '!' + cell.address;
            const originalFormula = formulaSnapshot.get(key);
            if (originalFormula !== undefined && formulaDescriptor(cell) !== originalFormula) {
              throw new Error('Export stopped: original formula changed at ' + key + '.');
            }
          }
        }
      }
      if (formulaSnapshot.size === 0) {
        throw new Error('Export stopped because no formulas were detected in the original workbook.');
      }
      const output = await patchWorkbookXml(buffer, pendingWrites);
      const blob = new Blob([output], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'SF2-' + sf2Section.replace(/[^a-z0-9]+/gi, '-') + '-' +
        schoolYearStart + '-' + (schoolYearStart + 1) + '.xlsx';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      window.alert(error instanceof Error ? error.message : 'Unable to export Form 2.');
    } finally {
      setSf2Busy(false);
    }
  };

  const obsoleteExportSF2 = async () => {
    if (!sf2Section) {
      window.alert('Choose a section first.');
      return;
    }
    const missingSex = learners.filter(
      learner => learner.className === sf2Section && !learner.sex
    );
    if (missingSex.length) {
      window.alert(
        'Please set Male or Female for: ' +
          missingSex.map(item => item.name).join(', ')
      );
      return;
    }
    setSf2Busy(true);
    try {
      const response = await fetch('./resources/form2-template.xlsx');
      if (!response.ok)
        throw new Error('The official Form 2 template could not be loaded.');
      const buffer = await response.arrayBuffer();
      const workbook = new ExcelJS.Workbook();
      await workbook.xlsx.load(buffer);
      let sheet = workbook.getWorksheet('JUN') || workbook.worksheets[0];
      if (!sheet) throw new Error('The Form 2 template has no worksheet.');
      const templateWorkbook = new ExcelJS.Workbook();
      await templateWorkbook.xlsx.load(buffer);
      const templateSheet =
        templateWorkbook.getWorksheet('JUN') || templateWorkbook.worksheets[0];
      if (!templateSheet)
        throw new Error('The June Form 2 template could not be read.');
      const cloneTemplateSheet = (
        source: ExcelJS.Worksheet,
        targetName: string
      ) => {
        const target = workbook.addWorksheet(targetName);
        target.properties = structuredClone(source.properties);
        target.pageSetup = structuredClone(source.pageSetup);
        target.headerFooter = structuredClone(source.headerFooter);
        target.views = structuredClone(source.views);
        target.state = source.state;
        target.columns = source.columns.map(column => ({
          key: column.key,
          width: column.width,
          hidden: column.hidden,
          outlineLevel: column.outlineLevel,
          style: structuredClone(column.style || {}),
        }));
        for (let rowNumber = 1; rowNumber <= source.rowCount; rowNumber++) {
          const sourceRow = source.getRow(rowNumber);
          const targetRow = target.getRow(rowNumber);
          targetRow.height = sourceRow.height;
          targetRow.hidden = sourceRow.hidden;
          targetRow.outlineLevel = sourceRow.outlineLevel;
          for (
            let columnNumber = 1;
            columnNumber <= source.columnCount;
            columnNumber++
          ) {
            const sourceCell = sourceRow.getCell(columnNumber);
            const targetCell = targetRow.getCell(columnNumber);
            if (sourceCell.value !== null && sourceCell.value !== undefined) {
              targetCell.value = structuredClone(sourceCell.value);
            }
            targetCell.style = structuredClone(sourceCell.style || {});
          }
        }
        for (const mergedRange of source.model.merges || [])
          target.mergeCells(mergedRange);
        // Reapply each cell's complete style after merging so perimeter borders are not flattened.
        for (let rowNumber = 1; rowNumber <= source.rowCount; rowNumber++) {
          const sourceRow = source.getRow(rowNumber);
          const targetRow = target.getRow(rowNumber);
          for (
            let columnNumber = 1;
            columnNumber <= source.columnCount;
            columnNumber++
          ) {
            targetRow.getCell(columnNumber).style = structuredClone(
              sourceRow.getCell(columnNumber).style || {}
            );
          }
        }
        target.autoFilter = structuredClone(source.autoFilter);
        target.dataValidations.model = structuredClone(
          source.dataValidations.model
        );
        target.conditionalFormattings = structuredClone(
          source.conditionalFormattings || []
        );
        return target;
      };
      const schoolYearStart = Number(
        String(sf2SchoolYear || '').match(/\d{4}/)?.[0] ||
          new Date(recordDate + 'T12:00:00').getFullYear()
      );
      for (let monthOffset = 0; monthOffset < 11; monthOffset++) {
        const monthDate = new Date(schoolYearStart, 5 + monthOffset, 1, 12);
        const year = monthDate.getFullYear();
        const month = monthDate.getMonth();
        const monthName = monthDate
          .toLocaleString('en-US', { month: 'long' })
          .toUpperCase();
        const monthShort = monthDate
          .toLocaleString('en-US', { month: 'short' })
          .toUpperCase();
        if (monthOffset === 0) {
          sheet.name = monthShort;
        } else {
          sheet = cloneTemplateSheet(templateSheet, monthShort);
        }
        sheet.getCell('G6').value = sf2SchoolId;
        sheet.getCell('N6').value = sf2SchoolYear || year + '-' + (year + 1);
        sheet.getCell('AA6').value = monthName;
        sheet.getCell('G7').value = sf2SchoolName;
        sheet.getCell('AA7').value =
          sf2Grade || sf2Section.match(/grade\s*(\d+)/i)?.[1] || '';
        sheet.getCell('AF7').value = sf2Section;
        // Place the saved printed names in the cells immediately above the
        // matching signature captions in the official template.
        const signatureLabels = [
          { match: /signature of adviser/i, name: sf2AdviserName },
          { match: /signature of school head/i, name: sf2SchoolHeadName },
        ];
        for (let rowNumber = 1; rowNumber <= sheet.rowCount; rowNumber++) {
          const row = sheet.getRow(rowNumber);
          for (let columnNumber = 1; columnNumber <= sheet.columnCount; columnNumber++) {
            const cell = row.getCell(columnNumber);
            // Read the raw value only. ExcelJS cell.text can throw on empty cells
            // in this template because its internal formatter calls toString().
            const rawValue = cell.value;
            const labelText =
              typeof rawValue === 'string' || typeof rawValue === 'number'
                ? String(rawValue)
                : rawValue && typeof rawValue === 'object' && 'richText' in rawValue
                  ? (rawValue as { richText: Array<{ text: string }> }).richText
                      .map(part => part.text)
                      .join('')
                  : '';
            const signature = signatureLabels.find(item => item.match.test(labelText));
            if (!signature) continue;
            const nameCell = sheet.getRow(Math.max(1, rowNumber - 1)).getCell(columnNumber);
            nameCell.value = signature.name.trim();
            nameCell.alignment = {
              ...nameCell.alignment,
              horizontal: 'center',
              vertical: 'middle',
              wrapText: true,
              shrinkToFit: true,
            };
          }
        }
        const monthStartKey = [
          year,
          String(month + 1).padStart(2, '0'),
          '01',
        ].join('-');
        const monthEndKey = [
          year,
          String(month + 1).padStart(2, '0'),
          String(new Date(year, month + 1, 0).getDate()).padStart(2, '0'),
        ].join('-');
        const savedBaseline = JSON.parse(
          localStorage.getItem(baselineKey) || '[]'
        ) as Array<{ id: string; className: string; sex?: string }>;
        const baselineIdsForSection = new Set(
          savedBaseline
            .filter(item => item.className === sf2Section)
            .map(item => item.id)
        );
        const schoolYearFirstDay = schoolYearStart + '-06-01';
        // Before the teacher first started using this app, attendance was not
        // being recorded here. Treat every active learner as present on those
        // historical school days (blank Form 2 mark), never as absent.
        const isInitialSetupPresentDate = (dateKey: string) =>
          dateKey < getAppStartDate();
        // Keep attendance eligibility consistent with the original-learner roster rule.
        const getLearnerEnrollmentDate = (learner: Learner) =>
          baselineIdsForSection.has(learner.id) || (!learner.enrollmentStatus || learner.enrollmentStatus === 'original')
            ? schoolYearFirstDay
            : learner.enrollmentDate || learner.createdAt.slice(0, 10);
        const classLearners = learners.filter(learner => {
          if (learner.className !== sf2Section) return false;
          const isOriginalBaselineLearner =
            baselineIdsForSection.has(learner.id) ||
            (!learner.enrollmentStatus || learner.enrollmentStatus === 'original');
          const enrolled = isOriginalBaselineLearner
            ? schoolYearFirstDay
            : learner.enrollmentDate || learner.createdAt.slice(0, 10);
          const out = learner.transferOutDate || '';
          return enrolled <= monthEndKey && (!out || out >= monthStartKey);
        });
        const males = classLearners
          .filter(learner => learner.sex === 'Male')
          .sort((a, b) => a.name.localeCompare(b.name));
        const females = classLearners
          .filter(learner => learner.sex === 'Female')
          .sort((a, b) => a.name.localeCompare(b.name));
        for (let row = 13; row <= 62; row++)
          sheet.getCell('B' + row).value = males[row - 13]?.name || '';
        for (let row = 64; row <= 113; row++)
          sheet.getCell('B' + row).value = females[row - 64]?.name || '';
        if (males.length > 50 || females.length > 50)
          throw new Error(
            'The official SF2 template supports up to 50 male and 50 female learners.'
          );
        const schoolDates: string[] = [];
        const calendarDates: string[] = [];
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        // DepEd SY 2026-2027 ends on April 8, 2027; do not add dates beyond the school-year end.
        const lastSchoolYearDay =
          schoolYearStart === 2026 && year === 2027 && month === 3
            ? 8
            : daysInMonth;
        for (let day = 1; day <= lastSchoolYearDay; day++) {
          const date = new Date(year, month, day);
          const dateKey = [
            year,
            String(month + 1).padStart(2, '0'),
            String(day).padStart(2, '0'),
          ].join('-');
          if (date.getDay() !== 0 && date.getDay() !== 6) {
            calendarDates.push(dateKey);
            if (!isHoliday(dateKey)) schoolDates.push(dateKey);
          }
        }
        const firstCol = 7;
        for (let index = 0; index < 25; index++) {
          const col = firstCol + index;
          const dateKey = calendarDates[index];
          if (!dateKey) {
            sheet.getRow(10).getCell(col).value = null;
            sheet.getRow(11).getCell(col).value = null;
            continue;
          }
          const date = new Date(dateKey + 'T12:00:00');
          sheet.getRow(10).getCell(col).value = date.getDate();
          sheet.getRow(11).getCell(col).value = date
            .toLocaleDateString('en-US', { weekday: 'short' })
            .toUpperCase();
          if (isHoliday(dateKey)) {
            for (const learner of classLearners) {
              const row =
                learner.sex === 'Male'
                  ? 13 + males.findIndex(item => item.id === learner.id)
                  : 64 + females.findIndex(item => item.id === learner.id);
              if (row >= 13) sheet.getRow(row).getCell(col).value = '';
            }
            continue;
          }
          const finalized = isSectionFinalizedForExport(dateKey);
          for (const learner of classLearners) {
            const row =
              learner.sex === 'Male'
                ? 13 + males.findIndex(item => item.id === learner.id)
                : 64 + females.findIndex(item => item.id === learner.id);
            if (row < 13) continue;
            const dayRecords = attendance.filter(
              item => item.learnerId === learner.id && item.date === dateKey
            );
            const manualMark = dayRecords.find(item => item.manualMark)?.manualMark;
            const scans = dayRecords.filter(item => !item.manualMark);
            let mark = '';
            const enrolledOn = getLearnerEnrollmentDate(learner);
            const activeOnDate =
              enrolledOn <= dateKey &&
              (!learner.transferOutDate || dateKey < learner.transferOutDate);
            if (!activeOnDate) mark = '';
            else if (isInitialSetupPresentDate(dateKey)) mark = '';
            else if (manualMark) mark = manualMark === 'P' ? '' : manualMark;
            else {
              const learnerSection = sections.find(
                section => section.name === learner.className
              );
              const learnerMode =
                learnerSection?.attendanceMode || attendanceMode;
              if (learnerMode === 'whole-day') {
                // Blank means present by default. Only an explicit manual X is absent.
                mark = scans.length > 0 ? '' : '';
              } else {
                // Blank means present; one attended session is H.
                // No scan alone must never create an automatic X.
                const presentAM = scans.some(item => item.session === 'AM');
                const presentPM = scans.some(item => item.session === 'PM');
                if (presentAM && presentPM) mark = '';
                else if (presentAM || presentPM) mark = 'H';
                else mark = '';
              }
            }
            sheet.getRow(row).getCell(col).value = mark;
          }
        }
        // Write transfer notes to the top-left cell of the merged AH:AI remarks area.
        for (const learner of classLearners) {
          const learnerIndex =
            learner.sex === 'Male'
              ? males.findIndex(item => item.id === learner.id)
              : females.findIndex(item => item.id === learner.id);
          if (learnerIndex < 0) continue;
          const row =
            learner.sex === 'Male' ? 13 + learnerIndex : 64 + learnerIndex;
          const transferDate =
            learner.enrollmentStatus === 'trans-out' || learner.enrollmentStatus === 'nls' || learner.enrollmentStatus === 'drop-out'
              ? learner.transferOutDate || ''
              : learner.enrollmentStatus === 'trans-in'
                ? learner.enrollmentDate || learner.createdAt.slice(0, 10)
                : '';
          const schoolName = learner.transferSchoolName?.trim() || '';
          // Preserve the template's existing outer border before changing the merged Remarks range.
          const remarksLeftBorder = sheet.getCell('AH' + row).border?.left;
          const remarksRightBorder = sheet.getCell('AM' + row).border?.right;
          const remarksTopBorder = sheet.getCell('AH' + row).border?.top;
          const remarksBottomBorder = sheet.getCell('AH' + row).border?.bottom;
          // Use the full AH:AM width for one-line transfer remarks, preserving the template's original row height.
          sheet.unMergeCells('AH' + row + ':AI' + row);
          sheet.unMergeCells('AJ' + row + ':AM' + row);
          sheet.mergeCells('AH' + row + ':AM' + row);
          // Restore only the perimeter edges so the merged Remarks cell keeps its original outline without adding inner gridlines.
          for (let col = 34; col <= 39; col++) {
            const remarksCell = sheet.getRow(row).getCell(col);
            remarksCell.border = {
              ...remarksCell.border,
              top: remarksTopBorder,
              bottom: remarksBottomBorder,
              ...(col === 34 ? { left: remarksLeftBorder } : {}),
              ...(col === 39 ? { right: remarksRightBorder } : {}),
            };
          }
          const remarksTarget = sheet.getCell('AH' + row);
          if (
            transferDate &&
            transferDate >= monthStartKey &&
            transferDate <= monthEndKey &&            (schoolName || learner.enrollmentStatus === 'nls' || learner.enrollmentStatus === 'drop-out')
          ) {
            const transferLabel =
              learner.enrollmentStatus === 'trans-in'
                ? 'Transferred In'
                : learner.enrollmentStatus === 'nls' || learner.enrollmentStatus === 'drop-out'
                  ? 'NLS'
                  : 'Transferred Out';
            remarksTarget.value = learner.enrollmentStatus === 'nls' || learner.enrollmentStatus === 'drop-out'
              ? transferLabel + (learner.nlsReasonCode ? ' - ' + learner.nlsReasonCode : '')
              : transferLabel + ' - ' + schoolName;
            remarksTarget.alignment = {
              ...remarksTarget.alignment,
              wrapText: false,
              shrinkToFit: true,
              vertical: 'middle',
              horizontal: 'center',
            };
          } else {
            remarksTarget.value = null;
          }
        }
        const monthEndRegistered = learners.filter(learner => {
          if (learner.className !== sf2Section) return false;
          const enrolled =
            learner.enrollmentDate || learner.createdAt.slice(0, 10);
          const out = learner.transferOutDate || '';
          return enrolled <= monthEndKey && (!out || out > monthEndKey);
        });
        const monthEndMale = monthEndRegistered.filter(
          learner => learner.sex === 'Male'
        ).length;
        const monthEndFemale = monthEndRegistered.filter(
          learner => learner.sex === 'Female'
        ).length;
        sheet.getCell('AK123').value = monthEndMale;
        sheet.getCell('AL123').value = monthEndFemale;
        sheet.getCell('AM123').value = monthEndMale + monthEndFemale;
        // Keep transfer summary formulas compatible with remarks that include school names.
        sheet.getCell('AK134').value = {
          formula: '=COUNTIF(AH13:AH62,"Transferred Out*")',
        };
        sheet.getCell('AL134').value = {
          formula: '=COUNTIF(AH64:AH113,"Transferred Out*")',
        };
        sheet.getCell('AM134').value = { formula: '=AK134+AL134' };
        sheet.getCell('AK136').value = {
          formula: '=COUNTIF(AH13:AH62,"Transferred In*")',
        };
        sheet.getCell('AL136').value = {
          formula: '=COUNTIF(AH64:AH113,"Transferred In*")',
        };
        sheet.getCell('AM136').value = { formula: '=AK136+AL136' };
        // AF/AG totals cover every instructional date printed in this
        // month's Form 2, from the first date through the final date column,
        // regardless of the day the file is generated. Only finalized dates
        // (or explicit manual marks) contribute a result.
        const reportThroughKey = monthEndKey;
        const elapsedSchoolDates = schoolDates;
        const schoolDays = getSchoolDaysForMonth(monthStartKey.slice(0, 7));
        sheet.getCell('AQ9').value = schoolDays;
        sheet.getCell('AJ117').value = schoolDays;
        // The template ships with hard-coded 20/20 placeholders. Replace them
        // with the saved beginning-of-school-year masterlist counts for this section.
        const originalMasterlist = JSON.parse(
          localStorage.getItem(baselineKey) || '[]'
        ) as Array<{ id: string; className: string; sex?: string }>;
        const originalIds = new Set(originalMasterlist.map(item => item.id));
        // Row 120 is the beginning-of-year enrolment baseline. Include learners
        // explicitly classified as Original masterlist, including newly added
        // sections that were not present when the first workspace snapshot was made.
        const originalSection = learners.filter(learner =>
          learner.className === sf2Section &&
          (baselineIdsForSection.has(learner.id) ||
            (!learner.enrollmentStatus || learner.enrollmentStatus === 'original') ||
            !learner.enrollmentStatus)
        );
        const originalMaleCount = originalSection.filter(
          item => item.sex === 'Male'
        ).length;
        const originalFemaleCount = originalSection.filter(
          item => item.sex === 'Female'
        ).length;
        sheet.getCell('AK119').value = originalMaleCount;
        sheet.getCell('AL119').value = originalFemaleCount;
        sheet.getCell('AM119').value = originalMaleCount + originalFemaleCount;
        sheet.getCell('AK120').value = originalMaleCount;
        sheet.getCell('AL120').value = originalFemaleCount;
        sheet.getCell('AM120').value = originalMaleCount + originalFemaleCount;
        // AF/AG must follow the official SF2 daily marks written above.
        // A blank instructional-day cell means Present; X means Absent;
        // H means half-day (0.5 Present + 0.5 Absent). Exclude dates before
        // enrollment and on/after the learner's effective transfer-out date.
        const getLearnerMonthlyTotals = (learner: Learner | undefined, row: number) => {
          const totals = { absent: 0, present: 0 };
          if (!learner) return totals;
          for (let index = 0; index < calendarDates.length; index++) {
            const dateKey = calendarDates[index];
            if (!dateKey || isHoliday(dateKey)) continue;
            const enrolledOn = getLearnerEnrollmentDate(learner);
            if (
              enrolledOn > dateKey ||
              (learner.transferOutDate && dateKey >= learner.transferOutDate)
            ) continue;
            const mark = String(sheet.getRow(row).getCell(firstCol + index).value ?? '').trim().toUpperCase();
            if (mark === 'X') totals.absent += 1;
            else if (mark === 'H') {
              totals.absent += 0.5;
              totals.present += 0.5;
            } else {
              totals.present += 1;
            }
          }
          return totals;
        };
        for (let row = 13; row <= 62; row++) {
          const learner = males[row - 13];
          const monthlyTotals = getLearnerMonthlyTotals(learner, row);
          sheet.getCell('AF' + row).value = learner ? monthlyTotals.absent : null;
          sheet.getCell('AG' + row).value = learner ? monthlyTotals.present : null;
        }
        for (let row = 64; row <= 113; row++) {
          const learner = females[row - 64];
          const monthlyTotals = getLearnerMonthlyTotals(learner, row);
          sheet.getCell('AF' + row).value = learner ? monthlyTotals.absent : null;
          sheet.getCell('AG' + row).value = learner ? monthlyTotals.present : null;
        }
        for (let col = 7; col <= 31; col++) {
          const dateKey = calendarDates[col - 7];
          const letter = sheet.getColumn(col).letter;
          if (!dateKey || isHoliday(dateKey)) {
            sheet.getCell(letter + '63').value = null;
            sheet.getCell(letter + '114').value = null;
            sheet.getCell(letter + '115').value = null;
            continue;
          }
          const maleEligible = males.filter(learner => {
            const enrolledOn = getLearnerEnrollmentDate(learner);
            return enrolledOn <= dateKey && (!learner.transferOutDate || dateKey < learner.transferOutDate);
          }).length;
          const femaleEligible = females.filter(learner => {
            const enrolledOn = getLearnerEnrollmentDate(learner);
            return enrolledOn <= dateKey && (!learner.transferOutDate || dateKey < learner.transferOutDate);
          }).length;
          const closedSchoolDay = isSectionFinalizedForExport(dateKey);
          const absentCount = (rows: number[]) =>
            rows.reduce((sum, row) => {
              const mark = String(sheet.getCell(letter + row).value || '');
              return sum + (mark === 'X' ? 1 : mark === 'H' ? 0.5 : 0);
            }, 0);
          const scannedPresence = (group: Learner[]) =>
            group.reduce((sum, learner) => {
              const enrolledOn =
                learner.enrollmentDate || learner.createdAt.slice(0, 10);
              if (
                enrolledOn > dateKey ||
                (learner.transferOutDate && dateKey >= learner.transferOutDate)
              )
                return sum;
              const scans = attendance.filter(
                item => item.learnerId === learner.id && item.date === dateKey
              );
              const learnerSection = sections.find(
                section => section.name === learner.className
              );
              const learnerMode =
                learnerSection?.attendanceMode || attendanceMode;
              if (learnerMode === 'whole-day')
                return sum + (scans.length ? 1 : 0);
              const presentAM = scans.some(item => item.session === 'AM');
              const presentPM = scans.some(item => item.session === 'PM');
              return sum + (presentAM ? 0.5 : 0) + (presentPM ? 0.5 : 0);
            }, 0);
          const setupGracePeriod = isInitialSetupPresentDate(dateKey);
          const malePresent = setupGracePeriod
            ? maleEligible
            : closedSchoolDay
              ? Math.max(
                  0,
                  maleEligible - absentCount(males.map((_, index) => 13 + index))
                )
              : scannedPresence(males);
          const femalePresent = setupGracePeriod
            ? femaleEligible
            : closedSchoolDay
              ? Math.max(
                  0,
                  femaleEligible - absentCount(females.map((_, index) => 64 + index))
                )
              : scannedPresence(females);
          sheet.getCell(letter + '63').value = malePresent;
          sheet.getCell(letter + '114').value = femalePresent;
          sheet.getCell(letter + '115').value = malePresent + femalePresent;
        }
        // Rebuild the key monthly summary formulas for every generated section/month.
        // IFERROR prevents #DIV/0! when the beginning-of-year masterlist is empty.
        sheet.getCell('AK125').value = { formula: '=IFERROR(AK123/AK120,0)' };
        sheet.getCell('AL125').value = { formula: '=IFERROR(AL123/AL120,0)' };
        sheet.getCell('AM125').value = { formula: '=IFERROR(AM123/AM120,0)' };
        sheet.getCell('AK127').value = { formula: '=IFERROR(SUM(G63:AE63)/$AJ$117,0)' };
        sheet.getCell('AL127').value = { formula: '=IFERROR(SUM(G114:AE114)/$AJ$117,0)' };
        sheet.getCell('AM127').value = { formula: '=IFERROR(SUM(G115:AE115)/$AJ$117,0)' };
        sheet.getCell('AK129').value = { formula: '=IFERROR(AK127/AK123,0)' };
        sheet.getCell('AL129').value = { formula: '=IFERROR(AL127/AL123,0)' };
        sheet.getCell('AM129').value = { formula: '=IFERROR(AM127/AM123,0)' };
      }
      workbook.calcProperties = { fullCalcOnLoad: true, forceFullCalc: true, calcMode: 'auto' };
      const output = await workbook.xlsx.writeBuffer();
      const blob = new Blob([output], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download =
        'SF2-' +
        sf2Section.replace(/[^a-z0-9]+/gi, '-') +
        '-' +
        schoolYearStart +
        '-' +
        (schoolYearStart + 1) +
        '.xlsx';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      window.alert(
        error instanceof Error ? error.message : 'Unable to export Form 2.'
      );
    } finally {
      setSf2Busy(false);
    }
  };
  void obsoleteExportSF2;
  void exportSF2;
  void sf2Busy;
  void sf2ShowEnroll;
  void setSf2ShowEnroll;

  const exportExcel = () => {
    const rows = [
      ['Date', 'Time', 'Learner Name', 'Class', 'Learner ID'],
      ...attendance
        .filter(a => a.date === recordDate)
        .map(a => [a.date, a.time, a.name, a.className, a.learnerId]),
    ];
    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    worksheet['!cols'] = [
      { wch: 14 },
      { wch: 14 },
      { wch: 30 },
      { wch: 22 },
      { wch: 18 },
    ];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Attendance');
    XLSX.writeFile(workbook, 'attendance-' + recordDate + '.xlsx');
  };
  const exportSectionQrPdf = async (largeFormat = false) => {
    if (!activeSection) return;
    const sectionLearners = learners
      .filter(learner => learner.className === activeSection.name)
      .slice()
      .sort((a, b) => {
        const sexOrder =
          (a.sex === 'Male' ? 0 : a.sex === 'Female' ? 1 : 2) -
          (b.sex === 'Male' ? 0 : b.sex === 'Female' ? 1 : 2);
        return sexOrder || a.name.localeCompare(b.name);
      });
    if (!sectionLearners.length) {
      window.alert('There are no learners in this section to export.');
      return;
    }
    setBulkQrBusy(true);
    try {
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });
      const pageWidth = 210;
      const pageHeight = 297;
      const marginX = 7;
      const marginY = 7;
      const gapX = largeFormat ? 0 : 3;
      const gapY = largeFormat ? 2 : 3;
      const columns = largeFormat ? 1 : 3;
      const rows = largeFormat ? 2 : 4;
      const cardWidth =
        (pageWidth - marginX * 2 - gapX * (columns - 1)) / columns;
      const cardHeight = (pageHeight - marginY * 2 - gapY * (rows - 1)) / rows;
      const qrSize = largeFormat ? 108 : 40;
      const perPage = columns * rows;
      for (let index = 0; index < sectionLearners.length; index++) {
        const learner = sectionLearners[index];
        const slot = index % perPage;
        if (index > 0 && slot === 0) pdf.addPage('a4', 'portrait');
        const cardX = marginX + (slot % columns) * (cardWidth + gapX);
        const cardY =
          marginY + Math.floor(slot / columns) * (cardHeight + gapY);
        if (!largeFormat) {
          pdf.setDrawColor(215, 222, 232);
          pdf.setLineWidth(0.25);
          pdf.roundedRect(cardX, cardY, cardWidth, cardHeight, 1.5, 1.5, 'S');
        }
        const svg = document.querySelector(
          `[data-bulk-qr-index="${index}"] svg`
        );
        if (!svg)
          throw new Error(
            'Unable to prepare the QR code for ' + learner.name + '.'
          );
        const svgText = new XMLSerializer().serializeToString(svg);
        const svgUrl = URL.createObjectURL(
          new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' })
        );
        try {
          const image = new Image();
          const imageData = await new Promise<string>((resolve, reject) => {
            image.onload = () => {
              const canvas = document.createElement('canvas');
              canvas.width = 640;
              canvas.height = 640;
              const context = canvas.getContext('2d');
              if (!context)
                return reject(new Error('Could not prepare QR image.'));
              context.fillStyle = '#ffffff';
              context.fillRect(0, 0, canvas.width, canvas.height);
              context.drawImage(image, 0, 0, canvas.width, canvas.height);
              resolve(canvas.toDataURL('image/png'));
            };
            image.onerror = () =>
              reject(
                new Error('Could not render QR image for ' + learner.name + '.')
              );
            image.src = svgUrl;
          });
          pdf.addImage(
            imageData,
            'PNG',
            cardX + (cardWidth - qrSize) / 2,
            cardY + (largeFormat ? 5 : 3),
            qrSize,
            qrSize,
            undefined,
            'FAST'
          );
        } finally {
          URL.revokeObjectURL(svgUrl);
        }
        pdf.setFont('helvetica', 'bold');
        pdf.setFontSize(largeFormat ? 16 : 8);
        pdf.setTextColor(25, 38, 58);
        const nameLines = pdf
          .splitTextToSize(learner.name, cardWidth - (largeFormat ? 16 : 5))
          .slice(0, 2);
        pdf.text(nameLines, cardX + cardWidth / 2, cardY + (largeFormat ? 119 : 47), {
          align: 'center',
        });
        pdf.setFont('helvetica', 'normal');
        pdf.setFontSize(largeFormat ? 11 : 7);
        pdf.setTextColor(90, 103, 122);
        pdf.text(activeSection.name, cardX + cardWidth / 2, cardY + (largeFormat ? 128 : 56), {
          align: 'center',
          maxWidth: cardWidth - 5,
        });
        pdf.text(
          (learner.sex || 'Sex not set') + '  •  ' + learner.id,
          cardX + cardWidth / 2,
          cardY + (largeFormat ? 135 : 61),
          { align: 'center', maxWidth: cardWidth - 5 }
        );
      }
      const safeSection = activeSection.name
        .replace(/[^a-z0-9]+/gi, '-')
        .replace(/^-|-$/g, '');
      pdf.save('QR-Codes-' + safeSection + (largeFormat ? '-Large-2-per-page' : '') + '.pdf');
    } catch (error) {
      window.alert(
        error instanceof Error
          ? error.message
          : 'Unable to create the QR code PDF.'
      );
    } finally {
      setBulkQrBusy(false);
    }
  };
  // Distinct learners scanned (or tapped Present) today.
  const presentToday = new Set(
    attendance
      .filter(a => a.date === today() && (!a.manualMark || a.manualMark === 'P'))
      .map(a => a.learnerId)
  ).size;
  type TodaySummaryRow = {
    learner: Learner;
    status: 'present' | 'absent' | 'half';
    detail: string;
  };
  // Today's status per learner, using the same rules as the virtual record
  // and Form 2: a tap decides that learner; otherwise a scan is present, and a
  // missing scan is absent only when the section scanned in that session.
  const getTodaySummary = (sectionName: string) => {
    const date = today();
    const section = sections.find(item => item.name === sectionName);
    const mode = section?.attendanceMode || attendanceMode;
    const dayClosed = isFinalized(date, sectionName) || new Date().getHours() >= 17;
    const pmCopyReady = new Date().getHours() >= 17;
    const taken = sectionAttendanceTaken(date, sectionName);
    const rows: TodaySummaryRow[] = learners
      .filter(learner => learner.className === sectionName)
      .filter(learner => {
        const enrolledOn = learner.enrollmentDate || learner.createdAt.slice(0, 10);
        return enrolledOn <= date && (!learner.transferOutDate || date < learner.transferOutDate);
      })
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(learner => {
        const records = attendance.filter(item => item.learnerId === learner.id && item.date === date);
        const dayMark = records.find(item => item.manualMark && !item.session)?.manualMark;
        const scans = records.filter(item => !item.manualMark);
        if (mode !== 'am-pm' || dayMark) {
          const mark = dayMark || (scans.length ? 'P' : taken ? 'X' : 'P');
          const detail = dayMark
            ? 'Marked by tap'
            : scans.length
              ? 'Scanned ' + (scans[scans.length - 1].time || '')
              : taken
                ? 'Not scanned'
                : 'Attendance not taken yet';
          return {
            learner,
            status: mark === 'X' ? 'absent' : mark === 'H' ? 'half' : 'present',
            detail,
          };
        }
        const sessionState = (session: 'AM' | 'PM') => {
          const sessionMark = records.find(item => item.manualMark && item.session === session)?.manualMark;
          if (sessionMark) return sessionMark;
          if (scans.some(item => item.session === session)) return 'P';
          if (sectionAttendanceTaken(date, sectionName, session)) return 'X';
          return null;
        };
        const am = sessionState('AM');
        // No afternoon attendance recorded: from 6 PM, PM copies the AM record.
        const pm = sessionState('PM') || (pmCopyReady ? am : null);
        const checked = [am, pm].filter(Boolean).length;
        const missed = [am, pm].filter(value => value === 'X').length;
        const symbol = (value: string | null) => (value === 'P' ? '✓' : value === 'X' ? 'X' : '–');
        return {
          learner,
          status: missed === 0 ? 'present' : missed === checked ? 'absent' : 'half',
          detail: 'AM ' + symbol(am) + ' · PM ' + symbol(pm),
        };
      });
    return {
      taken: taken || rows.some(row => row.detail.includes('X')),
      holiday: isHoliday(date),
      present: rows.filter(row => row.status === 'present'),
      half: rows.filter(row => row.status === 'half'),
      absent: rows.filter(row => row.status === 'absent'),
    };
  };
  const virtualMode = activeSection?.attendanceMode || attendanceMode;
  const virtualYear = Number(virtualMonth.slice(0, 4));
  const virtualMonthNumber = Number(virtualMonth.slice(5, 7));
  const virtualMonthStart = virtualYear && virtualMonthNumber ? virtualYear + '-' + String(virtualMonthNumber).padStart(2, '0') + '-01' : '';
  const virtualMonthEnd = virtualYear && virtualMonthNumber ? virtualYear + '-' + String(virtualMonthNumber).padStart(2, '0') + '-' + String(new Date(virtualYear, virtualMonthNumber, 0).getDate()).padStart(2, '0') : '';
  const virtualLastDay = Number(String(sf2SchoolYear || '').match(/\d{4}/)?.[0]) === 2026 && virtualYear === 2027 && virtualMonthNumber === 4 ? 8 : new Date(virtualYear, virtualMonthNumber, 0).getDate();
  const virtualCalendarDates: (string | null)[] = [];
  if (virtualYear && virtualMonthNumber) {
    for (let day = 1; day <= virtualLastDay && virtualCalendarDates.length < 25; day++) {
      const date = new Date(virtualYear, virtualMonthNumber - 1, day, 12);
      if (date.getDay() !== 0 && date.getDay() !== 6) virtualCalendarDates.push(virtualYear + '-' + String(virtualMonthNumber).padStart(2, '0') + '-' + String(day).padStart(2, '0'));
    }
  }
  while (virtualCalendarDates.length < 25) virtualCalendarDates.push(null);
  const virtualLearners = activeSection ? learners.filter(learner => {
    if (learner.className !== activeSection.name) return false;
    const enrolled = learner.enrollmentDate || learner.createdAt.slice(0, 10);
    const out = learner.transferOutDate || '';
    return enrolled <= virtualMonthEnd && (!out || out >= virtualMonthStart);
  }).slice().sort((a, b) => {
    const sexOrder = (a.sex === 'Male' ? 0 : a.sex === 'Female' ? 1 : 2) - (b.sex === 'Male' ? 0 : b.sex === 'Female' ? 1 : 2);
    return sexOrder || a.name.localeCompare(b.name);
  }) : [];
  const finishTutorial = () => {
    localStorage.setItem('qr-record-tutorial-complete-v1', 'yes');
    setTutorialOpen(false);
    setTutorialStep(0);
  };
  const openTutorial = () => {
    setTutorialStep(0);
    setTutorialOpen(true);
  };

  return (
    <div
      className={
        virtualAttendanceOpen
          ? 'app-shell virtual-attendance-mode'
          : tab === 'scan'
            ? 'app-shell scan-fullscreen'
            : 'app-shell'
      }
    >
      <header className="topbar">
        <div className="brand-mark">
          <img src="./icon.svg" alt="SKimmy Scanner" className="brand-icon" />
        </div>
        <div className="brand-copy">
          <strong>SKimmy Scanner</strong>
          <span>You come, I scan.</span>
        </div>
        <div className="workspace-switcher">
          <label htmlFor="workspace-select">WORKSPACE</label>
          <select
            id="workspace-select"
            value={workspaceId}
            onChange={event => switchWorkspace(event.target.value)}
            aria-label="Select teacher workspace"
          >
            {workspaces.map(workspace => (
              <option key={workspace.id} value={workspace.id}>
                {workspace.name}
              </option>
            ))}
          </select>
          <button className="new-workspace-btn" onClick={createWorkspace}>
            + New
          </button>
        </div>
        <button
          className="help-btn"
          onClick={openTutorial}
          aria-label="Open app tutorial"
        >
          <span className="help-symbol">?</span> Help
        </button>
        <div className="today-chip">
          <CalendarDays size={15} />{' '}
          {new Date().toLocaleDateString(undefined, {
            month: 'short',
            day: 'numeric',
          })}
        </div>
      </header>
      <main>
        {virtualAttendanceOpen && activeSection && (
          <section className="virtual-attendance-panel">
            <div className="virtual-sheet-toolbar">
              <button className="secondary-btn small" onClick={() => { setVirtualAttendanceOpen(false); window.history.back(); }}>← Back to Section</button>
              <div className="virtual-sheet-title"><h1>Attendance Sheet</h1><p>{activeSection.name} · Form 2 layout</p></div>
              <button type="button" className={'secondary-btn small virtual-lock-btn' + (pastDaysLocked ? ' locked' : '')} aria-pressed={pastDaysLocked} title={pastDaysLocked ? 'Earlier days are read-only. Tap to unlock.' : 'Make all earlier days read-only.'} onClick={() => updatePastDaysLocked(!pastDaysLocked)}>{pastDaysLocked ? <><Lock size={14} /> Earlier days locked</> : <><Unlock size={14} /> Lock earlier days</>}</button>
              <label className="virtual-month-picker">Month<input type="month" value={virtualMonth} onChange={event => setVirtualMonth(event.target.value)} /></label>
            </div>
            <div className="virtual-sheet-note">{virtualMode === 'whole-day' ? 'Tap a date cell to mark the learner Present for the whole day.' : 'Tap AM or PM separately to mark attendance for each session.'} These marks are saved with QR scans and flow into the official Form 2 export.</div>
            <div className="virtual-sheet-scroll"><table className="virtual-attendance-table">
              <thead><tr><th className="virtual-no-col" rowSpan={2}>No.</th><th className="virtual-name-col" rowSpan={2}>NAME OF LEARNER</th><th className="virtual-sex-col" rowSpan={2}>SEX</th>{virtualCalendarDates.map((date, index) => <th key={index} className={date === today() ? 'virtual-current-day' : ''} colSpan={virtualMode === 'am-pm' ? 2 : 1}>{date ? new Date(date + 'T12:00:00').getDate() : ''}</th>)}</tr>
                <tr>{virtualCalendarDates.map((date, index) => <React.Fragment key={index}>{virtualMode === 'am-pm' ? <><th className={date === today() ? 'virtual-current-day' : ''}>{date ? new Date(date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase() + ' AM' : ''}</th><th className={date === today() ? 'virtual-current-day' : ''}>{date ? 'PM' : ''}</th></> : <th className={date === today() ? 'virtual-current-day' : ''}>{date ? new Date(date + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase() : ''}</th>}</React.Fragment>)}</tr>
              </thead>
              <tbody>
                {(['Male', 'Female'] as const).map(group => {
                  const groupLearners = virtualLearners.filter(learner => learner.sex === group);
                  if (!groupLearners.length) return null;
                  return <React.Fragment key={group}><tr className="virtual-sex-divider"><td colSpan={25 * (virtualMode === 'am-pm' ? 2 : 1) + 3}>{group.toUpperCase()}</td></tr>
                    {groupLearners.map((learner, index) => <tr key={learner.id}><td className="virtual-no-col">{index + 1}</td><td className="virtual-name-col">{learner.name}</td><td className="virtual-sex-col">{group === 'Male' ? 'M' : 'F'}</td>
                      {virtualCalendarDates.map((date, dayIndex) => {
                        if (!date) return <td key={'blank-' + dayIndex} colSpan={virtualMode === 'am-pm' ? 2 : 1} className="virtual-check-cell" />;
                        const locked = date > today() || isHoliday(date) || (pastDaysLocked && date < today());
                        const finalized = isFinalized(date, activeSection.name) && !isHoliday(date);
                        const enrolledOn = baselineLearnerIds.has(learner.id) || (!learner.enrollmentStatus || learner.enrollmentStatus === 'original') ? '0000-01-01' : learner.enrollmentDate || learner.createdAt.slice(0, 10);
                        const activeOnDate = enrolledOn <= date && (!learner.transferOutDate || date < learner.transferOutDate);
                        const manualMark = attendance.find(item => item.learnerId === learner.id && item.date === date && item.manualMark && !item.session)?.manualMark;
                        const marked = (session: 'AM' | 'PM') => attendance.some(item => item.learnerId === learner.id && item.date === date && !item.manualMark && (virtualMode === 'whole-day' || item.session === session));
                        const cycleLabel = manualMark === 'P' ? '✓ Present · tap for X' : manualMark === 'X' ? 'X Absent · tap for H' : manualMark === 'H' ? 'H Half-day · tap for Present' : 'Tap for Present';
                        // The day counts as closed once finalized, or today from 6 PM onward.
                        const dayClosed = !isHoliday(date) && (finalized || date < today() || (date === today() && new Date().getHours() >= 17));
                        // PM copies AM only from 5 PM today (or on earlier days).
                        const pmCopyReady = !isHoliday(date) && (date < today() || (date === today() && new Date().getHours() >= 17));
                        const sessionMarkFor = (session: 'AM' | 'PM') => attendance.find(item => item.learnerId === learner.id && item.date === date && item.manualMark && item.session === session)?.manualMark;
                        const autoSessionDisplay = (session: 'AM' | 'PM'): string => {
                          const mark = sessionMarkFor(session);
                          if (mark) return visibleManualMark(mark);
                          if (marked(session)) return '✓';
                          if (!dayClosed || !activeOnDate || manualMark) return '';
                          // No afternoon attendance recorded for the section: PM copies the AM record.
                          if (session === 'PM' && !sectionAttendanceTaken(date, activeSection.name, 'PM')) return pmCopyReady ? autoSessionDisplay('AM') : '';
                          return sectionAttendanceTaken(date, activeSection.name, session) ? 'X' : '✓';
                        };
                        if (virtualMode === 'am-pm') return <React.Fragment key={date}>{(['AM', 'PM'] as const).map((session, sessionIndex) => {
                          const sessionMark = sessionMarkFor(session);
                          const present = sessionMark ? sessionMark === 'P' : marked(session);
                          const display = sessionMark ? visibleManualMark(sessionMark) : manualMark && sessionIndex === 0 ? visibleManualMark(manualMark) : autoSessionDisplay(session);
                          const sessionLabel = present ? session + ' ✓ Present · tap for X' : sessionMark === 'X' ? session + ' X Absent · tap for Present' : session + ' · tap for Present';
                          const absent = display === 'X' || display === 'H';
                          return <td key={session} className={'virtual-check-cell' + (date === today() ? ' virtual-current-day' : '')}><button type="button" className={present ? 'virtual-check marked' : absent ? 'virtual-check absent' : 'virtual-check'} disabled={locked || !activeOnDate || (date < today() && sectionScanned(date, activeSection.name, session))} aria-label={learner.name + ' ' + date + ': ' + sessionLabel} title={date < today() && sectionScanned(date, activeSection.name, session) ? 'Scanned day – locked' : sessionLabel} onClick={() => toggleVirtualAttendance(learner, date, session, display)}>{display}</button></td>;
                        })}</React.Fragment>;
                        const present = marked('AM');
                        const display = manualMark ? visibleManualMark(manualMark) : present ? '✓' : dayClosed && activeOnDate ? (sectionAttendanceTaken(date, activeSection.name) ? 'X' : '✓') : '';
                        const absent = display === 'X' || display === 'H';
                        return <td key={date} className={'virtual-check-cell' + (date === today() ? ' virtual-current-day' : '')}><button type="button" className={present ? 'virtual-check marked' : absent ? 'virtual-check absent' : 'virtual-check'} disabled={locked || !activeOnDate || (date < today() && sectionScanned(date, activeSection.name))} aria-label={learner.name + ' ' + date + ': ' + cycleLabel} title={date < today() && sectionScanned(date, activeSection.name) ? 'Scanned day – locked' : cycleLabel} onClick={() => toggleVirtualAttendance(learner, date, 'AM', display)}>{display}</button></td>;
                      })}</tr>)}
                  </React.Fragment>;
                })}
                {virtualLearners.some(learner => !learner.sex) && <><tr className="virtual-sex-divider"><td colSpan={25 * (virtualMode === 'am-pm' ? 2 : 1) + 3}>UNCLASSIFIED</td></tr>{virtualLearners.filter(learner => !learner.sex).map((learner, index) => <tr key={learner.id}><td className="virtual-no-col">{index + 1}</td><td className="virtual-name-col">{learner.name}</td><td className="virtual-sex-col">—</td>{virtualCalendarDates.map((date, dayIndex) => { if (!date) return <td key={'blank-' + dayIndex} className="virtual-check-cell" />; const locked = date < getAppStartDate() || date > today() || isHoliday(date) || isFinalized(date, activeSection.name); const marked = attendance.some(item => item.learnerId === learner.id && item.date === date); return <td key={date} className="virtual-check-cell"><button type="button" className={marked ? 'virtual-check marked' : 'virtual-check'} disabled={locked || virtualMode === 'am-pm'} onClick={() => toggleVirtualAttendance(learner, date)}>{marked ? '✓' : ''}</button></td>; })}</tr>)}</>}
                {!virtualLearners.length && <tr><td colSpan={25 * (virtualMode === 'am-pm' ? 2 : 1) + 3} className="virtual-empty">No learners are enrolled in this section yet.</td></tr>}
              </tbody></table></div>
            <p className="virtual-sheet-footnote">{virtualMode === 'am-pm' ? 'Tap an AM or PM box to switch: ✓ Present ↔ X Absent. Absent in one session becomes H in Form 2; absent in both becomes X.' : 'Tap a box to cycle: ✓ Present → X Absent → H Half-day → ✓ Present.'} Earlier days can be changed only when nobody in the section was scanned that day (in Option 2, that session); scanned days lock for all learners the next day. Future dates cannot be edited. Form 2 follows exactly what this sheet shows.</p>
          </section>
        )}
        <section className="welcome">
          <div>
            <p className="eyebrow">ATTENDANCE OVERVIEW</p>
            <h1>Good day!</h1>
            <p className="muted">
              Scan a learner's QR code to record attendance.
            </p>
          </div>
          <div className="stats">
            <div className="stat-card">
              <span>LEARNERS</span>
              <b>{learners.length}</b>
            </div>
            <button
              type="button"
              className="stat-card stat-card-button"
              onClick={() => {
                setPresentSummarySection(
                  presentSummarySection || activeSection?.name || sections[0]?.name || ''
                );
                setPresentSummaryOpen(true);
              }}
              aria-label="Present today: tap to see the summary by section"
            >
              <span>PRESENT TODAY ›</span>
              <b>{presentToday}</b>
            </button>
          </div>
        </section>
        <nav className="tabs">
          <button
            className={tab === 'scan' ? 'tab active' : 'tab'}
            onClick={() => navigateTo('scan')}
          >
            <ScanLine size={17} /> Scan
          </button>
          <button
            className={tab === 'sections' ? 'tab active' : 'tab'}
            onClick={() => navigateTo('sections')}
          >
            <Users size={17} /> Sections
          </button>
          <button
            className={tab === 'records' ? 'tab active' : 'tab'}
            onClick={() => navigateTo('records')}
          >
            <ClipboardList size={17} /> Records
          </button>
          <button
            className={tab === 'calendar' ? 'tab active' : 'tab'}
            onClick={() => navigateTo('calendar')}
          >
            <CalendarDays size={17} /> Calendar
          </button>
        </nav>

        {tab === 'sections' && !activeSection && (
          <section className="panel">
            <div className="section-heading">
              <div>
                <h2>My Sections</h2>
                <p className="muted">
                  Choose a section to view its learners and manage enrollment.
                </p>
              </div>
              <button className="primary-btn small" onClick={createSection}>
                <Plus size={17} /> Create Section
              </button>
            </div>
            {!activeSection &&
              (sections.length === 0 ? (
                <div className="empty-state">
                  <Users size={30} />
                  <strong>No sections created yet</strong>
                  <span>
                    Create your first section. This workspace starts with a
                    blank class list.
                  </span>
                </div>
              ) : (
                <div className="section-list">
                  {sections.map(section => (
                    <div className="section-row" key={section.id}>
                      <button
                        className="section-open"
                        onClick={() => {
                          if (suppressSectionClickRef.current) {
                            suppressSectionClickRef.current = false;
                            return;
                          }
                          navigateTo('sections', section);
                        }}
                        onContextMenu={event => {
                          event.preventDefault();
                          openSectionActions(section);
                        }}
                        onTouchStart={() => {
                          clearSectionLongPress();
                          sectionLongPressTimer.current = window.setTimeout(
                            () => openSectionActions(section),
                            550
                          );
                        }}
                        onTouchEnd={clearSectionLongPress}
                        onTouchMove={clearSectionLongPress}
                        onMouseDown={() => {
                          clearSectionLongPress();
                          sectionLongPressTimer.current = window.setTimeout(
                            () => openSectionActions(section),
                            550
                          );
                        }}
                        onMouseUp={clearSectionLongPress}
                        onMouseLeave={clearSectionLongPress}
                      >
                        <span className="section-open-icon">
                          <Users size={19} />
                        </span>
                        <span className="section-open-copy">
                          <strong>{section.name}</strong>
                          <small>
                            {
                              learners.filter(
                                learner => learner.className === section.name
                              ).length
                            }{' '}
                            learners enrolled
                          </small>
                        </span>
                        <span className="section-open-arrow">Explore →</span>
                      </button>
                      {sectionActionTarget === section.id && (
                        <div className="section-action-menu">
                          <strong>{section.name}</strong>
                          <button
                            className="secondary-btn small"
                            onClick={() =>
                              setSectionDetailsOpen(value => !value)
                            }
                          >
                            Section Details
                          </button>
                          <button
                            className="secondary-btn small danger-text"
                            onClick={() => {
                              deleteSection(section);
                              setSectionActionTarget(null);
                              setSectionDetailsOpen(false);
                            }}
                          >
                            Delete Section
                          </button>
                          <button
                            className="text-btn small"
                            onClick={() => {
                              setSectionActionTarget(null);
                              setSectionDetailsOpen(false);
                            }}
                          >
                            Close
                          </button>
                          {sectionDetailsOpen && (
                            <div className="section-action-details">
                              <span>
                                Total learners:{' '}
                                <b>
                                  {
                                    learners.filter(
                                      learner =>
                                        learner.className === section.name
                                    ).length
                                  }
                                </b>
                              </span>
                              <span>
                                Male:{' '}
                                <b>
                                  {
                                    learners.filter(
                                      learner =>
                                        learner.className === section.name &&
                                        learner.sex === 'Male'
                                    ).length
                                  }
                                </b>
                              </span>
                              <span>
                                Female:{' '}
                                <b>
                                  {
                                    learners.filter(
                                      learner =>
                                        learner.className === section.name &&
                                        learner.sex === 'Female'
                                    ).length
                                  }
                                </b>
                              </span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            <p className="privacy-note">
              Sections, learner profiles and attendance are saved separately
              inside this teacher workspace on this device.
            </p>
          </section>
        )}

        {tab === 'calendar' && (
          <section className="panel">
            <div className="section-heading">
              <div>
                <h2>School Calendar & Holidays</h2>
                <p className="muted">
                  Mark weekdays with no classes. Holiday dates are excluded from
                  SF2 school days and attendance.
                </p>
              </div>
            </div>
            <div className="record-filters">
              <label className="date-field">
                Month
                <input
                  type="month"
                  value={calendarMonth}
                  onChange={event => setCalendarMonth(event.target.value)}
                />
              </label>
            </div>
            <div className="record-filters">
              <label className="date-field">
                No. of School Days
                <input
                  type="number"
                  min="0"
                  max="31"
                  step="1"
                  value={schoolDaysDraft[calendarMonth] ?? String(getSchoolDaysForMonth(calendarMonth))}
                  onChange={event => {
                    setSchoolDaysDraft(previous => ({ ...previous, [calendarMonth]: event.target.value }));
                  }}
                  // Keep the typed value in draft state until the Save button is pressed.
                  // Do not clear or commit it on blur: clicking Save first blurs this input.
                />
              </label>
              <button
                type="button"
                className="primary-btn"
                onClick={() => {
                  const draft = schoolDaysDraft[calendarMonth] ?? String(getSchoolDaysForMonth(calendarMonth));
                  const parsed = Number(draft);
                  if (!/^[0-9]{1,2}$/.test(draft.trim()) || !Number.isInteger(parsed) || parsed < 0 || parsed > 31) {
                    window.alert('Enter a valid number of school days from 0 to 31.');
                    return;
                  }
                  setSchoolDaysForMonth(calendarMonth, parsed);
                  setSchoolDaysDraft(previous => {
                    const next = { ...previous };
                    delete next[calendarMonth];
                    return next;
                  });
                  window.alert('School days saved. This number will be entered in Form 2 cell AQ9-AQ10 for ' + calendarMonth + '.');
                }}
              >
                Save to Form 2 (AQ9-AQ10)
              </button>
              <p className="privacy-note">Set the number of class days for the selected month, then save it. The saved value will be written to Form 2 cells AQ9-AQ10 during export.</p>
            </div>
            <div className="calendar-day-list">
              {Array.from(
                {
                  length: new Date(
                    Number(calendarMonth.slice(0, 4)),
                    Number(calendarMonth.slice(5, 7)),
                    0
                  ).getDate(),
                },
                (_, index) => index + 1
              ).map(day => {
                const dateKey =
                  calendarMonth + '-' + String(day).padStart(2, '0');
                const date = new Date(dateKey + 'T12:00:00');
                if (date.getDay() === 0 || date.getDay() === 6) return null;
                const holiday = holidays.find(item => item.date === dateKey);
                return (
                  <div
                    className={
                      holiday ? 'calendar-day holiday' : 'calendar-day'
                    }
                    key={dateKey}
                  >
                    <div>
                      <strong>
                        {date.toLocaleDateString(undefined, {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                        })}
                      </strong>
                      <small>
                        {holiday ? holiday.reason : 'Regular school day'}
                      </small>
                    </div>

                  </div>
                );
              })}
            </div>
            <p className="privacy-note">
              Marked holidays:{' '}
              {
                holidays.filter(item => item.date.startsWith(calendarMonth))
                  .length
              }
              . Saturdays and Sundays are not listed because they are already
              excluded from school days.
            </p>
          </section>
        )}

        {tab === 'scan' && (
          <section className="panel scan-panel">
            <div className="section-heading">
              <div>
                <h2>QR Scanner</h2>
                <p className="muted">
                  Position the learner's QR code inside the frame.
                </p>
              </div>
              <span className={cameraOn ? 'live-pill' : 'ready-pill'}>
                {cameraOn ? '● CAMERA LIVE' : 'CAMERA READY'}
              </span>
            </div>
            <div className="scan-mode-switch" role="group" aria-label="QR scanning mode">
              <button type="button" className={scanMode === 'rapid' ? 'primary-btn' : 'secondary-btn'} onClick={() => { if (cameraOn) void stopCamera(); setScanMode('rapid'); }}>
                Rapid Scan
              </button>
              <button type="button" className={scanMode === 'multiple' ? 'primary-btn' : 'secondary-btn'} onClick={() => { if (cameraOn) void stopCamera(); setScanMode('multiple'); }}>
                Multiple Scan
              </button>
            </div>
            <p className="privacy-note">
              {scanMode === 'rapid'
                ? 'Scan one learner QR at a time. The camera stays ready for the next learner.'
                : 'Sweep the camera across several raised QR cards. Multiple Scan detects every clear QR visible in the camera frame; browser support is required.'}
            </p>
            <div className="scanner-wrap">
              <div id="qr-reader" className="qr-reader"></div>
              {cameraOn && scanMode === 'multiple' && (
                <div className="ar-overlay-layer" aria-live="polite">
                  {arOverlays.map(item => {
                    const arLearner = learners.find(learner => learner.id === item.id);
                    const recorded = attendance.some(
                      record => record.learnerId === item.id && record.date === today() && !record.manualMark
                    );
                    const dayClosedForScan = arLearner ? isFinalized(today(), arLearner.className) : false;
                    return (
                      <div
                        className="ar-qr-target"
                        key={item.id}
                        ref={element => {
                          if (!element) {
                            arElementsRef.current.delete(item.id);
                            return;
                          }
                          if (!arElementsRef.current.has(item.id)) {
                            // Place a new label at its live tracked position once;
                            // after that only the tracking loop moves it.
                            const track = arTrackRef.current.get(item.id);
                            element.style.transform =
                              'translate3d(' + (track?.x ?? item.x) + 'px, ' + (track?.y ?? item.y) + 'px, 0)';
                            element.style.width = (track?.w ?? item.width) + 'px';
                            element.style.height = (track?.h ?? item.height) + 'px';
                          }
                          arElementsRef.current.set(item.id, element);
                        }}
                      >
                        <div className="ar-learner-card">
                          <div className="ar-learner-photo">
                            {arLearner?.photo ? (
                              <img src={arLearner.photo} alt="" />
                            ) : (
                              <span>{item.name.charAt(0).toUpperCase()}</span>
                            )}
                          </div>
                          <div className="ar-learner-text">
                            <strong>{item.name}</strong>
                            <small className={recorded ? 'ok' : dayClosedForScan ? 'warn' : ''}>
                              {recorded ? '✓ Present' : dayClosedForScan ? 'Day finalized – not saved' : 'Recording…'}
                            </small>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              {!cameraOn && (
                <div className="camera-placeholder">
                  <div className="camera-icon">
                    <Camera size={35} />
                  </div>
                  <strong>Ready to scan</strong>
                  <span>Start the camera to scan a learner QR code.</span>
                </div>
              )}
              {scanned && scanMode !== 'multiple' && (
                <div className="scan-overlay" role="status" aria-live="polite">
                  <div className="scan-overlay-photo">
                    {scanned.photo ? (
                      <img src={scanned.photo} alt={scanned.name} />
                    ) : (
                      <div className="photo-fallback">
                        {scanned.name.charAt(0).toUpperCase()}
                      </div>
                    )}
                    <span className="verified">
                      <CheckCircle2 size={18} />
                    </span>
                  </div>
                  <div className="scan-overlay-details">
                    <span className="scan-overlay-label">
                      LEARNER IDENTIFIED
                    </span>
                    <strong>{scanned.name}</strong>
                    <span>{scanned.className || 'No section specified'}</span>
                    <span
                      className={
                        scanMessage.startsWith('Already')
                          ? 'scan-overlay-status warning'
                          : 'scan-overlay-status success'
                      }
                    >
                      {scanMessage.startsWith('Already') ? (
                        <AlertCircle size={14} />
                      ) : (
                        <CheckCircle2 size={14} />
                      )}
                      {scanMessage}
                    </span>
                  </div>
                  <button
                    className="scan-overlay-close"
                    onClick={() => {
                      setScanned(null);
                      setScanMessage('');
                    }}
                    aria-label="Close scan result"
                  >
                    <X size={18} />
                  </button>
                </div>
              )}
            </div>
            {cameraError && (
              <div className="notice error">
                <AlertCircle size={17} />
                {cameraError}
              </div>
            )}
            <div className="camera-actions">
              {!cameraOn ? (
                <button
                  className="primary-btn"
                  onClick={() => void startCamera()}
                >
                  <Camera size={18} /> Start Camera
                </button>
              ) : (
                <button
                  className="secondary-btn"
                  onClick={() => void stopCamera()}
                >
                  <X size={18} /> Stop Camera
                </button>
              )}
            </div>
            {!scanned && scanMessage && (
              <div className="notice warning">
                <AlertCircle size={17} />
                {scanMessage}
              </div>
            )}
            <p className="privacy-note">
              Photos and attendance records are saved in this browser on this
              device.
            </p>
          </section>
        )}

        {tab === 'sections' && activeSection && (
          <section className="panel">
            <div className="section-heading">
              <div>
                <h2>{activeSection.name} · Learners</h2>
                <p className="muted">
                  Learners added here will automatically belong to this section.
                </p>
              </div>
              <div className="learner-actions">
                <button className="primary-btn small" onClick={() => { setVirtualMonth(today().slice(0, 7)); window.history.pushState({ qrAttendance: true, workspaceId, tab: 'sections', sectionId: activeSection.id, virtualAttendance: true }, ''); setVirtualAttendanceOpen(true); }}><ClipboardList size={17} /> Virtual Attendance Record</button>
                <button
                  className="secondary-btn small"
                  onClick={() => navigateTo('sections')}
                >
                  ← All Sections
                </button>
                <button
                  className="secondary-btn small"
                  onClick={() => importFileRef.current?.click()}
                  disabled={importBusy}
                >
                  <FileUp size={17} />{' '}
                  {importBusy ? 'Reading file...' : 'Import Masterlist'}
                </button>
                <button
                  className="secondary-btn small"
                  onClick={() => void exportSectionQrPdf()}
                  disabled={
                    bulkQrBusy ||
                    learners.every(
                      learner => learner.className !== activeSection.name
                    )
                  }
                >
                  <Download size={17} />{' '}
                  {bulkQrBusy ? 'Creating PDF...' : 'Download Standard QR PDF (12 per page)'}
                </button>
                <button className="primary-btn small" onClick={() => void exportSectionQrPdf(true)} disabled={bulkQrBusy || learners.every(learner => learner.className !== activeSection.name)}>
                  <Download size={17} />{' '}
                  {bulkQrBusy ? 'Creating PDF...' : 'Download Large QR PDF (2 per A4)'}
                </button>
                <button
                  className="primary-btn small"
                  onClick={() =>
                    sections.length ? setShowForm(true) : setTab('sections')
                  }
                >
                  <Plus size={17} />{' '}
                  {sections.length ? 'Add Learner' : 'Create Section First'}
                </button>
              </div>
            </div>
            <div className="form-card attendance-mode-card section-attendance-settings">
              <h3>Attendance Record Type for {activeSection.name}</h3>
              <p className="muted">
                Choose how attendance will be recorded for this section. You can
                change this setting anytime.
              </p>
              <div className="attendance-mode-options">
                <label
                  className={
                    (activeSection.attendanceMode || attendanceMode) ===
                    'whole-day'
                      ? 'attendance-mode-option selected'
                      : 'attendance-mode-option'
                  }
                >
                  <input
                    type="radio"
                    name={'attendanceMode-' + activeSection.id}
                    value="whole-day"
                    checked={
                      (activeSection.attendanceMode || attendanceMode) ===
                      'whole-day'
                    }
                    onChange={() => {
                      setSections(previous =>
                        previous.map(section =>
                          section.id === activeSection.id
                            ? { ...section, attendanceMode: 'whole-day' }
                            : section
                        )
                      );
                      setActiveSection(previous =>
                        previous
                          ? { ...previous, attendanceMode: 'whole-day' }
                          : previous
                      );
                    }}
                  />
                  <span>
                    <strong>Option 1</strong>
                    <b>Once a Day</b>
                    <small>One attendance record per learner each day.</small>
                  </span>
                </label>
                <label
                  className={
                    (activeSection.attendanceMode || attendanceMode) === 'am-pm'
                      ? 'attendance-mode-option selected'
                      : 'attendance-mode-option'
                  }
                >
                  <input
                    type="radio"
                    name={'attendanceMode-' + activeSection.id}
                    value="am-pm"
                    checked={
                      (activeSection.attendanceMode || attendanceMode) ===
                      'am-pm'
                    }
                    onChange={() => {
                      setSections(previous =>
                        previous.map(section =>
                          section.id === activeSection.id
                            ? { ...section, attendanceMode: 'am-pm' }
                            : section
                        )
                      );
                      setActiveSection(previous =>
                        previous
                          ? { ...previous, attendanceMode: 'am-pm' }
                          : previous
                      );
                    }}
                  />
                  <span>
                    <strong>Option 2</strong>
                    <b>Twice a Day (AM &amp; PM)</b>
                    <small>
                      One morning record and one afternoon record per learner.
                    </small>
                  </span>
                </label>
              </div>
              <p className="privacy-note">
                Current setting:{' '}
                {(activeSection.attendanceMode || attendanceMode) ===
                'whole-day'
                  ? 'Option 1 · Once a Day'
                  : 'Option 2 · Twice a Day (AM & PM)'}
                . Changes apply immediately to this section.
              </p>
            </div>
            <input
              ref={importFileRef}
              type="file"
              accept=".xlsx,.xls,.csv,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              hidden
              onChange={event =>
                void handleMasterlistFile(event.target.files?.[0])
              }
            />
            {importError && (
              <div className="notice warning">
                <AlertCircle size={17} />
                {importError}
              </div>
            )}
            {importPreview && (
              <div className="import-preview">
                <div className="form-title">
                  <div>
                    <h3>Review Masterlist</h3>
                    <p className="muted">
                      {importPreview.fileName} · {importPreview.rows.length}{' '}
                      detected row(s)
                    </p>
                  </div>
                  <button
                    className="icon-btn"
                    onClick={() => setImportPreview(null)}
                    aria-label="Close import preview"
                  >
                    <X size={18} />
                  </button>
                </div>
                <p className="muted">
                  Check the detected columns before importing. Names are
                  required. Sex is only assigned when the file clearly says
                  Male/Female. Create sections first or choose a default section
                  for rows without a matching section.
                </p>
                <div className="form-grid">
                  <label>
                    Name column
                    <select
                      value={String(importPreview.nameCol)}
                      onChange={event =>
                        updateImportMapping('nameCol', event.target.value)
                      }
                    >
                      {importPreview.headers.map((header, index) => (
                        <option key={index} value={index}>
                          {header}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Sex column
                    <select
                      value={String(importPreview.sexCol)}
                      onChange={event =>
                        updateImportMapping('sexCol', event.target.value)
                      }
                    >
                      <option value="-1">Not available</option>
                      {importPreview.headers.map((header, index) => (
                        <option key={index} value={index}>
                          {header}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Section column
                    <select
                      value={String(importPreview.sectionCol)}
                      onChange={event =>
                        updateImportMapping('sectionCol', event.target.value)
                      }
                    >
                      <option value="-1">Use default section</option>
                      {importPreview.headers.map((header, index) => (
                        <option key={index} value={index}>
                          {header}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    Default section
                    <select
                      value={importPreview.defaultSection}
                      onChange={event =>
                        setImportPreview(current =>
                          current
                            ? { ...current, defaultSection: event.target.value }
                            : current
                        )
                      }
                    >
                      <option value="">Choose section</option>
                      {sections.map(section => (
                        <option key={section.id} value={section.name}>
                          {section.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="import-table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>NAME</th>
                        <th>SEX</th>
                        <th>SECTION</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importPreview.rows.slice(0, 8).map((row, index) => (
                        <tr key={index}>
                          <td>{row[importPreview.nameCol] || '—'}</td>
                          <td>
                            {importPreview.sexCol >= 0
                              ? row[importPreview.sexCol] || '—'
                              : '—'}
                          </td>
                          <td>
                            {importPreview.sectionCol >= 0
                              ? row[importPreview.sectionCol] ||
                                importPreview.defaultSection ||
                                '—'
                              : importPreview.defaultSection || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {importPreview.rows.length > 8 && (
                    <p className="muted">
                      Showing first 8 rows of {importPreview.rows.length}.
                    </p>
                  )}
                </div>
                <div className="form-actions">
                  <button
                    className="secondary-btn"
                    onClick={() => setImportPreview(null)}
                  >
                    Cancel
                  </button>
                  <button
                    className="primary-btn"
                    onClick={confirmMasterlistImport}
                    disabled={
                      !importPreview.headers.length ||
                      (!importPreview.defaultSection &&
                        importPreview.sectionCol < 0)
                    }
                  >
                    Confirm Import
                  </button>
                </div>
              </div>
            )}
            <div className="searchbox">
              <Search size={18} />
              <input
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search name, class or ID..."
              />
            </div>
            {showForm && (
              <div className="form-card">
                <div className="form-title">
                  <h3>New Learner</h3>
                  <button className="icon-btn" onClick={resetForm}>
                    <X size={18} />
                  </button>
                </div>
                <div className="form-grid">
                  <label>
                    Full name
                    <input
                      value={name}
                      onChange={e => setName(e.target.value)}
                      placeholder="Enter learner's full name"
                    />
                  </label>
                  <label>
                    Section
                    <input
                      value={activeSection.name}
                      readOnly
                      aria-label="Selected section"
                    />
                  </label>
                  <label>
                    Sex (for official SF2)
                    <select
                      value={sex}
                      onChange={e =>
                        setSex(e.target.value as 'Male' | 'Female' | '')
                      }
                      required
                    >
                      <option value="">Choose Male or Female</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                    </select>
                  </label>
                </div>
                <div
                  className="photo-upload"
                  onClick={() => fileRef.current?.click()}
                >
                  {photo ? (
                    <img src={photo} alt="Learner preview" />
                  ) : (
                    <div className="upload-placeholder">
                      <ImagePlus size={25} />
                      <span>Upload learner photo</span>
                      <small>JPG or PNG</small>
                    </div>
                  )}
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={async e => {
                      const file = e.target.files?.[0];
                      if (file) {
                        try {
                          setPhoto(await compressPhoto(file));
                        } catch {
                          alert('Unable to read this photo.');
                        }
                      }
                    }}
                  />
                </div>
                <div className="form-actions">
                  <button className="secondary-btn" onClick={resetForm}>
                    Cancel
                  </button>
                  <button
                    className="primary-btn"
                    disabled={
                      !name.trim() ||
                      !(activeSection?.name || className.trim()) ||
                      !sex
                    }
                    onClick={saveLearner}
                  >
                    Save Learner
                  </button>
                </div>
              </div>
            )}
            {filteredLearners.length === 0 ? (
              <div className="empty-state">
                <Users size={30} />
                <strong>
                  {learners.length ? 'No matching learners' : 'No learners yet'}
                </strong>
                <span>Add a learner profile with a photo to get started.</span>
              </div>
            ) : (
              <div className="learner-list">
                {filteredLearners.map(l => (
                  <div className="learner-row" key={l.id}>
                    <button
                      className="avatar photo-avatar-button"
                      onClick={() => {
                        setEditingPhotoLearner(l);
                        setReplacementPhoto('');
                      }}
                      aria-label={'View or change photo for ' + l.name}
                    >
                      {l.photo ? (
                        <img src={l.photo} alt={l.name} />
                      ) : (
                        l.name.charAt(0).toUpperCase()
                      )}
                    </button>
                    <div className="learner-info">
                      <strong>{l.name}</strong>
                      <span>
                        {l.className || 'No class'} · {l.sex || 'Sex not set'} ·{' '}
                        {l.id}
                      </span>
                      <label className="enrollment-control">
                        Enrollment status
                        <select
                          value={
                            l.enrollmentStatus ||
                            (JSON.parse(
                              localStorage.getItem(baselineKey) || '[]'
                            ).some((entry: { id: string }) => entry.id === l.id)
                              ? 'original'
                              : 'original')
                          }
                          onChange={event =>
                            changeEnrollmentStatus(
                              l,
                              event.target.value as
                                | 'original'
                                | 'late'
                                | 'trans-in'
                                | 'trans-out'
                                | 'drop-out'
                                | 'nls'
                            )
                          }
                        >
                          <option value="original">Original masterlist</option>
                          <option value="late">Late enrollee</option>
                          <option value="trans-in">Trans-in</option>
                          <option value="trans-out">Trans-out</option>
                          <option value="nls">NLS / Drop-out (No Longer in School)</option>
                        </select>
                      </label>
                      {(l.enrollmentStatus === 'nls' || l.enrollmentStatus === 'drop-out') && (
                        <label className="enrollment-control">
                          Reason for NLS / Drop-out
                          <select value={l.nlsReasonCode || ''} onChange={event => updateNlsReason(l, event.target.value)}>
                            <option value="">Select reason</option>
                            <optgroup label="a. Domestic-Related Factors">
                              <option value="a.1">a.1 Had to take care of siblings</option>
                              <option value="a.2">a.2 Early marriage/pregnancy</option>
                              <option value="a.3">a.3 Parents' attitude toward schooling</option>
                              <option value="a.4">a.4 Family problems</option>
                            </optgroup>
                            <optgroup label="b. Individual-Related Factors">
                              <option value="b.1">b.1 Illness</option>
                              <option value="b.2">b.2 Over-age</option>
                              <option value="b.3">b.3 Death</option>
                              <option value="b.4">b.4 Drug Abuse</option>
                              <option value="b.5">b.5 Poor academic performance</option>
                              <option value="b.6">b.6 Lack of interest/Distractions</option>
                              <option value="b.7">b.7 Hunger/Malnutrition</option>
                            </optgroup>
                            <optgroup label="c. School-Related Factors">
                              <option value="c.1">c.1 Teacher Factor</option>
                              <option value="c.2">c.2 Physical condition of classroom</option>
                              <option value="c.3">c.3 Peer influence</option>
                            </optgroup>
                            <optgroup label="d. Geographic/Environmental">
                              <option value="d.1">d.1 Distance between home and school</option>
                              <option value="d.2">d.2 Armed conflict (incl. Tribal wars & clanfeuds)</option>
                              <option value="d.3">d.3 Calamities/Disasters</option>
                            </optgroup>
                            <optgroup label="e. Financial-Related">
                              <option value="e.1">e.1 Child labor, work</option>
                            </optgroup>
                            <optgroup label="f. Others">
                              <option value="f">f. Others</option>
                            </optgroup>
                          </select>
                        </label>
                      )}
                      <label className="enrollment-control">
                        Effective date
                        <input
                          type="date"
                          value={
                            l.enrollmentStatus === 'trans-out' || l.enrollmentStatus === 'drop-out' || l.enrollmentStatus === 'nls'
                              ? l.transferOutDate || ''
                              : l.enrollmentDate || l.createdAt.slice(0, 10)
                          }
                          onChange={event =>
                            updateEnrollment(
                              l,
                              l.enrollmentStatus || 'late',
                              event.target.value,
                              l.transferSchoolName,
                              l.nlsReasonCode
                            )
                          }
                        />
                      </label>
                    </div>
                    <button
                      className="outline-btn"
                      onClick={() => setEditingQr(l)}
                    >
                      <QrCode size={17} /> QR Code
                    </button>
                    <button
                      className="icon-btn danger"
                      onClick={() => deleteLearner(l.id)}
                      aria-label={'Delete ' + l.name}
                    >
                      <Trash2 size={17} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {tab === 'records' && (
          <section className="panel">
            <div className="form-card sf2-settings">
              <h3>Official DepEd Form 2 (SF2)</h3>
              <p className="muted">
                Form 2 uses the attendance record type saved inside each
                section.
              </p>
              <div className="form-grid">
                <label>
                  School name
                  <input
                    value={sf2SchoolName}
                    onChange={event => {
                      setSf2SchoolName(event.target.value);
                      localStorage.setItem(
                        'sf2-school-name-' + workspaceId,
                        event.target.value
                      );
                    }}
                    placeholder="Enter school name"
                  />
                </label>
                <label>
                  School ID
                  <input
                    value={sf2SchoolId}
                    onChange={event => {
                      setSf2SchoolId(event.target.value);
                      localStorage.setItem(
                        'sf2-school-id-' + workspaceId,
                        event.target.value
                      );
                    }}
                    placeholder="Enter school ID"
                  />
                </label>
                <label>
                  Grade level
                  <input
                    value={sf2Grade}
                    onChange={event => {
                      setSf2Grade(event.target.value);
                      localStorage.setItem(
                        'sf2-grade-' + workspaceId,
                        event.target.value
                      );
                    }}
                    placeholder="e.g. Grade 8"
                  />
                </label>
                <label>
                  School year
                  <input
                    value={sf2SchoolYear}
                    onChange={event => {
                      setSf2SchoolYear(event.target.value);
                      localStorage.setItem(
                        'sf2-school-year-' + workspaceId,
                        event.target.value
                      );
                    }}
                    placeholder="2026-2027"
                  />
                </label>
                <label>
                  Adviser name
                  <input
                    value={sf2AdviserName}
                    onChange={event => {
                      setSf2AdviserName(event.target.value);
                      localStorage.setItem('sf2-adviser-name-' + workspaceId, event.target.value);
                    }}
                    placeholder="Enter adviser full name"
                  />
                </label>
                <label>
                  School head name
                  <input
                    value={sf2SchoolHeadName}
                    onChange={event => {
                      setSf2SchoolHeadName(event.target.value);
                      localStorage.setItem('sf2-school-head-name-' + workspaceId, event.target.value);
                    }}
                    placeholder="Enter school head full name"
                  />
                </label>
                <label>
                  Section for SF2
                  <select
                    value={sf2Section}
                    onChange={event => {
                      const name = event.target.value;
                      setSf2Section(name);
                      try {
                        const saved = JSON.parse(
                          localStorage.getItem('sf2-enroll-' + workspaceId + '-' + name) || '{}'
                        );
                        setSf2EnrollMale(saved.m ?? '');
                        setSf2EnrollFemale(saved.f ?? '');
                      } catch {
                        setSf2EnrollMale('');
                        setSf2EnrollFemale('');
                      }
                    }}
                  >
                    <option value="">Choose section</option>
                    {sections.map(section => (
                      <option key={section.id} value={section.name}>
                        {section.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="form-actions">
                <button
                  className={
                    'finalize-btn ' +
                    (sf2Section && isFinalized(recordDate, sf2Section)
                      ? 'unfinalize'
                      : 'finalize')
                  }
                  onClick={() => toggleFinalizeDay(recordDate, sf2Section)}
                  disabled={
                    !sf2Section ||
                    recordDate < getAppStartDate() ||
                    recordDate > today() ||
                    isHoliday(recordDate)
                  }
                >
                  {!sf2Section ? (
                    'Select a Section First'
                  ) : isFinalized(recordDate, sf2Section) ? (
                    <>
                      <Unlock size={17} /> Click to Unfinalize Attendance
                    </>
                  ) : (
                    <>
                      <Lock size={17} /> Click to Finalize Attendance
                    </>
                  )}
                </button>
                <button
                  className="primary-btn"
                  onClick={() => void exportSF2()}
                  disabled={!sf2Section || sf2Busy}
                >
                  {sf2Busy ? 'Preparing SF2...' : 'Download Official SF2 Excel'}
                </button>
              </div>
              <p className="privacy-note">
                {isHoliday(recordDate)
                  ? 'Holiday / no-class day: excluded from school days, attendance, and present/absent totals.'
                  : recordDate < getAppStartDate()
                    ? 'This date is before the app was first used. You can fill in attendance for it in the virtual attendance record.'
                    : sf2Section && isFinalized(recordDate, sf2Section)
                      ? '🔒 Attendance for ' +
                        sf2Section +
                        ' is finalized for this date. Unfinalizing unlocks only this section.'
                      : recordDate >= today()
                        ? 'Attendance is open for ' +
                          (sf2Section || 'the selected section') +
                          '. Finalize it when checking is complete.'
                        : 'Previous dates since the app was first used are automatically finalized when this app is opened.'}
              </p>
            </div>
            <div className="section-heading">
              <div>
                <h2>Attendance Records</h2>
                <p className="muted">Review and export daily attendance.</p>
              </div>
              <button
                className="primary-btn small"
                onClick={exportExcel}
                disabled={!attendance.some(a => a.date === recordDate)}
              >
                <Download size={17} /> Export Excel
              </button>
            </div>
            <div className="record-filters">
              <label className="date-field">
                Date
                <input
                  type="date"
                  value={recordDate}
                  onChange={e => setRecordDate(e.target.value)}
                />
              </label>
              <div className="searchbox">
                <Search size={18} />
                <input
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  placeholder="Search learner..."
                />
              </div>
            </div>
            <div className="record-summary">
              <strong>{filteredRecords.length}</strong>
              <span>
                present on {recordDate} ·{' '}
                {sf2Section && isFinalized(recordDate, sf2Section)
                  ? 'Finalized · ' + sf2Section
                  : 'Not finalized'}
              </span>
            </div>
            {filteredRecords.length === 0 ? (
              <div className="empty-state">
                <ClipboardList size={30} />
                <strong>No attendance records</strong>
                <span>No learners have been marked present for this date.</span>
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>LEARNER</th>
                      <th>CLASS</th>
                      <th>TIME</th>
                      <th>STATUS</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRecords.map(r => (
                      <tr key={r.id}>
                        <td>
                          <strong>{r.name}</strong>
                          <small>{r.learnerId}</small>
                        </td>
                        <td>{r.className || '—'}</td>
                        <td>{r.time}</td>
                        <td>
                          <span className="present-tag">Present</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>

      {tutorialOpen && (
        <div
          className="tutorial-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tutorial-title"
        >
          <div className="tutorial-card">
            <div className="tutorial-topline">
              <span className="tutorial-kicker">QUICK START GUIDE</span>
              <button className="tutorial-skip" onClick={finishTutorial}>
                Skip tutorial
              </button>
            </div>
            <div
              className="tutorial-progress"
              aria-label={
                'Step ' + (tutorialStep + 1) + ' of ' + tutorialSteps.length
              }
            >
              {tutorialSteps.map((step, index) => (
                <span
                  key={step.title}
                  className={
                    index <= tutorialStep
                      ? 'progress-dot active'
                      : 'progress-dot'
                  }
                />
              ))}
            </div>
            <div className="tutorial-step-count">
              STEP {tutorialStep + 1} OF {tutorialSteps.length}
            </div>
            <h2 id="tutorial-title">{tutorialSteps[tutorialStep].title}</h2>
            <p className="tutorial-description">
              {tutorialSteps[tutorialStep].body}
            </p>
            <div className="tutorial-tip">
              <strong>TIP</strong>
              <span>{tutorialSteps[tutorialStep].tip}</span>
            </div>
            <div className="tutorial-actions">
              <button
                className="tutorial-back"
                onClick={() => setTutorialStep(step => Math.max(0, step - 1))}
                disabled={tutorialStep === 0}
              >
                Back
              </button>
              {tutorialStep < tutorialSteps.length - 1 ? (
                <button
                  className="primary-btn tutorial-next"
                  onClick={() =>
                    setTutorialStep(step =>
                      Math.min(tutorialSteps.length - 1, step + 1)
                    )
                  }
                >
                  Next <span aria-hidden="true">→</span>
                </button>
              ) : (
                <button
                  className="primary-btn tutorial-next"
                  onClick={finishTutorial}
                >
                  Finish guide <CheckCircle2 size={17} />
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {editingPhotoLearner && (
        <div
          className="modal-backdrop photo-viewer-backdrop"
          onClick={closePhotoViewer}
        >
          <div
            className="qr-modal photo-viewer-modal"
            onClick={event => event.stopPropagation()}
          >
            <button
              className="modal-close"
              onClick={closePhotoViewer}
              aria-label="Close photo viewer"
            >
              <X size={20} />
            </button>
            <h2>Learner Photo</h2>
            <p>{editingPhotoLearner.name}</p>
            <div className="learner-photo-large">
              {replacementPhoto || editingPhotoLearner.photo ? (
                <img
                  src={replacementPhoto || editingPhotoLearner.photo}
                  alt={editingPhotoLearner.name + ' photo'}
                />
              ) : (
                <div className="photo-empty-state">
                  <ImagePlus size={36} />
                  <span>No photo uploaded yet</span>
                </div>
              )}
            </div>
            <input
              ref={editPhotoRef}
              type="file"
              accept="image/*"
              hidden
              onChange={async event => {
                const file = event.target.files?.[0];
                if (!file) return;
                try {
                  setReplacementPhoto(await compressPhoto(file));
                } catch {
                  window.alert(
                    'Unable to read this photo. Please choose another image.'
                  );
                }
              }}
            />
            <button
              className="secondary-btn full"
              onClick={() => editPhotoRef.current?.click()}
            >
              <ImagePlus size={17} />{' '}
              {editingPhotoLearner.photo ? 'Choose New Photo' : 'Upload Photo'}
            </button>
            {replacementPhoto && (
              <button
                className="primary-btn full"
                onClick={saveReplacementPhoto}
              >
                <CheckCircle2 size={17} /> Save New Photo
              </button>
            )}
            <p className="photo-viewer-note">
              The photo is saved on this device and used in the scan result
              overlay.
            </p>
          </div>
        </div>
      )}
      {presentSummaryOpen && (() => {
        const sectionName = sections.some(item => item.name === presentSummarySection)
          ? presentSummarySection
          : sections[0]?.name || '';
        const summary = sectionName ? getTodaySummary(sectionName) : null;
        const renderList = (title: string, rows: TodaySummaryRow[], tone: string) =>
          rows.length > 0 && (
            <div className={'present-summary-list ' + tone}>
              <h3>{title} ({rows.length})</h3>
              <ol>
                {rows.map(row => (
                  <li key={row.learner.id}>
                    <span>{row.learner.name}</span>
                    <small>{row.detail}</small>
                  </li>
                ))}
              </ol>
            </div>
          );
        return (
          <div className="modal-backdrop" onClick={() => setPresentSummaryOpen(false)}>
            <div
              className="present-summary-modal"
              role="dialog"
              aria-label="Today's attendance summary"
              onClick={event => event.stopPropagation()}
            >
              <button
                className="modal-close"
                onClick={() => setPresentSummaryOpen(false)}
                aria-label="Close summary"
              >
                <X size={20} />
              </button>
              <h2>Today's Attendance</h2>
              <p className="present-summary-date">
                {new Date().toLocaleDateString(undefined, {
                  weekday: 'long',
                  month: 'long',
                  day: 'numeric',
                })}
              </p>
              {!sections.length ? (
                <p className="present-summary-note">
                  No sections yet. Add a section and upload your masterlist first.
                </p>
              ) : (
                <>
                  <label className="present-summary-picker">
                    Section
                    <select
                      value={sectionName}
                      onChange={event => setPresentSummarySection(event.target.value)}
                    >
                      {sections.map(item => (
                        <option key={item.id} value={item.name}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {summary && summary.holiday ? (
                    <p className="present-summary-note">
                      Today is marked as a holiday / no-class day.
                    </p>
                  ) : summary && (
                    <>
                      <div className="present-summary-counts">
                        <div className="count-present">
                          <b>{summary.present.length}</b>
                          <span>Present</span>
                        </div>
                        {summary.half.length > 0 && (
                          <div className="count-half">
                            <b>{summary.half.length}</b>
                            <span>Half-day</span>
                          </div>
                        )}
                        <div className="count-absent">
                          <b>{summary.absent.length}</b>
                          <span>Absent</span>
                        </div>
                      </div>
                      {!summary.taken && (
                        <p className="present-summary-note">
                          No QR scans yet today in this section, so every learner counts as present.
                        </p>
                      )}
                      {renderList('Absent', summary.absent, 'tone-absent')}
                      {renderList('Half-day', summary.half, 'tone-half')}
                      {renderList('Present', summary.present, 'tone-present')}
                      {!summary.present.length && !summary.half.length && !summary.absent.length && (
                        <p className="present-summary-note">
                          No learners are enrolled in this section yet.
                        </p>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </div>
        );
      })()}
      {editingQr && (
        <div className="modal-backdrop" onClick={() => setEditingQr(null)}>
          <div className="qr-modal" onClick={e => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setEditingQr(null)}>
              <X size={20} />
            </button>
            <div className="modal-avatar">
              {editingQr.photo ? (
                <img src={editingQr.photo} alt={editingQr.name} />
              ) : (
                editingQr.name.charAt(0)
              )}
            </div>
            <h2>{editingQr.name}</h2>
            <p>
              {editingQr.className || 'No class'} · {editingQr.id}
            </p>
            <div className="qr-code">
              <QRCodeSVG
                value={qrValue(editingQr.id)}
                size={210}
                level="H"
                includeMargin
              />
            </div>
            <strong className="qr-caption">PERSONAL ATTENDANCE QR</strong>
            <button
              className="primary-btn full"
              onClick={() => {
                const svg = document.querySelector('.qr-code svg');
                if (!svg) return;
                const blob = new Blob(
                  [new XMLSerializer().serializeToString(svg)],
                  { type: 'image/svg+xml' }
                );
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = editingQr.id + '-QR.svg';
                a.click();
                URL.revokeObjectURL(url);
              }}
            >
              Download QR Code
            </button>
          </div>
        </div>
      )}
      {tab === 'sections' && activeSection && (
        <div className="bulk-qr-source" aria-hidden="true">
          {learners
            .filter(learner => learner.className === activeSection.name)
            .slice()
            .sort((a, b) => {
              const sexOrder =
                (a.sex === 'Male' ? 0 : a.sex === 'Female' ? 1 : 2) -
                (b.sex === 'Male' ? 0 : b.sex === 'Female' ? 1 : 2);
              return sexOrder || a.name.localeCompare(b.name);
            })
            .map((learner, index) => (
              <div data-bulk-qr-index={index} key={learner.id}>
                <QRCodeSVG
                  value={qrValue(learner.id)}
                  size={256}
                  level="H"
                  includeMargin
                />
              </div>
            ))}
        </div>
      )}
      <footer>
        SKimmy Scanner <span>·</span> You come, I scan.
      </footer>
    </div>
  );
}

export default App;

