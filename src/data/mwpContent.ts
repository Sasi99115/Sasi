export type PageRoute =
  | 'theatre'
  | 'api-seal-plans'
  | 'equipment-demos'
  | 'mwp-rcfa'
  | 'add-videos';

export type MwpCategory =
  | 'all'
  | 'pumps'
  | 'compressors'
  | 'seals'
  | 'motors-fans'
  | 'alignment';

export type ModuleKind = 'MWP' | 'SEAL_PLAN_3D' | 'RCFA' | 'SOP';

export type ModelPreset =
  | 'pump-train'
  | 'seal-plan'
  | 'compressor-rcfa'
  | 'sop-alignment'
  | 'soot-blower'
  | 'ht-lt-motor'
  | 'afc-fan';

export type SealPlanDiagramId =
  | 'plan-11'
  | 'plan-21'
  | 'plan-23'
  | 'plan-32'
  | 'plan-52'
  | 'plan-53a'
  | 'plan-54'
  | 'plan-62'
  | 'plan-74';

export type EquipmentDemoType =
  | 'centrifugal'
  | 'pd-screw'
  | 'compressor'
  | 'reciprocating'
  | 'turbine'
  | 'fin-fan'
  | 'gearbox'
  | 'lube-seal'
  | 'soot-blower'
  | 'ht-lt-motor'
  | 'afc-fan';

export interface MwpVideoChapter {
  timeSec: number;
  label: string;
  instruction: string;
  holdPoint?: string;
}

export interface MwpVideoItem {
  id: string;
  mwpCode: string;
  moduleType: ModuleKind;
  modelPreset: ModelPreset;
  category: Exclude<MwpCategory, 'all'>;
  categoryLabel: string;
  title: string;
  equipmentScope: string;
  durationSec: number;
  durationLabel: string;
  revision: string;
  summary: string;
  posterImage: string;
  posterAlt: string;
  videoUrl?: string;
  chapters: MwpVideoChapter[];
  safetyChecklist: string[];
  isCustom?: boolean;
}

export interface RotaryEquipmentSpec {
  id: string;
  code: string;
  apiStandard: string;
  name: string;
  services: string;
  components: string;
  criticalChecks: string;
  pmInterval: string;
  demoImage: string;
  demoImageAlt: string;
  demoAnimationType: EquipmentDemoType;
  modelPreset: ModelPreset;
  durationSec: number;
  voiceSummary: string;
  demoChapters: MwpVideoChapter[];
  safetyChecklist: string[];
}

export interface SealPlanEntry {
  id: string;
  plan: string;
  diagramType: SealPlanDiagramId;
  arrangementGroup: 'single' | 'dual' | 'quench-gas';
  name: string;
  category: string;
  mechanism: string;
  flowPath: string;
  application: string;
  operatingLimits: string;
  posterImage: string;
  durationSec: number;
  linkedModuleId: string;
  chapters: MwpVideoChapter[];
  safetyChecklist: string[];
}

