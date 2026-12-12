import { useCallback, useEffect, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft } from 'lucide-react';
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
import type {
  MwpVideoItem,
  RotaryEquipmentSpec,
  SealPlanEntry,
} from './data/mwpContent';
import type {
  AppRoute,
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
import { stopVoice } from './utils/voiceNarrator';

const VALID_ROUTES: AppRoute[] = [
  '/',
  '/units',
  '/equipment',
  '/spares',
  '/studio3d',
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
  const prefersReducedMotion = useReducedMotion();
  const [introDone, setIntroDone] = useState(false);
  const [locationState, setLocationState] = useState(resolveRouteFromLocation);
  const [authStatus, setAuthStatus] = useState<'loading' | 'claim' | 'unlock'>(
    'loading',
  );
  // Server-issued Bearer token held strictly in React state memory
  const [authToken, setAuthToken] = useState<string | null>(null);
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
  const [dataLoading, setDataLoading] = useState(false);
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

  useEffect(() => {
    if (!authToken) return;
    let mounted = true;
    const urlsToRevoke: string[] = [];

    const loadProtectedPortalData = async () => {
      setDataLoading(true);
      try {
        const headers = { Authorization: `Bearer ${authToken}` };
        const [mwpRes, rotaryRes, storedSpares] = await Promise.all([
          fetch('/api/mwps', { headers }),
          fetch('/api/rotary-index', { headers }),
          loadStoredSpares(),
        ]);

        if (mwpRes.status === 401 || rotaryRes.status === 401) {
          if (mounted) {
            setAuthToken(null);
            setMwps([]);
            setRotaryRecords([]);
            await checkAuthStatus();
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

    loadProtectedPortalData();

    return () => {
      mounted = false;
      urlsToRevoke.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [authToken, checkAuthStatus]);

  const handleUnlocked = (token: string) => {
    setAuthToken(token);
    setAuthStatus('unlock');
  };

  const handleLockPortal = () => {
    stopVoice();
    setAuthToken(null);
    setMwps([]);
    setRotaryRecords([]);
    setSafetyPillars([]);
    setEquipmentTypes([]);
    setSealPlansMatrix([]);
    setMaintenancePillars([]);
    setActiveMwpId('');
    checkAuthStatus();
  };

  if (!introDone) {
    return <IntroSplash onComplete={() => setIntroDone(true)} />;
  }

  if (authStatus === 'loading') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#0A111C] text-white gap-4">
        <HpclLogo size="lg" />
        <p className="text-sm font-mono text-[#94A3B8]">
          Checking HPCL Rotary Portal Security...
        </p>
      </div>
    );
  }

  if (!authToken) {
    return (
      <PinGateScreen
        mode={authStatus === 'claim' ? 'claim' : 'unlock'}
        onUnlocked={handleUnlocked}
      />
    );
  }

  if (dataLoading || mwps.length === 0) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#0A111C] text-white gap-4">
        <HpclLogo size="lg" />
        <p className="text-sm font-mono text-[#94A3B8]">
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
    const found = mwps.find((m) => m.id === mwpId);
    if (found) {
      handleSelectAndPlay(found, true);
    } else {
      navigateRoute('/mwp-videos');
    }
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
    <div className="min-h-screen flex flex-col bg-[#0A111C] text-[#F8FAFC]">
      <Navbar
        currentRoute={locationState.route}
        onNavigate={(r) => navigateRoute(r)}
        onLockPortal={handleLockPortal}
      />

      {isTrainingRoute && (
        <div className="bg-[#0B1220] border-b border-[#1E293B]">
          <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
            <button
              type="button"
              onClick={() => navigateRoute('/')}
              className="inline-flex items-center gap-1.5 font-mono text-[#94A3B8] hover:text-white cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Dashboard</span>
            </button>

            <div className="flex flex-wrap items-center gap-2 font-mono">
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
                  className={`px-2.5 py-1 rounded border cursor-pointer ${
                    locationState.route === r
                      ? 'bg-[#D51920] border-[#D51920] text-white font-semibold'
                      : 'bg-[#0F172A] border-[#1E293B] text-[#94A3B8] hover:text-white'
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
            onNavigate={navigateRoute}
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

        {locationState.route === '/mwp-videos' && (
          <div className="bg-white text-[#002247]">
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
          <div className="bg-white text-[#002247]">
            <ApiSealPlansPage
              sealPlans={sealPlansMatrix}
              customVideoUrls={customVideoUrls}
              onAttachVideoFile={handleAttachVideoFile}
            />
          </div>
        )}

        {locationState.route === '/equipment-demos' && (
          <div className="bg-white text-[#002247]">
            <EquipmentDemosPage
              equipmentTypes={equipmentTypes}
              maintenancePillars={maintenancePillars}
              customVideoUrls={customVideoUrls}
              onAttachVideoFile={handleAttachVideoFile}
            />
          </div>
        )}

        {locationState.route === '/add-videos' && (
          <div className="bg-white text-[#002247]">
            <UploadMwpSection onAddCustomMwp={handleAddCustomMwp} />
          </div>
        )}
      </main>

      {/* Shared Dark HPCL Footer across all Pages */}
      <footer className="bg-[#060B13] text-white border-t border-[#1E293B]">
        <div className="h-[2px] w-full bg-[#D51920]" />
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <motion.div
              animate={
                prefersReducedMotion
                  ? undefined
                  : { rotateY: [0, 14, -14, 0] }
              }
              transition={{ duration: 6, repeat: Infinity, ease: 'easeInOut' }}
            >
              <HpclLogo size="md" />
            </motion.div>
            <div className="space-y-0.5">
              <p className="font-heading text-base font-bold text-white">
                Rotary Dhanvantari
              </p>
              <p className="text-xs text-[#94A3B8]">
                HPCL Visakh Refinery · Units, Rotary Bearings, Spares, 3D Studio &amp; MWP/RCFA
              </p>
            </div>
          </div>

          <div className="space-y-0.5 sm:text-right">
            <p className="text-xs font-semibold text-white">
              Credits: SASI KUMAR
            </p>
            <p className="text-xs text-[#94A3B8] tabular-nums">
              © {new Date().getFullYear()} Rotary Dhanvantari · HPCL Rotary Maintenance
            </p>
          </div>
        </div>
      </footer>
    </div>
  );
}
