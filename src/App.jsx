import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search, Plus, X, ChevronRight, AlertTriangle, Paperclip, ExternalLink,
  Trash2, Pencil, Link2, Store, CalendarDays, User, Clock,
  MessageSquare, Loader2, CheckCircle2, Send, Inbox,
  ArrowUpDown, Download, Bell, ListChecks, Circle, ChevronDown, Upload,
  ArrowLeft, ClipboardList, Globe, ShieldCheck, LogOut,
  KeyRound, Monitor, Server, Eye, EyeOff, Copy
} from 'lucide-react';
import Papa from 'papaparse';
import { db, auth, googleProvider } from './firebase';
import {
  collection, doc, onSnapshot, setDoc, deleteDoc, arrayUnion, writeBatch,
} from 'firebase/firestore';
import { onAuthStateChanged, signInWithPopup, signInWithEmailAndPassword, signOut } from 'firebase/auth';

// TODO: replace with your real Google Workspace domain (e.g. 'qlub.com').
// Google sign-ins outside this domain get signed back out automatically.
const ALLOWED_EMAIL_DOMAIN = 'qlub.io';

const RECORDS_COLLECTION = 'posRecords';
const ASSIGNEES_DOC_PATH = ['meta', 'assignees'];
const COUNTRIES_DOC_PATH = ['meta', 'countries'];
const KEY_TASKS_COLLECTION = 'keyTasks';
const INCOMING_REQUESTS_COLLECTION = 'incomingRequests';
const NEW_INTEGRATIONS_COLLECTION = 'newIntegrationRequests';
const VAULT_COLLECTION = 'posVault';

const REQUIRED_FIELDS = [
  { key: 'posName', label: 'POS name' },
  { key: 'restaurantName', label: 'Restaurant name' },
  { key: 'dueDate', label: 'Due date' },
  { key: 'expectedGMV', label: 'Expected GMV' },
  { key: 'posContact', label: 'POS email/phone' },
  { key: 'jiraLink', label: 'Jira link' },
  { key: 'status', label: 'Integration status' },
  { key: 'priority', label: 'Priority' },
  { key: 'type', label: 'PAT/QSR/Mixed' },
  { key: 'assignee', label: 'Assignee' },
];

const STATUS_OPTIONS = [
  'Pending with Vendor',
  'Pending with Sales',
  'POS Discovery',
  'POS Implementation',
  'Ready for Live Test',
  'Ready for Go Live',
  'Ready - Find Restaurant',
  'Halted',
];
const STATUS_STYLES = {
  'Pending with Vendor': 'bg-amber-100 text-amber-800',
  'Pending with Sales': 'bg-pink-100 text-rose-700',
  'POS Discovery': 'bg-blue-100 text-blue-700',
  'POS Implementation': 'bg-indigo-100 text-indigo-700',
  'Ready for Live Test': 'bg-emerald-100 text-emerald-800',
  'Ready for Go Live': 'bg-lime-100 text-lime-800',
  'Ready - Find Restaurant': 'bg-purple-100 text-purple-700',
  'Halted': 'bg-red-100 text-red-700',
};

const ONGOING_STATUSES = STATUS_OPTIONS.filter((s) => s !== 'Ready for Go Live');

const PRIORITY_OPTIONS = ['High', 'Medium', 'Low'];
const PRIORITY_STYLES = {
  High: 'bg-red-50 text-red-700',
  Medium: 'bg-amber-50 text-amber-700',
  Low: 'bg-slate-100 text-slate-600',
};

const TYPE_OPTIONS = ['PAT', 'QSR', 'Mixed'];
const TYPE_STYLES = {
  PAT: 'bg-violet-50 text-violet-700',
  QSR: 'bg-indigo-50 text-indigo-700',
  Mixed: 'bg-gradient-to-r from-violet-100 to-indigo-100 text-violet-700',
};

const DEFAULT_ASSIGNEES = [
  'Piyumi Weerasinghe',
  'Mohamad Alnayef',
  'Tareq Ziyad',
  'Mohammed Faraz',
  'Emad Babkr',
];

// --- New Onboardings (separate lightweight log, its own page) ---
const NI_PRODUCT_OPTIONS = ['QSR', 'PAT', 'Mixed', 'Tablet Solution', 'SoftPOS'];
const NI_PRODUCT_STYLES = {
  QSR: 'bg-indigo-50 text-indigo-700',
  PAT: 'bg-violet-50 text-violet-700',
  Mixed: 'bg-gradient-to-r from-violet-100 to-indigo-100 text-violet-700',
  'Tablet Solution': 'bg-cyan-50 text-cyan-700',
  SoftPOS: 'bg-pink-50 text-pink-700',
};

const NI_STATUS_OPTIONS = ['New', 'In Progress', 'Blocked', 'Completed'];
const NI_STATUS_STYLES = {
  New: 'bg-blue-50 text-blue-700',
  'In Progress': 'bg-amber-50 text-amber-700',
  Blocked: 'bg-red-50 text-red-700',
  Completed: 'bg-emerald-50 text-emerald-700',
};

const NI_INTEGRATED_BY_OPTIONS = ['Tech team', 'Mohammed Faraz', 'Mohammed Ahmed'];
const DEFAULT_COUNTRIES = ['KSA', 'KW', 'BH', 'EG', 'JO'];

function emptyNiDraft() {
  return {
    id: null,
    requestDate: '',
    restaurant: '',
    pos: '',
    country: 'KSA',
    product: 'QSR',
    status: 'New',
    completionDate: '',
    integratedBy: 'Tech team',
    comments: '',
    createdAt: null,
    updatedAt: null,
  };
}

// --- POS Vault (separate page, stores access credentials) ---
const VAULT_TYPES = [
  { key: 'remote', label: 'AnyDesk / TeamViewer Access', icon: Monitor },
  { key: 'pos', label: 'POS Credentials', icon: Store },
  { key: 'emc', label: 'EMC Access', icon: Server },
];
const VAULT_TYPE_LABELS = VAULT_TYPES.reduce((acc, t) => { acc[t.key] = t.label; return acc; }, {});
const VAULT_TYPE_STYLES = {
  remote: 'bg-blue-50 text-blue-700',
  pos: 'bg-violet-50 text-violet-700',
  emc: 'bg-amber-50 text-amber-700',
};

function emptyVaultDraft(type) {
  return {
    id: null,
    type: type || '',
    restaurant: '',
    country: 'KSA',
    remoteId: '',
    remotePassword: '',
    posName: '',
    baseUrl: '',
    posUsername: '',
    posPassword: '',
    emcUsername: '',
    emcShortname: '',
    emcPassword: '',
    createdAt: null,
    updatedAt: null,
  };
}

