import { useEffect, useRef, useState } from 'react';
import { api } from './shim/client';
import {
  AlertCircle,
  ChevronDown,
  ChevronUp,
  FileDown,
  FileUp,
  BookMarked,
  ScanLine,
  Loader2,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  KeyRound,
} from 'lucide-react';
import { downloadRubricPdf } from './pdf';
import GradePanel from './GradePanel';
import LibraryView from './LibraryView';
import { loadLibrary, newSaved, saveLibrary } from './library';
import type { SavedRubric } from './library';
import BowPanel from './BowPanel';
import GeminiKeyPanel from './GeminiKeyPanel';
import { loadGeminiKey } from './shim/keys';
import { loadSavedBow, periodLabel, readBowFile, saveBow } from './bow';
import type { Bow, BowCompetency } from './types';
import type {
  Criterion,
  DocInfo,
  Language,
  Orientation,
  PaperSize,
  Rubric,
} from './types';
import {
  GRADE_LEVELS,
  SUBJECTS,
  defaultLevelLabels,
  formatRange,
  criterionRanges,
  isCraftedTask,
} from './rubricUtils';

type View = 'create' | 'library' | 'grade';

const DOC_INFO_KEY = 'deped-rubric-docinfo-v1';
const RUBRIC_KEY = 'deped-rubric-current-v1';

function loadRubric(): Rubric | null {
  try {
    const raw = localStorage.getItem(RUBRIC_KEY);
    if (raw) {
      const r = JSON.parse(raw) as Rubric;
      if (r && Array.isArray(r.criteria) && Array.isArray(r.levelLabels)) return r;
    }
  } catch {
    // storage unavailable
  }
  return null;
}

const EMPTY_DOC_INFO: DocInfo = {
  region: '',
  division: '',
  school: '',
  schoolYear: '',
  quarter: '',
  teacherName: '',
  teacherPosition: 'Teacher',
  checkedBy: '',
  checkedByPosition: 'Master Teacher / Head Teacher',
  notedBy: '',
  notedByPosition: 'School Principal',
};

function loadDocInfo(): DocInfo {
  try {
    const raw = localStorage.getItem(DOC_INFO_KEY);
    if (raw) {
      return { ...EMPTY_DOC_INFO, ...(JSON.parse(raw) as Partial<DocInfo>) };
    }
  } catch {
    // storage unavailable
  }
  return EMPTY_DOC_INFO;
}

function errorMessage(e: unknown): string {
  const err = e as {
    response?: { data?: { error?: string; message?: string } };
  };
  return (
    err?.response?.data?.error ||
    err?.response?.data?.message ||
    'Something went wrong while generating the rubric. Please try again.'
  );
}

interface AutoTextareaProps {
  value: string;
  onChange: (v: string) => void;
  className?: string;
  ariaLabel?: string;
  placeholder?: string;
}

function AutoTextarea({
  value,
  onChange,
  className,
  ariaLabel,
  placeholder,
}: AutoTextareaProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) {
      el.style.height = 'auto';
      el.style.height = `${el.scrollHeight}px`;
    }
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      value={value}
      aria-label={ariaLabel}
      placeholder={placeholder}
      onChange={e => onChange(e.target.value)}
      className={`w-full resize-none overflow-hidden rounded bg-transparent px-1 py-0.5 outline-none hover:bg-amber-50 focus:bg-amber-50 focus:ring-1 focus:ring-amber-400 ${className ?? ''}`}
    />
  );
}

const inputCls =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-200';
const labelCls = 'mb-1 block text-sm font-semibold text-slate-700';