export const INITIAL_MWP_VIDEOS: MwpVideoItem[] = [
  // ======================== MWP MODULES ========================
  {
    id: 'mwp-rot-01-pm-checking',
    mwpCode: 'MWP/ROT/01',
    moduleType: 'MWP',
    modelPreset: 'pump-train',
    category: 'pumps',
    categoryLabel: 'PM Checking · All Rotary',
    title: 'PM Checking of Rotary Equipment (Narrated Final Video)',
    equipmentScope: 'Running & Standby Rotary Assets · Seal Pots & Lube Centrifuges',
    durationSec: 241,
    durationLabel: '04:01 MP4 + Voice',
    revision: 'Rev 02',
    summary:
      'Complete 11-slide voice-narrated HPCL Maintenance Work Practice covering scope, team responsibilities, permits and tools, running lubrication and cooling water checks, standby equipment, API Plans 52/53 seal pots, and critical lube oil centrifuges.',
    posterImage: '/assets/videos/mwp-rot-01-pm-checking-poster.jpg',
    posterAlt: 'MWP/ROT/01 Rev. 2 PM Checking of Rotary Equipment narrated video title slide',
    videoUrl: '/assets/videos/mwp-rot-01-pm-checking-final.mp4',
    chapters: [
      {
        timeSec: 0,
        label: '01. Title & Document Control',
        instruction:
          'PM Checking of Rotary Equipment — Document No. MWP/ROT/01 (Rev. 2) for HPCL Visakh Refinery rotary assets.',
      },
      {
        timeSec: 15,
        label: '02. Scope & Refinery Applicability',
        instruction:
          'Covers preventive maintenance inspections for all running and standby rotary equipment across refinery process units and CPP.',
      },
      {
        timeSec: 30,
        label: '03. Team Roles & Responsibilities',
        instruction:
          'Defines inspection cadence and sign-off responsibilities for Maintenance Engineers, Area Technicians, and Operations coordination.',
      },
      {
        timeSec: 61,
        label: '04. Permits, Tools & Consumables',
        instruction:
          'Verify cold/hot work permit requirements, personal safety gear, vibration pen, IR thermometer, top-up oil cans, and clean rags.',
        holdPoint: 'Hold Point: Confirm area gas clearance & PPE before approaching live equipment',
      },
      {
        timeSec: 76,
        label: '05. Procedure Part 01: Running Equipment',
        instruction:
          'Inspection sequence for operating pumps, fans, blowers, and compressors without disturbing process stability.',
      },
      {
        timeSec: 89,
        label: '06. Running Equipment: Lubrication Checks',
        instruction:
          'Verify constant-level oiler bottle condition, sight glass level, bearing housing oil clarity, moisture presence, and top-up with approved ISO VG oil.',
      },
      {
        timeSec: 122,
        label: '07. Cooling Water & Seal Flushing Flow',
        instruction:
          'Check cooling water supply/return flow sight indicators, bearing jacket temperature, and clean seal flush flow paths.',
      },
      {
        timeSec: 149,
        label: '08. Running Equipment: General Inspection',
        instruction:
          'Listen for abnormal bearing noise, feel housing temperature, check coupling guard bolts, and verify foundation/baseplate integrity.',
      },
      {
        timeSec: 171,
        label: '09. Standby Rotary Equipment Checks',
        instruction:
          'Confirm standby readiness: warm-up bypass flow where required, shaft free hand-barring, clean oil level, and zero suction/gland leakage.',
      },
      {
        timeSec: 202,
        label: '10. Standby Seal Pots: API Plans 52 & 53',
        instruction:
          'Inspect Plan 52 buffer pot level and top up fresh fluid; under Plan 53 check seal pot pressure and recharge via hand pump if low.',
        holdPoint: 'Hold Point: Maintain Plan 53 barrier pot pressure above seal chamber pressure',
      },
      {
        timeSec: 220,
        label: '11. Critical Lube Oil Centrifuges',
        instruction:
          'Keep lube oil centrifuges online on critical assets (WGC, MAB in FCCU-2, GTGs in CPP) and verify steady oil flow every 2 hours in daytime.',
      },
    ],
    safetyChecklist: [
      'Confirm valid Permit-to-Work (PTW) and area hydrocarbon/H2S clearance prior to PM rounds.',
      'Wear flame-resistant coveralls, safety glasses, hearing protection, and avoid loose clothing near guards.',
      'Use only approved, clean ISO VG lube oil grades and dedicated top-up dispensers for each machine.',
      'Report abnormal bearing temperature, vibration, or seal pot pressure drop immediately to Area Engineer.',
    ],
  },
  {
    id: 'mwp-rot-02-gland-packing',
    mwpCode: 'MWP/ROT/02',
    moduleType: 'MWP',
    modelPreset: 'pump-train',
    category: 'pumps',
    categoryLabel: 'Gland Packing · Pumps',
    title: 'Gland Add Packing & Repacking of Centrifugal & Injection Pumps (AI Voice)',
    equipmentScope: 'Centrifugal (OH/BB) & Injection Pumps · Stuffing Box',
    durationSec: 302,
    durationLabel: '05:02 MP4 + AI Voice',
    revision: 'Rev 02',
    summary:
      'Complete 10-slide AI-narrated HPCL Visakh Refinery Maintenance Work Procedure covering LOTO push-button isolation, packing extractor tooling, braided packing grade selection, add-packing vs. full repacking, 90°/180° staggered cuts, lantern ring alignment, and handover.',
    posterImage: '/assets/videos/mwp-rot-02-gland-packing-poster.jpg',
    posterAlt: 'MWP/ROT/02 Rev. 2 Gland Add Packing and Repacking of Centrifugal and Injection Pumps video title slide',
    videoUrl: '/assets/videos/mwp-rot-02-gland-packing-final.mp4',
    chapters: [
      {
        timeSec: 0,
        label: '01. Title & Document Control',
        instruction:
          'Procedure for Attending Gland Add Packing / Repacking Jobs on All Centrifugal & Injection Pumps — Doc No. MWP/ROT/02 (Rev. 2).',
      },
      {
        timeSec: 22,
        label: '02. Purpose & Refinery Applicability',
        instruction:
          'Applies to all overhung and centrally mounted centrifugal pumps and chemical/process injection pumps across HPCL Visakh Refinery.',
      },
      {
        timeSec: 42,
        label: '03. Team Roles & Responsibilities',
        instruction:
          'Operations handles electrical isolation and depressurization; Maintenance Engineer raises Cold Work Permit/WCD; Technician witnesses push-button test and arrests gland leaks.',
      },
      {
        timeSec: 78,
        label: '04. Tools, Equipment & Special PPE',
        instruction:
          'Use adjustable spanner, suitable spanner set, screwdriver, and dedicated packing extractor; wear safety helmet, shoes, basic PPE, and PVC gloves for chemical pumps.',
      },
      {
        timeSec: 106,
        label: '05. Braided Gland Packing Material Guide',
        instruction:
          'Select Graphite, PTFE, Carbon Fiber, or Aramid Fiber packing according to stuffing box dimensions, fluid chemistry, heat, and pressure.',
      },
      {
        timeSec: 138,
        label: '06. Permits, JHA, PEP Talk & LOTO Checks',
        instruction:
          'Obtain Cold Work Permit, signed JHA (JE & Manager), signed PEP Talk form, enter LOTO numbers on permit, and witness start push-button isolation test.',
        holdPoint: 'Hold Point: Witness operator press local Start Push Button to verify zero electrical energy',
      },
      {
        timeSec: 168,
        label: '07. Add Packing vs. Complete Repacking',
        instruction:
          'Add packing rings if gland travel gap exists and leak is minor; otherwise remove all rings and inspect shaft sleeve, lantern ring, and gland follower.',
      },
      {
        timeSec: 205,
        label: '08. Exploded 3D Assembly & 90°/180° Stagger',
        instruction:
          'Cut packing rings cleanly to shaft sleeve size, stagger joints 90°/180° apart, align lantern ring with flush port, and use oversized packing only within sleeve wear limits.',
      },
      {
        timeSec: 237,
        label: '09. Quality Checks Before Startup',
        instruction:
          'Verify 180° staggered cuts, exact lantern ring location, manual shaft free rotation, and gradual gland bolt adjustment for recommended controlled leakage.',
        holdPoint: 'Hold Point: Rotate pump shaft by hand after tightening to confirm zero binding',
      },
      {
        timeSec: 269,
        label: '10. Completion, Handover & Approval',
        instruction:
          'Return work permits, commission pump with Operations while Rotary crew monitors for smoke/excessive leakage, and close Equipment History Sheet with Manager approval.',
      },
    ],
    safetyChecklist: [
      'Obtain Cold Work Permit, WCD for electrical isolation, signed JHA (JE & Manager), and PEP Talk signatures.',
      'Witness Operations execute LOTO, display LOTO tag on panel, and press local Start Push Button before work.',
      'Wear chemical-resistant PVC gloves alongside basic PPE when attending chemical or injection pumps.',
      'Never align packing ring joints together; stagger every cut 90°/180° apart and verify free shaft rotation.',
    ],
  },
  {
    id: 'mwp-rot-01',
    mwpCode: 'MWP-ROT-01',
    moduleType: 'MWP',
    modelPreset: 'pump-train',
    category: 'pumps',
    categoryLabel: 'Centrifugal Pumps',
    title: 'API 610 Centrifugal Process Pump Overhaul & Impeller Clearance',
    equipmentScope: 'Process Pumps · Bearing Housing & Wear Rings',
    durationSec: 48,
    durationLabel: '00:48 Video + Voice',
    revision: 'Rev 04',
    summary:
      'Step-by-step rotary maintenance procedure covering positive LOTO isolation, coupling spacer removal, rotor pullout, wear-ring clearance check, and bearing housing assembly.',
    posterImage: '/src/assets/images/hpcl_centrifugal_pump_mwp_1796922396625.jpg',
    posterAlt: 'HPCL refinery centrifugal pump skid with piping and coupling guard',
    chapters: [
      {
        timeSec: 0,
        label: '01. LOTO & Process Isolation',
        instruction:
          'Verify Permit to Work, double-block suction and discharge valves, drain casing to closed blowdown, and confirm zero electrical energy.',
        holdPoint: 'Hold Point: Witness zero-energy verification with Operations',
      },
      {
        timeSec: 12,
        label: '02. Coupling Guard & Spacer Removal',
        instruction:
          'Match-mark coupling hubs, remove spacer bolts evenly, and inspect elastomeric or disc-pack flexing elements for fatigue cracks.',
      },
      {
        timeSec: 24,
        label: '03. Rotor Pullout & Wear Ring Inspection',
        instruction:
          'Measure casing and impeller wear-ring diametral clearances using inside and outside micrometers against API 610 limits.',
        holdPoint: 'Hold Point: Record as-found & as-left clearances in MWP log',
      },
      {
        timeSec: 36,
        label: '04. Reassembly & Oil Level Commissioning',
        instruction:
          'Torque casing studs in star sequence, set axial float, fill ISO VG 68 synthetic oil, and verify free hand rotation.',
      },
    ],
    safetyChecklist: [
      'Confirm Permit-to-Work (PTW), H2S/hydrocarbon gas test, and mechanical blind list sign-off.',
      'Lock Out / Tag Out motor breaker at MCC and perform local start-button try-out.',
      'Check calibrated torque wrench validity and lifting sling SWL certification prior to pullout.',
    ],
  },
  {
    id: 'mwp-rot-02',
    mwpCode: 'MWP-ROT-02',
    moduleType: 'MWP',
    modelPreset: 'seal-plan',
    category: 'seals',
    categoryLabel: 'Seals & Bearings',
    title: 'Cartridge Mechanical Seal Installation & Shaft Runout MWP',
    equipmentScope: 'API 682 Cartridge Seals · Seal Chamber & Gland',
    durationSec: 44,
    durationLabel: '00:44 Video + Voice',
    revision: 'Rev 03',
    summary:
      'Controlled workshop and field practice for shaft runout measurement, sleeve O-ring lubrication, gland stud cross-torquing, and setting clip removal sequence.',
    posterImage: '/src/assets/images/api_seal_plan_diagram_1797008091380.jpg',
    posterAlt: 'API 682 cartridge mechanical seal cutaway and barrier piping',
    chapters: [
      {
        timeSec: 0,
        label: '01. Shaft Runout & Sleeve Verification',
        instruction:
          'Mount dial indicator on seal chamber face; confirm shaft TIR is within 0.05 millimeters and radial bearing play meets OEM spec.',
        holdPoint: 'Hold Point: Reject and correct bent shaft before mounting seal',
      },
      {
        timeSec: 11,
        label: '02. Seal Chamber Cleanliness & O-Ring Prep',
        instruction:
          'Clean seal chamber bore, verify chamfer smoothness, and lightly lubricate secondary elastomers with compatible silicone grease.',
      },
      {
        timeSec: 22,
        label: '03. Gland Cross-Torquing & Drive Collar',
        instruction:
          'Tighten gland nuts uniformly in cross pattern, then lock drive collar set screws onto the shaft sleeve.',
      },
      {
        timeSec: 33,
        label: '04. Setting Clips & Barrier Pressure Test',
        instruction:
          'Remove spacer setting clips only after impeller adjustment, then hydro-test the API Plan 53A seal pot before startup.',
        holdPoint: 'Hold Point: Confirm all setting clips removed and tagged',
      },
    ],
    safetyChecklist: [
      'Never touch silicon carbide or carbon seal faces with bare hands or shop rags.',
      'Verify elastomer compatibility (Viton / Kalrez) with process fluid service sheet.',
      'Confirm setting clips are disengaged before barring the shaft by hand.',
    ],
  },
  {
    id: 'mwp-rot-03',
    mwpCode: 'MWP-ROT-03',
    moduleType: 'MWP',
    modelPreset: 'sop-alignment',
    category: 'alignment',
    categoryLabel: 'Alignment & LOTO',
    title: 'Precision Laser Shaft Alignment & Soft-Foot Correction',
    equipmentScope: 'Motor-Pump Trains · Coupling Alignment',
    durationSec: 40,
    durationLabel: '00:40 Video + Voice',
    revision: 'Rev 05',
    summary:
      'Field methodology for baseplate cleaning, piping strain check, dial/laser soft-foot elimination, thermal growth offset entry, and final alignment acceptance.',
    posterImage: '/src/assets/images/hpcl_laser_alignment_mwp_1796922396016.jpg',
    posterAlt: 'Technician performing laser shaft alignment on motor and pump coupling',
    chapters: [
      {
        timeSec: 0,
        label: '01. Pre-Alignment Pipe Strain & Shims',
        instruction:
          'Clean baseplate pads, inspect stainless precut shims with maximum three shims per foot, and check dial gauge for pipe strain.',
      },
      {
        timeSec: 10,
        label: '02. Soft-Foot Detection & Elimination',
        instruction:
          'Loosen one motor foot bolt at a time and correct any foot lift exceeding 0.05 millimeters using calibrated step shims.',
        holdPoint: 'Hold Point: Soft-foot must be ≤ 0.05 mm prior to sweep',
      },
      {
        timeSec: 20,
        label: '03. Laser Sweep & Thermal Growth Targets',
        instruction:
          'Input pump-to-motor coupling dimensions and cold-to-hot thermal growth offsets, then execute 9-12-3 clock rotation sweep.',
      },
      {
        timeSec: 30,
        label: '04. Final Torque & As-Left Sign-Off',
        instruction:
          'Torque anchor bolts to spec, re-verify coupling offset within 0.03 millimeters, and reinstall the coupling guard securely.',
      },
    ],
    safetyChecklist: [
      'Ensure motor breaker remains locked out while laser sensors are mounted on shaft.',
      'Verify no burrs, rust, or paint remain beneath motor mounting feet or shim packs.',
      'Install coupling guard securely before releasing equipment permit.',
    ],
  },
  {
    id: 'mwp-rot-04',
    mwpCode: 'MWP-ROT-04',
    moduleType: 'MWP',
    modelPreset: 'compressor-rcfa',
    category: 'compressors',
    categoryLabel: 'Compressors & Turbines',
    title: 'Centrifugal Compressor & Steam Turbine Bearing Inspection',
    equipmentScope: 'API 617 / 612 Turbomachinery · Tilting-Pad Bearings',
    durationSec: 52,
    durationLabel: '00:52 Video + Voice',
    revision: 'Rev 02',
    summary:
      'Critical turbomachinery maintenance work practice detailing thrust and journal tilting-pad clearance checks, blue-matching contact, and lube-oil flushing verification.',
    posterImage: '/src/assets/images/hpcl_compressor_turbine_mwp_1796922394105.jpg',
    posterAlt: 'Multi-stage centrifugal compressor and steam turbine train inside refinery bay',
    chapters: [
      {
        timeSec: 0,
        label: '01. Trip & Turning Gear Isolation',
        instruction:
          'Confirm turbine steam trip and throttle valve positive isolation, nitrogen purge of dry gas seal lines, and bearing housing drain.',
        holdPoint: 'Hold Point: Confirm trip valve mechanical lock & vent open',
      },
      {
        timeSec: 13,
        label: '02. Bearing Housing Split & Probe Removal',
        instruction:
          'Retract radial vibration and axial proximity probes before lifting upper bearing caps to prevent probe tip damage.',
      },
      {
        timeSec: 26,
        label: '03. Tilting-Pad & Thrust Clearance Check',
        instruction:
          'Inspect babbitt surface for wiping or scoring, verify pad pivot wear, and measure total axial thrust bump clearance.',
        holdPoint: 'Hold Point: QA witness on axial float & radial clearances',
      },
      {
        timeSec: 39,
        label: '04. Probe Gap Calibration & Lube Flush',
        instruction:
          'Reinstall proximity probes at minus 9.5 volts DC nominal gap, torque housing split bolts, and complete NAS cleanliness oil flush.',
      },
    ],
    safetyChecklist: [
      'Retract all eddy-current proximity probes prior to rotating or lifting rotor.',
      'Maintain clean-room dust covers over open compressor bearing housings.',
      'Verify lube oil temperature and ISO cleanliness class prior to solo turbine run.',
    ],
  },

  // ======================== SEAL PLAN 3D MODULES ========================
  {
    id: 'seal-plan-11',
    mwpCode: 'SEAL-PLAN-11',
    moduleType: 'SEAL_PLAN_3D',
    modelPreset: 'seal-plan',
    category: 'seals',
    categoryLabel: 'API 682 Seal Plans',
    title: 'API Plan 11 — Process Discharge Recirculation via Orifice (3D + Voice)',
    equipmentScope: 'Single Mechanical Seal · Clean Hydrocarbon Services',
    durationSec: 44,
    durationLabel: '3D + Voice · 00:44',
    revision: 'API 682 Ed.4',
    summary:
      '3D animated walkthrough of API Plan 11 showing discharge fluid flowing through a breakdown orifice directly over the seal faces to remove frictional heat and vent vapor.',
    posterImage: '/src/assets/images/api_seal_plan_diagram_1797008091380.jpg',
    posterAlt: '3D API 682 Plan 11 mechanical seal flushing assembly',
    chapters: [
      {
        timeSec: 0,
        label: '01. Discharge Tap & Orifice Sizing',
        instruction:
          'Process fluid is tapped from the pump discharge nozzle and passes through a minimum 3 millimeter flow-control orifice.',
        holdPoint: 'Hold Point: Verify orifice bore is free from scale and installed pointing toward seal',
      },
      {
        timeSec: 11,
        label: '02. Seal Chamber Cooling & Vapor Venting',
        instruction:
          'The controlled flush stream enters tangentially near the seal faces, carrying away frictional heat and purging trapped gas pockets.',
      },
      {
        timeSec: 22,
        label: '03. Throat Bushing Differential Pressure',
        instruction:
          'A close-clearance throat bushing maintains seal chamber pressure above liquid vapor pressure to prevent flashing across the faces.',
      },
      {
        timeSec: 33,
        label: '04. Operating Checks & Thermography',
        instruction:
          'During commissioning, verify orifice downstream tubing warmth and confirm zero weeping from the atmospheric quench drain.',
      },
    ],
    safetyChecklist: [
      'Inspect Plan 11 tubing compression fittings and check orifice arrow direction.',
      'Ensure seal chamber vent is bled completely before starting light-hydrocarbon pumps.',
      'Never use Plan 11 on abrasive slurry or coking residuum services.',
    ],
  },
  {
    id: 'seal-plan-21-23',
    mwpCode: 'SEAL-PLAN-21/23',
    moduleType: 'SEAL_PLAN_3D',
    modelPreset: 'seal-plan',
    category: 'seals',
    categoryLabel: 'API 682 Seal Plans',
    title: 'API Plan 21 & Plan 23 — Cooled Flush & Pumping Ring Closed Loop (3D)',
    equipmentScope: 'Hot Hydrocarbon & Boiler Feed Water Pumps (>180°C)',
    durationSec: 44,
    durationLabel: '3D + Voice · 00:44',
    revision: 'API 682 Ed.4',
    summary:
      '3D animated comparison of Plan 21 cooled discharge flush and high-efficiency Plan 23 closed-loop pumping ring circulation through an overhead seal cooler.',
    posterImage: '/src/assets/images/api_seal_plan_diagram_1797008091380.jpg',
    posterAlt: 'API Plan 23 cooled closed-loop seal circulation diagram',
    chapters: [
      {
        timeSec: 0,
        label: '01. Hot Service Vaporization Risk',
        instruction:
          'At temperatures above 180 degrees Celsius, process fluid flashes at the seal faces unless actively cooled below its boiling curve.',
      },
      {
        timeSec: 11,
        label: '02. Plan 21 — Orifice + Heat Exchanger',
        instruction:
          'Plan 21 routes pump discharge through an orifice and water-cooled heat exchanger before entering the seal chamber.',
      },
      {
        timeSec: 22,
        label: '03. Plan 23 — Closed-Loop Pumping Ring',
        instruction:
          'Plan 23 isolates the seal chamber with a tight throat bushing and uses an internal pumping ring to circulate only seal-chamber fluid.',
        holdPoint: 'Hold Point: Always mount Plan 23 cooler above pump centerline with continuous high-point vent',
      },
      {
        timeSec: 33,
        label: '04. Cooling Water & Fouling Inspection',
        instruction:
          'Confirm cooling water flow on the return sight glass and monitor temperature delta across the seal cooler tubes.',
      },
    ],
    safetyChecklist: [
      'Ensure cooling water supply is open before starting hot-oil or BFW pumps.',
      'Verify Plan 23 cooler slope rises continuously from seal gland to cooler inlet.',
      'Inspect pumping ring axial alignment during cartridge seal overhaul.',
    ],
  },
  {
    id: 'seal-plan-52-53a',
    mwpCode: 'SEAL-PLAN-52/53A',
    moduleType: 'SEAL_PLAN_3D',
    modelPreset: 'seal-plan',
    category: 'seals',
    categoryLabel: 'API 682 Seal Plans',
    title: 'API Plan 52 & 53A — Dual Seal Buffer & Pressurized Barrier Pot (3D)',
    equipmentScope: 'Hazardous, Toxic, LPG & Sour Hydrocarbon Pumps',
    durationSec: 48,
    durationLabel: '3D + Voice · 00:48',
    revision: 'API 682 Ed.4',
    summary:
      '3D interactive seal pot walkthrough explaining unpressurized Plan 52 buffer containment to flare versus pressurized Plan 53A nitrogen-charged double barrier protection.',
    posterImage: '/src/assets/images/api_seal_plan_diagram_1797008091380.jpg',
    posterAlt: 'API Plan 53A pressurized barrier fluid seal pot assembly',
    chapters: [
      {
        timeSec: 0,
        label: '01. Dual Seal Containment Architecture',
        instruction:
          'Dual mechanical seals place two sets of faces in series separated by an external reservoir pot filled with clean buffer or barrier oil.',
      },
      {
        timeSec: 12,
        label: '02. Plan 52 — Unpressurized Buffer to Flare',
        instruction:
          'In Plan 52, pot pressure sits lower than seal chamber pressure; any primary seal vapor sweeps safely through the pot vent to flare.',
      },
      {
        timeSec: 24,
        label: '03. Plan 53A — Nitrogen Pressurized Barrier',
        instruction:
          'In Plan 53A, nitrogen pressurizes the barrier pot 1.5 to 2 bar above seal chamber pressure, guaranteeing zero hydrocarbon escape.',
        holdPoint: 'Hold Point: Confirm barrier pressure alarm and level transmitter calibration',
      },
      {
        timeSec: 36,
        label: '04. Daily Level & Pressure Surveillance',
        instruction:
          'Rapid level drop indicates inner or outer face leakage; top up with compatible ISO VG 15/32 barrier fluid via hand pump.',
      },
    ],
    safetyChecklist: [
      'Never depressurize a Plan 53A barrier pot while the process pump is running under pressure.',
      'Confirm pot pressure regulator is set above maximum suction pressure.',
      'Verify flare header isolation valve is locked open on Plan 52 installations.',
    ],
  },
  {
    id: 'seal-plan-32-62-74',
    mwpCode: 'SEAL-PLAN-32/62/74',
    moduleType: 'SEAL_PLAN_3D',
    modelPreset: 'seal-plan',
    category: 'seals',
    categoryLabel: 'API 682 Seal Plans',
    title: 'API Plan 32, 62 & 74 — External Clean Flush, Quench & Gas Barrier (3D)',
    equipmentScope: 'Slurry, Vacuum Residue, Caustic & VOC Services',
    durationSec: 44,
    durationLabel: '3D + Voice · 00:44',
    revision: 'API 682 Ed.4',
    summary:
      '3D visual explanation of Plan 32 clean external injection, Plan 62 steam/nitrogen atmospheric quench to prevent coking, and Plan 74 dry nitrogen gas barrier.',
    posterImage: '/src/assets/images/hpcl_mechanical_seal_mwp_1796922396434.jpg',
    posterAlt: 'External flush and quench mechanical seal support piping',
    chapters: [
      {
        timeSec: 0,
        label: '01. Plan 32 — Clean External Fluid Injection',
        instruction:
          'Clean compatible flushing oil is injected at 1 to 2 bar above seal chamber pressure to keep dirty residue or catalyst fines away from faces.',
      },
      {
        timeSec: 11,
        label: '02. Plan 62 — Steam or Nitrogen Quench',
        instruction:
          'Low-pressure steam or nitrogen sweeps the outboard side of single seals to wash away coking hydrocarbons or caustic crystals.',
      },
      {
        timeSec: 22,
        label: '03. Plan 74 — Dry Nitrogen Gas Barrier',
        instruction:
          'Dry filtered nitrogen feeds dual non-contacting gas seals above process pressure for zero-emission VOC and light-end containment.',
        holdPoint: 'Hold Point: Check duplex 3-micron coalescing nitrogen filter differential pressure',
      },
      {
        timeSec: 33,
        label: '04. Flowmeter & Backflow Preventer Checks',
        instruction:
          'Confirm check valve integrity on Plan 32 and Plan 74 supply panels so process fluid can never backflow into plant utilities.',
      },
    ],
    safetyChecklist: [
      'Confirm Plan 32 external flush is active before starting slurry or VDU bottom pumps.',
      'Regulate Plan 62 quench steam below 0.35 bar to avoid blowing out throttle bushings.',
      'Verify dry nitrogen dew point and filter health on Plan 74 gas panels.',
    ],
  },

  {
    id: 'mwp-rot-05-soot-blowers',
    mwpCode: 'MWP/ROT/05',
    moduleType: 'MWP',
    modelPreset: 'soot-blower',
    category: 'motors-fans',
    categoryLabel: 'Soot Blowers & Aux',
    title: 'MWP-ROT-05 · Retractable & Rotary Soot Blower Maintenance & PM',
    equipmentScope:
      'Long Retractable (BHEL LRS 1-E/LRD-1E, Rizzi Blowmatic/LA, Bergemann RIS 79E, Hopkinsons M786604, Copes-Vulcan DVT 2-1/2") & Rotary (BHEL RB-1E/D.5E) · Units 002, 004, 008, 011, 012, 014, 024, 042, 046, 060, 061, 072, 074, 090, 140',
    durationSec: 52,
    durationLabel: '3D + Voice · 00:52',
    revision: 'Rev 00',
    summary:
      'Step-by-step PM & overhaul MWP for HPCL Visakh Refinery fired-heater and HRSG/CO boiler soot blowers covering carriage gearbox bearings, lance tube runout, poppet valve steam tightness, packing gland repacking, limit switches, and seal air fans (008K071/072, 008K123/124).',
    posterImage: '/src/assets/images/hpcl_compressor_turbine_mwp_1796922394105.jpg',
    posterAlt: 'Long retractable and rotary soot blower assembly maintenance at HPCL Visakh Refinery',
    chapters: [
      {
        timeSec: 0,
        label: '01. Boiler Steam Isolation & Lance Park Verification',
        instruction:
          'Verify PTW, isolate blowing steam header block & drain valves, rack out 415V motor breaker (CGL E80 / KEC CLE80 / CEMP 80B) or 100 PSI GAST air supply (014X001 A-F), and confirm lance tube is fully retracted clear of furnace firebox.',
        holdPoint: 'Hold Point: Confirm zero blowing steam header pressure before breaking gland or bonnet',
      },
      {
        timeSec: 13,
        label: '02. Feed Tube Packing, Poppet Valve & Seal Air Check',
        instruction:
          'Inspect stationary feed tube chrome surface for scoring, tighten or repack stuffing box, lap gooseneck poppet valve disc/seat to eliminate furnace steam leakage, and verify seal air blower pressure from Patels Airflow / CB Doctor units (008K071/123).',
      },
      {
        timeSec: 26,
        label: '03. Carriage Gearbox, Chain Track & Roller Bearings',
        instruction:
          'Flush and refill gearbox oil on BHEL LRS 1-E (6210, 6206, 6309 / 6021, 6205, 6006), Rizzi LA (30303/30306/30312 tapered rollers), or Hopkinsons M786604 (30205/7205/6009); inspect drive chain tension, guide rollers, and motor bearings (6304 / 6204-ZZ).',
      },
      {
        timeSec: 39,
        label: '04. Lance Straightness, Helical Travel & Limit Switch Test',
        instruction:
          'Check alloy lance tube runout and twin Venturi steam nozzles on dry run, verify forward/reverse limit switches and torque arm trip, and log full insertion/retraction cycle time.',
        holdPoint: 'Hold Point: Verify clean helical retraction stop before furnace box-up',
      },
    ],
    safetyChecklist: [
      'Confirm double-block-and-bleed steam isolation and depressurized steam chest before opening poppet valve.',
      'Never manually hand-crank a lance tube while furnace draft or blowing steam valve is unisolated.',
      'Verify front/rear limit switches cut motor travel cleanly without dead-heading the carriage.',
    ],
  },
  {
    id: 'mwp-rot-06-ht-lt-motors',
    mwpCode: 'MWP/ROT/06',
    moduleType: 'MWP',
    modelPreset: 'ht-lt-motor',
    category: 'motors-fans',
    categoryLabel: 'HT & LT Motors PM',
    title: 'MWP-ROT-06 · HT (6.6kV/3.3kV) & LT (415V) Motor Mechanical PM Checks',
    equipmentScope:
      'HT Drives (BHEL, Ansaldo, ABB, Alstom, NGEF, KEC, CGL · 014K001X 6.6kV 7161kW, 090K001 6.6kV 6800kW, 074K001 3.3kV 4400kW, 002P001) & LT/AFC Drives (Bharat Bijlee, Siemens, Loher, CGL · 090A001/004 Insulated NDE)',
    durationSec: 56,
    durationLabel: '3D + Voice · 00:56',
    revision: 'Rev 00',
    summary:
      'Preventive maintenance inspection workflow for HPCL Visakh Refinery HT sleeve/rolling-element motors (6600V & 3300V) and LT Ex-d / Ex-e motors (415V): LOTO & winding IR/PI checks, sleeve/RENK bearing oil rings, insulated NDE bearing isolation testing, and running vibration/thermography.',
    posterImage: '/src/assets/images/hpcl_compressor_turbine_mwp_1796922394105.jpg',
    posterAlt: 'HT and LT industrial electric motor PM inspection at HPCL Visakh Refinery',
    chapters: [
      {
        timeSec: 0,
        label: '01. LOTO, Earthing & Megger IR / Polarization Index',
        instruction:
          'Coordinate electrical rack-out and earth switch closure; test 3.3 kV / 6.6 kV stator winding insulation resistance at 2500V/5000V DC and confirm Polarization Index >= 2.0, plus 415V anti-condensation space heater continuity.',
        holdPoint: 'Hold Point: Discharge stator winding to ground after Megger test',
      },
      {
        timeSec: 14,
        label: '02. Bearing Housing, Sleeve Oil Level & Insulated NDE Check',
        instruction:
          'On HT RENK / BHEL sleeve bearings (EE/EF NLB 22-200, EM ZLB 22-200), inspect oil sight-glass, oil ring rotation, and shaft earthing brush. On LT AFC Bharat Bijlee frames (250M/225M on 090A001/003/004), verify 6215 C3 Insulated or 6213-2RS1/HC5C3WT ceramic-insulated NDE bearings to stop EDM fluting.',
      },
      {
        timeSec: 28,
        label: '03. Controlled Regreasing, Cooling Cowl & Basebolt Torque',
        instruction:
          'Clean grease nipples, purge old grease with relief port open using lithium-complex polyurea grease on DE/NDE rolling bearings (NU 318/319/324, 6313–6322 C3), clear cooling fins and fan cowl, and verify hold-down bolt torque & soft foot.',
        holdPoint: 'Hold Point: Never over-grease shielded 2RS/ZZ bearings or blocked relief ports',
      },
      {
        timeSec: 42,
        label: '04. No-Load Bump, Vibration Spectrum & RTD Monitoring',
        instruction:
          'Verify rotation arrow uncoupled where applicable, re-couple with laser alignment inside 0.05 mm, and record DE/NDE horizontal-vertical-axial RMS velocity (< 2.8 mm/s), bearing RTDs, and terminal box IR thermography under load.',
      },
    ],
    safetyChecklist: [
      'Confirm electrical LOTO tag, test-for-dead, and Ex-d/Ex-e flameproof box gasket integrity.',
      'Check insulated NDE bearing shield resistance on VFD-driven and AFC LT motors.',
      'Verify motor casing earth bonding straps before energizing.',
    ],
  },
  {
    id: 'mwp-rot-07-afc-fans',
    mwpCode: 'MWP/ROT/07',
    moduleType: 'MWP',
    modelPreset: 'afc-fan',
    category: 'motors-fans',
    categoryLabel: 'Air Fin Coolers (AFC)',
    title: 'MWP-ROT-07 · Air Fin Cooler (AFC) Fan Blades, Belts & Bearings PM',
    equipmentScope:
      'COFIMCO (3962/3658/3353/2438 · 7318/7316/7212 BECBJ + NU 218/216/212 ECJ), MOORE FANS LLC (1042/1036/1024 · SR 19-7\'-3) & PAHARPUR (72-H-3 AV 96) · Units 004, 008, 016, 042, 046, 060, 061, 065, 072–079, 090–093',
    durationSec: 52,
    durationLabel: '3D + Voice · 00:52',
    revision: 'Rev 00',
    summary:
      'Preventive and turnaround maintenance procedure for HPCL Air Fin Cooler (AFC) forced/induced draft bays: positive rotor pinning, FRP blade pitch angle equalization, HTD/V-belt tension and sheave alignment, plenum tip clearance, and DE thrust / NDE cylindrical fan-shaft bearing lubrication.',
    posterImage: '/src/assets/images/fin_fan_gearbox_demo_1797008096291.jpg',
    posterAlt: 'Air Fin Cooler fan bay rotor, belt drive, and finned tube bundle at HPCL',
    chapters: [
      {
        timeSec: 0,
        label: '01. Motor LOTO & Mechanical Rotor Anti-Windmill Pinning',
        instruction:
          'Lock out 415V CGL / Bharat Bijlee / ABB drive motor (11–37 kW, 1475 RPM) and mechanically pin or lash the COFIMCO / Moore fan hub so natural thermal convection draft cannot windmill the rotor inside the plenum.',
        holdPoint: 'Hold Point: Positively lock fan hub against thermal draft rotation before entry',
      },
      {
        timeSec: 13,
        label: '02. Fan Shaft Bearings & Pillow Block Inspection',
        instruction:
          'Check upper radial cylindrical bearing (NU 218 ECJ + HJ 218 / NU 216 ECJ / NU 212 ECJ) and lower angular-contact thrust bearing (7318 BECBJ / 7316 BECBJ / 7212 BECBJ) or Paharpur pillow blocks (UCFX 12-207D1 / UCF211-201D1) for grease condition, seal leaks, and axial play.',
      },
      {
        timeSec: 26,
        label: '03. Belt Tension, Sheave Coplanarity & Tip Clearance',
        instruction:
          'Inspect matched V-belts or HTD toothed belts for glazing/cracking; straightedge-align driver & driven sheaves within 1.5 mm/m, set belt deflection force per OEM chart, and measure blade tip-to-shroud radial clearance around 360°.',
      },
      {
        timeSec: 39,
        label: '04. Digital Inclinometer Blade Pitch & Motor Bearing Check',
        instruction:
          'Measure all FRP blade pitch angles at 75% radius with a digital protractor and equalize within ±0.2° to prevent aerodynamic unbalance; verify insulated NDE bearing on motor frame before trial run & vibration check.',
        holdPoint: 'Hold Point: Equalize all blade pitch angles within ±0.2° to eliminate 1X unbalance',
      },
    ],
    safetyChecklist: [
      'Pin or lash fan blades mechanically to prevent windmilling from hot tube-bundle draft.',
      'Re-install all plenum fan guards and structural walkway handrails before test run.',
      'Always replace V-belts as matched factory sets and re-check tension after 24 hours.',
    ],
  },

  // ======================== RCFA VIDEO MODULES ========================
  {
    id: 'rcfa-rot-01',
    mwpCode: 'RCFA-ROT-01',
    moduleType: 'RCFA',
    modelPreset: 'pump-train',
    category: 'pumps',
    categoryLabel: 'RCFA Case Study',
    title: 'RCFA: Repeated Seal Failure from Cavitation & Low NPSHa Margin',
    equipmentScope: 'Crude Charge Pump P-101B · 5-Why & Corrective Actions',
    durationSec: 48,
    durationLabel: 'RCFA + Voice · 00:48',
    revision: 'RCFA-2026-01',
    summary:
      'Root Cause Failure Analysis video examining fractured carbon seal faces, suction strainer fouling, vapor flashing in the seal chamber, and permanent piping/operation fixes.',
    posterImage: '/src/assets/images/hpcl_centrifugal_pump_mwp_1796922396625.jpg',
    posterAlt: 'Crude charge centrifugal pump investigated for repeated seal failure',
    chapters: [
      {
        timeSec: 0,
        label: '01. Failure Evidence & DCS Trend Review',
        instruction:
          'Failed cartridge showed chipped carbon face and heat checking; DCS logs revealed suction pressure dips and 7.2 millimeter/sec vibration spikes.',
      },
      {
        timeSec: 12,
        label: '02. 5-Why Physical Root Analysis',
        instruction:
          'Why did faces chip? Vapor flashed inside the seal chamber due to a partially choked temporary startup suction strainer reducing NPSHa.',
        holdPoint: 'Root Cause: Temporary mesh strainer left installed post-shutdown + high-point vapor trap',
      },
      {
        timeSec: 24,
        label: '03. Engineering & Material Upgrade',
        instruction:
          'Removed startup mesh, installed differential pressure gauge across permanent basket strainer, and upgraded seal faces to SiC-vs-SiC.',
      },
      {
        timeSec: 36,
        label: '04. Validation & Mean Time Between Failures',
        instruction:
          'Post-modification vibration dropped to 1.4 millimeters/sec and the pump achieved 24 months continuous trouble-free operation.',
      },
    ],
    safetyChecklist: [
      'Preserve failed seal faces untouched in clean trays for metallurgical and optical flat inspection.',
      'Pull 72-hour DCS suction pressure, flow, and motor current trends prior to teardown.',
      'Track temporary strainer removal on mandatory PSSR startup sign-off sheet.',
    ],
  },
  {
    id: 'rcfa-rot-02',
    mwpCode: 'RCFA-ROT-02',
    moduleType: 'RCFA',
    modelPreset: 'sop-alignment',
    category: 'alignment',
    categoryLabel: 'RCFA Case Study',
    title: 'RCFA: Motor DE Bearing Spalling from Pipe Strain & Thermal Offset',
    equipmentScope: 'Hydrotreater Charge Pump Motor · Bearing Tribology',
    durationSec: 44,
    durationLabel: 'RCFA + Voice · 00:44',
    revision: 'RCFA-2026-02',
    summary:
      'Investigation of premature deep-groove ball bearing spalling at 4,200 hours traced to uncompensated hot suction pipe strain and excessive soft-foot during installation.',
    posterImage: '/src/assets/images/hpcl_laser_alignment_mwp_1796922396016.jpg',
    posterAlt: 'Laser shaft alignment verification to eliminate bearing overload',
    chapters: [
      {
        timeSec: 0,
        label: '01. Bearing Teardown & Grease Analysis',
        instruction:
          'Inner raceway exhibited heavy axial edge spalling at 120-degree load zone with elevated iron wear particles in grease.',
      },
      {
        timeSec: 11,
        label: '02. Pipe Strain & Soft-Foot Discovery',
        instruction:
          'Unbolting discharge flange caused pump hub to spring 0.38 millimeters vertically, proving severe piping-induced nozzle load.',
        holdPoint: 'Root Cause: Frozen spring hanger on hot discharge riser + 0.22 mm motor soft-foot',
      },
      {
        timeSec: 22,
        label: '03. Corrective Piping & Precision Alignment',
        instruction:
          'Freed and recalibrated pipe spring supports, eliminated soft-foot to 0.03 millimeters, and applied thermal growth laser alignment targets.',
      },
      {
        timeSec: 33,
        label: '04. Acoustic & Bearing Temperature Verification',
        instruction:
          'Post-repair motor DE bearing temperature stabilized at 54 degrees Celsius with 1x/2x spectral peaks well below ISO Zone A.',
      },
    ],
    safetyChecklist: [
      'Always verify flange bolt-up alignment with dial indicators attached to pump coupling.',
      'Inspect pipe spring hangers and guide shoes before signing off hot pump alignment.',
      'Avoid mixing incompatible polyurea and lithium-complex bearing greases.',
    ],
  },
  {
    id: 'rcfa-rot-03',
    mwpCode: 'RCFA-ROT-03',
    moduleType: 'RCFA',
    modelPreset: 'compressor-rcfa',
    category: 'compressors',
    categoryLabel: 'RCFA Case Study',
    title: 'RCFA: Axial Thrust Pad Wiping on Recycle Gas Compressor',
    equipmentScope: 'API 617 Centrifugal Compressor K-201 · Thrust System',
    durationSec: 48,
    durationLabel: 'RCFA + Voice · 00:48',
    revision: 'RCFA-2026-03',
    summary:
      'Multidisciplinary RCFA analyzing balance-drum labyrinth wear, rising axial thrust displacement, and anti-surge valve hysteresis on a reformer recycle gas compressor.',
    posterImage: '/src/assets/images/hpcl_compressor_turbine_mwp_1796922394105.jpg',
    posterAlt: 'Refinery centrifugal compressor train undergoing thrust RCFA review',
    chapters: [
      {
        timeSec: 0,
        label: '01. API 670 Axial Trip Sequence',
        instruction:
          'Active thrust bearing temperature climbed from 78 to 114 degrees Celsius alongside +0.42 millimeter axial rotor shift.',
      },
      {
        timeSec: 12,
        label: '02. Balance Drum Labyrinth Erosion',
        instruction:
          'Rotor disassembly revealed widened balance-drum teeth from liquid carryover, doubling differential axial load on the thrust collar.',
        holdPoint: 'Root Cause: Knockout drum demister fouling allowed mist carryover + worn balance seal',
      },
      {
        timeSec: 24,
        label: '03. Permanent Mechanical & Process Remedies',
        instruction:
          'Installed abradable PEEK balance-drum labyrinth, replaced leveling-link thrust pads, and cleaned upstream suction KO drum demister.',
      },
      {
        timeSec: 36,
        label: '04. Full-Load Reliability Verification',
        instruction:
          'Thrust pad metal temperatures normalized to 74 degrees Celsius with balance-line pressure delta restored to design baseline.',
      },
    ],
    safetyChecklist: [
      'Inspect suction knockout drum level switches and mist eliminators during every turnaround.',
      'Blue-match thrust collar face and record total axial bump clearance with QA sign-off.',
      'Verify anti-surge controller stroke response before compressor startup.',
    ],
  },

  // ======================== SOP VIDEO MODULES ========================
  {
    id: 'sop-rot-01',
    mwpCode: 'SOP-ROT-01',
    moduleType: 'SOP',
    modelPreset: 'pump-train',
    category: 'alignment',
    categoryLabel: 'Standard Operating Procedure',
    title: 'SOP: Positive LOTO, Hydrocarbon Gas Test & Blinding Protocol',
    equipmentScope: 'All HPCL Rotary Equipment · Pre-Maintenance Safety',
    durationSec: 40,
    durationLabel: 'SOP + Voice · 00:40',
    revision: 'HPCL-SOP-101',
    summary:
      'Mandatory refinery standard operating procedure covering Permit-to-Work validation, spade/blind insertion, LEL/H2S gas testing, and electrical breaker lock-and-try.',
    posterImage: '/src/assets/images/hpcl_centrifugal_pump_mwp_1796922396625.jpg',
    posterAlt: 'Refinery process pump isolated under positive LOTO and blinding SOP',
    chapters: [
      {
        timeSec: 0,
        label: '01. Permit-to-Work & Hazard Identification',
        instruction:
          'Review active PTW, JSA, and P&ID blind list jointly with Unit Shift Engineer prior to entering battery limits.',
      },
      {
        timeSec: 10,
        label: '02. Process Drain, Flush & Spectacle Blinding',
        instruction:
          'Depressurize to closed flare/drain, steam or nitrogen purge, and insert rated spectacle blinds on suction and discharge flanges.',
        holdPoint: 'Hold Point: Physical blind tag numbers must match P&ID isolation sheet',
      },
      {
        timeSec: 20,
        label: '03. MCC Electrical Lockout & Local Try-Out',
        instruction:
          'Apply personal red padlock at MCC breaker, verify busbar dead, and test local field start switch to confirm zero rotation.',
      },
      {
        timeSec: 30,
        label: '04. Continuous Gas Monitoring & PPE',
        instruction:
          'Confirm 0% LEL, zero H2S, and 20.9% O2 with calibrated multi-gas detector before breaking flange containment.',
      },
    ],
    safetyChecklist: [
      'Never rely solely on gate/ball valves for line break—install positive blinds.',
      'Stand clear on the upwind side while cracking flange bolts from the far side first.',
      'Wear flame-resistant coveralls, H2S personal monitor, face shield, and chemical gloves.',
    ],
  },
  {
    id: 'sop-rot-02',
    mwpCode: 'SOP-ROT-02',
    moduleType: 'SOP',
    modelPreset: 'compressor-rcfa',
    category: 'compressors',
    categoryLabel: 'Standard Operating Procedure',
    title: 'SOP: Vibration Monitoring (ISO 10816 / API 670) & Oil Tribology',
    equipmentScope: 'Pumps, Fans & Compressors · Condition Monitoring',
    durationSec: 40,
    durationLabel: 'SOP + Voice · 00:40',
    revision: 'HPCL-SOP-104',
    summary:
      'Standardized predictive maintenance route SOP defining sensor placement, FFT spectrum diagnosis (1x unbalance, 2x misalignment, BPFO), and lube-oil sampling.',
    posterImage: '/src/assets/images/lube_oil_console_demo_1797008092917.jpg',
    posterAlt: 'Condition monitoring and lube oil console inspection on refinery turbomachinery',
    chapters: [
      {
        timeSec: 0,
        label: '01. Tri-Axial Sensor Placement Discipline',
        instruction:
          'Capture horizontal, vertical, and axial vibration readings on marked bearing housing pads using stud or flat magnetic mounts.',
      },
      {
        timeSec: 10,
        label: '02. Severity Thresholds & Spectral Signatures',
        instruction:
          'Compare RMS velocity against ISO 10816-3 zones; diagnose 1x unbalance, 2x misalignment, or high-frequency bearing defect harmonics.',
        holdPoint: 'Alert Threshold: Escalate immediately if RMS velocity crosses 4.5 mm/s on rigid mount',
      },
      {
        timeSec: 20,
        label: '03. Representative Lube Oil Sampling',
        instruction:
          'Draw oil sample from live turbulent return line prior to filter using clean vacuum pump and lab-certified bottles.',
      },
      {
        timeSec: 30,
        label: '04. Moisture, Viscosity & Wear-Metal Trends',
        instruction:
          'Track water PPM, TAN, viscosity shift at 40 degrees Celsius, and Fe/Cu/Sn wear metals to catch bearing fatigue early.',
      },
    ],
    safetyChecklist: [
      'Do not place hands near exposed rotating couplings while positioning handheld probes.',
      'Flush sample port 200 mL into waste container before filling laboratory bottle.',
      'Record machine load and speed alongside every vibration spectrum.',
    ],
  },
  {
    id: 'sop-rot-03',
    mwpCode: 'SOP-ROT-03',
    moduleType: 'SOP',
    modelPreset: 'sop-alignment',
    category: 'pumps',
    categoryLabel: 'Standard Operating Procedure',
    title: 'SOP: Solo Motor Trial, Coupling Fitment & Commissioning Run-In',
    equipmentScope: 'Post-Overhaul Handover · Mechanical & Electrical',
    durationSec: 40,
    durationLabel: 'SOP + Voice · 00:40',
    revision: 'HPCL-SOP-108',
    summary:
      'End-to-end handover SOP after rotary overhaul covering uncoupled motor rotation check, coupling torque verification, priming/venting, and 4-hour bearing run-in.',
    posterImage: '/src/assets/images/hpcl_laser_alignment_mwp_1796922396016.jpg',
    posterAlt: 'Commissioning inspection and laser coupling alignment SOP',
    chapters: [
      {
        timeSec: 0,
        label: '01. Uncoupled Solo Motor Direction Check',
        instruction:
          'With coupling spacer removed, bump-test motor to verify correct shaft rotation direction matching pump casing arrow.',
        holdPoint: 'Hold Point: Confirm motor no-load vibration ≤ 1.5 mm/s and correct rotation arrow',
      },
      {
        timeSec: 10,
        label: '02. Coupling Spacer & Guard Installation',
        instruction:
          'Install spacer with calibrated torque wrench, verify DBSE gap, and bolt non-sparking coupling guard securely.',
      },
      {
        timeSec: 20,
        label: '03. Pump Priming, Seal Flush & Venting',
        instruction:
          'Open suction valve slowly, vent seal chamber and casing air pockets completely, and confirm API seal flush pressure.',
      },
      {
        timeSec: 30,
        label: '04. Four-Hour Commissioning Run-In Log',
        instruction:
          'Monitor bearing housing temperature stabilization, seal weepage, and vibration spectrum every 30 minutes before formal handover.',
      },
    ],
    safetyChecklist: [
      'Never run a centrifugal pump dry or dead-headed against closed discharge beyond minimum curve.',
      'Confirm non-sparking brass/aluminum guard clearance around rotating coupling bolts.',
      'Sign off Joint Mechanical-Operations Commissioning Card upon completion.',
    ],
  },
];

