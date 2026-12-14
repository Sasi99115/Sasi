import { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, ShieldAlert } from 'lucide-react';
import { Navbar } from './components/Navbar';
import { VideoTheatreSection } from './components/VideoTheatreSection';
import { MwpVideoCatalog } from './components/MwpVideoCatalog';
import { ApiSealPlansPage } from './components/ApiSealPlansPage';
import {
  EquipmentDemosPage,
  MaintenancePillar,
} from './components/EquipmentDemosPage';
import {
  SafetyPillar,
  SafetyStandardsSection,
} from './components/SafetyStandardsSection';
import { UploadMwpSection } from './components/UploadMwpSection';
import { PinGateScreen } from './components/PinGateScreen';
import { IntroSplash } from './components/IntroSplash';
import { HpclLogo } from './components/HpclLogo';
import { DashboardHomePage } from './components/pages/DashboardHomePage';
import { UnitsDirectoryPage } from './components/pages/UnitsDirectoryPage';
import { EquipmentExplorerPage } from './components/pages/EquipmentExplorerPage';
import { SparesHubPage } from './components/pages/SparesHubPage';
import { Studio3DPage } from './components/pages/Studio3DPage';
import { WorkshopSchedulePage } from './components/pages/WorkshopSchedulePage';
import WorkshopReliabilityPage from './components/pages/WorkshopReliabilityPage';
import { OverhaulingLibraryPage } from './components/pages/OverhaulingLibraryPage';
import AuditTrailPage from './components/pages/AuditTrailPage';
import type {
  MwpVideoItem,
  RotaryEquipmentSpec,
  SealPlanEntry,
} from './data/mwpContent';
import type {
  AppRoute,
  AuthSession,
  RotaryDatasetPayload,
  RotaryEquipmentRecord,
  SparePartRow,
  UploadedWorkbookMeta,
} from './types/rotary';
import {
  deleteVideoBlob,
  getAllStoredVideoUrls,
  loadCustomMwps,
  saveCustomMwps,
  saveVideoBlob,
} from './utils/videoStorage';
import {
  clearStoredSpares,
  CustomTagNote,
  loadStoredSpares,
  loadTagNotesMap,
  parseAndStoreWorkbook,
  saveTagNote,
} from './utils/sparesWorkbookStorage';
import { setUnauthorizedHandler } from './utils/apiClient';
import { stopVoice } from './utils/voiceNarrator';

const VALID_ROUTES: AppRoute[] = [
  '/',
  '/units',
  '/equipment',
  '/spares',
  '/studio3d',
  '/workshop',
  '/reliability',
  '/overhauling-library',
  '/audit',
  '/mwp-videos',
  '/api-seal-plans',
  '/equipment-demos',
  '/add-videos',
];

const LEGACY_HASH_MAP: Record<string, AppRoute> = {
  theatre: '/mwp-videos',
  'mwp-rcfa': '/mwp-videos',
  'api-seal-plans': '/api-seal-plans',
  'equipment-demos': '/equipment-demos',
  'add-videos': '/add-videos',
  workshop: '/workshop',
  reliability: '/reliability',
  'overhauling-library': '/overhauling-library',
  audit: '/audit',
};