export default function RubricApp() {
  const [task, setTask] = useState('');
  const [gradeLevel, setGradeLevel] = useState('Grade 7');
  const [subject, setSubject] = useState('');
  const [competency, setCompetency] = useState('');
  const [levels, setLevels] = useState(4);
  const [criteriaCount, setCriteriaCount] = useState('auto');
  const [totalPoints, setTotalPoints] = useState('20');
  const [language, setLanguage] = useState<Language>('English');
  const [presentationMode, setPresentationMode] = useState<'auto' | 'always' | 'never'>('auto');
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [rubric, setRubric] = useState<Rubric | null>(null);
  const [docInfo, setDocInfo] = useState<DocInfo>(loadDocInfo);
  const [showDetails, setShowDetails] = useState(false);
  const [paper, setPaper] = useState<PaperSize>('a4');
  const [orientation, setOrientation] = useState<Orientation>('landscape');
  const [pdfError, setPdfError] = useState<string | null>(null);
  const previewRef = useRef<HTMLDivElement>(null);
  const [bow, setBow] = useState<Bow | null>(loadSavedBow);
  const [bowSelected, setBowSelected] = useState<string[]>([]);
  const [view, setView] = useState<View>('create');
  const [library, setLibrary] = useState<SavedRubric[]>(() => loadLibrary(loadRubric()));
  const [currentId, setCurrentId] = useState<string | null>(null);
  const [pickId, setPickId] = useState('');
  const gradeRubricFileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPickId(currentId ?? '');
  }, [currentId]);

  const applyPicked = () => {
    const it = library.find(x => x.id === pickId);
    if (!it) return;
    setRubric(it.rubric);
    setCurrentId(it.id);
    setFormError(null);
  };

  useEffect(() => {
    saveLibrary(library);
  }, [library]);

  // Keep the saved copy of the open rubric up to date with edits.
  useEffect(() => {
    if (!rubric || !currentId) return;
    setLibrary(lib =>
      lib.map(it => (it.id === currentId && it.rubric !== rubric ? { ...it, rubric, updatedAt: Date.now() } : it))
    );
  }, [rubric, currentId]);

  const addToLibrary = (r: Rubric) => {
    const item = newSaved(r);
    setLibrary(lib => [item, ...lib]);
    setCurrentId(item.id);
  };

  const openItem = (it: SavedRubric) => {
    setRubric(it.rubric);
    setCurrentId(it.id);
    setView('create');
    setTimeout(() => previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
  };

  const gradeItem = (it: SavedRubric) => {
    setRubric(it.rubric);
    setCurrentId(it.id);
    setView('grade');
    window.scrollTo({ top: 0 });
  };

  const downloadItem = (it: SavedRubric) => {
    try {
      downloadRubricPdf(it.rubric, docInfo, paper, orientation);
    } catch (e) {
      console.error(e);
    }
  };

  const deleteItem = (id: string) => {
    setLibrary(lib => lib.filter(x => x.id !== id));
    if (id === currentId) {
      setCurrentId(null);
      setRubric(null);
    }
  };

  const restoreItems = (items: SavedRubric[]) =>
    setLibrary(lib => {
      const ids = new Set(lib.map(x => x.id));
      return [...items.filter(x => !ids.has(x.id)), ...lib];
    });

  const startNew = () => {
    setRubric(null);
    setCurrentId(null);
    setTask('');
    setCompetency('');
    setView('create');
    window.scrollTo({ top: 0 });
  };

  const [bowTerm, setBowTerm] = useState('All');
  const [uploadBusy, setUploadBusy] = useState(false);
  const rubricFileRef = useRef<HTMLInputElement>(null);

  const uploadRubric = async (files: FileList | null) => {
    const file = files && files[0];
    if (!file) return;
    setFormError(null);
    setUploadBusy(true);
    try {
      const input = await readBowFile(file);
      if (!input.text && input.images.length === 0) {
        throw new Error('No text could be found in this file. Try a clearer copy.');
      }
      const res = await api.post('/api/rubric/parse', {
        text: input.text,
        images: input.images,
        gradeLevel,
        subject: subject.trim(),
      });
      const data = res.data as Rubric;
      if (!data || !Array.isArray(data.criteria) || data.criteria.length === 0) {
        throw new Error('No rubric criteria were found in this file.');
      }
      const uploaded: Rubric = { ...data, language, source: 'uploaded', sourceFile: file.name };
      setRubric(uploaded);
      addToLibrary(uploaded);
      setTimeout(() => previewRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    } catch (e) {
      console.error(e);
      const err = e as { response?: { data?: { error?: string } } };
      setFormError(
        err?.response?.data?.error ||
          (e instanceof Error && !e.message.startsWith('Request failed') ? e.message : '') ||
          'The rubric file could not be read right now. Please try again.'
      );
    } finally {
      setUploadBusy(false);
    }
  };

  const onBowTermChange = (t: string) => {
    setBowTerm(t);
    if (t !== 'All') setDocInfo(d => ({ ...d, quarter: periodLabel(t) }));
  };

  useEffect(() => {
    saveBow(bow);
  }, [bow]);

  const bowPayload = () => {
    if (!bow) return undefined;
    const pick = (c: BowCompetency) => ({
      quarter: c.quarter,
      week: c.week,
      code: c.code,
      competency: c.competency,
    });
    const chosen = bow.competencies.filter(c => bowSelected.includes(c.id));
    const qs = new Set(chosen.map(c => c.quarter));
    return {
      subject: bow.subject,
      gradeLevel: bow.gradeLevel,
      selected: chosen.map(pick),
      candidates: chosen.length
        ? []
        : (bowTerm === 'All'
            ? bow.competencies
            : bow.competencies.filter(c => c.quarter === bowTerm)
          )
            .slice(0, 150)
            .map(pick),
      standards: bow.standards
        .filter(s =>
          !s.quarter || (chosen.length ? qs.has(s.quarter) : bowTerm === 'All' || s.quarter === bowTerm)
        )
        .slice(0, 8),
    };
  };

  useEffect(() => {
    try {
      localStorage.setItem(DOC_INFO_KEY, JSON.stringify(docInfo));
    } catch {
      // storage unavailable
    }
  }, [docInfo]);

  useEffect(() => {
    try {
      if (rubric) localStorage.removeItem(RUBRIC_KEY);
    } catch {
      // storage unavailable
    }
  }, [rubric]);

  const onGradeChange = (g: string) => {
    setGradeLevel(g);
    if (g === 'Kindergarten') {
      setLevels(3);
    }
  };

  const generate = async () => {
    setFormError(null);
    if (task.trim().length < 5) {
      setFormError('Please describe the performance task or project first.');
      return;
    }
    const tp = parseInt(totalPoints, 10);
    if (!Number.isFinite(tp) || tp < 5 || tp > 200) {
      setFormError('Total points must be a number from 5 to 200.');
      return;
    }
    setLoading(true);
    try {
      const res = await api.post('/api/rubric', {
        task: task.trim(),
        gradeLevel,
        subject: subject.trim(),
        competency: competency.trim(),
        levelLabels: defaultLevelLabels(levels, gradeLevel, language),
        criteriaCount,
        bow: bowPayload(),
        presentation: presentationMode,
        totalPoints: tp,
        language,
      });
      const data = res.data as Rubric;
      if (
        !data ||
        !Array.isArray(data.criteria) ||
        data.criteria.length === 0
      ) {
        throw new Error('empty');
      }
      const generated: Rubric = { ...data, language, source: 'generated' };
      setRubric(generated);
      addToLibrary(generated);
      setTimeout(
        () =>
          previewRef.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          }),
        50
      );
    } catch (e) {
      setFormError(errorMessage(e));
    } finally {
      setLoading(false);
    }
  };

  const patchRubric = (patch: Partial<Rubric>) =>
    setRubric(r => (r ? { ...r, ...patch } : r));

  const updateCriterion = (index: number, patch: Partial<Criterion>) =>
    setRubric(r =>
      r
        ? {
            ...r,
            criteria: r.criteria.map((c, i) =>
              i === index ? { ...c, ...patch } : c
            ),
          }
        : r
    );

  const updateDescriptor = (ci: number, li: number, value: string) =>
    setRubric(r =>
      r
        ? {
            ...r,
            criteria: r.criteria.map((c, i) =>
              i === ci
                ? {
                    ...c,
                    descriptors: c.descriptors.map((d, j) =>
                      j === li ? value : d
                    ),
                  }
                : c
            ),
          }
        : r
    );

  const updateLevelLabel = (li: number, value: string) =>
    setRubric(r =>
      r
        ? {
            ...r,
            levelLabels: r.levelLabels.map((l, j) => (j === li ? value : l)),
          }
        : r
    );

  const addCriterion = () =>
    setRubric(r =>
      r
        ? {
            ...r,
            criteria: [
              ...r.criteria,
              {
                name: 'New Criterion',
                maxPoints: 5,
                descriptors: r.levelLabels.map(() => ''),
              },
            ],
          }
        : r
    );

  const removeCriterion = (index: number) =>
    setRubric(r =>
      r && r.criteria.length > 1
        ? { ...r, criteria: r.criteria.filter((_, i) => i !== index) }
        : r
    );

  const total = rubric
    ? rubric.criteria.reduce((s, c) => s + (Number(c.maxPoints) || 0), 0)
    : 0;

  const download = () => {
    if (!rubric) return;
    setPdfError(null);
    try {
      downloadRubricPdf(rubric, docInfo, paper, orientation);
    } catch (e) {
      console.error(e);
      setPdfError(
        `The PDF could not be created${e instanceof Error && e.message ? ` (${e.message})` : ''}. Please try again.`
      );
    }
  };

  const setInfo = (key: keyof DocInfo, value: string) =>
    setDocInfo(d => ({ ...d, [key]: value }));

  const infoField = (
    key: keyof DocInfo,
    label: string,
    placeholder: string
  ) => (
    <div>
      <label className={labelCls} htmlFor={`info-${key}`}>
        {label}
      </label>
      <input
        id={`info-${key}`}
        className={inputCls}
        value={docInfo[key]}
        placeholder={placeholder}
        onChange={e => setInfo(key, e.target.value)}
      />
    </div>
  );

  // The teacher's own Gemini key (the panel opens by itself until a key is saved).
  const [hasKey, setHasKey] = useState(() => !!loadGeminiKey());
  const [showKey, setShowKey] = useState(false);
  useEffect(() => {
    const onChange = () => {
      const k = !!loadGeminiKey();
      setHasKey(k);
      // Keep the panel open after saving, so the teacher sees that Gemini is ready.
      if (k) setShowKey(true);
    };
    window.addEventListener('gemini-key-changed', onChange);
    return () => window.removeEventListener('gemini-key-changed', onChange);
  }, []);

  return (
    <div className="min-h-screen bg-slate-100 text-slate-900">
      <header className="border-b-4 border-amber-400 bg-blue-900 text-white">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-4">
          <div className="h-11 w-11 shrink-0">
            <img src="./icon.svg" alt="" className="h-11 w-11 rounded-xl shadow-md ring-1 ring-white/20" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-bold leading-tight sm:text-2xl">
              DepEd Rubric Maker
            </h1>
            <p className="text-xs text-blue-100 sm:text-sm">
              Scoring rubrics for performance tasks · Kindergarten to Grade 12
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowKey((v) => !v)}
            aria-expanded={showKey}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold ring-1 ${
              hasKey ? 'bg-white/10 text-white ring-white/30' : 'bg-amber-400 text-blue-950 ring-amber-300'
            }`}
          >
            <KeyRound className="h-4 w-4" /> Gemini key
          </button>
        </div>
      </header>
      {(showKey || !hasKey) && (
        <div className="mx-auto max-w-6xl px-4 pt-4">
          <GeminiKeyPanel onClose={hasKey ? () => setShowKey(false) : undefined} />
        </div>
      )}

      <nav className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 shadow-sm backdrop-blur">
        <div className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-2 sm:px-4">
          {(
            [
              ['create', 'Create', Sparkles],
              ['library', `My Rubrics (${library.length})`, BookMarked],
              ['grade', 'Grade outputs', ScanLine],
            ] as Array<[View, string, typeof Sparkles]>
          ).map(([v, label, Icon]) => (
            <button
              key={v}
              type="button"
              onClick={() => {
                setView(v);
                window.scrollTo({ top: 0 });
              }}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-3 text-sm font-semibold ${
                view === v
                  ? 'border-amber-500 text-blue-900'
                  : 'border-transparent text-slate-500 hover:text-blue-900'
              }`}
            >
              <Icon className="h-4 w-4" /> {label}
            </button>
          ))}
        </div>
      </nav>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
        {view === 'create' && (
          <>
        {/* Input form */}
        <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-6">
          <h2 className="mb-1 text-lg font-bold text-blue-900">
            1. Describe the performance task
          </h2>
          <p className="mb-4 text-sm text-slate-600">
            Type the task or project your learners will do. The rubric is
            written for the grade level you pick.
          </p>

          <div className="grid gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label className={labelCls} htmlFor="task">
                Performance task / project{' '}
                <span className="text-red-600">*</span>
              </label>
              <textarea
                id="task"
                rows={3}
                className={inputCls}
                value={task}
                onChange={e => setTask(e.target.value)}
                placeholder="e.g. Create a poster showing ways to conserve water at home and in school"
              />
            </div>

            <div>
              <label className={labelCls} htmlFor="grade">
                Grade level
              </label>
              <select
                id="grade"
                className={inputCls}
                value={gradeLevel}
                onChange={e => onGradeChange(e.target.value)}
              >
                {GRADE_LEVELS.map(g => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className={labelCls} htmlFor="subject">
                Learning area / subject
              </label>
              <input
                id="subject"
                list="subject-list"
                className={inputCls}
                value={subject}
                onChange={e => setSubject(e.target.value)}
                placeholder="e.g. Science"
              />
              <datalist id="subject-list">
                {SUBJECTS.map(s => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </div>

            <div className="md:col-span-2">
              <label className={labelCls} htmlFor="competency">
                Learning competency{' '}
                <span className="font-normal text-slate-500">(optional)</span>
              </label>
              <input
                id="competency"
                className={inputCls}
                value={competency}
                onChange={e => setCompetency(e.target.value)}
                placeholder="Leave blank and one will be suggested"
              />
            </div>

            <div className="grid grid-cols-2 gap-4 md:col-span-2 md:grid-cols-4">
              <div>
                <label className={labelCls} htmlFor="levels">
                  Performance levels
                </label>
                <select
                  id="levels"
                  className={inputCls}
                  value={levels}
                  onChange={e => setLevels(parseInt(e.target.value, 10))}
                >
                  <option value={3}>3 levels</option>
                  <option value={4}>4 levels</option>
                  <option value={5}>5 levels</option>
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="criteria">
                  No. of criteria
                </label>
                <select
                  id="criteria"
                  className={inputCls}
                  value={criteriaCount}
                  onChange={e => setCriteriaCount(e.target.value)}
                >
                  <option value="auto">Auto</option>
                  {[3, 4, 5, 6].map(n => (
                    <option key={n} value={String(n)}>
                      {n}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelCls} htmlFor="points">
                  Total points
                </label>
                <input
                  id="points"
                  type="number"
                  min={5}
                  max={200}
                  className={inputCls}
                  value={totalPoints}
                  onChange={e => setTotalPoints(e.target.value)}
                />
              </div>
              <div>
                <label className={labelCls} htmlFor="language">
                  Language
                </label>
                <select
                  id="language"
                  className={inputCls}
                  value={language}
                  onChange={e => setLanguage(e.target.value as Language)}
                >
                  <option value="English">English</option>
                  <option value="Filipino">Filipino</option>
                </select>
              </div>
            </div>

            <div className="md:col-span-2">
              <label
                className="mb-1 block text-sm font-semibold text-slate-700"
                htmlFor="presentation"
              >
                Presentation criterion (neatness, layout, readability)
              </label>
              <select
                id="presentation"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-sm sm:w-auto"
                value={presentationMode}
                onChange={e => setPresentationMode(e.target.value as 'auto' | 'always' | 'never')}
              >
                <option value="auto">Auto: add for crafted outputs (chart, diorama, portfolio…)</option>
                <option value="always">Always include</option>
                <option value="never">Don&apos;t include</option>
              </select>
              {presentationMode === 'auto' && task.trim().length > 4 && (
                <p
                  className={`mt-1 text-xs ${isCraftedTask(task) ? 'font-medium text-green-700' : 'text-slate-500'}`}
                  data-testid="presentation-hint"
                >
                  {isCraftedTask(task)
                    ? '✓ Crafted output detected: a Presentation criterion will be added.'
                    : 'No crafted output detected: no Presentation criterion will be added. Choose "Always include" to add one.'}
                </p>
              )}
            </div>

            <div className="md:col-span-2">
              <p className="text-xs text-slate-500">
                Level labels:{' '}
                <span className="font-medium text-slate-700">
                  {defaultLevelLabels(levels, gradeLevel, language).join(' · ')}
                </span>{' '}
                (you can rename them after generating)
              </p>
            </div>
          </div>

          <BowPanel
            bow={bow}
            selected={bowSelected}
            term={bowTerm}
            onTermChange={onBowTermChange}
            gradeLevel={gradeLevel}
            onLoaded={b => {
              setBow(b);
              setBowTerm('All');
              setBowSelected([]);
              if (!subject.trim() && b.subject) setSubject(b.subject);
              if (GRADE_LEVELS.includes(b.gradeLevel)) onGradeChange(b.gradeLevel);
            }}
            onSelectedChange={setBowSelected}
            onRemove={() => {
              setBow(null);
              setBowTerm('All');
              setBowSelected([]);
            }}
          />

          {/* School details */}
          <div className="mt-5 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setShowDetails(s => !s)}
              className="flex w-full items-center justify-between px-4 py-3 text-left text-sm font-semibold text-blue-900"
            >
              <span>
                School & signatory details for the PDF header (optional, saved
                on this device)
              </span>
              {showDetails ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
            {showDetails && (
              <div className="grid gap-4 border-t border-slate-200 p-4 sm:grid-cols-2 lg:grid-cols-3">
                {infoField('region', 'Region', 'e.g. Region IV-A CALABARZON')}
                {infoField(
                  'division',
                  'Schools Division',
                  'e.g. Schools Division of Laguna'
                )}
                {infoField('school', 'School', 'e.g. San Pablo Central School')}
                {infoField('quarter', 'Term / Quarter', 'e.g. Term 1')}
                {infoField('schoolYear', 'School Year', 'e.g. 2026-2027')}
                <div className="hidden lg:block" />
                {infoField('teacherName', 'Prepared by (Teacher)', 'Full name')}
                {infoField('checkedBy', 'Checked by', 'Full name (optional)')}
                {infoField('notedBy', 'Noted by', 'Full name (optional)')}
                {infoField('teacherPosition', 'Position', 'Teacher III')}
                {infoField('checkedByPosition', 'Position', 'Master Teacher I')}
                {infoField('notedByPosition', 'Position', 'Principal I')}
              </div>
            )}
          </div>

          {formError && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <button
            type="button"
            onClick={generate}
            disabled={loading}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-900 px-5 py-3 text-base font-semibold text-white shadow hover:bg-blue-800 disabled:cursor-wait disabled:opacity-70 sm:w-auto"
          >
            {loading ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Sparkles className="h-5 w-5" />
            )}
            {loading
              ? 'Generating rubric…'
              : rubric
                ? 'Generate new rubric'
                : 'Generate Rubric'}
          </button>

          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4 text-sm">
            <span className="text-slate-600">Already have a rubric?</span>
            <button
              type="button"
              onClick={() => rubricFileRef.current?.click()}
              disabled={uploadBusy || loading}
              className="inline-flex items-center gap-2 rounded-lg border border-blue-900 bg-white px-3 py-2 text-sm font-semibold text-blue-900 hover:bg-blue-50 disabled:opacity-60"
            >
              {uploadBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
              {uploadBusy ? 'Reading rubric…' : 'Upload existing rubric'}
            </button>
            <span className="text-xs text-slate-500">PDF, Word, Excel or photo</span>
            <input
              ref={rubricFileRef}
              type="file"
              className="hidden"
              aria-label="Upload existing rubric file"
              accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,image/*"
              onChange={e => {
                void uploadRubric(e.target.files);
                e.target.value = '';
              }}
            />
          </div>
        </section>

        {/* Preview */}
        {rubric && (
          <section ref={previewRef} className="space-y-3">
            <div className="flex flex-col gap-3 rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <h2 className="text-lg font-bold text-blue-900">
                  2. Review, edit & download
                </h2>
                <p className="text-sm text-slate-600">
                  {rubric.source === 'uploaded'
                    ? `Uploaded from ${rubric.sourceFile ?? 'your file'}. Check that it matches your original, then tap any text to edit.`
                    : 'Tap any text in the rubric to edit it.'}
                  {currentId ? ' Saved in My Rubrics; your changes save automatically.' : ''}
                </p>
              </div>
              <div className="flex flex-wrap items-end gap-2">
                <div>
                  <label
                    className="mb-1 block text-xs font-semibold text-slate-600"
                    htmlFor="paper"
                  >
                    Paper
                  </label>
                  <select
                    id="paper"
                    className="rounded-lg border border-slate-300 px-2 py-2 text-sm"
                    value={paper}
                    onChange={e => setPaper(e.target.value as PaperSize)}
                  >
                    <option value="a4">A4</option>
                    <option value="letter">Letter (8.5×11)</option>
                    <option value="legal">Long bond (8.5×13)</option>
                  </select>
                </div>
                <div>
                  <label
                    className="mb-1 block text-xs font-semibold text-slate-600"
                    htmlFor="orientation"
                  >
                    Orientation
                  </label>
                  <select
                    id="orientation"
                    className="rounded-lg border border-slate-300 px-2 py-2 text-sm"
                    value={orientation}
                    onChange={e =>
                      setOrientation(e.target.value as Orientation)
                    }
                  >
                    <option value="landscape">Landscape</option>
                    <option value="portrait">Portrait</option>
                  </select>
                </div>
                <button
                  type="button"
                  onClick={addCriterion}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50"
                >
                  <Plus className="h-4 w-4" /> Criterion
                </button>
                <button
                  type="button"
                  onClick={generate}
                  disabled={loading}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-50 disabled:opacity-60"
                >
                  <RotateCcw className="h-4 w-4" /> Regenerate
                </button>
                <button
                  type="button"
                  onClick={download}
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-blue-950 shadow hover:bg-amber-400"
                >
                  <FileDown className="h-4 w-4" /> Download PDF
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setView('grade');
                    window.scrollTo({ top: 0 });
                  }}
                  className="inline-flex items-center gap-2 rounded-lg bg-blue-900 px-4 py-2 text-sm font-bold text-white shadow hover:bg-blue-800"
                >
                  <ScanLine className="h-4 w-4" /> Grade outputs
                </button>
              </div>
            </div>

            {pdfError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              >
                {pdfError}
              </div>
            )}

            {/* Paper-like preview */}
            <div className="rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
              <div className="p-4 sm:p-8">
                <div className="text-center leading-tight">
                  <p className="text-sm">Republic of the Philippines</p>
                  <p className="text-lg font-bold">Department of Education</p>
                  {docInfo.region && (
                    <p className="text-sm uppercase">{docInfo.region}</p>
                  )}
                  {docInfo.division && (
                    <p className="text-sm uppercase">{docInfo.division}</p>
                  )}
                  {docInfo.school && (
                    <p className="font-bold uppercase">{docInfo.school}</p>
                  )}
                </div>
                <hr className="my-3 border-t-2 border-slate-800" />
                <p className="text-center text-lg font-bold tracking-wide">
                  SCORING RUBRIC
                </p>
                <AutoTextarea
                  ariaLabel="Rubric title"
                  value={rubric.title}
                  onChange={v => patchRubric({ title: v })}
                  className="text-center text-base font-bold"
                />

                <div className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2">
                  <div className="flex items-center gap-1">
                    <span className="font-bold">Learning Area:</span>
                    <input
                      aria-label="Learning area"
                      className="flex-1 rounded px-1 py-0.5 outline-none hover:bg-amber-50 focus:bg-amber-50"
                      value={rubric.subject}
                      placeholder="—"
                      onChange={e => patchRubric({ subject: e.target.value })}
                    />
                  </div>
                  <div>
                    <span className="font-bold">Grade Level:</span>{' '}
                    {rubric.gradeLevel}
                  </div>
                  {(docInfo.quarter || docInfo.schoolYear) && (
                    <>
                      <div>
                        <span className="font-bold">
                          {/^q/i.test(docInfo.quarter.trim()) ? 'Quarter:' : 'Term:'}
                        </span>{' '}
                        {docInfo.quarter || '—'}
                      </div>
                      <div>
                        <span className="font-bold">School Year:</span>{' '}
                        {docInfo.schoolYear || '—'}
                      </div>
                    </>
                  )}
                </div>
                <div className="mt-2 flex gap-1 text-sm">
                  <span className="shrink-0 pt-0.5 font-bold">
                    Performance Task:
                  </span>
                  <AutoTextarea
                    ariaLabel="Performance task description"
                    value={rubric.taskDescription}
                    onChange={v => patchRubric({ taskDescription: v })}
                  />
                </div>
                <div className="flex gap-1 text-sm">
                  <span className="shrink-0 pt-0.5 font-bold">
                    Learning Competency:
                  </span>
                  <AutoTextarea
                    ariaLabel="Learning competency"
                    value={rubric.learningCompetency}
                    onChange={v => patchRubric({ learningCompetency: v })}
                  />
                </div>
                {rubric.performanceStandard ? (
                  <div className="flex gap-1 text-sm">
                    <span className="shrink-0 pt-0.5 font-bold">Performance Standard:</span>
                    <AutoTextarea
                      ariaLabel="Performance standard"
                      value={rubric.performanceStandard}
                      onChange={v => patchRubric({ performanceStandard: v })}
                    />
                  </div>
                ) : null}
                <div className="mt-3 grid gap-3 text-sm sm:grid-cols-[45%_30%_25%] sm:gap-0">
                  <div className="flex gap-1 pr-4">
                    <span className="font-bold">Name of Learner:</span>
                    <span className="flex-1 border-b border-slate-700" />
                  </div>
                  <div className="flex gap-1 pr-4">
                    <span className="font-bold">Grade &amp; Section:</span>
                    <span className="flex-1 border-b border-slate-700" />
                  </div>
                  <div className="flex gap-1">
                    <span className="font-bold">Date:</span>
                    <span className="flex-1 border-b border-slate-700" />
                  </div>
                </div>

                <div className="mt-4 overflow-x-auto">
                <p className="mb-1 text-xs text-slate-500 sm:hidden">
                  Swipe the table sideways to see all levels →
                </p>
                <table
                  className="w-full min-w-[760px] table-fixed border-collapse text-sm"
                  data-testid="rubric-table"
                >
                  <thead>
                    <tr className="bg-blue-50">
                      <th className="w-[17%] border border-slate-700 p-2">
                        CRITERIA
                      </th>
                      {rubric.levelLabels.map((l, li) => (
                        <th key={li} className="border border-slate-700 p-1">
                          <AutoTextarea
                            ariaLabel={`Level ${li + 1} label`}
                            value={l}
                            onChange={v => updateLevelLabel(li, v)}
                            className="text-center font-bold uppercase"
                          />
                        </th>
                      ))}
                      <th className="w-[72px] border border-slate-700 p-2">
                        SCORE
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rubric.criteria.map((c, ci) => {
                      const ranges = criterionRanges(c, rubric.levelLabels.length);
                      return (
                        <tr key={ci} className="align-top">
                          <td className="border border-slate-700 p-1">
                            <AutoTextarea
                              ariaLabel={`Criterion ${ci + 1} name`}
                              value={c.name}
                              onChange={v => updateCriterion(ci, { name: v })}
                              className="font-bold"
                            />
                            <div className="mt-1 flex items-center gap-1 px-1 text-xs text-slate-600">
                              <input
                                type="number"
                                min={1}
                                aria-label={`Criterion ${ci + 1} points`}
                                className="w-14 rounded border border-slate-300 px-1 py-0.5 text-xs"
                                value={c.maxPoints}
                                onChange={e =>
                                  updateCriterion(ci, {
                                    ranges: undefined,
                                    maxPoints: Math.max(
                                      0,
                                      parseInt(e.target.value, 10) || 0
                                    ),
                                  })
                                }
                              />
                              pts
                              <button
                                type="button"
                                onClick={() => removeCriterion(ci)}
                                disabled={rubric.criteria.length <= 1}
                                aria-label={`Remove criterion ${ci + 1}`}
                                className="ml-auto rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-30"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                          {rubric.levelLabels.map((_, li) => (
                            <td
                              key={li}
                              className="border border-slate-700 p-1"
                            >
                              <AutoTextarea
                                ariaLabel={`Criterion ${ci + 1} level ${li + 1} descriptor`}
                                value={c.descriptors[li] ?? ''}
                                onChange={v => updateDescriptor(ci, li, v)}
                                className="text-[13px] leading-snug"
                              />
                              <p className="mt-1 px-1 text-xs font-semibold text-blue-900">
                                {formatRange(ranges[li])}
                              </p>
                            </td>
                          ))}
                          <td className="border border-slate-700 p-2" />
                        </tr>
                      );
                    })}
                    <tr>
                      <td
                        colSpan={rubric.levelLabels.length + 1}
                        className="border border-slate-700 p-2 text-right font-bold"
                      >
                        TOTAL SCORE
                      </td>
                      <td
                        className="border border-slate-700 p-2 text-center font-bold"
                        data-testid="rubric-total"
                      >
                        / {total}
                      </td>
                    </tr>
                  </tbody>
                </table>
                </div>

                <div className="mt-8 grid gap-6 text-sm sm:grid-cols-3">
                  {(
                    [
                      [
                        'Prepared by:',
                        docInfo.teacherName,
                        docInfo.teacherPosition,
                      ],
                      [
                        'Checked by:',
                        docInfo.checkedBy,
                        docInfo.checkedByPosition,
                      ],
                      ['Noted by:', docInfo.notedBy, docInfo.notedByPosition],
                    ] as Array<[string, string, string]>
                  )
                    .filter(
                      ([label, name]) => label === 'Prepared by:' || name.trim()
                    )
                    .map(([label, name, position]) => (
                      <div key={label}>
                        <p>{label}</p>
                        <p className="mt-6 border-b border-slate-700 text-center font-bold uppercase">
                          {name || ' '}
                        </p>
                        <p className="text-center text-xs">{position}</p>
                      </div>
                    ))}
                </div>
              </div>
            </div>
            <p className="text-center text-xs text-slate-500">
              AI-generated draft. Check the criteria and learning competency
              against your curriculum guide before use.
            </p>
          </section>
        )}
                </>
        )}

        {view === 'library' && (
          <LibraryView
            items={library}
            onOpen={openItem}
            onGrade={gradeItem}
            onDownload={downloadItem}
            onDelete={deleteItem}
            onRestore={restoreItems}
            onCreate={startNew}
          />
        )}

        {view === 'grade' && (
          <section
            className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 sm:p-5"
            data-testid="grade-rubric-picker"
          >
            <label
              htmlFor="grade-rubric-select"
              className="mb-1 block text-sm font-semibold text-slate-700"
            >
              Rubric to grade with
            </label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <select
                id="grade-rubric-select"
                aria-label="Choose a saved rubric"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                value={pickId}
                onChange={e => setPickId(e.target.value)}
              >
                <option value="">
                  {library.length > 0 ? 'Choose a saved rubric…' : 'No saved rubrics yet'}
                </option>
                {[...library]
                  .sort((a, b) => b.updatedAt - a.updatedAt)
                  .map(it => (
                    <option key={it.id} value={it.id}>
                      {[
                        it.rubric.title || 'Untitled rubric',
                        it.rubric.gradeLevel,
                        `${it.rubric.criteria.reduce((s, c) => s + (Number(c.maxPoints) || 0), 0)} pts`,
                        it.rubric.source === 'uploaded' ? 'Uploaded' : 'Generated',
                      ]
                        .filter(x => x)
                        .join(' · ')}
                    </option>
                  ))}
              </select>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={applyPicked}
                  disabled={!pickId || pickId === currentId}
                  className="flex-1 rounded-lg bg-blue-900 px-5 py-2 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-50 sm:flex-none"
                >
                  {pickId && pickId === currentId ? 'In use' : 'Use'}
                </button>
                <button
                  type="button"
                  onClick={() => gradeRubricFileRef.current?.click()}
                  disabled={uploadBusy}
                  className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg border border-blue-900 bg-white px-3 py-2 text-sm font-semibold text-blue-900 hover:bg-blue-50 disabled:opacity-60 sm:flex-none"
                >
                  {uploadBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
                  {uploadBusy ? 'Reading…' : 'Upload rubric'}
                </button>
              </div>
            </div>
            <input
              ref={gradeRubricFileRef}
              type="file"
              className="hidden"
              aria-label="Upload a rubric to grade with"
              accept=".pdf,.docx,.xlsx,.xls,.csv,.txt,image/*"
              onChange={e => {
                void uploadRubric(e.target.files);
                e.target.value = '';
              }}
            />
            <p className="mt-2 text-xs text-slate-500">
              Pick a saved rubric and tap Use, or upload a rubric file (PDF, Word, Excel or photo). Uploaded rubrics
              are also saved to My Rubrics.
            </p>
            {formError && (
              <div
                role="alert"
                className="mt-2 flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}
          </section>
        )}

        {view === 'grade' &&
          (rubric ? (
            <>
              <GradePanel
                key={currentId ?? 'unsaved'}
                rubric={rubric}
                docInfo={docInfo}
                paper={paper}
                orientation={orientation}
              />
            </>
          ) : (
            <section className="rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200">
              <ScanLine className="mx-auto h-10 w-10 text-slate-400" />
              <p className="mt-2 font-semibold text-slate-800">No rubric selected yet</p>
              <p className="mt-1 text-sm text-slate-600">
                Choose a saved rubric above and tap Use, or tap Upload rubric.
              </p>
            </section>
          ))}
      </main>
    </div>
  );
}