export const SAFETY_PILLARS = [
  {
    index: '01.',
    title: 'Zero-Energy Isolation & PTW',
    description:
      'Every maintenance work practice begins with verified Permit-to-Work sign-off, hydrocarbon gas testing, mechanical blinding, and positive electrical LOTO try-out.',
  },
  {
    index: '02.',
    title: 'Calibrated Metrology & Hold Points',
    description:
      'Shaft TIR, bearing clearances, soft-foot limits, and gland fastener torques must be measured with valid calibrated instruments and signed off at mandatory hold points.',
  },
  {
    index: '03.',
    title: 'Post-Maintenance Run-In & Vibration',
    description:
      'Before handover to Operations, verify coupling guard security, lube oil sight levels, manual barring freedom, and baseline overall vibration velocity.',
  },
];

export const ROTARY_EQUIPMENT_TYPES: RotaryEquipmentSpec[] = [
  {
    id: 'eq-centrifugal-pump',
    code: 'EQ-01',
    apiStandard: 'API 610 (OH / BB / VS)',
    name: 'Centrifugal Process Pumps',
    services: 'Crude Charge, Vacuum Bottoms, Reflux, Naphtha, Boiler Feed Water & Slurry Services',
    components: 'Volute casing, closed/semi-open impeller, wear rings, mechanical seal, radial/thrust bearings, spacer coupling',
    criticalChecks: 'Shaft TIR ≤ 0.05 mm, wear-ring clearance per API 610, soft-foot ≤ 0.05 mm, laser coupling alignment ≤ 0.03 mm',
    pmInterval: 'Daily rounds · 6-Month oil & vibration · 24–36 Month overhaul',
    demoImage: '/src/assets/images/hpcl_centrifugal_pump_mwp_1796922396625.jpg',
    demoImageAlt: 'API 610 Centrifugal Process Pump cutaway & piping assembly',
    demoAnimationType: 'centrifugal',
    modelPreset: 'pump-train',
    durationSec: 48,
    voiceSummary:
      'Centrifugal Process Pumps under API 610 handle crude charge, reflux, vacuum bottoms, and boiler feed water across Overhung, Between Bearings, and Vertically Suspended designs. Key HPCL rotary checks include shaft runout within 0.05 millimeters, API 610 wear-ring clearances, soft-foot elimination, and precision laser alignment.',
    demoChapters: [
      {
        timeSec: 0,
        label: '01. Hydraulic Working Principle & NPSHa',
        instruction:
          'Process fluid enters axially into the impeller eye; rotating vanes impart kinetic energy converted into head inside the volute casing.',
        holdPoint: 'Maintain NPSHa margin ≥ 1.0 m above pump NPSHr to avoid cavitation',
      },
      {
        timeSec: 12,
        label: '02. Wear Rings & Axial Thrust Balance',
        instruction:
          'Precision case and impeller wear rings minimize internal recirculation; balance holes equalize axial pressure across shrouds.',
      },
      {
        timeSec: 24,
        label: '03. Cartridge Seal & Bearing Lubrication',
        instruction:
          'API 682 seal isolates process fluid while constant-level oilers supply ISO VG 68 oil to angular-contact thrust bearings.',
      },
      {
        timeSec: 36,
        label: '04. Alignment, Pipe Strain & Handover',
        instruction:
          'Confirm zero flange strain with dial gauges and align coupling within 0.03 millimeters thermal target prior to startup.',
      },
    ],
    safetyChecklist: [
      'Never throttle suction valve or run dead-headed below minimum continuous stable flow.',
      'Ensure seal chamber air vent is completely bled before start.',
    ],
  },
  {
    id: 'eq-pd-pump',
    code: 'EQ-02',
    apiStandard: 'API 674 / 675 / 676',
    name: 'Positive Displacement & Metering Pumps',
    services: 'Bitumen, Heavy Fuel Oil, Chemical Dosing, Corrosion Inhibitor & Polymer Injection',
    components: 'Twin/triple screws, plunger/diaphragm head, check valves, safety relief valve, timing gears',
    criticalChecks: 'Relief valve set pressure calibration, screw flank clearance, diaphragm integrity, pulsation dampener nitrogen pre-charge',
    pmInterval: 'Weekly strainer & relief check · 12-Month internal clearance check',
    demoImage: '/src/assets/images/pd_screw_pump_demo_1797008090689.jpg',
    demoImageAlt: 'API 676 positive displacement twin screw and metering pump cutaway',
    demoAnimationType: 'pd-screw',
    modelPreset: 'pump-train',
    durationSec: 44,
    voiceSummary:
      'Positive Displacement Pumps under API 674, 675, and 676 handle high-viscosity bitumen, fuel oil, and chemical dosing. Never start against a closed discharge; critical checks include relief valve calibration, check-valve seating, and pulsation dampener pre-charge.',
    demoChapters: [
      {
        timeSec: 0,
        label: '01. Helical Screw & Plunger Cavity Transfer',
        instruction:
          'Intermeshing precision screws or reciprocating plungers trap fixed fluid volumes and push them steadily toward discharge regardless of viscosity.',
        holdPoint: 'Critical Rule: Discharge block valve MUST be locked open before start',
      },
      {
        timeSec: 11,
        label: '02. Relief Valve & Overpressure Protection',
        instruction:
          'Pop-tested API relief valve protects pump casing and piping from catastrophic overpressure during downstream blockage.',
      },
      {
        timeSec: 22,
        label: '03. Timing Gears & Pulsation Dampening',
        instruction:
          'External timing gears prevent metallic screw contact in non-lubricating media while nitrogen dampeners smooth pressure spikes.',
      },
      {
        timeSec: 33,
        label: '04. Strainer & Suction Heating Trace Check',
        instruction:
          'In bitumen and heavy oil service, verify steam jacketing and Y-strainer cleanliness to avoid suction starvation.',
      },
    ],
    safetyChecklist: [
      'Confirm annual bench calibration tag on discharge safety relief valve.',
      'Check nitrogen bladder pre-charge pressure on dampener (typically 70% of working pressure).',
    ],
  },
  {
    id: 'eq-centrifugal-comp',
    code: 'EQ-03',
    apiStandard: 'API 617',
    name: 'Centrifugal & Axial Compressors',
    services: 'FCCU Wet Gas Compression, Hydrotreater Recycle Gas, Reformer Net Gas & Refrigeration',
    components: 'Multi-stage impellers, balance drum, dry gas seals (Plan 74), tilting-pad journal & thrust bearings, API 670 probes',
    criticalChecks: 'Bearing babbitt inspection, axial thrust bump clearance, dry gas seal primary/secondary vent flow, balance-line delta P',
    pmInterval: 'Online API 670 monitoring · Turnaround (3–4 Year) major inspection',
    demoImage: '/src/assets/images/hpcl_compressor_turbine_mwp_1796922394105.jpg',
    demoImageAlt: 'API 617 multi-stage centrifugal compressor train',
    demoAnimationType: 'compressor',
    modelPreset: 'compressor-rcfa',
    durationSec: 48,
    voiceSummary:
      'Centrifugal Compressors under API 617 compress FCCU wet gas and hydrotreater recycle hydrogen continuously. Critical maintenance practices include tilting-pad bearing clearance verification, dry gas seal Plan 74 monitoring, balance-drum labyrinth inspection, and API 670 probe gap calibration.',
    demoChapters: [
      {
        timeSec: 0,
        label: '01. Multi-Stage Impeller Compression & Diffusers',
        instruction:
          'Each closed backward-leaning impeller accelerates process gas radially; stationary diffusers recover static pressure step by step.',
      },
      {
        timeSec: 12,
        label: '02. Balance Drum & Axial Thrust Control',
        instruction:
          'Balance drum labyrinth equalizes high discharge pressure against suction pressure, protecting the tilting-pad thrust bearing from overload.',
        holdPoint: 'Hold Point: Inspect balance-drum labyrinth teeth every turnaround',
      },
      {
        timeSec: 24,
        label: '03. Plan 74 Tandem Dry Gas Seals',
        instruction:
          'Filtered dry nitrogen feeds non-contacting spiral-groove seal faces, creating a micron-scale aerodynamic film for zero process leak.',
      },
      {
        timeSec: 36,
        label: '04. API 670 Vibration & Anti-Surge Control',
        instruction:
          'Dual X-Y proximity probes monitor shaft orbit continuously while fast anti-surge recycle valves prevent aerodynamic flow reversal.',
      },
    ],
    safetyChecklist: [
      'Monitor primary dry gas seal vent flow and flare differential pressure daily.',
      'Retract eddy-current probes prior to opening split casing caps.',
    ],
  },
  {
    id: 'eq-recip-comp',
    code: 'EQ-04',
    apiStandard: 'API 618',
    name: 'Reciprocating Hydrogen Compressors',
    services: 'High-Pressure Hydrogen Makeup Gas (OHCU / DHDT / Hydrocracker)',
    components: 'Crossheads, piston & rider rings, suction/discharge plate valves, rod packing, distance piece, pulsation bottles',
    criticalChecks: 'Piston rod runout (horizontal & vertical), rider band wear drop, valve temperature differential, packing vent leak rate',
    pmInterval: '4,000–8,000 Hrs valve & packing service · 16,000 Hrs piston overhaul',
    demoImage: '/src/assets/images/recip_hydrogen_compressor_demo_1797008091903.jpg',
    demoImageAlt: 'API 618 reciprocating hydrogen compressor cutaway with piston and valves',
    demoAnimationType: 'reciprocating',
    modelPreset: 'compressor-rcfa',
    durationSec: 48,
    voiceSummary:
      'Reciprocating Compressors under API 618 deliver high-pressure hydrogen makeup gas. Key HPCL rotary tasks include tracking discharge valve temperatures, measuring piston rod runout and rider ring drop, servicing rod packing cases, and checking pipe clamp tightness against pulsation.',
    demoChapters: [
      {
        timeSec: 0,
        label: '01. Crankshaft, Crosshead & Piston Kinematics',
        instruction:
          'Forged crankshaft rotary motion converts via connecting rod and crosshead slippers into precise linear piston reciprocation.',
      },
      {
        timeSec: 12,
        label: '02. Concentric / Plate Suction & Discharge Valves',
        instruction:
          'Differential gas pressure opens and closes spring-loaded PEEK plate valves; rising valve cover temperature signals leaky plates immediately.',
        holdPoint: 'Hold Point: Never swap suction and discharge valve cage orientations',
      },
      {
        timeSec: 24,
        label: '03. PTFE Rider Rings & Rod Drop Checks',
        instruction:
          'Non-metallic rider bands support piston weight inside the cylinder liner; measure vertical rod drop to schedule ring renewal before liner scoring.',
      },
      {
        timeSec: 36,
        label: '04. Rod Packing & Pulsation Damper Care',
        instruction:
          'Nitrogen-purged distance piece and segmented rod packing vent hydrogen leakage safely to flare while suction/discharge bottles damp waves.',
      },
    ],
    safetyChecklist: [
      'Confirm nitrogen purge to Type-B distance piece before pressurizing hydrogen cylinders.',
      'Check hydraulic bolt tensioning on big-end connecting rod bolts and crosshead locknuts.',
    ],
  },
  {
    id: 'eq-steam-turbine',
    code: 'EQ-05',
    apiStandard: 'API 611 / API 612',
    name: 'General & Special-Purpose Steam Turbines',
    services: 'Critical Compressor Drivers, Main Boiler Feed Pumps & Emergency Stand-By Pumps',
    components: 'Curtis/Rateau rotor blades, carbon ring or labyrinth gland seals, overspeed trip bolt, governor valve, trip & throttle valve',
    criticalChecks: 'Weekly T&T valve exerciser test, overspeed trip verification at 110% rated RPM, nozzle & blade NDT inspection',
    pmInterval: 'Weekly T&T exercise · Annual trip test · Turnaround rotor NDT',
    demoImage: '/src/assets/images/steam_turbine_rotor_demo_1797008091655.jpg',
    demoImageAlt: 'API 612 multi-stage steam turbine rotor blades and trip valve cutaway',
    demoAnimationType: 'turbine',
    modelPreset: 'compressor-rcfa',
    durationSec: 44,
    voiceSummary:
      'Steam Turbines under API 611 and 612 drive critical refinery compressors and boiler feed pumps. Essential maintenance includes weekly trip and throttle valve exercising, 110 percent overspeed trip calibration, carbon gland ring clearance checks, and rotor blade dye-penetrant testing.',
    demoChapters: [
      {
        timeSec: 0,
        label: '01. Trip & Throttle (T&T) Valve Protection',
        instruction:
          'High-pressure superheated steam enters via the quick-closing T&T valve; weekly partial-stroke exercising ensures zero stem sticking.',
        holdPoint: 'Hold Point: Never bypass mechanical or electronic 110% overspeed trips',
      },
      {
        timeSec: 11,
        label: '02. Multi-Stage Impulse Rotor Blading',
        instruction:
          'Nozzle diaphragms convert steam enthalpy into high-velocity jets that spin Curtis and Rateau bladed stages cleanly.',
      },
      {
        timeSec: 22,
        label: '03. Carbon Gland Rings & Vacuum Sealing',
        instruction:
          'Segmented carbon rings or stainless labyrinths prevent steam blow-out into bearing housings and maintain exhaust condenser vacuum.',
      },
      {
        timeSec: 33,
        label: '04. Solo Overspeed Test & Alignment Growth',
        instruction:
          'Before coupling to compressor, perform solo overspeed trip calibration at 110 percent rated speed and verify hot alignment targets.',
      },
    ],
    safetyChecklist: [
      'Crack all casing and steam header drains open to prevent water slugging during warm-up.',
      'Witness uncoupled overspeed trip testing with Electrical, Instrument, and Operations.',
    ],
  },
  {
    id: 'eq-fans-blowers',
    code: 'EQ-06',
    apiStandard: 'API 661 / API 673',
    name: 'Fin-Fan Air Coolers, ID/FD & Cooling Tower Fans',
    services: 'Overhead Condenser Air Coolers, Reformer/Furnace Induced & Forced Draft Fans',
    components: 'FRP/Aluminum fan blades, pitch hub, V-belt or right-angle bevel gearbox, pillow-block bearings, vibration cutout switch',
    criticalChecks: 'Blade pitch angle uniformity (±0.5°), belt tension & sheave alignment, vibration cutout trip test, fan tip clearance',
    pmInterval: 'Monthly belt & grease PM · 12-Month blade pitch & gearbox oil check',
    demoImage: '/src/assets/images/fin_fan_gearbox_demo_1797008096291.jpg',
    demoImageAlt: 'Fin-fan air cooler blade hub and right-angle fan drive cutaway',
    demoAnimationType: 'fin-fan',
    modelPreset: 'pump-train',
    durationSec: 40,
    voiceSummary:
      'Fin-Fan Air Coolers and Furnace Blowers under API 661 and 673 reject unit process heat and supply combustion air. Key maintenance includes balancing blade pitch within half a degree, V-belt tension and sheave laser alignment, and verifying mechanical vibration cutout switches.',
    demoChapters: [
      {
        timeSec: 0,
        label: '01. Blade Pitch Angle & Aerodynamic Balance',
        instruction:
          'Set every FRP or cast aluminum fan blade pitch angle identically within plus or minus 0.5 degrees using a digital inclinometer.',
        holdPoint: 'Hold Point: Inspect blade roots for UV erosion or hairline delaminations',
      },
      {
        timeSec: 10,
        label: '02. V-Belt Tension & Sheave Laser Alignment',
        instruction:
          'Replace V-belts strictly in matched sets; use laser sheave tools to prevent premature belt sidewall wear and bearing radial load.',
      },
      {
        timeSec: 20,
        label: '03. Fan Ring Tip Clearance & Shroud',
        instruction:
          'Maintain uniform radial clearance between blade tips and fan shroud cylinder to maximize airflow and eliminate recirculation.',
      },
      {
        timeSec: 30,
        label: '04. Vibration Cutout Switch Calibration',
        instruction:
          'Function-test mechanical and electronic vibration trip switches so severe blade imbalance automatically trips the motor.',
      },
    ],
    safetyChecklist: [
      'Lock out electric motor locally and at MCC before climbing into fin-fan plenum.',
      'Secure fan hub with locking strap when working under windy overhead bay conditions.',
    ],
  },
  {
    id: 'eq-gearbox',
    code: 'EQ-07',
    apiStandard: 'API 613 / AGMA',
    name: 'High-Speed & Cooling Tower Gearboxes',
    services: 'Turbine-Compressor Speed Increasers & Cooling Tower Fan Reducers',
    components: 'Double-helical precision gears, sleeve/tilting-pad bearings, spray-nozzle lube header, shaft seals',
    criticalChecks: 'Tooth blue-contact pattern (>80% across face), backlash measurement, oil spray nozzle cleanliness, vibration spectrum',
    pmInterval: 'Quarterly lube oil lab analysis · Turnaround gear tooth MPI/contact',
    demoImage: '/src/assets/images/fin_fan_gearbox_demo_1797008096291.jpg',
    demoImageAlt: 'Double-helical and spiral bevel industrial gearbox cutaway',
    demoAnimationType: 'gearbox',
    modelPreset: 'sop-alignment',
    durationSec: 40,
    voiceSummary:
      'High-Speed Gearboxes under API 613 transmit heavy torque between turbines, motors, and compressors. Key inspections cover blue-matching tooth contact patterns, gear backlash verification, spray nozzle cleaning, and high-frequency gear-mesh vibration monitoring.',
    demoChapters: [
      {
        timeSec: 0,
        label: '01. Double-Helical & Spiral Bevel Meshing',
        instruction:
          'Opposing double-helical tooth helices cancel internal axial thrust forces while transmitting high horsepower smoothly across shafts.',
      },
      {
        timeSec: 10,
        label: '02. Prussian Blue Tooth Contact Check',
        instruction:
          'Apply engineer blue to pinion teeth and roll through mesh; verify at least 80 percent uniform contact across active tooth faces.',
        holdPoint: 'Hold Point: Inspect gear teeth by MPI for pitting or root fatigue cracks',
      },
      {
        timeSec: 20,
        label: '03. Gear Backlash & Journal Bearing Clearances',
        instruction:
          'Measure circumferential backlash with dial indicator and verify sleeve bearing crush and oil clearance under OEM limits.',
      },
      {
        timeSec: 30,
        label: '04. Spray Nozzle Header & Mesh Vibration',
        instruction:
          'Clean every pressurized oil spray nozzle aimed into the gear mesh zone and trend high-frequency gear mesh frequency peaks.',
      },
    ],
    safetyChecklist: [
      'Inspect inspection-cover gasket integrity and desiccant breather on gearbox vents.',
      'Check oil sight glass level both static and under pressurized pump circulation.',
    ],
  },
  {
    id: 'eq-seal-lube',
    code: 'EQ-08',
    apiStandard: 'API 682 / API 614',
    name: 'Mechanical Seals & Lube Oil Consoles',
    services: 'All Hydrocarbon Pumps, Compressors & Turbine Bearing Oil Consoles',
    components: 'SiC/Carbon faces, cartridge sleeves, Plan 53A pots, twin screw lube pumps, duplex 10-micron filters, accumulators',
    criticalChecks: 'Seal pot N2 pressure & level, duplex filter delta P ≤ 1.0 bar, lube oil NAS/ISO cleanliness, accumulator pre-charge',
    pmInterval: 'Daily seal pot log · 3-Month oil NAS check · Filter changeover on delta P',
    demoImage: '/src/assets/images/lube_oil_console_demo_1797008092917.jpg',
    demoImageAlt: 'API 614 lube oil console with duplex filters, twin screw pumps, and reservoir',
    demoAnimationType: 'lube-seal',
    modelPreset: 'seal-plan',
    durationSec: 44,
    voiceSummary:
      'API 682 Mechanical Seals and API 614 Lube Oil Consoles safeguard rotating asset uptime. Maintenance teams monitor Plan 53A barrier pressures, switch duplex lube filters before differential pressure limits, and maintain strict oil cleanliness classes.',
    demoChapters: [
      {
        timeSec: 0,
        label: '01. Main & Auxiliary Twin-Screw Lube Pumps',
        instruction:
          'Shaft-driven or electric main pump circulates ISO VG 32/46 oil continuously while auto-start standby pump cuts in on pressure drop.',
      },
      {
        timeSec: 11,
        label: '02. Duplex Transfer Valve & 10-Micron Filters',
        instruction:
          'Equalize and fill the standby filter chamber completely via vent bleed line before rotating the duplex transfer handle smoothly.',
        holdPoint: 'Hold Point: Never switch to an unvented dry filter housing',
      },
      {
        timeSec: 22,
        label: '03. Shell-and-Tube Oil Cooler & TCV',
        instruction:
          'Three-way thermostatic control valve maintains bearing header supply oil strictly between 40 and 49 degrees Celsius.',
      },
      {
        timeSec: 33,
        label: '04. Accumulators & NAS Cleanliness Sampling',
        instruction:
          'Bladder accumulators bridge pump changeover pressure dips; sample oil quarterly to verify NAS 1638 Class 6 or better.',
      },
    ],
    safetyChecklist: [
      'Always vent air from standby duplex filter canister before filter bank changeover.',
      'Check nitrogen bladder pre-charge pressure on lube oil console accumulators.',
    ],
  },
  {
    id: 'eq-soot-blower',
    code: 'EQ-09',
    name: 'Long Retractable & Rotary Soot Blowers',
    apiStandard: 'Fired Heaters & HRSG / CO Boilers (ASME / OEM)',
    services:
      'Furnace & Convection Bank On-Line Cleaning — CDU/VDU Heaters, FCCU CO Boiler/NCO Boiler, VBU Heaters, HRSG-I/II & WIL Boilers (002X005–007, 004X001–007, 008X035/055–058/113–114, 011X001, 012X001, 014X001, 024X003/201–202, 042X001–002, 046X001, 060F001, 061F001, 072F001–002, 074F001, 090F001–002, 140X009)',
    components:
      'BHEL (LRS 1-E, LR1E, LRD-1E, RB-1E, D.5E), Rizzi Blowmatic/LA, Bergemann RIS 79E, Hopkinsons M786604, Copes-Vulcan DVT 2-1/2"; carriage gearbox (6210/6206/6309/6021, 30303/30306/30312), helical alloy lance tube, poppet valve, feed tube gland packing, limit switches & CGL/KEC/CEMP/GAST drives + seal air blowers (008K071/123).',
    criticalChecks:
      'Header steam isolation & zero-pressure bleed; lance straightness & Venturi nozzle erosion; poppet valve seating to stop steam dribble; stuffing box packing leak tightness; chain track lubrication & end-of-travel limit switch tripping.',
    pmInterval: 'Monthly PM / TA Overhaul',
    demoImage: '/src/assets/images/hpcl_compressor_turbine_mwp_1796922394105.jpg',
    demoImageAlt: 'Retractable furnace soot blower drive gearbox, beam track, and steam lance',
    demoAnimationType: 'soot-blower',
    modelPreset: 'soot-blower',
    durationSec: 48,
    voiceSummary:
      'Long retractable and rotary soot blowers keep Visakh Refinery CDU, VDU, FCCU CO boiler, VBU, and HRSG convection banks clean. Key units from BHEL, Rizzi Engineering, Bergemann, Hopkinsons, and Copes-Vulcan use reciprocating helical lances and poppet steam valves backed by seal air blowers. PM focuses on lance straightness, poppet valve steam tightness, carriage gearbox bearings, and positive end-limit switches.',
    demoChapters: [
      {
        timeSec: 0,
        label: '01. Long Retractable vs Rotary Blowers',
        instruction:
          'BHEL LRS 1-E / LRD-1E, Rizzi Blowmatic/LA, Bergemann RIS 79E, and Copes-Vulcan travel helically into hot zones while BHEL RB-1E / D.5E rotate in cooler banks.',
      },
      {
        timeSec: 12,
        label: '02. Poppet Valve & Feed Tube Packing',
        instruction:
          'Poppet valve opens via cam only after lance nozzles clear the wall box; inspect chrome feed tube and repack gland to prevent steam blow-by.',
        holdPoint: 'Hold Point: Isolate steam header & verify zero chest pressure before packing adjustment',
      },
      {
        timeSec: 24,
        label: '03. Carriage Gearbox & Track Bearings',
        instruction:
          'Verify 6210/6206/6309/6021 (BHEL LRS) and 30303/30306/30312 (Rizzi LA) carriage bearings, chain tension, and CGL E80 / KEC CLE80 / GAST air drive health.',
      },
      {
        timeSec: 36,
        label: '04. Seal Air Fan & Limit Switch Interlock',
        instruction:
          'Confirm Patels Airflow / CB Doctor seal air differential keeps flue gas out of wall boxes and test forward/park limit switches on every stroke.',
      },
    ],
  },
  {
    id: 'eq-ht-lt-motor',
    code: 'EQ-10',
    name: 'HT (6.6kV/3.3kV) & LT (415V) Electric Motors — PM',
    apiStandard: 'IEEE 841 / IEC 60034 / IS Flameproof Ex-d / Ex-e',
    services:
      'High-Tension 6600V/3300V Compressor, Charge & CW Drives (014K001X 7161kW, 090K001 6800kW, 074K001 4400kW, 060K002 2300V 4500kW, 090P001 1900kW, 002P001/023 3300V) & 415V LT/AFC Process Drives (090A001/003/004 Insulated NDE)',
    components:
      'BHEL, Ansaldo, ABB, Alstom, NGEF, KEC, CGL, Bharat Bijlee, Siemens, Flender Loher, Toshiba, Bruce Peebles; RENK/BHEL sleeve bearings (EE/EF NLB 22-200, EM ZLB 22-200), cylindrical/DGBB (NU 318–324, 6304–6322 C3), insulated NDE bearings (6215 C3 Insulated / 6213-2RS1/HC5C3WT), RTDs & space heaters.',
    criticalChecks:
      'LOTO & 2500V/5000V Megger IR + PI >= 2.0; space heater continuity; HT sleeve oil ring & sight-glass inspection; controlled regreasing of DE/NDE bearings with relief open; insulated NDE resistance check; shaft grounding brush, cowl cleaning & vibration/thermography.',
    pmInterval: '3-Monthly PM / Annual Shutdown Check',
    demoImage: '/src/assets/images/hpcl_compressor_turbine_mwp_1796922394105.jpg',
    demoImageAlt: 'High-tension and low-tension electric drive motors at HPCL Visakh Refinery',
    demoAnimationType: 'ht-lt-motor',
    modelPreset: 'ht-lt-motor',
    durationSec: 48,
    voiceSummary:
      'HPCL Visakh Refinery operates critical 6.6 kV and 3.3 kV HT motors up to 7,161 kilowatts alongside hundreds of 415-volt LT process and AFC motors from BHEL, Ansaldo, ABB, CGL, KEC, Bharat Bijlee, and Siemens. Mechanical PM covers winding Megger and Polarization Index checks, sleeve bearing oil rings, controlled regreasing, insulated NDE bearings against shaft currents, and baseline vibration spectra.',
    demoChapters: [
      {
        timeSec: 0,
        label: '01. LOTO, Megger IR & Space Heater Check',
        instruction:
          'After electrical rack-out and earthing, record winding IR and Polarization Index (>= 2.0) and verify 240V space heater circuit keeps stator dry during standby.',
        holdPoint: 'Hold Point: Ground windings fully to bleed capacitive charge after HT Megger test',
      },
      {
        timeSec: 12,
        label: '02. Sleeve Bearing Oil Rings & Winding RTDs',
        instruction:
          'On 3.3kV/6.6kV RENK and BHEL sleeve motors (014K001X, 090K001, 074K001), confirm clear oil level, smooth loose oil ring pickup, and active bearing RTD interlocks.',
      },
      {
        timeSec: 24,
        label: '03. Insulated NDE Bearings & Shaft Grounding',
        instruction:
          'Check 6215 C3 Insulated and hybrid ceramic 6213-2RS1/HC5C3WT NDE bearings on Bharat Bijlee AFC motors (090A001/003/004) to prevent VFD circulating-current raceway fluting.',
      },
      {
        timeSec: 36,
        label: '04. Controlled Regreasing & Vibration Signature',
        instruction:
          'Open relief plugs before pumping metered lithium-complex grease into NU/63xx C3 housings; clean cowl fins and verify uncoupled run & coupled vibration (< 2.8 mm/s RMS).',
      },
    ],
  },
  {
    id: 'eq-afc-fan',
    code: 'EQ-11',
    name: 'Air Fin Cooler (AFC) Fans',
    apiStandard: 'API 661 / ISO 13706 Air-Cooled Heat Exchangers',
    services:
      'Overhead Condensers, Product Coolers, Stripper/Amine/Diesel/Naphtha Fin-Fan Coolers & GTG CW Modules — Units 004E058/060/069, 008K055–056/105–106, 016AE6/AE8/E013, 042E030–045, 046E002/016, 060A001–031, 061A011–012, 065AC101/201, 072A001–003, 073A001–040, 074A001–051, 075A001–008, 076A101–102, 078A101, 079AC301, 090A001–004, 091A020–022, 092A001, 093A001–002',
    components:
      'COFIMCO (4267/3962/3963/3658/3353/2743/2438/2134/1524/1200 series), MOORE FANS LLC (1042/1036/1024 & SR 19-7\'-3), PAHARPUR (72-H-3 AV 96); FRP multi-blade hubs, fan shaft thrust/radial bearings (7318/7316/7212 BECBJ + NU 218/216/212 ECJ, UCFX 12-207D1), HTD/V-belts, sheaves & 11–37 kW V6 vertical/horizontal motors.',
    criticalChecks:
      'Mechanical rotor pinning before entry; FRP blade pitch equalization (±0.2°) with digital inclinometer; radial tip clearance to shroud; V-belt/HTD tension & sheave coplanarity; pillow-block/fan shaft bearing greasing & motor insulated NDE check.',
    pmInterval: 'Quarterly PM / Pre-Summer Inspection',
    demoImage: '/src/assets/images/fin_fan_gearbox_demo_1797008096291.jpg',
    demoImageAlt: 'Air Fin Cooler multi-bay FRP fan assembly, belt drive, and finned exchanger',
    demoAnimationType: 'afc-fan',
    modelPreset: 'afc-fan',
    durationSec: 48,
    voiceSummary:
      'Air Fin Cooler fans from COFIMCO, Moore Fans LLC, and Paharpur reject process heat across HPCL overhead condensers, amine coolers, diesel coolers, and utility bays. Reliable PM prevents belt whip, 1X aerodynamic unbalance, and bearing seizure by pinning rotors prior to entry, equalizing FRP blade pitch angles within 0.2 degrees, aligning sheaves, and servicing fan-shaft and motor bearings.',
    demoChapters: [
      {
        timeSec: 0,
        label: '01. LOTO & Positive Rotor Anti-Windmill Lock',
        instruction:
          'Lock out the 415V motor and install a mechanical hub pin so rising thermal convection draft from hot finned tubes cannot spin the fan blades during entry.',
        holdPoint: 'Hold Point: Always pin/lash AFC rotor against thermal draft windmilling',
      },
      {
        timeSec: 12,
        label: '02. Fan-Shaft Thrust & Radial Bearings',
        instruction:
          'Inspect COFIMCO and Moore fan shaft bearings (7318/7316/7212 BECBJ angular thrust + NU 218/216/212 ECJ radial) and Paharpur UCFX pillow blocks for grease health.',
      },
      {
        timeSec: 24,
        label: '03. Belt Drive, Sheave Alignment & Tip Clearance',
        instruction:
          'Check matched V-belt / HTD synchronous belt tension, laser/straightedge sheave alignment, and uniform blade-tip clearance inside the cylindrical fan ring.',
      },
      {
        timeSec: 36,
        label: '04. Digital Blade Pitch Calibration (±0.2°)',
        instruction:
          'Measure and torque all FRP blade clamps at equal pitch angle using a digital inclinometer to eliminate 1X aerodynamic pulsation and vibration.',
      },
    ],
  },
];