function generateId() {
  return `pos_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function emptyDraft() {
  return {
    id: null,
    posName: '',
    restaurantName: '',
    dueDate: '',
    expectedGMV: '',
    posContact: '',
    jiraLink: '',
    status: 'Pending with Vendor',
    priority: 'Medium',
    type: 'PAT',
    assignee: '',
    attachments: [],
    notes: [],
    completed: false,
    createdAt: null,
    updatedAt: null,
  };
}

function emptyTaskDraft() {
  return {
    id: null,
    name: '',
    restaurant: '',
    priority: 'Medium',
    links: [],
    completed: false,
    comments: [],
    createdAt: null,
    updatedAt: null,
  };
}

function daysOpen(createdAt) {
  if (!createdAt) return 0;
  const ms = Date.now() - new Date(createdAt).getTime();
  return Math.max(0, Math.floor(ms / 86400000));
}

function csvEscape(value) {
  const str = String(value ?? '');
  if (/[",\n]/.test(str)) return '"' + str.replace(/"/g, '""') + '"';
  return str;
}

function buildCSV(list) {
  const headers = ['POS Name', 'Restaurant', 'Status', 'Priority', 'Type', 'Due Date', 'Expected GMV (SAR)', 'Assignee'];
  const rows = list.map((r) => [
    r.posName || '',
    r.restaurantName || '',
    r.status || '',
    r.priority || '',
    r.type || '',
    formatDate(r.dueDate),
    r.expectedGMV ? Number(r.expectedGMV).toLocaleString('en-US') : '',
    r.assignee || '',
  ]);
  return [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n');
}

const EXPORT_FILE_NAMES = { readyLive: 'ready-for-go-live', incomplete: 'needs-attention', ongoing: 'ongoing-integrations' };

function exportCSV(list, filterKey) {
  const csv = buildCSV(list);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `integration-tracker-${EXPORT_FILE_NAMES[filterKey] || 'export'}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function buildNiCSV(list) {
  const headers = ['Request Date', 'Restaurant Unique', 'POS', 'Country', 'Product', 'Status', 'Completion Date', 'Integrated By', 'Comments'];
  const rows = list.map((r) => [
    formatDate(r.requestDate),
    r.restaurant || '',
    r.pos || '',
    r.country || '',
    r.product || '',
    r.status || '',
    formatDate(r.completionDate),
    r.integratedBy || '',
    r.comments || '',
  ]);
  return [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n');
}

function exportNiCSV(list) {
  const csv = buildNiCSV(list);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'new-onboardings.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// --- Bulk import (download template / upload CSV) ---
const IMPORT_COLUMNS = [
  { label: 'POS Name', key: 'posName' },
  { label: 'Restaurant Name', key: 'restaurantName' },
  { label: 'Due Date (YYYY-MM-DD)', key: 'dueDate' },
  { label: 'Expected GMV (SAR)', key: 'expectedGMV' },
  { label: 'POS Email/Phone', key: 'posContact' },
  { label: 'Jira Link', key: 'jiraLink' },
  { label: 'Status', key: 'status' },
  { label: 'Priority', key: 'priority' },
  { label: 'Type (PAT/QSR/Mixed)', key: 'type' },
  { label: 'Assignee', key: 'assignee' },
  { label: 'Notes', key: 'notes' },
];

function normalizeHeader(h) {
  return (h || '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z]/g, '');
}

const HEADER_KEY_BY_NORMALIZED = IMPORT_COLUMNS.reduce((acc, c) => {
  acc[normalizeHeader(c.label)] = c.key;
  return acc;
}, {});

function downloadTemplateCSV() {
  const headers = IMPORT_COLUMNS.map((c) => c.label);
  const exampleRow = [
    'EXAMPLE - delete this row', 'Sample Restaurant', '2026-08-15', '500000',
    'contact@pos.com', 'https://yourteam.atlassian.net/browse/PW-001',
    'Pending with Vendor', 'Medium', 'QSR', '', 'Any starting context worth recording',
  ];
  const csv = [headers, exampleRow].map((row) => row.map(csvEscape).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'integration-tracker-template.csv';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function matchOption(value, options) {
  if (!value) return '';
  const v = String(value).trim().toLowerCase();
  const found = options.find((o) => o.toLowerCase() === v);
  return found || '';
}

function parseImportedRow(rawRow, rowNumber, assigneeList) {
  const mapped = {};
  Object.entries(rawRow).forEach(([rawKey, value]) => {
    const key = HEADER_KEY_BY_NORMALIZED[normalizeHeader(rawKey)];
    if (key) mapped[key] = typeof value === 'string' ? value.trim() : value;
  });

  const posName = mapped.posName || '';
  if (!posName || posName.toUpperCase().startsWith('EXAMPLE')) {
    return { skip: true };
  }

  const warnings = [];

  const status = matchOption(mapped.status, STATUS_OPTIONS);
  if (mapped.status && !status) {
    warnings.push(`Row ${rowNumber} (${posName}): status "${mapped.status}" not recognized, left blank`);
  }

  const priority = matchOption(mapped.priority, PRIORITY_OPTIONS);
  if (mapped.priority && !priority) {
    warnings.push(`Row ${rowNumber} (${posName}): priority "${mapped.priority}" not recognized, left blank`);
  }

  const type = matchOption(mapped.type, TYPE_OPTIONS);
  if (mapped.type && !type) {
    warnings.push(`Row ${rowNumber} (${posName}): type "${mapped.type}" not recognized, left blank`);
  }

  const assignee = mapped.assignee || '';
  const newAssignee = assignee && !assigneeList.includes(assignee) ? assignee : null;
  if (newAssignee) {
    warnings.push(`Row ${rowNumber} (${posName}): assignee "${assignee}" wasn't in your list — added it`);
  }

  let dueDate = '';
  if (mapped.dueDate) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(mapped.dueDate)) {
      dueDate = mapped.dueDate;
    } else {
      warnings.push(`Row ${rowNumber} (${posName}): due date "${mapped.dueDate}" isn't YYYY-MM-DD, left blank`);
    }
  }

  let expectedGMV = '';
  if (mapped.expectedGMV) {
    const num = Number(String(mapped.expectedGMV).replace(/[^0-9.]/g, ''));
    if (Number.isFinite(num) && num > 0) {
      expectedGMV = String(num);
    } else {
      warnings.push(`Row ${rowNumber} (${posName}): GMV "${mapped.expectedGMV}" isn't a valid number, left blank`);
    }
  }

  const record = {
    ...emptyDraft(),
    posName,
    restaurantName: mapped.restaurantName || '',
    dueDate,
    expectedGMV,
    posContact: mapped.posContact || '',
    jiraLink: mapped.jiraLink || '',
    status: status || emptyDraft().status,
    priority: priority || emptyDraft().priority,
    type: type || emptyDraft().type,
    assignee,
    notes: mapped.notes
      ? [{ id: generateId(), text: mapped.notes, timestamp: new Date().toISOString() }]
      : [],
  };

  return { skip: false, record, warnings, newAssignee };
}

function getCompleteness(record) {
  const missing = REQUIRED_FIELDS.filter(
    (f) => !record[f.key] || String(record[f.key]).trim() === ''
  );
  const filled = REQUIRED_FIELDS.length - missing.length;
  const percent = Math.round((filled / REQUIRED_FIELDS.length) * 100);
  return { percent, missing: missing.map((f) => f.label) };
}

function ringColor(percent) {
  if (percent === 100) return '#7C3AED';
  if (percent >= 60) return '#D97706';
  return '#DC2626';
}

function formatGMV(value) {
  if (value === '' || value === null || value === undefined) return '—';
  const num = Number(value);
  if (Number.isNaN(num)) return '—';
  return 'SAR ' + num.toLocaleString('en-US');
}

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value + 'T00:00:00');
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

function timeAgo(iso) {
  if (!iso) return '';
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function isOverdue(record) {
  if (!record.dueDate || record.status === 'Ready for Go Live') return false;
  const d = new Date(record.dueDate + 'T00:00:00');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return d < today;
}

function initials(name) {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/);
  return parts.slice(0, 2).map((p) => p[0]?.toUpperCase()).join('');
}

function CompletenessRing({ percent, size = 34 }) {
  const radius = (size - 4) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percent / 100) * circumference;
  const color = ringColor(percent);
  return (
    <div className="relative flex-shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: 'rotate(-90deg)' }}>
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#F1EFFE" strokeWidth="3.5" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth="3.5"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          strokeLinecap="round"
        />
      </svg>
      <span
        className="absolute inset-0 flex items-center justify-center font-semibold"
        style={{ color, fontSize: size * 0.28 }}
      >
        {percent}
      </span>
    </div>
  );
}

function Badge({ children, className }) {
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-medium whitespace-nowrap ${className}`}>
      {children}
    </span>
  );
}

function FieldLabel({ children, missing }) {
  return (
    <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
      {children}
      {missing && <span className="w-1.5 h-1.5 rounded-full bg-red-400" title="Required field missing" />}
    </label>
  );
}

function PasswordField({ label, value, onChange, placeholder, missing }) {
  const [reveal, setReveal] = useState(false);
  const copy = () => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
  };
  return (
    <div>
      <FieldLabel missing={missing}>{label}</FieldLabel>
      <div className="relative">
        <input
          type={reveal ? 'text' : 'password'}
          value={value}
          onChange={onChange}
          placeholder={placeholder}
          autoComplete="off"
          className="w-full pl-3 pr-16 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
        />
        <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
          <button type="button" onClick={() => setReveal((v) => !v)} className="p-1 rounded hover:bg-slate-100 text-slate-400 transition" title={reveal ? 'Hide' : 'Show'}>
            {reveal ? <EyeOff size={14} /> : <Eye size={14} />}
          </button>
          <button type="button" onClick={copy} className="p-1 rounded hover:bg-slate-100 text-slate-400 transition" title="Copy">
            <Copy size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}

function DaysOpenBadge({ createdAt }) {
  const days = daysOpen(createdAt);
  let cls = 'bg-slate-100 text-slate-600';
  if (days >= 7) cls = 'bg-red-50 text-red-700';
  else if (days >= 3) cls = 'bg-amber-50 text-amber-700';
  return <Badge className={cls}>{days === 0 ? 'Opened today' : `Open ${days}d`}</Badge>;
}

function GoogleIcon({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.6 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.1 8 3l6-6C34.9 5.1 29.8 3 24 3 12.4 3 3 12.4 3 24s9.4 21 21 21 21-9.4 21-21c0-1.2-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.6 15.9 18.9 13 24 13c3.1 0 5.8 1.1 8 3l6-6C34.9 5.1 29.8 3 24 3c-7.5 0-14 4.2-17.7 10.7z" />
      <path fill="#4CAF50" d="M24 45c5.7 0 10.7-1.9 14.6-5.2l-6.7-5.5C29.7 36 26.9 37 24 37c-5.3 0-9.7-3.4-11.3-8l-6.6 5.1C9.9 40.6 16.4 45 24 45z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.3-2.3 4.3-4.2 5.7l6.7 5.5C41.4 36.4 45 30.7 45 24c0-1.2-.1-2.4-.4-3.5z" />
    </svg>
  );
}

function SignInScreen({
  onGoogleSignIn, onPasswordSignIn, error,
  pwEmail, setPwEmail, pwPassword, setPwPassword, pwLoading,
  showPasswordSignIn, setShowPasswordSignIn,
}) {
  return (
    <div className="min-h-screen w-full bg-white flex items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-11 h-11 rounded-xl bg-violet-600 flex items-center justify-center flex-shrink-0">
            <ShieldCheck size={22} className="text-white" />
          </div>
          <div>
            <p className="font-display font-bold text-slate-900 leading-tight">Integration Tracker</p>
            <p className="text-xs text-slate-400">Access Portal</p>
          </div>
        </div>

        <div className="border border-slate-200 rounded-2xl p-6">
          <h1 className="font-display font-bold text-xl text-slate-900 mb-1">Sign in</h1>
          <p className="text-sm text-slate-500 mb-5">Use your @{ALLOWED_EMAIL_DOMAIN} Google account.</p>

          <button
            onClick={onGoogleSignIn}
            className="w-full flex items-center justify-center gap-3 border border-slate-200 hover:bg-slate-50 rounded-xl px-4 py-3 text-sm font-medium text-slate-700 transition"
          >
            <GoogleIcon /> Continue with Google
          </button>

          {error && <p className="text-xs text-red-500 mt-3">{error}</p>}

          <div className="border-t border-slate-100 mt-5 pt-4">
            <button
              onClick={() => setShowPasswordSignIn((v) => !v)}
              className="text-xs text-slate-400 hover:text-slate-600 transition flex items-center gap-1"
            >
              <ChevronRight size={12} className={`transition-transform ${showPasswordSignIn ? 'rotate-90' : ''}`} />
              Super-admin password sign-in
            </button>
            {showPasswordSignIn && (
              <form onSubmit={onPasswordSignIn} className="mt-3 space-y-2">
                <input
                  type="email"
                  value={pwEmail}
                  onChange={(e) => setPwEmail(e.target.value)}
                  placeholder="Email"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                />
                <input
                  type="password"
                  value={pwPassword}
                  onChange={(e) => setPwPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                />
                <button
                  type="submit"
                  disabled={pwLoading}
                  className="w-full bg-slate-800 hover:bg-slate-900 text-white text-sm font-medium py-2 rounded-lg transition disabled:opacity-50"
                >
                  {pwLoading ? 'Signing in...' : 'Sign in'}
                </button>
              </form>
            )}
          </div>
        </div>

        <p className="text-center text-xs text-slate-300 mt-5">Integration Tracker · Access Portal</p>
      </div>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState('');
  const [showPasswordSignIn, setShowPasswordSignIn] = useState(false);
  const [pwEmail, setPwEmail] = useState('');
  const [pwPassword, setPwPassword] = useState('');
  const [pwLoading, setPwLoading] = useState(false);

  const [currentView, setCurrentView] = useState('tracker'); // 'tracker' | 'newIntegrations' | 'vault'

  // New Onboardings (separate page)
  const [newIntegrations, setNewIntegrations] = useState([]);
  const [niDrawerOpen, setNiDrawerOpen] = useState(false);
  const [niDraft, setNiDraft] = useState(emptyNiDraft());
  const [isNewNi, setIsNewNi] = useState(true);
  const [confirmDeleteNi, setConfirmDeleteNi] = useState(false);
  const [countryList, setCountryList] = useState(DEFAULT_COUNTRIES);
  const [addingCountry, setAddingCountry] = useState(false);
  const [newCountryName, setNewCountryName] = useState('');

  // POS Vault (separate page)
  const [vaultItems, setVaultItems] = useState([]);
  const [vaultDrawerOpen, setVaultDrawerOpen] = useState(false);
  const [vaultStep, setVaultStep] = useState('type'); // 'type' | 'form'
  const [vaultDraft, setVaultDraft] = useState(emptyVaultDraft());
  const [isNewVault, setIsNewVault] = useState(true);
  const [confirmDeleteVault, setConfirmDeleteVault] = useState(false);

  const [records, setRecords] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [draft, setDraft] = useState(emptyDraft());
  const [isNew, setIsNew] = useState(true);
  const [noteInput, setNoteInput] = useState('');
  const [attachInput, setAttachInput] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [toast, setToast] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearConfirmText, setClearConfirmText] = useState('');
  const [showCompletedRecords, setShowCompletedRecords] = useState(false);
  const fileInputRef = useRef(null);
  const [importing, setImporting] = useState(false);
  const [importSummary, setImportSummary] = useState(null); // { addedCount, skippedCount, warnings }
  const [activeFilter, setActiveFilter] = useState(null); // null | 'readyLive' | 'incomplete' | 'ongoing'
  const [assigneeList, setAssigneeList] = useState(DEFAULT_ASSIGNEES);
  const [addingAssignee, setAddingAssignee] = useState(false);
  const [newAssigneeName, setNewAssigneeName] = useState('');

  // Sorting (Ready for go live / Ongoing integrations views only)
  const [sortBy, setSortBy] = useState('dueDate'); // 'dueDate' | 'gmv' | 'priority'
  const [sortDir, setSortDir] = useState('desc');

  // Status tabs within "Ongoing integrations"
  const [statusTab, setStatusTab] = useState('All');

  // Key Tasks
  const [keyTasks, setKeyTasks] = useState([]);
  const [taskFormOpen, setTaskFormOpen] = useState(false);
  const [taskDraft, setTaskDraft] = useState(emptyTaskDraft());
  const [isNewTask, setIsNewTask] = useState(true);
  const [taskLinkInput, setTaskLinkInput] = useState('');
  const [taskCommentInput, setTaskCommentInput] = useState('');
  const [confirmDeleteTaskId, setConfirmDeleteTaskId] = useState(null);
  const [showCompletedTasks, setShowCompletedTasks] = useState(false);

  // Incoming requests (from the integration bot)
  const [incomingRequests, setIncomingRequests] = useState([]);
  const [requestsPanelOpen, setRequestsPanelOpen] = useState(false);

  // --- Auth ---
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
      setAuthLoading(false);
    });
    return () => unsub();
  }, []);

  const handleGoogleSignIn = async () => {
    setAuthError('');
    try {
      googleProvider.setCustomParameters({ hd: ALLOWED_EMAIL_DOMAIN });
      const result = await signInWithPopup(auth, googleProvider);
      const email = result.user.email || '';
      if (ALLOWED_EMAIL_DOMAIN && ALLOWED_EMAIL_DOMAIN !== 'yourcompany.com' && !email.endsWith('@' + ALLOWED_EMAIL_DOMAIN)) {
        await signOut(auth);
        setAuthError(`Please sign in with your @${ALLOWED_EMAIL_DOMAIN} Google account.`);
      }
    } catch (e) {
      setAuthError('Could not sign in. Please try again.');
      console.error(e);
    }
  };

  const handlePasswordSignIn = async (e) => {
    e.preventDefault();
    setAuthError('');
    setPwLoading(true);
    try {
      await signInWithEmailAndPassword(auth, pwEmail.trim(), pwPassword);
    } catch (err) {
      setAuthError('Invalid email or password.');
      console.error(err);
    } finally {
      setPwLoading(false);
    }
  };

  const handleSignOut = () => signOut(auth);

  // --- Real-time data (only once signed in) ---
  useEffect(() => {
    if (!user) return;

    const unsubRecords = onSnapshot(
      collection(db, RECORDS_COLLECTION),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        setRecords(list);
        setLoaded(true);
      },
      (err) => {
        console.error('Records listener error', err);
        setLoaded(true);
      }
    );

    const assigneesRef = doc(db, ...ASSIGNEES_DOC_PATH);
    const unsubAssignees = onSnapshot(
      assigneesRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (Array.isArray(data.list) && data.list.length) setAssigneeList(data.list);
        } else {
          setDoc(assigneesRef, { list: DEFAULT_ASSIGNEES }).catch((e) => console.error(e));
        }
      },
      (err) => console.error('Assignees listener error', err)
    );

    const countriesRef = doc(db, ...COUNTRIES_DOC_PATH);
    const unsubCountries = onSnapshot(
      countriesRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (Array.isArray(data.list) && data.list.length) setCountryList(data.list);
        } else {
          setDoc(countriesRef, { list: DEFAULT_COUNTRIES }).catch((e) => console.error(e));
        }
      },
      (err) => console.error('Countries listener error', err)
    );

    const unsubTasks = onSnapshot(
      collection(db, KEY_TASKS_COLLECTION),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        setKeyTasks(list);
      },
      (err) => console.error('Key tasks listener error', err)
    );

    const unsubRequests = onSnapshot(
      collection(db, INCOMING_REQUESTS_COLLECTION),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => new Date(b.submittedAt || 0) - new Date(a.submittedAt || 0));
        setIncomingRequests(list);
      },
      (err) => console.error('Incoming requests listener error', err)
    );

    const unsubNewIntegrations = onSnapshot(
      collection(db, NEW_INTEGRATIONS_COLLECTION),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => new Date(b.requestDate || 0) - new Date(a.requestDate || 0));
        setNewIntegrations(list);
      },
      (err) => console.error('New integrations listener error', err)
    );

    const unsubVault = onSnapshot(
      collection(db, VAULT_COLLECTION),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => (a.restaurant || '').localeCompare(b.restaurant || ''));
        setVaultItems(list);
      },
      (err) => console.error('Vault listener error', err)
    );

    return () => {
      unsubRecords();
      unsubAssignees();
      unsubCountries();
      unsubTasks();
      unsubRequests();
      unsubNewIntegrations();
      unsubVault();
    };
  }, [user]);

  useEffect(() => {
    if (activeFilter !== 'ongoing') setStatusTab('All');
  }, [activeFilter]);

  const persistAssignee = (name) => {
    const assigneesRef = doc(db, ...ASSIGNEES_DOC_PATH);
    setDoc(assigneesRef, { list: arrayUnion(name) }, { merge: true }).catch((e) =>
      console.error('Failed to save assignee', e)
    );
  };

  const addAssignee = () => {
    const name = newAssigneeName.trim();
    if (!name) return;
    if (!assigneeList.includes(name)) persistAssignee(name);
    setDraft((d) => ({ ...d, assignee: name }));
    setNewAssigneeName('');
    setAddingAssignee(false);
  };

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(''), 1800);
  };

  const activeRecords = useMemo(() => records.filter((r) => !r.completed), [records]);
  const completedRecords = useMemo(() => records.filter((r) => r.completed), [records]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let base = q ? activeRecords.filter((r) => (r.posName || '').toLowerCase().includes(q)) : activeRecords;
    if (activeFilter === 'readyLive') base = base.filter((r) => r.status === 'Ready for Go Live');
    else if (activeFilter === 'incomplete') base = base.filter((r) => getCompleteness(r).percent < 100);
    else if (activeFilter === 'ongoing') {
      base = base.filter((r) => r.status !== 'Ready for Go Live');
      if (statusTab !== 'All') base = base.filter((r) => r.status === statusTab);
    }

    const sortable = activeFilter === 'readyLive' || activeFilter === 'ongoing';
    const priorityRank = { High: 3, Medium: 2, Low: 1 };

    return [...base].sort((a, b) => {
      if (sortable && sortBy === 'gmv') {
        const av = Number(a.expectedGMV) || 0;
        const bv = Number(b.expectedGMV) || 0;
        return sortDir === 'desc' ? bv - av : av - bv;
      }
      if (sortable && sortBy === 'priority') {
        const av = priorityRank[a.priority] || 0;
        const bv = priorityRank[b.priority] || 0;
        return sortDir === 'desc' ? bv - av : av - bv;
      }
      if (!a.dueDate && !b.dueDate) return 0;
      if (!a.dueDate) return 1;
      if (!b.dueDate) return -1;
      return new Date(a.dueDate) - new Date(b.dueDate);
    });
  }, [activeRecords, search, activeFilter, sortBy, sortDir, statusTab]);

  const stats = useMemo(() => {
    const total = activeRecords.length;
    const readyLive = activeRecords.filter((r) => r.status === 'Ready for Go Live').length;
    const incomplete = activeRecords.filter((r) => getCompleteness(r).percent < 100).length;
    const ongoing = activeRecords.filter((r) => r.status !== 'Ready for Go Live').length;
    return { total, readyLive, incomplete, ongoing };
  }, [activeRecords]);

  const toggleFilter = (key) => {
    setActiveFilter((prev) => (prev === key ? null : key));
  };

  const FILTER_LABELS = { readyLive: 'Ready for go live', incomplete: 'Needs attention', ongoing: 'Ongoing integrations' };

  const openNew = () => {
    setDraft(emptyDraft());
    setIsNew(true);
    setConfirmDelete(false);
    setNoteInput('');
    setAttachInput('');
    setAddingAssignee(false);
    setNewAssigneeName('');
    setDrawerOpen(true);
  };

  const openEdit = (record) => {
    setDraft({ ...record, attachments: [...(record.attachments || [])], notes: [...(record.notes || [])] });
    setIsNew(false);
    setConfirmDelete(false);
    setNoteInput('');
    setAttachInput('');
    setAddingAssignee(false);
    setNewAssigneeName('');
    setDrawerOpen(true);
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    setConfirmDelete(false);
  };

  const saveDraft = async () => {
    if (!draft.posName.trim()) {
      showToast('POS name is required');
      return;
    }
    const now = new Date().toISOString();
    try {
      if (isNew) {
        const id = generateId();
        const record = { ...draft, id, createdAt: now, updatedAt: now };
        await setDoc(doc(db, RECORDS_COLLECTION, id), record);
      } else {
        await setDoc(doc(db, RECORDS_COLLECTION, draft.id), { ...draft, updatedAt: now });
      }
      showToast(isNew ? 'POS added' : 'Changes saved');
      closeDrawer();
    } catch (e) {
      console.error(e);
      showToast('Failed to save — check your connection');
    }
  };

  const deleteRecord = async () => {
    try {
      await deleteDoc(doc(db, RECORDS_COLLECTION, draft.id));
      showToast('POS removed');
      closeDrawer();
    } catch (e) {
      console.error(e);
      showToast('Failed to delete');
    }
  };

  const toggleRecordComplete = async (record) => {
    const now = new Date().toISOString();
    try {
      await setDoc(doc(db, RECORDS_COLLECTION, record.id), { ...record, completed: !record.completed, updatedAt: now });
      showToast(record.completed ? 'Moved back to active' : 'Marked as completed');
      closeDrawer();
    } catch (e) {
      console.error(e);
      showToast('Failed to update');
    }
  };

  // --- New Onboardings ---
  const persistCountry = (code) => {
    const countriesRef = doc(db, ...COUNTRIES_DOC_PATH);
    setDoc(countriesRef, { list: arrayUnion(code) }, { merge: true }).catch((e) =>
      console.error('Failed to save country', e)
    );
  };

  const addCountry = () => {
    const code = newCountryName.trim().toUpperCase();
    if (!code) return;
    if (!countryList.includes(code)) persistCountry(code);
    setNiDraft((d) => ({ ...d, country: code }));
    setNewCountryName('');
    setAddingCountry(false);
  };

  const openNiForm = () => {
    setNiDraft(emptyNiDraft());
    setIsNewNi(true);
    setConfirmDeleteNi(false);
    setAddingCountry(false);
    setNewCountryName('');
    setNiDrawerOpen(true);
  };

  const openEditNi = (item) => {
    setNiDraft({ ...item });
    setIsNewNi(false);
    setConfirmDeleteNi(false);
    setAddingCountry(false);
    setNewCountryName('');
    setNiDrawerOpen(true);
  };

  const closeNiDrawer = () => {
    setNiDrawerOpen(false);
    setConfirmDeleteNi(false);
    setAddingCountry(false);
    setNewCountryName('');
  };

  const saveNi = async () => {
    if (!niDraft.restaurant.trim()) {
      showToast('Restaurant unique is required');
      return;
    }
    const now = new Date().toISOString();
    try {
      if (isNewNi) {
        const id = generateId();
        await setDoc(doc(db, NEW_INTEGRATIONS_COLLECTION, id), { ...niDraft, id, createdAt: now, updatedAt: now });
      } else {
        await setDoc(doc(db, NEW_INTEGRATIONS_COLLECTION, niDraft.id), { ...niDraft, updatedAt: now });
      }
      showToast(isNewNi ? 'Onboarding added' : 'Onboarding updated');
      closeNiDrawer();
    } catch (e) {
      console.error(e);
      showToast('Failed to save');
    }
  };

  const deleteNi = async () => {
    try {
      await deleteDoc(doc(db, NEW_INTEGRATIONS_COLLECTION, niDraft.id));
      showToast('Onboarding removed');
      closeNiDrawer();
    } catch (e) {
      console.error(e);
      showToast('Failed to delete');
    }
  };

  // --- POS Vault ---
  const openVaultForm = () => {
    setVaultDraft(emptyVaultDraft());
    setIsNewVault(true);
    setConfirmDeleteVault(false);
    setVaultStep('type');
    setVaultDrawerOpen(true);
  };

  const selectVaultType = (type) => {
    setVaultDraft((d) => ({ ...d, type }));
    setVaultStep('form');
  };

  const openEditVault = (item) => {
    setVaultDraft({ ...item });
    setIsNewVault(false);
    setConfirmDeleteVault(false);
    setVaultStep('form');
    setVaultDrawerOpen(true);
  };

  const closeVaultDrawer = () => {
    setVaultDrawerOpen(false);
    setConfirmDeleteVault(false);
  };

  const saveVault = async () => {
    if (!vaultDraft.restaurant.trim()) {
      showToast('Restaurant unique is required');
      return;
    }
    const now = new Date().toISOString();
    try {
      if (isNewVault) {
        const id = generateId();
        await setDoc(doc(db, VAULT_COLLECTION, id), { ...vaultDraft, id, createdAt: now, updatedAt: now });
      } else {
        await setDoc(doc(db, VAULT_COLLECTION, vaultDraft.id), { ...vaultDraft, updatedAt: now });
      }
      showToast(isNewVault ? 'Credential added' : 'Credential updated');
      closeVaultDrawer();
    } catch (e) {
      console.error(e);
      showToast('Failed to save');
    }
  };

  const deleteVault = async () => {
    try {
      await deleteDoc(doc(db, VAULT_COLLECTION, vaultDraft.id));
      showToast('Credential removed');
      closeVaultDrawer();
    } catch (e) {
      console.error(e);
      showToast('Failed to delete');
    }
  };

  // --- Bulk import ---
  const triggerFileInput = () => fileInputRef.current?.click();

  const processImportedRows = async (rows) => {
    const now = new Date().toISOString();
    const newRecords = [];
    const newAssignees = [];
    let warnings = [];
    let skipped = 0;

    rows.forEach((row, idx) => {
      const result = parseImportedRow(row, idx + 2, assigneeList); // +2 = header row + 1-indexing
      if (result.skip) {
        skipped++;
        return;
      }
      newRecords.push({ ...result.record, id: generateId(), createdAt: now, updatedAt: now });
      if (result.newAssignee && !newAssignees.includes(result.newAssignee)) newAssignees.push(result.newAssignee);
      warnings = warnings.concat(result.warnings);
    });

    if (newRecords.length === 0) {
      showToast('No valid rows found in that file');
      setImportSummary({ addedCount: 0, skippedCount: skipped, warnings });
      return;
    }

    try {
      const batch = writeBatch(db);
      newRecords.forEach((r) => {
        batch.set(doc(db, RECORDS_COLLECTION, r.id), r);
      });
      await batch.commit();

      if (newAssignees.length) {
        const assigneesRef = doc(db, ...ASSIGNEES_DOC_PATH);
        await setDoc(assigneesRef, { list: arrayUnion(...newAssignees) }, { merge: true });
      }

      setImportSummary({ addedCount: newRecords.length, skippedCount: skipped, warnings });
      showToast(`Imported ${newRecords.length} POS`);
    } catch (e) {
      console.error(e);
      showToast('Import failed — check your connection');
    }
  };

  const handleFileSelected = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setImportSummary(null);
    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        await processImportedRows(results.data);
        setImporting(false);
        e.target.value = '';
      },
      error: (err) => {
        console.error(err);
        showToast('Failed to read that CSV file');
        setImporting(false);
        e.target.value = '';
      },
    });
  };

  const clearAll = async () => {
    try {
      await Promise.all(records.map((r) => deleteDoc(doc(db, RECORDS_COLLECTION, r.id))));
      setConfirmClear(false);
      showToast('All data cleared');
    } catch (e) {
      console.error(e);
      showToast('Failed to clear all data');
    }
  };

  const addAttachment = () => {
    const val = attachInput.trim();
    if (!val) return;
    setDraft((d) => ({ ...d, attachments: [...(d.attachments || []), val] }));
    setAttachInput('');
  };

  const removeAttachment = (idx) => {
    setDraft((d) => ({ ...d, attachments: d.attachments.filter((_, i) => i !== idx) }));
  };

  const addNote = () => {
    const val = noteInput.trim();
    if (!val) return;
    const note = { id: generateId(), text: val, timestamp: new Date().toISOString() };
    setDraft((d) => ({ ...d, notes: [note, ...(d.notes || [])] }));
    setNoteInput('');
  };

  const removeNote = (id) => {
    setDraft((d) => ({ ...d, notes: d.notes.filter((n) => n.id !== id) }));
  };

  // --- Key Tasks ---
  const openNewTask = () => {
    setTaskDraft(emptyTaskDraft());
    setIsNewTask(true);
    setTaskLinkInput('');
    setTaskCommentInput('');
    setTaskFormOpen(true);
  };

  const openEditTask = (task) => {
    setTaskDraft({ ...task, links: [...(task.links || [])], comments: [...(task.comments || [])] });
    setIsNewTask(false);
    setTaskLinkInput('');
    setTaskCommentInput('');
    setTaskFormOpen(true);
  };

  const closeTaskForm = () => {
    setTaskFormOpen(false);
    setTaskLinkInput('');
    setTaskCommentInput('');
  };

  const addTaskLink = () => {
    const val = taskLinkInput.trim();
    if (!val) return;
    setTaskDraft((d) => ({ ...d, links: [...(d.links || []), val] }));
    setTaskLinkInput('');
  };

  const removeTaskLink = (idx) => {
    setTaskDraft((d) => ({ ...d, links: d.links.filter((_, i) => i !== idx) }));
  };

  const addTaskComment = () => {
    const val = taskCommentInput.trim();
    if (!val) return;
    const comment = { id: generateId(), text: val, timestamp: new Date().toISOString() };
    setTaskDraft((d) => ({ ...d, comments: [comment, ...(d.comments || [])] }));
    setTaskCommentInput('');
  };

  const removeTaskComment = (id) => {
    setTaskDraft((d) => ({ ...d, comments: (d.comments || []).filter((c) => c.id !== id) }));
  };

  const saveTask = async () => {
    if (!taskDraft.name.trim()) {
      showToast('Task name is required');
      return;
    }
    const now = new Date().toISOString();
    try {
      if (isNewTask) {
        const id = generateId();
        await setDoc(doc(db, KEY_TASKS_COLLECTION, id), { ...taskDraft, id, createdAt: now, updatedAt: now });
      } else {
        await setDoc(doc(db, KEY_TASKS_COLLECTION, taskDraft.id), { ...taskDraft, updatedAt: now });
      }
      showToast(isNewTask ? 'Task added' : 'Task updated');
      closeTaskForm();
    } catch (e) {
      console.error(e);
      showToast('Failed to save task');
    }
  };

  const deleteTask = async (id) => {
    try {
      await deleteDoc(doc(db, KEY_TASKS_COLLECTION, id));
      setConfirmDeleteTaskId(null);
    } catch (e) {
      console.error(e);
      showToast('Failed to delete task');
    }
  };

  const toggleTaskComplete = async (task) => {
    const now = new Date().toISOString();
    try {
      await setDoc(doc(db, KEY_TASKS_COLLECTION, task.id), { ...task, completed: !task.completed, updatedAt: now });
    } catch (e) {
      console.error(e);
      showToast('Failed to update task');
    }
  };

  const openTasks = useMemo(() => keyTasks.filter((t) => !t.completed), [keyTasks]);
  const completedTasks = useMemo(() => keyTasks.filter((t) => t.completed), [keyTasks]);

  // --- Incoming requests (from the integration bot) ---
  const dismissRequest = async (id) => {
    try {
      await deleteDoc(doc(db, INCOMING_REQUESTS_COLLECTION, id));
    } catch (e) {
      console.error(e);
      showToast('Failed to dismiss request');
    }
  };

  const createPosFromRequest = (req) => {
    const noteBits = [];
    if (req.requestedBy) noteBits.push(`Requested by ${req.requestedBy} via Slack integration bot`);
    if (req.gmvRaw) noteBits.push(`Reported GMV: ${req.gmvRaw}`);
    const initialNotes = noteBits.length
      ? [{ id: generateId(), text: noteBits.join(' — '), timestamp: req.submittedAt || new Date().toISOString() }]
      : [];
    setDraft({
      ...emptyDraft(),
      posName: req.posName || '',
      restaurantName: req.restaurantName || '',
      posContact: req.posContact || '',
      jiraLink: req.jiraLink || '',
      notes: initialNotes,
    });
    setIsNew(true);
    setConfirmDelete(false);
    setNoteInput('');
    setAttachInput('');
    setAddingAssignee(false);
    setNewAssigneeName('');
    setDrawerOpen(true);
    setRequestsPanelOpen(false);
  };

  const draftCompleteness = getCompleteness(draft);

  if (authLoading) {
    return (
      <div className="min-h-screen w-full bg-white flex items-center justify-center text-slate-400 gap-2">
        <Loader2 size={20} className="animate-spin" /> Loading...
      </div>
    );
  }

  if (!user) {
    return (
      <SignInScreen
        onGoogleSignIn={handleGoogleSignIn}
        onPasswordSignIn={handlePasswordSignIn}
        error={authError}
        pwEmail={pwEmail}
        setPwEmail={setPwEmail}
        pwPassword={pwPassword}
        setPwPassword={setPwPassword}
        pwLoading={pwLoading}
        showPasswordSignIn={showPasswordSignIn}
        setShowPasswordSignIn={setShowPasswordSignIn}
      />
    );
  }

  if (currentView === 'newIntegrations') {
    return (
      <div className="min-h-screen w-full bg-white" style={{ fontFamily: "'Inter', ui-sans-serif, system-ui, sans-serif" }}>
        <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-violet-100">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-4 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <button onClick={() => setCurrentView('tracker')} className="p-2 rounded-lg hover:bg-slate-100 transition" title="Back to tracker">
                <ArrowLeft size={18} className="text-slate-500" />
              </button>
              <div>
                <h1 className="font-display font-bold text-lg text-slate-900 leading-tight">New Onboardings</h1>
                <p className="text-xs text-slate-400">{newIntegrations.length} logged</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              {newIntegrations.length > 0 && (
                <button
                  onClick={() => exportNiCSV(newIntegrations)}
                  className="flex items-center gap-1.5 text-xs font-medium text-violet-600 hover:text-violet-700 border border-violet-200 hover:bg-violet-50 rounded-lg px-3 py-2 transition"
                >
                  <Download size={14} /> Export CSV
                </button>
              )}
              <button
                onClick={openNiForm}
                className="flex items-center gap-1.5 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition"
              >
                <Plus size={16} /> Add Onboarding
              </button>
              <button onClick={handleSignOut} title="Sign out" className="p-2 rounded-lg hover:bg-slate-100 transition">
                <LogOut size={16} className="text-slate-400" />
              </button>
            </div>
          </div>
        </div>

        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-6">
          {newIntegrations.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 text-center border border-dashed border-violet-200 rounded-2xl">
              <div className="w-14 h-14 rounded-full bg-violet-50 flex items-center justify-center mb-4">
                <ClipboardList size={24} className="text-violet-400" />
              </div>
              <h3 className="font-display font-semibold text-slate-800 mb-1">No onboardings logged yet</h3>
              <p className="text-sm text-slate-500 mb-5 max-w-sm">Log a new onboarding to start tracking it here.</p>
              <button onClick={openNiForm} className="flex items-center gap-1.5 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition">
                <Plus size={16} /> Add Onboarding
              </button>
            </div>
          ) : (
            <div className="border border-slate-100 rounded-2xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-violet-50/60 text-left text-xs font-semibold text-violet-700 uppercase tracking-wide">
                      <th className="px-4 py-3">Restaurant / POS</th>
                      <th className="px-4 py-3">Country</th>
                      <th className="px-4 py-3">Product</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Request date</th>
                      <th className="px-4 py-3">Completion date</th>
                      <th className="px-4 py-3">Integrated by</th>
                      <th className="px-4 py-3 w-8"></th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {newIntegrations.map((r) => (
                      <tr key={r.id} onClick={() => openEditNi(r)} className="cursor-pointer hover:bg-violet-50/40 transition-colors">
                        <td className="px-4 py-3">
                          <p className="font-medium text-slate-800">{r.restaurant || 'Untitled'}</p>
                          {r.pos && (
                            <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                              <Store size={12} /> {r.pos}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <span className="inline-flex items-center gap-1 text-slate-600 text-xs font-medium">
                            <Globe size={12} className="text-slate-400" /> {r.country || '—'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <Badge className={NI_PRODUCT_STYLES[r.product] || 'bg-slate-100 text-slate-600'}>{r.product || '—'}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Badge className={NI_STATUS_STYLES[r.status] || 'bg-slate-100 text-slate-600'}>{r.status || '—'}</Badge>
                        </td>
                        <td className="px-4 py-3 text-slate-700">{formatDate(r.requestDate)}</td>
                        <td className="px-4 py-3 text-slate-700">{formatDate(r.completionDate)}</td>
                        <td className="px-4 py-3 text-slate-700">{r.integratedBy || '—'}</td>
                        <td className="px-4 py-3">
                          <ChevronRight size={16} className="text-slate-300" />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {toast && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-sm px-4 py-2 rounded-lg shadow-lg flex items-center gap-2 z-50">
            <CheckCircle2 size={14} className="text-emerald-400" /> {toast}
          </div>
        )}

        {niDrawerOpen && (
          <div className="fixed inset-0 z-40 flex justify-end">
            <div className="absolute inset-0 bg-slate-900/30 transition-opacity" onClick={closeNiDrawer} />
            <div className="relative w-full sm:max-w-lg bg-white h-full overflow-y-auto shadow-xl">
              <div className="sticky top-0 bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between z-10">
                <h2 className="font-display font-bold text-slate-900">{isNewNi ? 'New onboarding' : 'Edit onboarding'}</h2>
                <button onClick={closeNiDrawer} className="p-2 rounded-lg hover:bg-slate-100 transition">
                  <X size={18} className="text-slate-500" />
                </button>
              </div>

              <div className="p-6 space-y-5">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <FieldLabel>Request date</FieldLabel>
                    <input
                      type="date"
                      value={niDraft.requestDate}
                      onChange={(e) => setNiDraft({ ...niDraft, requestDate: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                    />
                  </div>
                  <div>
                    <FieldLabel>Completion date</FieldLabel>
                    <input
                      type="date"
                      value={niDraft.completionDate}
                      onChange={(e) => setNiDraft({ ...niDraft, completionDate: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                    />
                  </div>
                </div>

                <div>
                  <FieldLabel missing={!niDraft.restaurant}>Restaurant unique</FieldLabel>
                  <input
                    value={niDraft.restaurant}
                    onChange={(e) => setNiDraft({ ...niDraft, restaurant: e.target.value })}
                    placeholder="e.g. Najd Village"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                  />
                </div>

                <div>
                  <FieldLabel>POS</FieldLabel>
                  <input
                    value={niDraft.pos}
                    onChange={(e) => setNiDraft({ ...niDraft, pos: e.target.value })}
                    placeholder="e.g. Foodics"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                  />
                </div>

                <div>
                  <FieldLabel>Country</FieldLabel>
                  {!addingCountry ? (
                    <div className="relative">
                      <Globe size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <select
                        value={niDraft.country}
                        onChange={(e) => {
                          if (e.target.value === '__add_new__') {
                            setAddingCountry(true);
                          } else {
                            setNiDraft({ ...niDraft, country: e.target.value });
                          }
                        }}
                        className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition bg-white appearance-none"
                      >
                        {countryList.map((code) => <option key={code} value={code}>{code}</option>)}
                        <option value="__add_new__">+ Add new…</option>
                      </select>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        autoFocus
                        value={newCountryName}
                        onChange={(e) => setNewCountryName(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && addCountry()}
                        placeholder="e.g. UAE"
                        className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                      />
                      <button onClick={addCountry} className="px-3 rounded-lg bg-violet-600 hover:bg-violet-700 text-white transition">
                        <Plus size={16} />
                      </button>
                      <button onClick={() => { setAddingCountry(false); setNewCountryName(''); }} className="px-3 rounded-lg border border-slate-200 hover:bg-slate-50 transition">
                        <X size={16} className="text-slate-500" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <FieldLabel>Product</FieldLabel>
                    <select
                      value={niDraft.product}
                      onChange={(e) => setNiDraft({ ...niDraft, product: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition bg-white"
                    >
                      {NI_PRODUCT_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </div>
                  <div>
                    <FieldLabel>Status</FieldLabel>
                    <select
                      value={niDraft.status}
                      onChange={(e) => setNiDraft({ ...niDraft, status: e.target.value })}
                      className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition bg-white"
                    >
                      {NI_STATUS_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  </div>
                </div>

                <div>
                  <FieldLabel>Integrated by</FieldLabel>
                  <select
                    value={niDraft.integratedBy}
                    onChange={(e) => setNiDraft({ ...niDraft, integratedBy: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition bg-white"
                  >
                    {NI_INTEGRATED_BY_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>

                <div>
                  <FieldLabel>Comments</FieldLabel>
                  <textarea
                    value={niDraft.comments}
                    onChange={(e) => setNiDraft({ ...niDraft, comments: e.target.value })}
                    rows={4}
                    placeholder="Any notes..."
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition resize-none"
                  />
                </div>
              </div>

              <div className="sticky bottom-0 bg-white border-t border-slate-100 px-6 py-4 flex items-center justify-between gap-3">
                {!isNewNi ? (
                  !confirmDeleteNi ? (
                    <button onClick={() => setConfirmDeleteNi(true)} className="flex items-center gap-1.5 text-red-500 hover:text-red-600 text-sm font-medium transition">
                      <Trash2 size={14} /> Delete
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-slate-500">Confirm delete?</span>
                      <button onClick={deleteNi} className="text-red-600 font-semibold hover:underline">Delete</button>
                      <button onClick={() => setConfirmDeleteNi(false)} className="text-slate-400 hover:underline">Cancel</button>
                    </div>
                  )
                ) : <span />}
                <div className="flex items-center gap-2">
                  <button onClick={closeNiDrawer} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition">
                    Cancel
                  </button>
                  <button onClick={saveNi} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-violet-600 hover:bg-violet-700 text-white rounded-lg transition">
                    <Pencil size={14} /> {isNewNi ? 'Add onboarding' : 'Save changes'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (currentView === 'vault') {
    return (
      <div className="min-h-screen w-full bg-white" style={{ fontFamily: "'Inter', ui-sans-serif, system-ui, sans-serif" }}>
        <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-violet-100">
          <div className="max-w-6xl mx-auto px-5 sm:px-8 py-4 flex items-center justify-between gap-4 flex-wrap">
            <div className="flex items-center gap-3">
              <button onClick={() => setCurrentView('tracker')} className="p-2 rounded-lg hover:bg-slate-100 transition" title="Back to tracker">
                <ArrowLeft size={18} className="text-slate-500" />
              </button>
              <div>
                <h1 className="font-display font-bold text-lg text-slate-900 leading-tight flex items-center gap-1.5">
                  <KeyRound size={18} className="text-violet-500" /> POS Vault
                </h1>
                <p className="text-xs text-slate-400">{vaultItems.length} saved · passwords hidden by default</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={openVaultForm}
                className="flex items-center gap-1.5 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition"
              >
                <Plus size={16} /> Add Credential
              </button>
              <button onClick={handleSignOut} title="Sign out" className="p-2 rounded-lg hover:bg-slate-100 transition">
                <LogOut size={16} className="text-slate-400" />
              </button>
            </div>
          </div>
        </div>

        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-6">
          {vaultItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-24 text-center border border-dashed border-violet-200 rounded-2xl">
              <div className="w-14 h-14 rounded-full bg-violet-50 flex items-center justify-center mb-4">
                <KeyRound size={24} className="text-violet-400" />
              </div>
              <h3 className="font-display font-semibold text-slate-800 mb-1">No credentials saved yet</h3>
              <p className="text-sm text-slate-500 mb-5 max-w-sm">Store AnyDesk/TeamViewer, POS, or EMC access here — passwords stay hidden until someone deliberately reveals them.</p>
              <button onClick={openVaultForm} className="flex items-center gap-1.5 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition">
                <Plus size={16} /> Add Credential
              </button>
            </div>
          ) : (
            <div className="border border-slate-100 rounded-2xl overflow-hidden">
              <div className="divide-y divide-slate-100">
                {vaultItems.map((v) => {
                  const typeInfo = VAULT_TYPES.find((t) => t.key === v.type);
                  const TypeIcon = typeInfo ? typeInfo.icon : KeyRound;
                  return (
                    <div
                      key={v.id}
                      onClick={() => openEditVault(v)}
                      className="px-5 py-3 flex items-center gap-3 flex-wrap cursor-pointer hover:bg-violet-50/40 transition-colors"
                    >
                      <div className="w-9 h-9 rounded-lg bg-violet-50 flex items-center justify-center flex-shrink-0">
                        <TypeIcon size={16} className="text-violet-500" />
                      </div>
                      <div className="flex-1 min-w-[160px]">
                        <p className="font-medium text-slate-800">{v.restaurant || 'Untitled'}</p>
                        <div className="flex items-center gap-1 text-xs text-slate-500 mt-0.5">
                          <Globe size={11} /> {v.country || '—'}
                        </div>
                      </div>
                      <Badge className={VAULT_TYPE_STYLES[v.type] || 'bg-slate-100 text-slate-600'}>
                        {VAULT_TYPE_LABELS[v.type] || 'Unknown'}
                      </Badge>
                      <span className="text-xs text-slate-400 font-mono">••••••••</span>
                      <ChevronRight size={16} className="text-slate-300" />
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {toast && (
          <div className="fixed bottom-5 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-sm px-4 py-2 rounded-lg shadow-lg flex items-center gap-2 z-50">
            <CheckCircle2 size={14} className="text-emerald-400" /> {toast}
          </div>
        )}

        {vaultDrawerOpen && (
          <div className="fixed inset-0 z-40 flex justify-end">
            <div className="absolute inset-0 bg-slate-900/30 transition-opacity" onClick={closeVaultDrawer} />
            <div className="relative w-full sm:max-w-lg bg-white h-full overflow-y-auto shadow-xl">
              <div className="sticky top-0 bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between z-10">
                <h2 className="font-display font-bold text-slate-900">
                  {vaultStep === 'type' ? 'Add credential' : isNewVault ? 'New credential' : 'Edit credential'}
                </h2>
                <button onClick={closeVaultDrawer} className="p-2 rounded-lg hover:bg-slate-100 transition">
                  <X size={18} className="text-slate-500" />
                </button>
              </div>

              {vaultStep === 'type' ? (
                <div className="p-6 space-y-3">
                  <p className="text-sm text-slate-500 mb-2">What kind of access is this?</p>
                  {VAULT_TYPES.map((t) => {
                    const TypeIcon = t.icon;
                    return (
                      <button
                        key={t.key}
                        onClick={() => selectVaultType(t.key)}
                        className="w-full flex items-center gap-3 border border-slate-200 hover:border-violet-300 hover:bg-violet-50/50 rounded-xl px-4 py-3 text-left transition"
                      >
                        <div className="w-9 h-9 rounded-lg bg-violet-50 flex items-center justify-center flex-shrink-0">
                          <TypeIcon size={16} className="text-violet-500" />
                        </div>
                        <span className="text-sm font-medium text-slate-800">{t.label}</span>
                        <ChevronRight size={16} className="text-slate-300 ml-auto" />
                      </button>
                    );
                  })}
                </div>
              ) : (
                <>
                  <div className="p-6 space-y-5">
                    <div className="flex items-center gap-2">
                      <Badge className={VAULT_TYPE_STYLES[vaultDraft.type] || 'bg-slate-100 text-slate-600'}>
                        {VAULT_TYPE_LABELS[vaultDraft.type] || 'Unknown'}
                      </Badge>
                      {isNewVault && (
                        <button onClick={() => setVaultStep('type')} className="text-xs text-violet-600 hover:text-violet-700 transition">
                          Change type
                        </button>
                      )}
                    </div>

                    <div>
                      <FieldLabel missing={!vaultDraft.restaurant}>Restaurant unique</FieldLabel>
                      <input
                        value={vaultDraft.restaurant}
                        onChange={(e) => setVaultDraft({ ...vaultDraft, restaurant: e.target.value })}
                        placeholder="e.g. Najd Village"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                      />
                    </div>

                    <div>
                      <FieldLabel>Country</FieldLabel>
                      {!addingCountry ? (
                        <div className="relative">
                          <Globe size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                          <select
                            value={vaultDraft.country}
                            onChange={(e) => {
                              if (e.target.value === '__add_new__') {
                                setAddingCountry(true);
                              } else {
                                setVaultDraft({ ...vaultDraft, country: e.target.value });
                              }
                            }}
                            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition bg-white appearance-none"
                          >
                            {countryList.map((code) => <option key={code} value={code}>{code}</option>)}
                            <option value="__add_new__">+ Add new…</option>
                          </select>
                        </div>
                      ) : (
                        <div className="flex gap-2">
                          <input
                            autoFocus
                            value={newCountryName}
                            onChange={(e) => setNewCountryName(e.target.value)}
                            onKeyDown={(e) => e.key === 'Enter' && addCountry()}
                            placeholder="e.g. UAE"
                            className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                          />
                          <button onClick={addCountry} className="px-3 rounded-lg bg-violet-600 hover:bg-violet-700 text-white transition">
                            <Plus size={16} />
                          </button>
                          <button onClick={() => { setAddingCountry(false); setNewCountryName(''); }} className="px-3 rounded-lg border border-slate-200 hover:bg-slate-50 transition">
                            <X size={16} className="text-slate-500" />
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="border-t border-slate-100 pt-5 space-y-4">
                      {vaultDraft.type === 'remote' && (
                        <>
                          <div>
                            <FieldLabel missing={!vaultDraft.remoteId}>AnyDesk / TeamViewer ID</FieldLabel>
                            <input
                              value={vaultDraft.remoteId}
                              onChange={(e) => setVaultDraft({ ...vaultDraft, remoteId: e.target.value })}
                              placeholder="e.g. 123 456 789"
                              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                            />
                          </div>
                          <PasswordField
                            label="Password (optional)"
                            value={vaultDraft.remotePassword}
                            onChange={(e) => setVaultDraft({ ...vaultDraft, remotePassword: e.target.value })}
                            placeholder="Leave blank if not needed"
                          />
                        </>
                      )}

                      {vaultDraft.type === 'pos' && (
                        <>
                          <div>
                            <FieldLabel>POS name</FieldLabel>
                            <input
                              value={vaultDraft.posName}
                              onChange={(e) => setVaultDraft({ ...vaultDraft, posName: e.target.value })}
                              placeholder="e.g. Foodics"
                              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                            />
                          </div>
                          <div>
                            <FieldLabel>Base URL</FieldLabel>
                            <input
                              value={vaultDraft.baseUrl}
                              onChange={(e) => setVaultDraft({ ...vaultDraft, baseUrl: e.target.value })}
                              placeholder="https://..."
                              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                            />
                          </div>
                          <div>
                            <FieldLabel>Username</FieldLabel>
                            <input
                              value={vaultDraft.posUsername}
                              onChange={(e) => setVaultDraft({ ...vaultDraft, posUsername: e.target.value })}
                              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                            />
                          </div>
                          <PasswordField
                            label="Password"
                            value={vaultDraft.posPassword}
                            onChange={(e) => setVaultDraft({ ...vaultDraft, posPassword: e.target.value })}
                          />
                        </>
                      )}

                      {vaultDraft.type === 'emc' && (
                        <>
                          <div>
                            <FieldLabel>Username</FieldLabel>
                            <input
                              value={vaultDraft.emcUsername}
                              onChange={(e) => setVaultDraft({ ...vaultDraft, emcUsername: e.target.value })}
                              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                            />
                          </div>
                          <div>
                            <FieldLabel>Shortname</FieldLabel>
                            <input
                              value={vaultDraft.emcShortname}
                              onChange={(e) => setVaultDraft({ ...vaultDraft, emcShortname: e.target.value })}
                              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                            />
                          </div>
                          <PasswordField
                            label="Password"
                            value={vaultDraft.emcPassword}
                            onChange={(e) => setVaultDraft({ ...vaultDraft, emcPassword: e.target.value })}
                          />
                        </>
                      )}
                    </div>
                  </div>

                  <div className="sticky bottom-0 bg-white border-t border-slate-100 px-6 py-4 flex items-center justify-between gap-3">
                    {!isNewVault ? (
                      !confirmDeleteVault ? (
                        <button onClick={() => setConfirmDeleteVault(true)} className="flex items-center gap-1.5 text-red-500 hover:text-red-600 text-sm font-medium transition">
                          <Trash2 size={14} /> Delete
                        </button>
                      ) : (
                        <div className="flex items-center gap-2 text-xs">
                          <span className="text-slate-500">Confirm delete?</span>
                          <button onClick={deleteVault} className="text-red-600 font-semibold hover:underline">Delete</button>
                          <button onClick={() => setConfirmDeleteVault(false)} className="text-slate-400 hover:underline">Cancel</button>
                        </div>
                      )
                    ) : <span />}
                    <div className="flex items-center gap-2">
                      <button onClick={closeVaultDrawer} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition">
                        Cancel
                      </button>
                      <button onClick={saveVault} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-violet-600 hover:bg-violet-700 text-white rounded-lg transition">
                        <Pencil size={14} /> {isNewVault ? 'Add credential' : 'Save changes'}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-white" style={{ fontFamily: "'Inter', ui-sans-serif, system-ui, sans-serif" }}>
      {/* Header */}
      <div className="sticky top-0 z-20 bg-white/95 backdrop-blur border-b border-violet-100">
        <div className="max-w-6xl mx-auto px-5 sm:px-8 py-4">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-violet-600 flex items-center justify-center flex-shrink-0">
                <Link2 size={20} className="text-white" />
              </div>
              <div>
                <h1 className="font-display font-bold text-lg text-slate-900 leading-tight">Integration tracker</h1>
                <div className="flex items-center gap-1.5 mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-xs text-slate-400">Shared with team · live sync</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 flex-1 sm:flex-initial justify-end">
              <div className="relative flex-1 sm:flex-initial max-w-xs">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by POS name..."
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                />
              </div>
              <button
                onClick={downloadTemplateCSV}
                title="Download a CSV template to fill in and re-upload"
                className="flex items-center gap-1.5 border border-violet-200 text-violet-600 hover:bg-violet-50 text-sm font-medium px-3 py-2 rounded-lg transition"
              >
                <Download size={16} /> Template
              </button>
              <button
                onClick={triggerFileInput}
                disabled={importing}
                title="Upload a filled-in CSV to bulk-add POS"
                className="flex items-center gap-1.5 border border-violet-200 text-violet-600 hover:bg-violet-50 text-sm font-medium px-3 py-2 rounded-lg transition disabled:opacity-50"
              >
                {importing ? <Loader2 size={16} className="animate-spin" /> : <Upload size={16} />}
                {importing ? 'Importing...' : 'Import CSV'}
              </button>
              <input ref={fileInputRef} type="file" accept=".csv" onChange={handleFileSelected} className="hidden" />
              <button
                onClick={() => setCurrentView('newIntegrations')}
                className="flex items-center gap-1.5 border border-violet-200 text-violet-600 hover:bg-violet-50 text-sm font-medium px-3 py-2 rounded-lg transition"
              >
                <ClipboardList size={16} /> New Onboardings
              </button>
              <button
                onClick={() => setCurrentView('vault')}
                className="flex items-center gap-1.5 border border-violet-200 text-violet-600 hover:bg-violet-50 text-sm font-medium px-3 py-2 rounded-lg transition"
              >
                <KeyRound size={16} /> POS Vault
              </button>
              <button
                onClick={openNew}
                className="flex items-center gap-1.5 bg-violet-600 hover:bg-violet-700 active:scale-[0.98] text-white text-sm font-medium px-4 py-2 rounded-lg transition"
              >
                <Plus size={16} /> Add POS
              </button>
              <div className="relative">
                <button
                  onClick={() => setRequestsPanelOpen((v) => !v)}
                  className="p-2 rounded-lg hover:bg-slate-100 transition relative"
                  title="New integration requests"
                >
                  <Bell size={18} className="text-slate-500" />
                  {incomingRequests.length > 0 && (
                    <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-red-500 text-white text-[10px] font-semibold flex items-center justify-center">
                      {incomingRequests.length > 9 ? '9+' : incomingRequests.length}
                    </span>
                  )}
                </button>
                {requestsPanelOpen && (
                  <div className="absolute right-0 mt-2 w-80 bg-white border border-slate-200 rounded-xl shadow-lg z-30 max-h-96 overflow-y-auto">
                    <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                      <span className="text-sm font-semibold text-slate-800">New integration requests</span>
                      <button onClick={() => setRequestsPanelOpen(false)} className="text-slate-400 hover:text-slate-600">
                        <X size={14} />
                      </button>
                    </div>
                    {incomingRequests.length === 0 ? (
                      <p className="text-xs text-slate-400 px-4 py-4">Nothing new right now.</p>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {incomingRequests.map((req) => (
                          <div key={req.id} className="px-4 py-3">
                            <p className="text-sm font-medium text-slate-800">{req.posName || 'New request'}</p>
                            {req.restaurantName && <p className="text-xs text-slate-500">{req.restaurantName}</p>}
                            <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1 text-xs text-slate-400">
                              {req.gmvRaw && <span>GMV: {req.gmvRaw}</span>}
                              {req.requestedBy && <span>By: {req.requestedBy}</span>}
                            </div>
                            {req.jiraLink && (
                              <a
                                href={req.jiraLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-violet-600 hover:text-violet-700 mt-1"
                              >
                                <Link2 size={11} /> Jira ticket
                              </a>
                            )}
                            {req.submittedAt && (
                              <p className="text-xs text-slate-400 mt-1">
                                {new Date(req.submittedAt).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                              </p>
                            )}
                            <div className="flex items-center gap-3 mt-2">
                              <button onClick={() => createPosFromRequest(req)} className="text-xs font-medium text-violet-600 hover:text-violet-700">
                                Add to tracker
                              </button>
                              <button onClick={() => dismissRequest(req.id)} className="text-xs text-slate-400 hover:text-red-500">
                                Dismiss
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <button onClick={handleSignOut} title="Sign out" className="p-2 rounded-lg hover:bg-slate-100 transition">
                <LogOut size={16} className="text-slate-400" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-5 sm:px-8 py-6">
        {/* Import summary */}
        {importSummary && (
          <div className="mb-6 border border-violet-100 rounded-2xl overflow-hidden">
            <div className="bg-violet-50/60 px-5 py-3 flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-800">
                  Imported {importSummary.addedCount} POS
                  {importSummary.skippedCount > 0 && ` · skipped ${importSummary.skippedCount} row(s)`}
                  {importSummary.warnings.length > 0 && ` · ${importSummary.warnings.length} warning(s)`}
                </p>
                {importSummary.warnings.length > 0 && (
                  <ul className="mt-2 space-y-1">
                    {importSummary.warnings.slice(0, 10).map((w, i) => (
                      <li key={i} className="text-xs text-amber-700">{w}</li>
                    ))}
                    {importSummary.warnings.length > 10 && (
                      <li className="text-xs text-slate-400">+ {importSummary.warnings.length - 10} more — see browser console for the full list</li>
                    )}
                  </ul>
                )}
              </div>
              <button onClick={() => setImportSummary(null)} className="p-1 rounded-lg hover:bg-white/60 text-slate-400 hover:text-slate-600 transition flex-shrink-0">
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Key Tasks */}
        <div className="mb-6 border border-violet-100 rounded-2xl overflow-hidden">
          <div className="bg-violet-50/60 px-5 py-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ListChecks size={16} className="text-violet-600" />
              <h2 className="font-display font-semibold text-sm text-slate-800">In Progress – Key Tasks</h2>
              <span className="text-xs text-slate-400">({openTasks.length})</span>
            </div>
            {!taskFormOpen && (
              <button onClick={openNewTask} className="flex items-center gap-1 text-xs font-medium text-violet-600 hover:text-violet-700 transition">
                <Plus size={14} /> Add task
              </button>
            )}
          </div>

          {taskFormOpen && (
            <div className="px-5 py-4 border-t border-violet-100 bg-white space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <input
                  value={taskDraft.name}
                  onChange={(e) => setTaskDraft({ ...taskDraft, name: e.target.value })}
                  placeholder="Task name"
                  className="col-span-2 px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                />
                <input
                  value={taskDraft.restaurant}
                  onChange={(e) => setTaskDraft({ ...taskDraft, restaurant: e.target.value })}
                  placeholder="Restaurant"
                  className="px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                />
                <select
                  value={taskDraft.priority}
                  onChange={(e) => setTaskDraft({ ...taskDraft, priority: e.target.value })}
                  className="px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition bg-white"
                >
                  {PRIORITY_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              </div>
              <div>
                <div className="flex gap-2">
                  <input
                    value={taskLinkInput}
                    onChange={(e) => setTaskLinkInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addTaskLink()}
                    placeholder="Paste Jira / SRE link"
                    className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                  />
                  <button onClick={addTaskLink} className="px-3 rounded-lg border border-slate-200 hover:bg-violet-50 text-violet-600 transition">
                    <Plus size={16} />
                  </button>
                </div>
                {taskDraft.links && taskDraft.links.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {taskDraft.links.map((url, i) => (
                      <span key={i} className="inline-flex items-center gap-1.5 bg-violet-50 text-violet-700 text-xs px-2.5 py-1.5 rounded-lg max-w-xs truncate">
                        <Link2 size={11} className="flex-shrink-0" />
                        <a href={url} target="_blank" rel="noopener noreferrer" className="truncate hover:underline">{url}</a>
                        <button onClick={() => removeTaskLink(i)} className="hover:text-red-500 transition flex-shrink-0">
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              <div className="border-t border-slate-100 pt-3">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                  <MessageSquare size={12} /> Comments
                </label>
                <div className="flex gap-2 mb-3">
                  <textarea
                    value={taskCommentInput}
                    onChange={(e) => setTaskCommentInput(e.target.value)}
                    placeholder="Add a comment..."
                    rows={2}
                    className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition resize-none"
                  />
                  <button onClick={addTaskComment} className="px-3 rounded-lg bg-violet-600 hover:bg-violet-700 text-white transition self-end">
                    <Send size={14} />
                  </button>
                </div>
                <div className="space-y-2 max-h-40 overflow-y-auto">
                  {taskDraft.comments && taskDraft.comments.length > 0 ? taskDraft.comments.map((c) => (
                    <div key={c.id} className="bg-slate-50 rounded-lg px-3 py-2 group">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm text-slate-700 flex-1">{c.text}</p>
                        <button onClick={() => removeTaskComment(c.id)} className="opacity-0 group-hover:opacity-100 text-slate-300 hover:text-red-500 transition flex-shrink-0">
                          <X size={12} />
                        </button>
                      </div>
                      <div className="flex items-center gap-1 text-xs text-slate-400 mt-1">
                        <Clock size={10} />
                        {new Date(c.timestamp).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  )) : (
                    <p className="text-xs text-slate-400">No comments yet.</p>
                  )}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button onClick={closeTaskForm} className="px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition">
                  Cancel
                </button>
                <button onClick={saveTask} className="flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium bg-violet-600 hover:bg-violet-700 text-white rounded-lg transition">
                  {isNewTask ? 'Add task' : 'Save'}
                </button>
              </div>
            </div>
          )}

          {openTasks.length === 0 && !taskFormOpen ? (
            <p className="text-xs text-slate-400 px-5 py-4">No open tasks right now.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {openTasks.map((t) => (
                <div key={t.id} className="px-5 py-3 flex items-center gap-3 flex-wrap hover:bg-slate-50/60 transition-colors">
                  <button
                    onClick={() => toggleTaskComplete(t)}
                    title="Mark as completed"
                    className="text-slate-300 hover:text-emerald-500 transition flex-shrink-0"
                  >
                    <Circle size={16} />
                  </button>
                  <Badge className={PRIORITY_STYLES[t.priority] || 'bg-slate-100 text-slate-600'}>{t.priority}</Badge>
                  <div className="flex-1 min-w-[140px]">
                    <p className="text-sm font-medium text-slate-800">{t.name}</p>
                    {t.restaurant && <p className="text-xs text-slate-500">{t.restaurant}</p>}
                  </div>
                  {t.links && t.links.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap">
                      {t.links.map((url, i) => (
                        <a
                          key={i}
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          title={url}
                          className="p-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-violet-600 transition"
                        >
                          <Link2 size={12} />
                        </a>
                      ))}
                    </div>
                  )}
                  <DaysOpenBadge createdAt={t.createdAt} />
                  {(t.comments || []).length > 0 && (
                    <button
                      onClick={() => openEditTask(t)}
                      title={`${t.comments.length} comment(s)`}
                      className="flex items-center gap-1 text-xs text-slate-400 hover:text-violet-600 transition"
                    >
                      <MessageSquare size={13} /> {t.comments.length}
                    </button>
                  )}
                  <button onClick={() => openEditTask(t)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 transition">
                    <Pencil size={13} />
                  </button>
                  {confirmDeleteTaskId === t.id ? (
                    <span className="flex items-center gap-1.5 text-xs">
                      <button onClick={() => deleteTask(t.id)} className="text-red-600 font-medium hover:underline">Yes</button>
                      <button onClick={() => setConfirmDeleteTaskId(null)} className="text-slate-400 hover:underline">No</button>
                    </span>
                  ) : (
                    <button onClick={() => setConfirmDeleteTaskId(t.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500 transition">
                      <Trash2 size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}

          {completedTasks.length > 0 && (
            <div className="border-t border-violet-100">
              <button
                onClick={() => setShowCompletedTasks((v) => !v)}
                className="w-full flex items-center gap-1.5 px-5 py-2.5 text-xs font-medium text-slate-400 hover:text-slate-600 transition"
              >
                <CheckCircle2 size={12} /> Completed ({completedTasks.length})
                <ChevronDown size={12} className={`transition-transform ${showCompletedTasks ? 'rotate-180' : ''}`} />
              </button>
              {showCompletedTasks && (
                <div className="divide-y divide-slate-100 bg-slate-50/50">
                  {completedTasks.map((t) => (
                    <div key={t.id} className="px-5 py-2.5 flex items-center gap-3 flex-wrap">
                      <CheckCircle2 size={16} className="text-emerald-500 flex-shrink-0" />
                      <div className="flex-1 min-w-[140px]">
                        <p className="text-sm text-slate-500 line-through">{t.name}</p>
                        {t.restaurant && <p className="text-xs text-slate-400">{t.restaurant}</p>}
                      </div>
                      <button onClick={() => toggleTaskComplete(t)} className="text-xs font-medium text-violet-600 hover:text-violet-700 transition">
                        Reopen
                      </button>
                      <button onClick={() => deleteTask(t.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-300 hover:text-red-500 transition">
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
          <button
            onClick={() => setActiveFilter(null)}
            className={`text-left bg-violet-50 rounded-xl p-4 border transition ${activeFilter === null ? 'border-violet-400 ring-2 ring-violet-200' : 'border-violet-100 hover:border-violet-200'}`}
          >
            <p className="text-2xl font-display font-bold text-violet-900">{stats.total}</p>
            <p className="text-xs text-violet-600 font-medium mt-0.5">Total POS</p>
          </button>
          <button
            onClick={() => toggleFilter('readyLive')}
            className={`text-left bg-emerald-50 rounded-xl p-4 border transition ${activeFilter === 'readyLive' ? 'border-emerald-400 ring-2 ring-emerald-200' : 'border-emerald-100 hover:border-emerald-200'}`}
          >
            <p className="text-2xl font-display font-bold text-emerald-800">{stats.readyLive}</p>
            <p className="text-xs text-emerald-600 font-medium mt-0.5">Ready for go live</p>
          </button>
          <button
            onClick={() => toggleFilter('incomplete')}
            className={`text-left bg-amber-50 rounded-xl p-4 border transition ${activeFilter === 'incomplete' ? 'border-amber-400 ring-2 ring-amber-200' : 'border-amber-100 hover:border-amber-200'}`}
          >
            <p className="text-2xl font-display font-bold text-amber-800">{stats.incomplete}</p>
            <p className="text-xs text-amber-600 font-medium mt-0.5">Needs attention</p>
          </button>
          <button
            onClick={() => toggleFilter('ongoing')}
            className={`text-left bg-red-50 rounded-xl p-4 border transition ${activeFilter === 'ongoing' ? 'border-red-400 ring-2 ring-red-200' : 'border-red-100 hover:border-red-200'}`}
          >
            <p className="text-2xl font-display font-bold text-red-800">{stats.ongoing}</p>
            <p className="text-xs text-red-600 font-medium mt-0.5">Ongoing integrations</p>
          </button>
        </div>

        {activeFilter && (
          <div className="flex items-center flex-wrap gap-3 mb-4 text-sm">
            <div className="flex items-center gap-2">
              <span className="text-slate-500">Showing:</span>
              <span className="inline-flex items-center gap-1.5 bg-violet-100 text-violet-700 font-medium px-2.5 py-1 rounded-full text-xs">
                {FILTER_LABELS[activeFilter]}
                <button onClick={() => setActiveFilter(null)} className="hover:text-violet-900">
                  <X size={12} />
                </button>
              </span>
            </div>

            {(activeFilter === 'readyLive' || activeFilter === 'ongoing') && (
              <div className="flex items-center gap-1.5">
                <span className="text-xs text-slate-400">Sort by</span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                  className="text-xs border border-slate-200 rounded-lg px-2 py-1.5 bg-white focus-ring transition"
                >
                  <option value="dueDate">Due date</option>
                  <option value="gmv">GMV</option>
                  <option value="priority">Priority</option>
                </select>
                {sortBy !== 'dueDate' && (
                  <button
                    onClick={() => setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))}
                    title={sortDir === 'desc' ? 'Highest first' : 'Lowest first'}
                    className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 transition"
                  >
                    <ArrowUpDown size={12} className="text-slate-500" />
                  </button>
                )}
              </div>
            )}

            {(activeFilter === 'readyLive' || activeFilter === 'incomplete' || activeFilter === 'ongoing') && (
              <button
                onClick={() => exportCSV(filtered, activeFilter)}
                className="ml-auto flex items-center gap-1.5 text-xs font-medium text-violet-600 hover:text-violet-700 border border-violet-200 hover:bg-violet-50 rounded-lg px-3 py-1.5 transition"
              >
                <Download size={13} /> Export CSV
              </button>
            )}
          </div>
        )}

        {activeFilter === 'ongoing' && (
          <div className="flex items-center gap-2 mb-4 overflow-x-auto pb-1">
            {['All', ...ONGOING_STATUSES].map((s) => (
              <button
                key={s}
                onClick={() => setStatusTab(s)}
                className={`whitespace-nowrap text-xs font-medium px-3 py-1.5 rounded-full border transition ${
                  statusTab === s
                    ? 'bg-violet-600 text-white border-violet-600'
                    : 'bg-white text-slate-600 border-slate-200 hover:border-violet-300'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {!loaded ? (
          <div className="flex items-center justify-center py-24 text-slate-400 gap-2">
            <Loader2 size={20} className="animate-spin" /> Loading tracker...
          </div>
        ) : activeRecords.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center border border-dashed border-violet-200 rounded-2xl">
            <div className="w-14 h-14 rounded-full bg-violet-50 flex items-center justify-center mb-4">
              <Inbox size={24} className="text-violet-400" />
            </div>
            <h3 className="font-display font-semibold text-slate-800 mb-1">Start your first integration</h3>
            <p className="text-sm text-slate-500 mb-5 max-w-sm">Add a POS to begin tracking its onboarding, due date, and status.</p>
            <button onClick={openNew} className="flex items-center gap-1.5 bg-violet-600 hover:bg-violet-700 text-white text-sm font-medium px-4 py-2 rounded-lg transition">
              <Plus size={16} /> Add POS
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-24 text-center">
            <p className="text-sm text-slate-500">
              {search ? `No POS matches "${search}".` : `No POS in "${FILTER_LABELS[activeFilter]}" right now.`}
            </p>
          </div>
        ) : (
          <div className="border border-slate-100 rounded-2xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="bg-violet-50/60 text-left text-xs font-semibold text-violet-700 uppercase tracking-wide">
                    <th className="px-4 py-3 w-12"></th>
                    <th className="px-4 py-3">POS / Restaurant</th>
                    <th className="px-4 py-3 hidden md:table-cell">Type</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Priority</th>
                    <th className="px-4 py-3 hidden md:table-cell">GMV</th>
                    <th className="px-4 py-3">Due date</th>
                    <th className="px-4 py-3 hidden md:table-cell">Assignee</th>
                    <th className="px-4 py-3 w-8"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filtered.map((r) => {
                    const { percent, missing } = getCompleteness(r);
                    const overdue = isOverdue(r);
                    return (
                      <tr
                        key={r.id}
                        onClick={() => openEdit(r)}
                        className="cursor-pointer hover:bg-violet-50/40 transition-colors"
                      >
                        <td className="px-4 py-3">
                          <div title={missing.length ? `Missing: ${missing.join(', ')}` : 'All details complete'}>
                            <CompletenessRing percent={percent} />
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-slate-800">{r.posName || 'Untitled POS'}</span>
                            {percent < 100 && <AlertTriangle size={14} className="text-amber-500 flex-shrink-0" title="Details missing" />}
                          </div>
                          <div className="flex items-center gap-1 text-xs text-slate-500 mt-0.5">
                            <Store size={12} /> {r.restaurantName || '—'}
                          </div>
                          {missing.length > 0 && (
                            <p className="text-xs text-amber-600 mt-0.5 truncate max-w-[240px]" title={`Missing: ${missing.join(', ')}`}>
                              Missing: {missing.join(', ')}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell">
                          <Badge className={TYPE_STYLES[r.type] || 'bg-slate-100 text-slate-600'}>{r.type || '—'}</Badge>
                        </td>
                        <td className="px-4 py-3">
                          <Badge className={STATUS_STYLES[r.status] || 'bg-slate-100 text-slate-600'}>{r.status || '—'}</Badge>
                          {r.jiraStatus && (
                            <p className="text-xs text-slate-400 mt-1 whitespace-nowrap">Jira ticket: {r.jiraStatus}</p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge className={PRIORITY_STYLES[r.priority] || 'bg-slate-100 text-slate-600'}>{r.priority || '—'}</Badge>
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell text-slate-700">{formatGMV(r.expectedGMV)}</td>
                        <td className="px-4 py-3">
                          <div className={`flex items-center gap-1 ${overdue ? 'text-red-600 font-medium' : 'text-slate-700'}`}>
                            <CalendarDays size={13} /> {formatDate(r.dueDate)}
                          </div>
                          {overdue && <span className="text-xs text-red-500">Overdue</span>}
                        </td>
                        <td className="px-4 py-3 hidden md:table-cell">
                          <div className="flex items-center gap-2">
                            <div className="w-6 h-6 rounded-full bg-violet-100 text-violet-700 text-[10px] font-semibold flex items-center justify-center flex-shrink-0">
                              {initials(r.assignee)}
                            </div>
                            <span className="text-slate-700 text-xs">{r.assignee || '—'}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2 justify-end">
                            {r.status === 'Ready for Go Live' && (
                              <button
                                onClick={(e) => { e.stopPropagation(); toggleRecordComplete(r); }}
                                title="Mark as completed"
                                className="text-slate-300 hover:text-emerald-500 transition"
                              >
                                <CheckCircle2 size={16} />
                              </button>
                            )}
                            <ChevronRight size={16} className="text-slate-300" />
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {completedRecords.length > 0 && (
          <div className="mt-6 border border-violet-100 rounded-2xl overflow-hidden">
            <button
              onClick={() => setShowCompletedRecords((v) => !v)}
              className="w-full flex items-center gap-1.5 px-5 py-3 text-xs font-medium text-slate-500 hover:text-slate-700 transition bg-violet-50/40"
            >
              <CheckCircle2 size={14} className="text-emerald-500" /> Completed integrations ({completedRecords.length})
              <ChevronDown size={12} className={`transition-transform ${showCompletedRecords ? 'rotate-180' : ''}`} />
            </button>
            {showCompletedRecords && (
              <div className="divide-y divide-slate-100">
                {completedRecords.map((r) => (
                  <div key={r.id} className="px-5 py-3 flex items-center gap-3 flex-wrap hover:bg-slate-50/60 transition-colors">
                    <CheckCircle2 size={16} className="text-emerald-500 flex-shrink-0" />
                    <div className="flex-1 min-w-[140px]">
                      <p className="text-sm font-medium text-slate-600">{r.posName || 'Untitled POS'}</p>
                      <p className="text-xs text-slate-400">{r.restaurantName || '—'}</p>
                    </div>
                    <Badge className={TYPE_STYLES[r.type] || 'bg-slate-100 text-slate-600'}>{r.type || '—'}</Badge>
                    <span className="text-xs text-slate-400 min-w-[80px]">{formatGMV(r.expectedGMV)}</span>
                    <button onClick={() => toggleRecordComplete(r)} className="text-xs font-medium text-violet-600 hover:text-violet-700 transition">
                      Reopen
                    </button>
                    <button onClick={() => openEdit(r)} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 transition">
                      <Pencil size={13} />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {records.length > 0 && (
          <div className="mt-6 flex justify-end">
            {!confirmClear ? (
              <button onClick={() => setConfirmClear(true)} className="text-xs text-slate-400 hover:text-red-500 transition">
                Clear all data
              </button>
            ) : (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-slate-500">
                  This permanently deletes all {records.length} POS records for the whole team. Type <strong>DELETE</strong> to confirm:
                </span>
                <input
                  value={clearConfirmText}
                  onChange={(e) => setClearConfirmText(e.target.value)}
                  placeholder="DELETE"
                  className="px-2 py-1 text-xs rounded border border-slate-200 focus-ring w-24"
                />
                <button
                  onClick={() => { clearAll(); setClearConfirmText(''); }}
                  disabled={clearConfirmText !== 'DELETE'}
                  className={`font-medium transition ${clearConfirmText === 'DELETE' ? 'text-red-600 hover:underline' : 'text-slate-300 cursor-not-allowed'}`}
                >
                  Confirm delete
                </button>
                <button onClick={() => { setConfirmClear(false); setClearConfirmText(''); }} className="text-slate-400 hover:underline">
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Toast */}
      {toast && (
        <div className="fixed bottom-5 left-1/2 -translate-x-1/2 bg-slate-900 text-white text-sm px-4 py-2 rounded-lg shadow-lg flex items-center gap-2 z-50">
          <CheckCircle2 size={14} className="text-emerald-400" /> {toast}
        </div>
      )}

      {/* Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 flex justify-end">
          <div className="absolute inset-0 bg-slate-900/30 transition-opacity" onClick={closeDrawer} />
          <div className="relative w-full sm:max-w-lg bg-white h-full overflow-y-auto shadow-xl transition-transform">
            <div className="sticky top-0 bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between z-10">
              <div>
                <h2 className="font-display font-bold text-slate-900">{isNew ? 'Add new POS' : draft.posName || 'Edit POS'}</h2>
                <div className="flex items-center gap-2 mt-1">
                  <CompletenessRing percent={draftCompleteness.percent} size={20} />
                  <span className="text-xs text-slate-500">
                    {draftCompleteness.percent === 100 ? 'All details complete' : `Missing: ${draftCompleteness.missing.join(', ')}`}
                  </span>
                </div>
              </div>
              <button onClick={closeDrawer} className="p-2 rounded-lg hover:bg-slate-100 transition">
                <X size={18} className="text-slate-500" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              {/* Overview */}
              <div className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <FieldLabel missing={!draft.posName}>POS name</FieldLabel>
                  <input
                    value={draft.posName}
                    onChange={(e) => setDraft({ ...draft, posName: e.target.value })}
                    placeholder="e.g. Petpooja"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                  />
                </div>
                <div className="col-span-2">
                  <FieldLabel missing={!draft.restaurantName}>Restaurant name</FieldLabel>
                  <div className="relative">
                    <Store size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                    <input
                      value={draft.restaurantName}
                      onChange={(e) => setDraft({ ...draft, restaurantName: e.target.value })}
                      placeholder="e.g. Spice Route"
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                    />
                  </div>
                </div>
                <div>
                  <FieldLabel missing={!draft.type}>Type</FieldLabel>
                  <select
                    value={draft.type}
                    onChange={(e) => setDraft({ ...draft, type: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition bg-white"
                  >
                    {TYPE_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <FieldLabel missing={!draft.priority}>Priority</FieldLabel>
                  <select
                    value={draft.priority}
                    onChange={(e) => setDraft({ ...draft, priority: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition bg-white"
                  >
                    {PRIORITY_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
              </div>

              <div className="border-t border-slate-100 pt-5 grid grid-cols-2 gap-4">
                <div>
                  <FieldLabel missing={!draft.dueDate}>Due date</FieldLabel>
                  <input
                    type="date"
                    value={draft.dueDate}
                    onChange={(e) => setDraft({ ...draft, dueDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                  />
                </div>
                <div>
                  <FieldLabel missing={!draft.expectedGMV}>Expected GMV (SAR)</FieldLabel>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400">SAR</span>
                    <input
                      type="number"
                      value={draft.expectedGMV}
                      onChange={(e) => setDraft({ ...draft, expectedGMV: e.target.value })}
                      placeholder="500000"
                      className="w-full pl-12 pr-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                    />
                  </div>
                </div>
                <div>
                  <FieldLabel missing={!draft.status}>Integration status</FieldLabel>
                  <select
                    value={draft.status}
                    onChange={(e) => setDraft({ ...draft, status: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition bg-white"
                  >
                    {STATUS_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
                  </select>
                </div>
                <div>
                  <FieldLabel missing={!draft.assignee}>Assignee</FieldLabel>
                  {!addingAssignee ? (
                    <div className="relative">
                      <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
                      <select
                        value={draft.assignee}
                        onChange={(e) => {
                          if (e.target.value === '__add_new__') {
                            setAddingAssignee(true);
                          } else {
                            setDraft({ ...draft, assignee: e.target.value });
                          }
                        }}
                        className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition bg-white appearance-none"
                      >
                        <option value="">Unassigned</option>
                        {assigneeList.map((name) => <option key={name} value={name}>{name}</option>)}
                        <option value="__add_new__">+ Add new person…</option>
                      </select>
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <input
                        autoFocus
                        value={newAssigneeName}
                        onChange={(e) => setNewAssigneeName(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && addAssignee()}
                        placeholder="Person's name"
                        className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                      />
                      <button onClick={addAssignee} className="px-3 rounded-lg bg-violet-600 hover:bg-violet-700 text-white transition">
                        <Plus size={16} />
                      </button>
                      <button onClick={() => { setAddingAssignee(false); setNewAssigneeName(''); }} className="px-3 rounded-lg border border-slate-200 hover:bg-slate-50 transition">
                        <X size={16} className="text-slate-500" />
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div className="border-t border-slate-100 pt-5 space-y-4">
                <div>
                  <FieldLabel missing={!draft.posContact}>POS email/phone</FieldLabel>
                  <input
                    value={draft.posContact}
                    onChange={(e) => setDraft({ ...draft, posContact: e.target.value })}
                    placeholder="contact@pos.com or +91 98765 43210"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                  />
                </div>
                <div>
                  <FieldLabel missing={!draft.jiraLink}>Jira link</FieldLabel>
                  <div className="flex gap-2">
                    <input
                      value={draft.jiraLink}
                      onChange={(e) => setDraft({ ...draft, jiraLink: e.target.value })}
                      placeholder="https://yourteam.atlassian.net/browse/INT-123"
                      className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                    />
                    {draft.jiraLink && (
                      <a href={draft.jiraLink} target="_blank" rel="noopener noreferrer" className="flex items-center justify-center px-3 rounded-lg border border-slate-200 hover:bg-slate-50 transition">
                        <ExternalLink size={14} className="text-violet-600" />
                      </a>
                    )}
                  </div>
                  {draft.jiraLink && draft.jiraStatus && (
                    <div className="flex items-center gap-1.5 mt-2 text-xs">
                      <span className="text-slate-400">Jira status:</span>
                      <Badge className="bg-slate-100 text-slate-700">{draft.jiraStatus}</Badge>
                      {draft.jiraStatusSyncedAt && (
                        <span className="text-slate-400">· synced {timeAgo(draft.jiraStatusSyncedAt)}</span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Attachments */}
              <div className="border-t border-slate-100 pt-5">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                  <Paperclip size={12} /> Attachments (optional)
                </label>
                <div className="flex gap-2 mb-2">
                  <input
                    value={attachInput}
                    onChange={(e) => setAttachInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && addAttachment()}
                    placeholder="Paste file name or link"
                    className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition"
                  />
                  <button onClick={addAttachment} className="px-3 rounded-lg border border-slate-200 hover:bg-violet-50 text-violet-600 transition">
                    <Plus size={16} />
                  </button>
                </div>
                {draft.attachments && draft.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2">
                    {draft.attachments.map((a, i) => (
                      <span key={i} className="inline-flex items-center gap-1.5 bg-violet-50 text-violet-700 text-xs px-2.5 py-1.5 rounded-lg">
                        <Paperclip size={11} /> {a}
                        <button onClick={() => removeAttachment(i)} className="hover:text-red-500 transition">
                          <X size={12} />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Notes */}
              <div className="border-t border-slate-100 pt-5">
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-500 uppercase tracking-wide mb-2">
                  <MessageSquare size={12} /> Notes (optional)
                </label>
                <div className="flex gap-2 mb-3">
                  <textarea
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Add a comment..."
                    rows={2}
                    className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-200 focus-ring transition resize-none"
                  />
                  <button onClick={addNote} className="px-3 rounded-lg bg-violet-600 hover:bg-violet-700 text-white transition self-end">
                    <Send size={14} />
                  </button>
                </div>
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {draft.notes && draft.notes.length > 0 ? draft.notes.map((n) => (
                    <div key={n.id} className="bg-slate-50 rounded-lg px-3 py-2 group">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-sm text-slate-700 flex-1">{n.text}</p>
                        <button onClick={() => removeNote(n.id)} className="opacity-0 group-hover:opacity-100 text-slate-300 hover:text-red-500 transition flex-shrink-0">
                          <X size={12} />
                        </button>
                      </div>
                      <div className="flex items-center gap-1 text-xs text-slate-400 mt-1">
                        <Clock size={10} />
                        {n.author ? `${n.author} · ` : ''}
                        {new Date(n.timestamp).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  )) : (
                    <p className="text-xs text-slate-400">No notes yet.</p>
                  )}
                </div>
              </div>
            </div>

            <div className="sticky bottom-0 bg-white border-t border-slate-100 px-6 py-4 flex items-center justify-between gap-3">
              {!isNew ? (
                <div className="flex items-center gap-4">
                  {!confirmDelete ? (
                    <button onClick={() => setConfirmDelete(true)} className="flex items-center gap-1.5 text-red-500 hover:text-red-600 text-sm font-medium transition">
                      <Trash2 size={14} /> Delete
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 text-xs">
                      <span className="text-slate-500">Confirm delete?</span>
                      <button onClick={deleteRecord} className="text-red-600 font-semibold hover:underline">Delete</button>
                      <button onClick={() => setConfirmDelete(false)} className="text-slate-400 hover:underline">Cancel</button>
                    </div>
                  )}
                  {draft.status === 'Ready for Go Live' && (
                    <button
                      onClick={() => toggleRecordComplete(draft)}
                      className="flex items-center gap-1.5 text-sm font-medium text-emerald-600 hover:text-emerald-700 transition"
                    >
                      <CheckCircle2 size={14} /> {draft.completed ? 'Reopen' : 'Mark as completed'}
                    </button>
                  )}
                </div>
              ) : <span />}
              <div className="flex items-center gap-2">
                <button onClick={closeDrawer} className="px-4 py-2 text-sm font-medium text-slate-600 hover:bg-slate-100 rounded-lg transition">
                  Cancel
                </button>
                <button onClick={saveDraft} className="flex items-center gap-1.5 px-4 py-2 text-sm font-medium bg-violet-600 hover:bg-violet-700 text-white rounded-lg transition">
                  <Pencil size={14} /> {isNew ? 'Add POS' : 'Save changes'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