function resolveRouteFromLocation(): { route: AppRoute; search: string } {
  if (typeof window === 'undefined') {
    return { route: '/', search: '' };
  }
  const hashRaw = window.location.hash.replace(/^#\/?/, '').trim();
  if (hashRaw && LEGACY_HASH_MAP[hashRaw]) {
    const mapped = LEGACY_HASH_MAP[hashRaw];
    window.history.replaceState(null, '', mapped);
    return { route: mapped, search: '' };
  }
  const path = window.location.pathname as AppRoute;
  const route = VALID_ROUTES.includes(path) ? path : '/';
  return { route, search: window.location.search };
}

export default function App() {
  const [introDone, setIntroDone] = useState(false);
  const [locationState, setLocationState] = useState(resolveRouteFromLocation);
  const [authStatus, setAuthStatus] = useState<'loading' | 'claim' | 'unlock'>(
    'loading',
  );
  // Server-issued Bearer session held strictly in React state memory
  const [authSession, setAuthSession] = useState<AuthSession | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [mwps, setMwps] = useState<MwpVideoItem[]>([]);
  const [safetyPillars, setSafetyPillars] = useState<SafetyPillar[]>([]);
  const [equipmentTypes, setEquipmentTypes] = useState<RotaryEquipmentSpec[]>(
    [],
  );
  const [sealPlansMatrix, setSealPlansMatrix] = useState<SealPlanEntry[]>([]);
  const [maintenancePillars, setMaintenancePillars] = useState<
    MaintenancePillar[]
  >([]);
  const [rotaryRecords, setRotaryRecords] = useState<RotaryEquipmentRecord[]>(
    [],
  );
  const [spareRows, setSpareRows] = useState<SparePartRow[]>([]);
  const [workbooks, setWorkbooks] = useState<UploadedWorkbookMeta[]>([]);
  const [tagNotesMap, setTagNotesMap] = useState<Record<string, CustomTagNote>>(
    loadTagNotesMap,
  );
  const [customVideoUrls, setCustomVideoUrls] = useState<
    Record<string, string>
  >({});
  const [dataLoading, setDataLoading] = useState(true);
  const [activeMwpId, setActiveMwpId] = useState<string>('');
  const [autoPlaySignal, setAutoPlaySignal] = useState(0);
  const [preferredViewMode, setPreferredViewMode] = useState<
    'video' | '3d' | undefined
  >(undefined);

  useEffect(() => {
    const onPopState = () => {
      stopVoice();
      setLocationState(resolveRouteFromLocation());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Global "/" search hotkey
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInput =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';
      if (e.key === '/' && !isInput) {
        const searchEl = document.getElementById(
          'rotary-global-search',
        ) as HTMLInputElement | null;
        if (searchEl) {
          e.preventDefault();
          searchEl.focus();
        }
      } else if (e.key === 'Escape' && isInput) {
        (target as HTMLElement).blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const navigateRoute = useCallback((route: AppRoute, search = '') => {
    stopVoice();
    const nextUrl = `${route}${search}`;
    if (window.location.pathname + window.location.search !== nextUrl) {
      window.history.pushState(null, '', nextUrl);
    }
    setLocationState({ route, search });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const checkAuthStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/status');
      const data = (await res.json()) as { configured?: boolean };
      setAuthStatus(data.configured ? 'unlock' : 'claim');
    } catch {
      setAuthStatus('unlock');
    }
  }, []);

  useEffect(() => {
    checkAuthStatus();
  }, [checkAuthStatus]);

  const clearClientSession = useCallback(() => {
    stopVoice();
    setAuthSession(null);
    checkAuthStatus();
  }, [checkAuthStatus]);

  useEffect(() => {
    setUnauthorizedHandler(clearClientSession);
    return () => setUnauthorizedHandler(null);
  }, [clearClientSession]);

  useEffect(() => {
    let mounted = true;
    const urlsToRevoke: string[] = [];

    const loadPortalData = async () => {
      setDataLoading(true);
      try {
        const headers: Record<string, string> = {};
        if (authSession?.token) {
          headers.Authorization = `Bearer ${authSession.token}`;
        }
        const [mwpRes, rotaryRes, storedSpares] = await Promise.all([
          fetch('/api/mwps', { headers }),
          fetch('/api/rotary-index', { headers }),
          loadStoredSpares(),
        ]);

        if (authSession?.token && (mwpRes.status === 401 || rotaryRes.status === 401)) {
          if (mounted) {
            clearClientSession();
          }
          return;
        }

        const payload = (await mwpRes.json()) as {
          mwps: MwpVideoItem[];
          safetyPillars: SafetyPillar[];
          equipmentTypes: RotaryEquipmentSpec[];
          sealPlansMatrix: SealPlanEntry[];
          maintenancePillars: MaintenancePillar[];
        };

        const rotaryPayload = (await rotaryRes.json()) as RotaryDatasetPayload;

        const custom = loadCustomMwps();
        const combined = [...payload.mwps, ...custom];
        const urlMap = await getAllStoredVideoUrls();
        Object.values(urlMap).forEach((u) => urlsToRevoke.push(u));

        const hydrated = combined.map((item) =>
          urlMap[item.id] ? { ...item, videoUrl: urlMap[item.id] } : item,
        );

        if (!mounted) return;
        setCustomVideoUrls(urlMap);
        setMwps(hydrated);
        setSafetyPillars(payload.safetyPillars ?? []);
        setEquipmentTypes(payload.equipmentTypes ?? []);
        setSealPlansMatrix(payload.sealPlansMatrix ?? []);
        setMaintenancePillars(payload.maintenancePillars ?? []);
        setRotaryRecords(rotaryPayload.records ?? []);
        setWorkbooks(storedSpares.workbooks);
        setSpareRows(storedSpares.rows);
        setActiveMwpId((prev) => prev || hydrated[0]?.id || '');
      } finally {
        if (mounted) {
          setDataLoading(false);
        }
      }
    };

    loadPortalData();

    return () => {
      mounted = false;
      urlsToRevoke.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [authSession?.token, clearClientSession]);

  const handleUnlocked = (session: AuthSession) => {
    setAuthSession(session);
    setAuthStatus('unlock');
  };

  const handleLockPortal = async () => {
    const token = authSession?.token;
    clearClientSession();
    if (token) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          headers: { Authorization: `Bearer ${token}` },
        });
      } catch {
        // Session already cleared client-side
      }
    }
  };

  if (!introDone) {
    return <IntroSplash onComplete={() => setIntroDone(true)} />;
  }

  if (dataLoading && mwps.length === 0) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#E8EEF5] text-[#003B73] gap-4">
        <HpclLogo size="lg" />
        <p className="text-sm font-mono font-semibold text-[#475569]">
          Loading HPCL Visakh Refinery Rotary Engineering Workspace...
        </p>
      </div>
    );
  }

  const activeMwp = mwps.find((m) => m.id === activeMwpId) ?? mwps[0];
  const searchParams = new URLSearchParams(locationState.search);
  const queryTag = searchParams.get('tag') || undefined;
  const queryUnit = searchParams.get('unit') || undefined;
  const queryText = searchParams.get('q') || undefined;

  const handleSelectAndPlay = (
    item: MwpVideoItem,
    triggerPlay = true,
    viewModeHint?: 'video' | '3d',
  ) => {
    setActiveMwpId(item.id);
    setPreferredViewMode(
      viewModeHint ??
        (item.moduleType === 'SEAL_PLAN_3D' && !item.videoUrl ? '3d' : 'video'),
    );
    if (triggerPlay) {
      setAutoPlaySignal((n) => n + 1);
    }
    navigateRoute('/mwp-videos');
  };

  const handleOpenVideoInTheatre = (mwpId: string) => {
    const normalized = mwpId.trim().toUpperCase();
    const found = mwps.find(
      (m) => m.id === mwpId || m.mwpCode.toUpperCase() === normalized,
    );
    if (found) {
      handleSelectAndPlay(found, true);
    } else {
      navigateRoute('/mwp-videos');
    }
  };

  const handleGlobalSearch = (rawQuery: string) => {
    const q = rawQuery.trim();
    if (!q) return;
    const upper = q.toUpperCase();
    const matchedMwp = mwps.find(
      (m) =>
        m.mwpCode.toUpperCase() === upper ||
        m.id.toUpperCase() === upper ||
        (upper.startsWith('MWP') && m.mwpCode.toUpperCase().includes(upper)) ||
        (upper.startsWith('RCFA') && m.mwpCode.toUpperCase().includes(upper)),
    );
    if (matchedMwp) {
      handleSelectAndPlay(matchedMwp, true);
      return;
    }

    if (/overhaul|dismantl|reassembl|ht motor|lt motor|training/i.test(q)) {
      navigateRoute('/overhauling-library', `?q=${encodeURIComponent(q)}`);
      return;
    }

    if (/mttr|mtbf|reliability|mis|breakdown|failure|operating\s*hour/i.test(q)) {
      navigateRoute('/reliability', `?q=${encodeURIComponent(q)}`);
      return;
    }

    if (/audit|override\s*log/i.test(q)) {
      navigateRoute(
        authSession?.role === 'ADMINISTRATOR' ? '/audit' : '/workshop',
      );
      return;
    }

    if (
      /workshop|daily\s*schedule|3\s*pm|3pm|zone|carry\s*forward|welder|forklift/i.test(
        q,
      )
    ) {
      navigateRoute('/workshop');
      return;
    }

    if (
      /^\d{5,}$/.test(q) ||
      /spare|bearing|seal|o-ring|gasket|stock|sap|maximo|class\s*\d|erto/i.test(
        q,
      )
    ) {
      navigateRoute('/spares', `?q=${encodeURIComponent(q)}`);
      return;
    }

    navigateRoute('/equipment', `?q=${encodeURIComponent(q)}`);
  };

  const handleAttachVideoFile = async (itemId: string, file: File) => {
    await saveVideoBlob(itemId, file);
    const objectUrl = URL.createObjectURL(file);
    setCustomVideoUrls((prev) => ({ ...prev, [itemId]: objectUrl }));
    setMwps((prev) =>
      prev.map((item) =>
        item.id === itemId ? { ...item, videoUrl: objectUrl } : item,
      ),
    );
  };

  const handleAddCustomMwp = async (
    newItemData: Omit<MwpVideoItem, 'id'>,
    videoFile?: File,
  ) => {
    const newId = `mwp-custom-${Date.now()}`;
    let resolvedUrl = newItemData.videoUrl;

    if (videoFile) {
      await saveVideoBlob(newId, videoFile);
      resolvedUrl = URL.createObjectURL(videoFile);
      setCustomVideoUrls((prev) => ({ ...prev, [newId]: resolvedUrl! }));
    }

    const newItem: MwpVideoItem = {
      ...newItemData,
      id: newId,
      videoUrl: resolvedUrl,
    };

    const existingCustom = loadCustomMwps();
    const storableCopy: MwpVideoItem = {
      ...newItem,
      videoUrl: videoFile ? undefined : resolvedUrl,
    };
    saveCustomMwps([...existingCustom, storableCopy]);

    setMwps((prev) => [...prev, newItem]);
    setActiveMwpId(newId);
    setPreferredViewMode(
      newItem.moduleType === 'SEAL_PLAN_3D' && !resolvedUrl ? '3d' : 'video',
    );
    setAutoPlaySignal((n) => n + 1);
    navigateRoute('/mwp-videos');
  };

  const handleDeleteCustomMwp = async (mwpId: string) => {
    await deleteVideoBlob(mwpId);
    const remainingCustom = loadCustomMwps().filter((item) => item.id !== mwpId);
    saveCustomMwps(remainingCustom);

    setMwps((prev) => {
      const next = prev.filter((item) => item.id !== mwpId);
      if (activeMwpId === mwpId && next.length > 0) {
        setActiveMwpId(next[0].id);
      }
      return next;
    });
  };

  const handleUploadWorkbook = async (file: File) => {
    const { meta, rows } = await parseAndStoreWorkbook(file);
    setWorkbooks((prev) => [...prev, meta]);
    setSpareRows((prev) => [...prev, ...rows]);
  };

  const handleClearWorkbooks = async () => {
    await clearStoredSpares();
    setWorkbooks([]);
    setSpareRows([]);
  };

  const handleSaveTagNote = (eqptNo: string, entry: CustomTagNote) => {
    const next = saveTagNote(eqptNo, entry);
    setTagNotesMap(next);
  };

  const isTrainingRoute =
    locationState.route === '/mwp-videos' ||
    locationState.route === '/api-seal-plans' ||
    locationState.route === '/equipment-demos' ||
    locationState.route === '/add-videos';

  return (
    <div className="min-h-screen flex flex-col bg-[#E8EEF5] text-[#1E293B]">
      <Navbar
        currentRoute={locationState.route}
        authSession={authSession}
        onNavigate={(r) => navigateRoute(r)}
        onLockPortal={handleLockPortal}
        onOpenSignIn={() => setShowAuthModal(true)}
        onGlobalSearch={handleGlobalSearch}
      />

      {/* Live Refinery Ticker Strip */}
      <div className="ticker-strip py-1.5 text-xs font-medium text-[#003B73]">
        <div className="ticker-content">
          <span className="inline-flex items-center gap-2">
            <span className="bg-[#D9232E] text-white text-[10px] font-bold px-1.5 py-0.5 rounded">
              LIVE HUB
            </span>
            Rotary Dhanvantari Portal: Visakh Refinery Rotary Maintenance Hub —
            5-Zone Daily Schedule (3:00 PM IST Auto-Lock), Equipment Master &amp;
            Modifications, MTTR/MTBF Reliability &amp; MIS, and Interactive 3D
            Overhauling Library.
            &nbsp;&nbsp;|&nbsp;&nbsp;
            {authSession ? (
              <>
                <span className="text-emerald-700 font-bold">ACTIVE SESSION:</span>{' '}
                Emp {authSession.employeeId} (
                {authSession.role === 'ADMINISTRATOR'
                  ? 'Administrator'
                  : 'Standard User'}
                ) · Zero LTA &amp; 100% PM Compliance.
              </>
            ) : (
              <>
                <span className="text-emerald-700 font-bold">OPEN ACCESS:</span>{' '}
                Portal Open for All Visakh Refinery Staff · Optional Admin Sign-In for Overrides &amp; Audit · Zero LTA &amp; 100% PM Compliance.
              </>
            )}
          </span>
        </div>
      </div>

      {isTrainingRoute && (
        <div className="bg-white border-b border-[#CBD5E1]">
          <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <button
              type="button"
              onClick={() => navigateRoute('/')}
              className="inline-flex items-center gap-1.5 font-semibold text-[#003B73] hover:text-[#D9232E] cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Portal Home</span>
            </button>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['/mwp-videos', 'MWP & RCFA Theatre'],
                  ['/api-seal-plans', 'API 682 Seal Plans'],
                  ['/equipment-demos', 'Equipment Demos'],
                  ['/add-videos', 'Publish Video'],
                ] as const
              ).map(([r, label]) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => navigateRoute(r)}
                  className={`px-3 py-1 rounded border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                    locationState.route === r
                      ? 'bg-[#003B73] border-[#003B73] text-white'
                      : 'bg-[#F8FAFC] border-[#CBD5E1] text-[#334155] hover:bg-[#E2E8F0]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <main className="flex-1 flex flex-col">
        {locationState.route === '/' && (
          <DashboardHomePage
            records={rotaryRecords}
            mwps={mwps}
            spareRows={spareRows}
            workbooks={workbooks}
            authSession={authSession}
            onNavigate={navigateRoute}
            onPlayMwp={handleOpenVideoInTheatre}
          />
        )}

        {locationState.route === '/units' && (
          <UnitsDirectoryPage
            records={rotaryRecords}
            mwps={mwps}
            spareRows={spareRows}
            hasUploadedWorkbooks={workbooks.length > 0}
            tagNotesMap={tagNotesMap}
            initialUnitCode={queryUnit}
            onSaveTagNote={handleSaveTagNote}
            onNavigate={navigateRoute}
            onOpenVideoInTheatre={handleOpenVideoInTheatre}
          />
        )}

        {locationState.route === '/equipment' && (
          <EquipmentExplorerPage
            records={rotaryRecords}
            mwps={mwps}
            spareRows={spareRows}
            hasUploadedWorkbooks={workbooks.length > 0}
            tagNotesMap={tagNotesMap}
            authSession={authSession}
            initialTag={queryTag}
            initialUnit={queryUnit}
            initialQuery={queryText}
            onSaveTagNote={handleSaveTagNote}
            onNavigate={navigateRoute}
            onOpenVideoInTheatre={handleOpenVideoInTheatre}
          />
        )}

        {locationState.route === '/spares' && (
          <SparesHubPage
            records={rotaryRecords}
            mwps={mwps}
            spareRows={spareRows}
            workbooks={workbooks}
            initialQuery={queryText}
            onUploadWorkbook={handleUploadWorkbook}
            onClearWorkbooks={handleClearWorkbooks}
            onNavigate={navigateRoute}
            onOpenVideoInTheatre={handleOpenVideoInTheatre}
          />
        )}

        {locationState.route === '/studio3d' && (
          <Studio3DPage
            records={rotaryRecords}
            mwps={mwps}
            spareRows={spareRows}
            hasUploadedWorkbooks={workbooks.length > 0}
            tagNotesMap={tagNotesMap}
            initialTag={queryTag}
            onSaveTagNote={handleSaveTagNote}
            onNavigate={navigateRoute}
            onOpenVideoInTheatre={handleOpenVideoInTheatre}
          />
        )}

        {locationState.route === '/workshop' && (
          <WorkshopSchedulePage
            authSession={authSession}
            onNavigate={navigateRoute}
          />
        )}

        {locationState.route === '/reliability' && (
          <WorkshopReliabilityPage
            authSession={authSession}
            records={rotaryRecords}
            onNavigate={navigateRoute}
          />
        )}

        {locationState.route === '/overhauling-library' && (
          <OverhaulingLibraryPage
            authSession={authSession}
            records={rotaryRecords}
            initialQuery={queryText}
            onNavigate={navigateRoute}
          />
        )}

        {locationState.route === '/audit' &&
          (authSession?.role === 'ADMINISTRATOR' ? (
            <AuditTrailPage
              authSession={authSession}
              onNavigate={navigateRoute}
            />
          ) : (
            <div className="mx-auto max-w-2xl px-4 py-12">
              <div className="portal-card p-6 text-center space-y-3">
                <ShieldAlert className="w-10 h-10 text-[#D9232E] mx-auto" />
                <h2 className="text-lg font-extrabold text-[#003B73]">
                  Administrator Privileges Required
                </h2>
                <p className="text-sm text-[#475569]">
                  The full system Audit Log &amp; Change History is restricted to
                  the authorized Administrator account (Employee ID{' '}
                  <span className="font-mono font-bold">32003526</span>).
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAuthModal(true)}
                    className="px-4 py-2 bg-[#D9232E] hover:bg-[#B8141E] text-white text-xs font-bold rounded cursor-pointer"
                  >
                    Sign In as Administrator
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateRoute('/')}
                    className="px-4 py-2 bg-[#003B73] text-white text-xs font-bold rounded cursor-pointer"
                  >
                    Return to Portal Home
                  </button>
                </div>
              </div>
            </div>
          ))}

        {locationState.route === '/mwp-videos' && (
          <div className="bg-[#E8EEF5] text-[#1E293B]">
            <VideoTheatreSection
              mwps={mwps}
              activeMwp={activeMwp}
              onSelectMwp={(item) => handleSelectAndPlay(item, false)}
              onAttachVideoFile={handleAttachVideoFile}
              onLockPortal={handleLockPortal}
              autoPlaySignal={autoPlaySignal}
              preferredViewMode={preferredViewMode}
            />
            <MwpVideoCatalog
              mwps={mwps}
              activeMwpId={activeMwp.id}
              onPlayMwp={(item) => handleSelectAndPlay(item, true)}
              onDeleteCustomMwp={handleDeleteCustomMwp}
            />
            <SafetyStandardsSection pillars={safetyPillars} />
          </div>
        )}

        {locationState.route === '/api-seal-plans' && (
          <div className="bg-[#E8EEF5] text-[#1E293B]">
            <ApiSealPlansPage
              sealPlans={sealPlansMatrix}
              customVideoUrls={customVideoUrls}
              onAttachVideoFile={handleAttachVideoFile}
            />
          </div>
        )}

        {locationState.route === '/equipment-demos' && (
          <div className="bg-[#E8EEF5] text-[#1E293B]">
            <EquipmentDemosPage
              equipmentTypes={equipmentTypes}
              maintenancePillars={maintenancePillars}
              customVideoUrls={customVideoUrls}
              onAttachVideoFile={handleAttachVideoFile}
            />
          </div>
        )}

        {locationState.route === '/add-videos' && (
          <div className="bg-[#E8EEF5] text-[#1E293B]">
            <UploadMwpSection onAddCustomMwp={handleAddCustomMwp} />
          </div>
        )}
      </main>

      {/* Corporate Intranet Footer */}
      <footer className="bg-[#002855] text-blue-100 border-t-4 border-[#D9232E] py-4 px-4 text-xs">
        <div className="max-w-[1440px] mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-center sm:text-left">
          <div className="flex items-center gap-3">
            <HpclLogo size="md" />
            <div>
              <div className="font-bold text-white text-sm">
                Rotary Dhanvantari — Digital Reliability &amp; 3D Maintenance
                Portal
              </div>
              <div className="text-blue-200 mt-0.5">
                Hindustan Petroleum Corporation Limited | Visakh Refinery —
                Rotary Maintenance Department
              </div>
            </div>
          </div>

          <div className="sm:text-right">
            <div className="font-semibold text-white">
              Initiated &amp; Built by Mekala Sasi Kumar (Emp. No. 32003526)
            </div>
            <div className="text-[11px] text-blue-200 mt-0.5 tabular-nums">
              Zero LTA · 100% PM Compliance · © {new Date().getFullYear()} HPCL
              Visakh Refinery
            </div>
          </div>
        </div>
      </footer>

      {showAuthModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Employee / Administrator Sign In"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0F172A]/70 p-4"
        >
          <PinGateScreen
            mode={authStatus === 'claim' ? 'claim' : 'unlock'}
            onUnlocked={(session) => {
              handleUnlocked(session);
              setShowAuthModal(false);
            }}
            onCancel={() => setShowAuthModal(false)}
          />
        </div>
      )}
    </div>
  );
}