export const API_SEAL_PLANS_MATRIX: SealPlanEntry[] = [
  {
    id: 'api-plan-11',
    plan: 'Plan 11',
    diagramType: 'plan-11',
    arrangementGroup: 'single',
    name: 'Discharge Recirculation via Orifice',
    category: 'Single Seal Flush',
    mechanism: 'Routes pump discharge fluid through a breakdown orifice directly into the seal chamber.',
    flowPath: 'Discharge Nozzle → Orifice (min 3 mm) → Seal Chamber → Pump Suction/Casing',
    application: 'Clean, non-polymerizing hydrocarbons at moderate temperatures.',
    operatingLimits: 'Up to 180°C · Min differential pressure 1.0 bar above vapor pressure',
    posterImage: '/src/assets/images/api_seal_plan_diagram_1797008091380.jpg',
    durationSec: 40,
    linkedModuleId: 'seal-plan-11',
    chapters: [
      {
        timeSec: 0,
        label: '01. Discharge Tap & Orifice Sizing',
        instruction:
          'Clean process liquid taps from the pump discharge flange and routes through a minimum 3 millimeter breakdown orifice.',
        holdPoint: 'Verify orifice flow direction arrow points toward seal gland',
      },
      {
        timeSec: 10,
        label: '02. Seal Chamber Cooling & Vapor Venting',
        instruction:
          'The flush stream sweeps across rotating and stationary faces to remove frictional heat and vent vapor bubbles.',
      },
      {
        timeSec: 20,
        label: '03. Close-Clearance Throat Bushing',
        instruction:
          'Throat bushing restriction keeps seal chamber pressure higher than pump suction to prevent face flashing.',
      },
      {
        timeSec: 30,
        label: '04. Surveillance & Field Checks',
        instruction:
          'Confirm warm flow downstream of the orifice via IR thermometer and inspect atmospheric gland for zero weeping.',
      },
    ],
    safetyChecklist: [
      'Ensure orifice diameter is at least 3 mm to prevent plugging.',
      'Bleed seal chamber vent completely before pump startup.',
    ],
  },
  {
    id: 'api-plan-21',
    plan: 'Plan 21',
    diagramType: 'plan-21',
    arrangementGroup: 'single',
    name: 'Cooled Discharge Flush',
    category: 'Single Seal Cooling',
    mechanism: 'Routes discharge flush through an orifice and water/air heat exchanger before entering the seal chamber.',
    flowPath: 'Discharge Nozzle → Orifice → Seal Cooler (CW) → Cooled Seal Chamber',
    application: 'Hot water or hydrocarbon services (>80°C to 200°C) needing face temperature suppression.',
    operatingLimits: 'Process >80°C · Cooling Water return ΔT monitored (<10°C)',
    posterImage: '/src/assets/images/api_seal_plan_diagram_1797008091380.jpg',
    durationSec: 40,
    linkedModuleId: 'seal-plan-21-23',
    chapters: [
      {
        timeSec: 0,
        label: '01. Hot Discharge Extraction',
        instruction:
          'Hot process fluid leaves pump discharge through a throttling orifice into the finned or shell-and-tube seal cooler.',
      },
      {
        timeSec: 10,
        label: '02. Heat Exchanger Thermal Drop',
        instruction:
          'Cooling water lowers process flush temperature well below its boiling margin before reaching the elastomer O-rings.',
        holdPoint: 'Open cooling water supply & return valves prior to hot startup',
      },
      {
        timeSec: 20,
        label: '03. Cooled Injection at Seal Faces',
        instruction:
          'Chilled flush lubricates the silicon-carbide faces in pure liquid phase, eliminating heat-checking cracks.',
      },
      {
        timeSec: 30,
        label: '04. Scale & Fouling Maintenance',
        instruction:
          'Flush cooling water coils periodically to prevent hardness scale buildup and monitor return sight flow.',
      },
    ],
    safetyChecklist: [
      'Install high-point vent valve on cooler shell to eliminate air locks.',
      'Check inlet/outlet tube temperatures using IR gun during rounds.',
    ],
  },
  {
    id: 'api-plan-23',
    plan: 'Plan 23',
    diagramType: 'plan-23',
    arrangementGroup: 'single',
    name: 'Closed-Loop Pumping Ring Cooler',
    category: 'High-Efficiency Cooling',
    mechanism: 'Internal pumping ring circulates isolated seal chamber fluid through a dedicated overhead cooler.',
    flowPath: 'Seal Chamber → Pumping Ring → Overhead Seal Cooler → Return to Seal Chamber',
    application: 'Boiler feed water and hot hydrocarbon pumps (>150°C) where low heat load is vital.',
    operatingLimits: 'Closed loop isolated from casing via tight throat bushing · Up to 300°C',
    posterImage: '/src/assets/images/api_seal_plan_diagram_1797008091380.jpg',
    durationSec: 44,
    linkedModuleId: 'seal-plan-21-23',
    chapters: [
      {
        timeSec: 0,
        label: '01. Tight Throat Bushing Thermal Barrier',
        instruction:
          'A close-clearance carbon or PEEK throat bushing thermally isolates the seal chamber from hot casing process fluid.',
      },
      {
        timeSec: 11,
        label: '02. Internal Shaft Pumping Ring Circulation',
        instruction:
          'A grooved pumping ring on the shaft sleeve drives hot chamber fluid out the top gland port into an overhead cooler.',
        holdPoint: 'Slope return tubing continuously upward toward cooler to allow natural venting',
      },
      {
        timeSec: 22,
        label: '03. Cooled Closed-Loop Return',
        instruction:
          'Because only stationary seal-chamber fluid circulates, cooler heat duty drops dramatically and prevents tube fouling.',
      },
      {
        timeSec: 33,
        label: '04. Startup Venting Discipline',
        instruction:
          'Always vent the highest loop point during priming so vapor pockets never vapor-lock the pumping ring.',
      },
    ],
    safetyChecklist: [
      'Mount cooler above shaft centerline with continuous upward slope.',
      'Verify pumping ring clearance against gland outlet scroll during assembly.',
    ],
  },
  {
    id: 'api-plan-32',
    plan: 'Plan 32',
    diagramType: 'plan-32',
    arrangementGroup: 'single',
    name: 'Clean External Flush Injection',
    category: 'External Clean Flush',
    mechanism: 'Injects clean, compatible external flushing fluid into the seal chamber above process pressure.',
    flowPath: 'Clean External Utility → Control Valve & Check Valve → Seal Chamber → Pump Process',
    application: 'Dirty, abrasive, catalyst slurry, or coking heavy-oil services.',
    operatingLimits: 'Injection pressure 1.0–1.5 bar above seal chamber pressure',
    posterImage: '/src/assets/images/hpcl_mechanical_seal_mwp_1796922396434.jpg',
    durationSec: 40,
    linkedModuleId: 'seal-plan-32-62-74',
    chapters: [
      {
        timeSec: 0,
        label: '01. Clean External Flush Conditioning',
        instruction:
          'Clean compatible hydrocarbon gas-oil passes through a strainer, flow control valve, pressure gauge, and check valve.',
      },
      {
        timeSec: 10,
        label: '02. Positive Forward Flow Barrier',
        instruction:
          'Held 1.5 bar above seal chamber pressure, clean flush continuously flows inward past the throat bushing.',
        holdPoint: 'Start Plan 32 flush BEFORE rotating pump shaft on slurry/VDU bottoms',
      },
      {
        timeSec: 20,
        label: '03. Contaminant Exclusion at Seal Faces',
        instruction:
          'Dirty catalyst fines or heavy asphaltene particles cannot migrate backward into the delicate seal face zone.',
      },
      {
        timeSec: 30,
        label: '04. Utility Backflow Protection',
        instruction:
          'Test check valve seating during turnaround so hot hydrocarbon can never backflow into the flush header.',
      },
    ],
    safetyChecklist: [
      'Confirm external flush fluid is chemically compatible with main unit process.',
      'Verify rotameter flow rate matches API datasheet requirement.',
    ],
  },
  {
    id: 'api-plan-52',
    plan: 'Plan 52',
    diagramType: 'plan-52',
    arrangementGroup: 'dual',
    name: 'Unpressurized Buffer Pot to Flare',
    category: 'Dual Seal Containment',
    mechanism: 'Tandem dual seal with external buffer pot vented to vapor recovery/flare below chamber pressure.',
    flowPath: 'Outer Seal → Pumping Ring → Buffer Pot → Cooled Return (Top Vent to Flare)',
    application: 'Light hydrocarbons & VOC services where process contamination is unacceptable.',
    operatingLimits: 'Pot operates near flare/atmospheric pressure (< chamber pressure)',
    posterImage: '/src/assets/images/api_seal_plan_diagram_1797008091380.jpg',
    durationSec: 44,
    linkedModuleId: 'seal-plan-52-53a',
    chapters: [
      {
        timeSec: 0,
        label: '01. Arrangement 2 Tandem Dual Seal',
        instruction:
          'Primary inner seal holds full process pressure while outer containment seal runs against low-pressure buffer fluid.',
      },
      {
        timeSec: 11,
        label: '02. Thermosiphon & Pumping Ring Loop',
        instruction:
          'Clean buffer liquid circulates continuously between the outer seal cavity and a stainless reservoir equipped with cooling coil.',
      },
      {
        timeSec: 22,
        label: '03. Vapor Swept Safely to Flare',
        instruction:
          'Minor primary-seal weeping enters the buffer pot; light hydrocarbon vapor escapes out the top orifice safely to plant flare.',
        holdPoint: 'Flare header isolation valve must remain locked open',
      },
      {
        timeSec: 33,
        label: '04. Rising Pot Level Alarm Indication',
        instruction:
          'High pot pressure or rising sight-glass level immediately signals primary inner-seal face wear for planned maintenance.',
      },
    ],
    safetyChecklist: [
      'Ensure flare line check valve and pressure transmitter alarm are healthy.',
      'Inspect cooling water flow through internal reservoir coil daily.',
    ],
  },
  {
    id: 'api-plan-53a',
    plan: 'Plan 53A',
    diagramType: 'plan-53a',
    arrangementGroup: 'dual',
    name: 'Nitrogen Pressurized Barrier Pot',
    category: 'Dual Pressurized Zero-Leak',
    mechanism: 'Double seal with nitrogen-pressurized barrier pot held 1.5–2 bar above seal chamber pressure.',
    flowPath: 'N2 Blanket → Pressurized Barrier Pot → Dual Seal Faces → Pumping Ring Return',
    application: 'Toxic, hazardous, H2S, benzene, or polymerizing refinery streams.',
    operatingLimits: 'Pot pressure = Max Seal Chamber Pressure + 1.5 to 2.0 bar',
    posterImage: '/src/assets/images/api_seal_plan_diagram_1797008091380.jpg',
    durationSec: 48,
    linkedModuleId: 'seal-plan-52-53a',
    chapters: [
      {
        timeSec: 0,
        label: '01. Pressurized Nitrogen Blanket',
        instruction:
          'Regulated plant nitrogen maintains the stainless seal pot 1.5 to 2 bar above maximum seal chamber process pressure.',
      },
      {
        timeSec: 12,
        label: '02. Positive Inward Barrier Film',
        instruction:
          'Because barrier pressure exceeds process pressure, clean barrier oil always leaks inward across the inner face—zero process escape.',
        holdPoint: 'Hold Point: Never vent Plan 53A pot while pump casing is pressurized',
      },
      {
        timeSec: 24,
        label: '03. Helical Coil Thermal Removal',
        instruction:
          'Pumping ring drives heated barrier oil up to the vessel where the submerged helical coil cools it before returning.',
      },
      {
        timeSec: 36,
        label: '04. Level Drop Diagnostics & Top-Up',
        instruction:
          'Rapid level drop signals inner or outer seal wear; top up cleanly using the dedicated hand-pump fill manifold.',
      },
    ],
    safetyChecklist: [
      'Verify barrier fluid viscosity (ISO VG 15 / 32) and process compatibility.',
      'Test low-level (LAL) and low-pressure (PAL) switches prior to startup.',
    ],
  },
  {
    id: 'api-plan-54',
    plan: 'Plan 54',
    diagramType: 'plan-54',
    arrangementGroup: 'dual',
    name: 'External Pressurized Barrier Skid',
    category: 'Centralized Barrier Rack',
    mechanism: 'Circulates pressurized barrier oil from a centralized multi-pump lube/barrier console.',
    flowPath: 'External Motor Pump Skid → Duplex Filter & Cooler → Dual Seal Cavity → Skid Tank',
    application: 'Large high-energy pumps requiring continuous active cooling and filtration.',
    operatingLimits: 'Active skid circulation > Max Chamber Pressure + 2.0 bar',
    posterImage: '/src/assets/images/lube_oil_console_demo_1797008092917.jpg',
    durationSec: 44,
    linkedModuleId: 'seal-plan-52-53a',
    chapters: [
      {
        timeSec: 0,
        label: '01. Standalone Barrier Circulation Skid',
        instruction:
          'Dedicated motor-driven screw pumps on an external console deliver pressurized, filtered barrier fluid to multiple critical pumps.',
      },
      {
        timeSec: 11,
        label: '02. High Heat-Rejection Capacity',
        instruction:
          'Active forced circulation removes heavy frictional heat far beyond passive thermosiphon pot limits.',
        holdPoint: 'Interlock: Barrier skid pressure must be established before pump permissives clear',
      },
      {
        timeSec: 22,
        label: '03. Individual Seal Flow & Pressure Control',
        instruction:
          'Each pump branch features a local flowmeter, pressure gauge, and return back-pressure regulator.',
      },
      {
        timeSec: 33,
        label: '04. Standby Pump & Accumulator Protection',
        instruction:
          'Bladder accumulator and auto-start standby console pump prevent barrier pressure collapse during grid blips.',
      },
    ],
    safetyChecklist: [
      'Verify standby barrier pump auto-start setpoints weekly.',
      'Check duplex 10-micron filter differential pressure gauge.',
    ],
  },
  {
    id: 'api-plan-62',
    plan: 'Plan 62',
    diagramType: 'plan-62',
    arrangementGroup: 'quench-gas',
    name: 'Atmospheric Quench (Steam / N2)',
    category: 'Outboard Quench',
    mechanism: 'Feeds low-pressure steam, water, or nitrogen to the atmospheric side of a single seal.',
    flowPath: 'Utility Steam/N2 (≤0.35 bar) → Gland Quench Port → Outer Faces → Open Drain',
    application: 'Hot vacuum residue (prevents coking) or caustic services (prevents crystallization).',
    operatingLimits: 'Quench supply ≤ 0.35 bar g (5 psi) · Throttle bushing retained',
    posterImage: '/src/assets/images/hpcl_mechanical_seal_mwp_1796922396434.jpg',
    durationSec: 40,
    linkedModuleId: 'seal-plan-32-62-74',
    chapters: [
      {
        timeSec: 0,
        label: '01. Coking & Crystallization Prevention',
        instruction:
          'Heavy residuum hydrocarbons oxidize and coke on contact with atmospheric oxygen; caustic dries into abrasive crystals.',
      },
      {
        timeSec: 10,
        label: '02. Low-Pressure Steam / N2 Quench Sweep',
        instruction:
          'Dry low-pressure steam or nitrogen enters behind the stationary face to blanket and wash the atmospheric chamber.',
        holdPoint: 'Hold Point: Regulate quench supply strictly ≤ 0.35 bar to protect lip/bushing seal',
      },
      {
        timeSec: 20,
        label: '03. Outboard Throttle Bushing Containment',
        instruction:
          'A segmented carbon bushing directs quench fluid and any slight weepage safely downward into the closed quench drain.',
      },
      {
        timeSec: 30,
        label: '04. Drain Trap & Spring Freedom Checks',
        instruction:
          'Ensure bottom quench drain stays clear and unplugged so steam condensate cannot flood bearing housings.',
      },
    ],
    safetyChecklist: [
      'Verify drain funnel flows freely to closed oily sewer.',
      'Keep quench pressure gauge low so steam never forces water into bearing oil.',
    ],
  },
  {
    id: 'api-plan-74',
    plan: 'Plan 74',
    diagramType: 'plan-74',
    arrangementGroup: 'quench-gas',
    name: 'Pressurized Dry Nitrogen Barrier',
    category: 'Non-Contacting Gas Seal',
    mechanism: 'Supplies clean dry nitrogen above process pressure to dual non-contacting gas seals.',
    flowPath: 'N2 Header → 3-Micron Coalescing Filter & Regulator → Dual Gas Seal Cavity',
    application: 'Volatile light ends, LPG, and refinery gas compressors requiring zero liquid barrier.',
    operatingLimits: 'Dry filtered N2 (+2 bar above chamber) · Particle filtration ≤ 3 micron',
    posterImage: '/src/assets/images/api_seal_plan_diagram_1797008091380.jpg',
    durationSec: 44,
    linkedModuleId: 'seal-plan-32-62-74',
    chapters: [
      {
        timeSec: 0,
        label: '01. Ultra-Clean Nitrogen Gas Conditioning',
        instruction:
          'Plant nitrogen passes through a 3-micron coalescing filter, pressure regulator, flow transmitter, and check valve panel.',
      },
      {
        timeSec: 11,
        label: '02. Spiral-Groove Non-Contacting Faces',
        instruction:
          'Pressurized nitrogen fills hydrodynamic grooves on the rotating face, lifting the faces apart by 3 to 5 microns.',
        holdPoint: 'Hold Point: Maintain dry dew point and monitor duplex coalescer delta P',
      },
      {
        timeSec: 22,
        label: '03. Bi-Directional Zero-Emission Seal',
        instruction:
          'A tiny trace of clean nitrogen leaks inward to process and outward to vent—zero liquid barrier contamination and zero VOC emission.',
      },
      {
        timeSec: 33,
        label: '04. Gas Flowmeter Health Trending',
        instruction:
          'Sharp spike in nitrogen barrier consumption alerts operators early to face groove fouling or O-ring extrusion.',
      },
    ],
    safetyChecklist: [
      'Check coalescing filter bowl drain and differential pressure gauge weekly.',
      'Never run a dry gas seal shaft backward if unidirectional grooves are fitted.',
    ],
  },
];

export const HPCL_MAINTENANCE_PILLARS = [
  {
    code: 'PM',
    title: 'Preventive Maintenance (Time / Hour Based)',
    summary:
      'Scheduled bearing regreasing, oil top-ups, coupling elastomer inspections, strainer cleaning, turbine trip-valve exercising, and Plan 53A pot surveillance.',
  },
  {
    code: 'CBM / PdM',
    title: 'Condition-Based & Predictive Diagnostics',
    summary:
      'Tri-axial vibration FFT spectra (ISO 10816 / API 670), infrared thermography of bearings and flush coolers, ultrasonic leak detection, and lube oil tribology.',
  },
  {
    code: 'PRECISION',
    title: 'Precision Alignment & Dynamic Balancing',
    summary:
      'Laser shaft alignment with thermal growth offsets, soft-foot ≤ 0.05 mm, flange pipe-strain elimination, and rotor balancing to ISO 1940 G1.0 / G2.5.',
  },
  {
    code: 'RCFA & TA',
    title: 'Turnaround Overhaul & Bad-Actor RCFA',
    summary:
      'Structured 5-Why, Fishbone, and metallurgical failure investigations paired with planned refinery Turnaround (Shutdown) overhaul execution.',
  },
];
