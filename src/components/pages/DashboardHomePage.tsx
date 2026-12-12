import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Box,
  Cpu,
  Database,
  Factory,
  Film,
  Layers,
  Play,
  Search,
  ShieldCheck,
  Upload,
  Wrench,
  X,
} from 'lucide-react';
import { ROTARY_EQUIPMENT_TYPES, type MwpVideoItem } from '../../data/mwpContent';
import type {
  AppRoute,
  RotaryEquipmentRecord,
  SparePartRow,
  UploadedWorkbookMeta,
} from '../../types/rotary';
import { VRMP_MODERNIZED_UNITS } from '../../data/sparesCatalogMeta';

interface DashboardHomePageProps {
  records: RotaryEquipmentRecord[];
  mwps: MwpVideoItem[];
  spareRows: SparePartRow[];
  workbooks: UploadedWorkbookMeta[];
  onNavigate: (route: AppRoute, search?: string) => void;
}

export function DashboardHomePage({
  records,
  mwps,
  spareRows,
  workbooks,
  onNavigate,
}: DashboardHomePageProps) {
  const [query, setQuery] = useState('');

  const stats = useMemo(() => {
    const units = new Set(records.map((r) => r.unitCode));
    const verifiedBearings = records.filter(
      (r) => r.completeness.hasDrivenBearings || r.completeness.hasDriverBearings,
    ).length;
    const pumpsCount = records.filter((r) => r.category === 'pumps').length;
    const rotatingDriversCount = records.filter(
      (r) =>
        r.category === 'compressors-blowers' ||
        r.category === 'steam-turbines' ||
        r.category === 'air-coolers-fans',
    ).length;

    return {
      totalRecords: records.length,
      unitCount: units.size,
      vrmpUnitCount: VRMP_MODERNIZED_UNITS.length,
      verifiedBearings,
      pumpsCount,
      rotatingDriversCount,
      videoModulesCount: mwps.length,
      mp4ReadyCount: mwps.filter((m) => Boolean(m.videoUrl)).length,
    };
  }, [records, mwps]);

  const quickResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return { equipment: [], spares: [] };

    const equipment = records
      .filter(
        (r) =>
          r.eqptNo.toLowerCase().includes(q) ||
          r.service.toLowerCase().includes(q) ||
          r.make.toLowerCase().includes(q) ||
          r.model.toLowerCase().includes(q) ||
          r.drnBrgDe.toLowerCase().includes(q) ||
          r.driverBrgDe.toLowerCase().includes(q) ||
          r.unitCode.toLowerCase().includes(q),
      )
      .slice(0, 8);

    const spares = spareRows
      .filter(
        (s) =>
          s.sapStockNo.toLowerCase().includes(q) ||
          s.maximoStockNo.toLowerCase().includes(q) ||
          s.shortDescription.toLowerCase().includes(q) ||
          s.partCode.toLowerCase().includes(q) ||
          s.eqptNo.toLowerCase().includes(q),
      )
      .slice(0, 5);

    return { equipment, spares };
  }, [query, records, spareRows]);

  const coreWorkspaces: {
    route: AppRoute;
    title: string;
    code: string;
    metric: string;
    summary: string;
    icon: typeof Factory;
  }[] = [
    {
      route: '/units',
      title: 'Plant & Unit Directory',
      code: 'UNITS 002–900 + VRMP 501–751',
      metric: `${stats.unitCount} Active Units · ${stats.vrmpUnitCount} VRMP Tracked`,
      summary:
        'Browse refinery units from CDU-I/FCCU/CPP to SRU/ETP and VRMP units with synchronized 3D machine assemblies and unit asset tables.',
      icon: Factory,
    },
    {
      route: '/equipment',
      title: 'Rotary Equipment Explorer',
      code: 'INDEX FILE ROTARY · 43 PAGES',
      metric: `${stats.totalRecords.toLocaleString()} Equipment Records Indexed`,
      summary:
        'Filter tags by prefix (P, K, X, A, AG, PT, CG, MM), voltage, bearings, and OEM specs with paired 3D viewport and datasheet view.',
      icon: Wrench,
    },
    {
      route: '/spares',
      title: 'Spares & Stock Setup Hub',
      code: 'VR VOCAB · VRMP · CLASS 032–634',
      metric:
        spareRows.length > 0
          ? `${spareRows.length.toLocaleString()} Live Spare Rows (${workbooks.length} Files)`
          : '9 Stock Classes · 12 Catalog Sheets',
      summary:
        'Import VR VOCAB, VRMP VOCAB, and Stock Set Up .xlsx files; inspect seal, bearing, O-ring, and coupling references in 3D.',
      icon: Database,
    },
    {
      route: '/studio3d',
      title: '3D Equipment & Maintenance Studio',
      code: 'INTERACTIVE THREE.JS STAGE',
      metric: '8 Assembly Presets · Clickable Hotspots',
      summary:
        'Launch full-stage exploded 3D mechanical views with RPM shaft rotation, DE/NDE bearing hotspots, and contextual SOP videos.',
      icon: Box,
    },
  ];

  const trainingModules: {
    route: AppRoute;
    title: string;
    tag: string;
    summary: string;
    icon: typeof Film;
  }[] = [
    {
      route: '/mwp-videos',
      title: 'MWP, RCFA & SOP Theatre',
      tag: `${stats.videoModulesCount} Modules · ${stats.mp4ReadyCount} Narrated MP4`,
      summary:
        'Watch narrated MWP-ROT-01 PM Checking, Gland Packing, Soot Blowers, HT/LT Motor PM, AFC Fans, RCFA studies, and SOP checks.',
      icon: Play,
    },
    {
      route: '/api-seal-plans',
      title: 'API 682 Seal Plans Library',
      tag: 'Plans 11, 21, 23, 32, 52, 53A, 54, 62, 74',
      summary:
        'Interactive 3D flush schematics, dual-seal reservoir loops, gas barrier circuits, and voice walkthroughs.',
      icon: ShieldCheck,
    },
    {
      route: '/equipment-demos',
      title: 'Rotary Equipment 3D Demos',
      tag: `${ROTARY_EQUIPMENT_TYPES.length} Refinery Asset Classes`,
      summary:
        'Kinematic cutaways and PM guidelines for pumps, compressors, turbines, soot blowers, HT/LT motors, and AFC fin-fan coolers.',
      icon: Cpu,
    },
    {
      route: '/add-videos',
      title: 'Publish MWP / RCFA Video',
      tag: 'Field Upload & Voice Script',
      summary:
        'Attach new MP4 training videos, RCFA failure teardowns, or voice-narrated SOP chapters to the portal.',
      icon: Upload,
    },
  ];

  return (
    <div className="bg-[#0A111C] text-[#F8FAFC] min-h-full">
      <div className="mx-auto max-w-[1440px] px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
        {/* Top Engineering Header + Quick Jump Search */}
        <section className="bg-[#0F172A] border border-[#1E293B] rounded-lg p-6 sm:p-8 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-2 max-w-3xl">
              <p className="text-[11px] font-mono uppercase tracking-widest text-[#38BDF8]">
                HPCL Visakh Refinery · Rotary Maintenance Reliability Command
              </p>
              <h1 className="font-heading text-2xl sm:text-4xl font-bold tracking-tight text-white">
                Rotary Dhanvantari
              </h1>
              <p className="text-sm text-[#94A3B8] leading-relaxed">
                Select an engineering workspace below to open dedicated 3D equipment assemblies,
                cross-linked bearing &amp; motor datasheets, warehouse spare catalogs, and narrated maintenance videos.
              </p>
            </div>
            <div className="flex items-center gap-2 text-xs font-mono text-[#CBD5E1] bg-[#0B1220] border border-[#1E293B] rounded px-3.5 py-2 shrink-0">
              <Layers className="w-4 h-4 text-[#D51920]" aria-hidden="true" />
              <span>Multi-Page Workspace · Press</span>
              <kbd className="px-1.5 py-0.5 bg-[#162235] border border-[#334155] rounded text-white">
                /
              </kbd>
              <span>to Search</span>
            </div>
          </div>

          {/* Global Tag / Bearing / Stock Quick Jump Search */}
          <div className="relative">
            <label htmlFor="rotary-global-search" className="sr-only">
              Search rotary equipment tag, bearing number, OEM make, or spare code
            </label>
            <div className="relative flex items-center">
              <Search
                className="w-4 h-4 text-[#38BDF8] absolute left-3.5 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="rotary-global-search"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && quickResults.equipment.length > 0) {
                    const top = quickResults.equipment[0];
                    onNavigate('/equipment', `?tag=${encodeURIComponent(top.eqptNo)}`);
                  }
                }}
                placeholder="Quick search any tag (e.g. 002P001, 090K001), bearing (7314 BECBJ, NU 319), service, OEM, or SAP stock no..."
                className="w-full pl-10 pr-24 py-3 text-sm bg-[#0B1220] border border-[#1E293B] focus:border-[#38BDF8] rounded-md text-white placeholder-[#64748B] focus:outline-none"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  aria-label="Clear search"
                  className="absolute right-3 inline-flex items-center gap-1 px-2 py-1 text-xs font-mono text-[#94A3B8] hover:text-white bg-[#162235] rounded cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              )}
            </div>

            {query.trim().length > 0 && (
              <div className="mt-3 bg-[#0B1220] border border-[#1E293B] rounded-md overflow-hidden">
                <div className="px-4 py-2 bg-[#070E18] border-b border-[#1E293B] flex items-center justify-between text-[11px] font-mono text-[#94A3B8]">
                  <span>
                    Instant Matches for &ldquo;{query.trim()}&rdquo;
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onNavigate('/equipment', `?q=${encodeURIComponent(query.trim())}`)
                    }
                    className="text-[#38BDF8] hover:underline cursor-pointer"
                  >
                    Filter All in Equipment Explorer →
                  </button>
                </div>

                {quickResults.equipment.length === 0 && quickResults.spares.length === 0 ? (
                  <div className="px-4 py-4 text-xs text-[#94A3B8]">
                    No equipment tags or uploaded spares matched &ldquo;{query.trim()}&rdquo;.
                    {spareRows.length === 0 && (
                      <button
                        type="button"
                        onClick={() => onNavigate('/spares')}
                        className="ml-2 text-[#38BDF8] hover:underline cursor-pointer"
                      >
                        Import Excel Vocab in Spares Hub →
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="divide-y divide-[#1E293B]">
                    {quickResults.equipment.map((rec) => (
                      <div
                        key={rec.id}
                        className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 hover:bg-[#162235]/50 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2.5">
                            <span className="font-mono text-xs font-bold text-white tabular-nums">
                              {rec.eqptNo}
                            </span>
                            <span className="text-xs text-[#CBD5E1] truncate">
                              {rec.service}
                            </span>
                          </div>
                          <p className="text-[11px] font-mono text-[#94A3B8] truncate">
                            Unit {rec.unitCode} · {rec.make} {rec.model} · Drn Brg:{' '}
                            {rec.drnBrgDe || '—'} / {rec.drnBrgNde || '—'}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate('/equipment', `?tag=${encodeURIComponent(rec.eqptNo)}`)
                            }
                            className="px-2.5 py-1 text-xs font-medium text-[#CBD5E1] hover:text-white bg-[#162235] border border-[#1E293B] rounded cursor-pointer"
                          >
                            Datasheet
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate('/studio3d', `?tag=${encodeURIComponent(rec.eqptNo)}`)
                            }
                            className="px-2.5 py-1 text-xs font-semibold text-white bg-[#D51920] hover:bg-[#AD1117] rounded cursor-pointer"
                          >
                            3D Studio →
                          </button>
                        </div>
                      </div>
                    ))}

                    {quickResults.spares.map((sp) => (
                      <div
                        key={sp.id}
                        className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 bg-[#091221]"
                      >
                        <div className="min-w-0">
                          <span className="text-[10px] font-mono uppercase text-[#38BDF8] mr-2">
                            SPARE ({sp.sheetName})
                          </span>
                          <span className="text-xs font-semibold text-white">
                            {sp.shortDescription || sp.partCode}
                          </span>
                          <p className="text-[11px] font-mono text-[#94A3B8]">
                            SAP: {sp.sapStockNo || '—'} · Maximo: {sp.maximoStockNo || '—'} ·
                            Eqpt: {sp.eqptNo || '—'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate(
                              '/spares',
                              `?q=${encodeURIComponent(sp.sapStockNo || sp.eqptNo || query.trim())}`,
                            )
                          }
                          className="px-2.5 py-1 text-xs font-medium text-[#38BDF8] bg-[#162235] border border-[#1E293B] rounded cursor-pointer"
                        >
                          Open in Spares →
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* 4 Computed Telemetry KPIs */}
        <section aria-label="Refinery Rotary Telemetry Summary" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-[#0F172A] border border-[#1E293B] rounded-lg p-5">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#94A3B8]">
              Indexed Equipment Tags
            </p>
            <p className="mt-2 font-heading text-3xl font-bold text-white tabular-nums">
              {stats.totalRecords.toLocaleString()}
            </p>
            <p className="mt-1.5 text-xs font-mono text-[#CBD5E1] tabular-nums">
              {stats.pumpsCount.toLocaleString()} Pumps ·{' '}
              {stats.rotatingDriversCount.toLocaleString()} Comp/Turbines/Fans
            </p>
          </div>

          <div className="bg-[#0F172A] border border-[#1E293B] rounded-lg p-5">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#94A3B8]">
              Plant Units &amp; VRMP Coverage
            </p>
            <p className="mt-2 font-heading text-3xl font-bold text-white tabular-nums">
              {stats.unitCount}
              <span className="text-lg font-mono text-[#38BDF8] ml-1.5">
                +{stats.vrmpUnitCount} VRMP
              </span>
            </p>
            <p className="mt-1.5 text-xs font-mono text-[#CBD5E1]">
              Units 002–900 + VRMP 501–751
            </p>
          </div>

          <div className="bg-[#0F172A] border border-[#1E293B] rounded-lg p-5">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#94A3B8]">
              Bearing &amp; Motor Pairs Verified
            </p>
            <p className="mt-2 font-heading text-3xl font-bold text-white tabular-nums">
              {stats.verifiedBearings.toLocaleString()}
            </p>
            <p className="mt-1.5 text-xs font-mono text-[#CBD5E1]">
              Driven DE/NDE &amp; Driver DE/NDE Records
            </p>
          </div>

          <div className="bg-[#0F172A] border border-[#1E293B] rounded-lg p-5">
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#94A3B8]">
              Training Media &amp; Spares Sync
            </p>
            <p className="mt-2 font-heading text-3xl font-bold text-white tabular-nums">
              {stats.videoModulesCount}
              <span className="text-base font-mono text-[#CBD5E1] ml-1.5">Modules</span>
            </p>
            <p className="mt-1.5 text-xs font-mono text-[#38BDF8] tabular-nums">
              {spareRows.length > 0
                ? `${spareRows.length.toLocaleString()} Live Excel Spare Rows`
                : '9 Stock Classes · Upload .xlsx Ready'}
            </p>
          </div>
        </section>

        {/* 4 Core Engineering Workspaces */}
        <section className="space-y-4">
          <div className="flex items-end justify-between gap-4">
            <div>
              <p className="text-[11px] font-mono uppercase tracking-wider text-[#D51920]">
                Core Maintenance Workspaces
              </p>
              <h2 className="font-heading text-xl sm:text-2xl font-bold text-white">
                Launch Equipment, Unit, Spares &amp; 3D Studio Pages
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {coreWorkspaces.map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.route}
                  type="button"
                  onClick={() => onNavigate(card.route)}
                  className="group text-left bg-[#0F172A] border border-[#1E293B] hover:border-[#38BDF8] rounded-lg p-6 flex flex-col justify-between gap-5 transition-colors cursor-pointer"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-[11px] font-mono uppercase tracking-wider text-[#38BDF8]">
                        {card.code}
                      </span>
                      <div className="w-9 h-9 rounded bg-[#0B1220] border border-[#1E293B] group-hover:border-[#38BDF8]/60 flex items-center justify-center">
                        <Icon className="w-4 h-4 text-[#D51920]" aria-hidden="true" />
                      </div>
                    </div>

                    <h3 className="font-heading text-xl font-bold text-white group-hover:text-[#38BDF8] transition-colors">
                      {card.title}
                    </h3>

                    <p className="text-sm text-[#94A3B8] leading-relaxed">
                      {card.summary}
                    </p>
                  </div>

                  <div className="pt-4 border-t border-[#1E293B] flex items-center justify-between gap-3">
                    <span className="text-xs font-mono text-[#CBD5E1] tabular-nums">
                      {card.metric}
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-white group-hover:text-[#38BDF8]">
                      <span>Open Page</span>
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* 4 Training, Seal Plan & Video Modules */}
        <section className="space-y-4">
          <div>
            <p className="text-[11px] font-mono uppercase tracking-wider text-[#38BDF8]">
              Audio-Visual Procedures &amp; Seal Schematics
            </p>
            <h2 className="font-heading text-xl sm:text-2xl font-bold text-white">
              MWP Videos, API 682 Seal Plans &amp; Equipment Demos
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {trainingModules.map((tile) => {
              const Icon = tile.icon;
              return (
                <button
                  key={tile.route}
                  type="button"
                  onClick={() => onNavigate(tile.route)}
                  className="group text-left bg-[#0F172A] border border-[#1E293B] hover:border-[#D51920] rounded-lg p-5 flex flex-col justify-between gap-4 transition-colors cursor-pointer"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <Icon className="w-4 h-4 text-[#D51920]" aria-hidden="true" />
                      <span className="text-[10px] font-mono text-[#94A3B8] truncate">
                        {tile.tag}
                      </span>
                    </div>
                    <h3 className="font-heading text-base font-bold text-white group-hover:text-[#38BDF8] transition-colors">
                      {tile.title}
                    </h3>
                    <p className="text-xs text-[#94A3B8] leading-relaxed">
                      {tile.summary}
                    </p>
                  </div>

                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D51920]">
                    <span>Launch Module</span>
                    <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
}
