import type { EquipmentCategory, RotaryEquipmentRecord, UnitSummary } from '../types/rotary';
import type { MwpVideoItem } from './mwpContent';

export interface WorkbookSchemaSpec {
  id: string;
  fileName: string;
  subtitle: string;
  sheets: string[];
  keyColumns: string[];
  notes: string;
}

export interface StockClassMeta {
  code: string;
  label: string;
  scope: string;
  primarySheets: string[];
}

export interface ReferenceCatalogSheet {
  id: string;
  sheetName: string;
  workbook: string;
  category: 'Seals & O-Rings' | 'Bearings & Couplings' | 'Filters, Belts & Gaskets' | 'Unit Vocab';
  description: string;
  keyIdentifiers: string[];
}

export const WORKBOOK_SCHEMAS: WorkbookSchemaSpec[] = [
  {
    id: 'vr-vocab',
    fileName: 'VR VOCAB.xlsx',
    subtitle: 'Existing Visakh Refinery Rotary Spare Vocab',
    sheets: ['VR VOCAB', 'Sheet2', 'Duplicate'],
    keyColumns: [
      'Unit',
      'Eqpt. No.',
      'SAP Stock No.',
      'Maximo Stock No.',
      'Short Name / Part Description',
      'Qty./Eqpt.',
      'UOM',
      'Installed Qty',
      'Unique Part Code',
      'Make / OEM',
    ],
    notes:
      'Master spare vocabulary linking legacy Maximo Stock Nos and SAP Stock Nos directly to Visakh Refinery equipment tags.',
  },
  {
    id: 'vrmp-vocab',
    fileName: 'VRMP VOCAB as on 11.11.2026.xlsx',
    subtitle: 'Visakh Refinery Modernization Project (VRMP) Spares & Reference Catalog',
    sheets: [
      'VRMP VOCAB',
      'RUF Vocab',
      'Rotary Search Tool',
      'CDU-4_501',
      '032',
      '034',
      '232',
      '234',
      '332',
      '334',
      '434',
      '534',
      '634',
      'EBIPL SEAL',
      'FSL_JC SEAL',
      'Rev 09 FSL',
      'SEALS_O-RINGS',
      'BEARINGS',
      'coupling sheets',
      'FILTERS',
      'BELTS',
      'CASING GASKETS',
      'COUNSUMABLE',
      'SUNDYNE O-RINGS',
      'AS568 O ring Sizes',
    ],
    keyColumns: [
      'Unit Code (501–511, 601–618, 701–751)',
      'Stock Class (032–634)',
      'SAP / Stock No',
      'Part Description',
      'OEM Part Code',
      'UOM',
      'Qty/Eqpt',
      'No of Eqpt',
      'Installed Qty',
      'Make',
    ],
    notes:
      'Covers VRMP modernized process units (501–511, 601–618, 701–751), CDU-4_501, RUF Vocab, and dedicated seal/bearing/O-ring catalogs.',
  },
  {
    id: 'stock-setup',
    fileName: 'STOCK SET UP ALL CLASS.xlsx',
    subtitle: 'Stock Set Up All Classes (032 through 634)',
    sheets: ['032', '034', '232', '234', '332', '334', '434', '534', '634'],
    keyColumns: [
      'Stock No',
      'Item/Part Description',
      'Part No',
      'Part Code',
      'Unit (UOM)',
      'Qty/Eqpt',
      'Eqpt No',
      'ERTO',
      'Make',
    ],
    notes:
      'Class-segregated warehouse stock setup across pump, compressor, turbine, seal, bearing, and consumable classes.',
  },
];

export const STOCK_CLASS_DIRECTORY: StockClassMeta[] = [
  {
    code: '032',
    label: 'Class 032 · Centrifugal & Process Pump Spares',
    scope: 'Impellers, wear rings, sleeves, casing covers, and pump internals',
    primarySheets: ['032 (STOCK SET UP)', '032 (VRMP VOCAB)'],
  },
  {
    code: '034',
    label: 'Class 034 · Pump Mechanical Seals & Fasteners',
    scope: 'Cartridge seals, rotary/stationary faces, gland plates, O-rings',
    primarySheets: ['034 (STOCK SET UP)', '034 (VRMP VOCAB)'],
  },
  {
    code: '232',
    label: 'Class 232 · Compressor & Blower Internals',
    scope: 'Labyrinth seals, piston rings, rider bands, valves, rotor spares',
    primarySheets: ['232 (STOCK SET UP)', '232 (VRMP VOCAB)'],
  },
  {
    code: '234',
    label: 'Class 234 · Compressor Seals & Dry Gas Seal Kits',
    scope: 'Oil film seals, carbon rings, gas seal elastomer kits',
    primarySheets: ['234 (STOCK SET UP)', '234 (VRMP VOCAB)'],
  },
  {
    code: '332',
    label: 'Class 332 · Steam Turbine & Expander Spares',
    scope: 'Governor valves, trip throttles, carbon packing, blades & nozzles',
    primarySheets: ['332 (STOCK SET UP)', '332 (VRMP VOCAB)'],
  },
  {
    code: '334',
    label: 'Class 334 · Gearbox, Agitator & Cooling Fan Spares',
    scope: 'Pinion gears, fan blades, V-belts, fluid couplings & pillow blocks',
    primarySheets: ['334 (STOCK SET UP)', '334 (VRMP VOCAB)'],
  },
  {
    code: '434',
    label: 'Class 434 · Rolling Element & Sleeve Bearings',
    scope: 'Single/double row angular contact, cylindrical roller, spherical, Babbitt shells',
    primarySheets: ['434 (STOCK SET UP)', 'BEARINGS'],
  },
  {
    code: '534',
    label: 'Class 534 · Couplings, Guards & Alignment Hardware',
    scope: 'Metastream/flex-element packs, spacer hubs, taper-lock bushes',
    primarySheets: ['534 (STOCK SET UP)', 'coupling sheets'],
  },
  {
    code: '634',
    label: 'Class 634 · Filters, Strainers, Gaskets & Consumables',
    scope: 'Lube/seal oil cartridges, spiral wound gaskets, gland packing, O-rings',
    primarySheets: ['634 (STOCK SET UP)', 'FILTERS', 'CASING GASKETS', 'COUNSUMABLE'],
  },
];

export const REFERENCE_CATALOG_SHEETS: ReferenceCatalogSheet[] = [
  {
    id: 'ebipl-seal',
    sheetName: 'EBIPL SEAL',
    workbook: 'VRMP VOCAB as on 11.11.2026.xlsx',
    category: 'Seals & O-Rings',
    description: 'EagleBurgmann India mechanical seal BOMs, shaft sizes, API plans & face codes.',
    keyIdentifiers: ['Part Code', 'Seal Size', 'API Plan', 'Eqpt No'],
  },
  {
    id: 'fsl-jc-seal',
    sheetName: 'FSL_JC SEAL',
    workbook: 'VRMP VOCAB as on 11.11.2026.xlsx',
    category: 'Seals & O-Rings',
    description: 'Flowserve & John Crane mechanical seal cartridge references and elastomers.',
    keyIdentifiers: ['Cartridge Code', 'Elastomer', 'Face Pair', 'Eqpt No'],
  },
  {
    id: 'rev-09-fsl',
    sheetName: 'Rev 09 FSL',
    workbook: 'VRMP VOCAB as on 11.11.2026.xlsx',
    category: 'Seals & O-Rings',
    description: 'Revision 09 Flowserve seal spare cross-reference for VRMP units.',
    keyIdentifiers: ['SAP Stock No', 'Seal Drawing', 'FSL Part No'],
  },
  {
    id: 'seals-orings',
    sheetName: 'SEALS_O-RINGS',
    workbook: 'VRMP VOCAB as on 11.11.2026.xlsx',
    category: 'Seals & O-Rings',
    description: 'Viton / Kalrez / PTFE O-rings and static seal cross-reference across rotary pumps.',
    keyIdentifiers: ['Compound', 'Size', 'Stock No', 'Eqpt No'],
  },
  {
    id: 'sundyne-orings',
    sheetName: 'SUNDYNE O-RINGS',
    workbook: 'VRMP VOCAB as on 11.11.2026.xlsx',
    category: 'Seals & O-Rings',
    description: 'Dedicated high-speed Sundyne LMV/LMC gearbox, diffuser & seal O-ring kits.',
    keyIdentifiers: ['Sundyne Part No', 'Kit Ref', 'LMV/LMC Model'],
  },
  {
    id: 'as568-orings',
    sheetName: 'AS568 O ring Sizes',
    workbook: 'VRMP VOCAB as on 11.11.2026.xlsx',
    category: 'Seals & O-Rings',
    description: 'Standard AS568 dash numbers mapped to ID, cross-section (CS) & refinery stock.',
    keyIdentifiers: ['AS568 Dash', 'ID (mm)', 'Cross-Section (mm)'],
  },
  {
    id: 'bearings-sheet',
    sheetName: 'BEARINGS',
    workbook: 'VRMP VOCAB as on 11.11.2026.xlsx',
    category: 'Bearings & Couplings',
    description: 'DE/NDE rolling-element bearing SKU mapping for SKF, FAG, NSK, Timken.',
    keyIdentifiers: ['Bearing Designation', 'Clearance (C3)', 'Stock No'],
  },
  {
    id: 'coupling-sheets',
    sheetName: 'coupling sheets',
    workbook: 'VRMP VOCAB as on 11.11.2026.xlsx',
    category: 'Bearings & Couplings',
    description: 'Spacer couplings, disc packs, elastomers & DBSE dimensions (John Crane, Kop-Flex, Bibby).',
    keyIdentifiers: ['Coupling Size', 'DBSE', 'Disc Pack Stock No'],
  },
  {
    id: 'filters-sheet',
    sheetName: 'FILTERS',
    workbook: 'VRMP VOCAB as on 11.11.2026.xlsx',
    category: 'Filters, Belts & Gaskets',
    description: 'Lube oil, seal oil & air intake filter elements (micron ratings & differential specs).',
    keyIdentifiers: ['Filter Element', 'Micron Rating', 'System'],
  },
  {
    id: 'belts-sheet',
    sheetName: 'BELTS',
    workbook: 'VRMP VOCAB as on 11.11.2026.xlsx',
    category: 'Filters, Belts & Gaskets',
    description: 'V-belts & HTD synchronous belts for air fin coolers & blowers.',
    keyIdentifiers: ['Belt Profile', 'Pitch Length', 'Fan Tag'],
  },
  {
    id: 'casing-gaskets',
    sheetName: 'CASING GASKETS',
    workbook: 'VRMP VOCAB as on 11.11.2026.xlsx',
    category: 'Filters, Belts & Gaskets',
    description: 'Spiral wound, CAF/Graphoil casing & interstage gaskets by pump model.',
    keyIdentifiers: ['Pump Model', 'Gasket Material', 'Stock No'],
  },
  {
    id: 'consumable-sheet',
    sheetName: 'COUNSUMABLE',
    workbook: 'VRMP VOCAB as on 11.11.2026.xlsx',
    category: 'Filters, Belts & Gaskets',
    description: 'Gland packing, shims, Loctite, anti-seize & rotary overhaul consumables.',
    keyIdentifiers: ['Item Code', 'UOM', 'ERTO'],
  },
];

// Known Visakh Refinery Unit descriptions grounded in the extracted equipment services & VRMP spec
export const KNOWN_UNIT_TITLES: Record<
  string,
  { name: string; areaGroup: UnitSummary['areaGroup'] }
> = {
  '002': { name: 'CDU-I / Crude & Vacuum Distillation Unit', areaGroup: 'Refinery Process' },
  '004': { name: 'FCCU-I / Fluid Catalytic Cracking Unit', areaGroup: 'Refinery Process' },
  '007': { name: 'PRU / Propylene Recovery & Cracked LPG', areaGroup: 'Refinery Process' },
  '008': { name: 'CPP / GTG-II, III, IV, V & VI Captive Power', areaGroup: 'Utilities & Offsites' },
  '010': { name: 'Caustic & Service Water Treating', areaGroup: 'Utilities & Offsites' },
  '011': { name: 'CDU-II / Atmospheric Crude Unit', areaGroup: 'Refinery Process' },
  '012': { name: 'VDU-II / Vacuum Distillation Unit', areaGroup: 'Refinery Process' },
  '013': { name: 'BBU / Bitumen Blowing Unit', areaGroup: 'Refinery Process' },
  '014': { name: 'FCCU-II / Fluid Catalytic Cracking & Scrubber', areaGroup: 'Refinery Process' },
  '015': { name: 'WGC & Gas Concentration Unit (FCCU-II)', areaGroup: 'Refinery Process' },
  '016': { name: 'SWS-I / Sour Water Stripper & Amine', areaGroup: 'Refinery Process' },
  '017': { name: 'LPG Merox Treating Unit', areaGroup: 'Refinery Process' },
  '018': { name: 'CRN Treating & Corrosion Control', areaGroup: 'Refinery Process' },
  '019': { name: 'ATF Merox / Aviation Turbine Fuel Treating', areaGroup: 'Refinery Process' },
  '021': { name: 'OM&S / Tank Farm & Product Dispatch', areaGroup: 'Utilities & Offsites' },
  '024': { name: 'Boiler House & BFW / Steam Generation', areaGroup: 'Utilities & Offsites' },
  '026': { name: 'Sea Water Intake & Circulating Cooling', areaGroup: 'Utilities & Offsites' },
  '028': { name: 'ETP-I / Effluent Treatment & Bio-Sludge', areaGroup: 'Utilities & Offsites' },
  '037': { name: 'Slop Recovery & Air Winch Utilities', areaGroup: 'Utilities & Offsites' },
  '040': { name: 'Reservoir Water Pumping Station', areaGroup: 'Utilities & Offsites' },
  '042': { name: 'CDU-III / Crude & Vacuum Distillation', areaGroup: 'Refinery Process' },
  '046': { name: 'VBU / Visbreaker Unit', areaGroup: 'Refinery Process' },
  '047': { name: 'Amine Regeneration Unit (ARU)', areaGroup: 'Refinery Process' },
  '048': { name: 'LPG / Caustic Merox Unit (048)', areaGroup: 'Refinery Process' },
  '052': { name: 'Merox & Ammoniated Water System', areaGroup: 'Refinery Process' },
  '060': { name: 'DHDS / Diesel Hydrodesulphurization', areaGroup: 'Refinery Process' },
  '061': { name: 'HGU / Naphtha Hydrotreater & H2 Plant', areaGroup: 'Refinery Process' },
  '063': { name: 'SWS-II / Two-Stage Sour Water Stripper', areaGroup: 'Refinery Process' },
  '065': { name: 'SRU-I / Sulphur Recovery Unit', areaGroup: 'Refinery Process' },
  '070': { name: 'Anti-Foam & Chemical Dosing Skid', areaGroup: 'Utilities & Offsites' },
  '072': { name: 'NHT / Naphtha Hydrotreater Unit', areaGroup: 'Refinery Process' },
  '073': { name: 'ISOM / Penex Isomerization Unit', areaGroup: 'Refinery Process' },
  '074': { name: 'CCR / Continuous Catalytic Reformer & PSA', areaGroup: 'Refinery Process' },
  '075': { name: 'PRIME-G+ / FCC Gasoline Desulphurization', areaGroup: 'Refinery Process' },
  '076': { name: 'ARU-III / Clean Fuels Amine Regeneration', areaGroup: 'Refinery Process' },
  '077': { name: 'Caustic Merox & Solvent Treating (CFP)', areaGroup: 'Refinery Process' },
  '078': { name: 'SWS-III / Clean Fuels Sour Water Stripper', areaGroup: 'Refinery Process' },
  '079': { name: 'SRU-II / Clean Fuels Sulphur Recovery', areaGroup: 'Refinery Process' },
  '082': { name: 'ETP-II / SBR & Effluent Treatment', areaGroup: 'Utilities & Offsites' },
  '084': { name: 'Nitrogen & Plant/Instrument Air Separation', areaGroup: 'Utilities & Offsites' },
  '085': { name: 'Caustic Oxidation & Spent Caustic Plant', areaGroup: 'Utilities & Offsites' },
  '090': { name: 'DHT / Diesel Hydrotreater & Fire Water', areaGroup: 'Refinery Process' },
  '091': { name: 'NHT-II / Clean Fuels Naphtha Treating', areaGroup: 'Refinery Process' },
  '092': { name: 'SRU-III / Sulphur Recovery Unit', areaGroup: 'Refinery Process' },
  '093': { name: 'ARU-IV / Amine Treating & Regeneration', areaGroup: 'Refinery Process' },
  '094': { name: 'Lean Amine Booster Station', areaGroup: 'Refinery Process' },
  '100': { name: 'Slop & Skimmed Oil Recovery', areaGroup: 'Utilities & Offsites' },
  '120': { name: 'OM&S-II / Crude Transfer & Product Shipping', areaGroup: 'Utilities & Offsites' },
  '121': { name: 'LPG & Propylene Sphere Dispatch', areaGroup: 'Utilities & Offsites' },
  '130': { name: 'DM Plant-I / Demineralized Water', areaGroup: 'Utilities & Offsites' },
  '131': { name: 'DM Plant-II / Degasser & Mixed Bed', areaGroup: 'Utilities & Offsites' },
  '132': { name: 'RO & DM Water Regeneration Plant', areaGroup: 'Utilities & Offsites' },
  '133': { name: 'Caustic Unloading & Transfer Station', areaGroup: 'Utilities & Offsites' },
  '137': { name: 'Hydraulic Power & Slop Utility', areaGroup: 'Utilities & Offsites' },
  '140': { name: 'CO Boiler Utility Auxiliaries', areaGroup: 'Utilities & Offsites' },
  '141': { name: 'Condensate Polishing & Caustic Mix', areaGroup: 'Utilities & Offsites' },
  '150': { name: 'IAC-I / Instrument Air Compressors', areaGroup: 'Utilities & Offsites' },
  '151': { name: 'IAC-II / High-Capacity Air Compressors', areaGroup: 'Utilities & Offsites' },
  '160': { name: 'Sea Water Cooling Intake & Screens', areaGroup: 'Utilities & Offsites' },
  '170': { name: 'Cooling Tower & Raw Water Complex', areaGroup: 'Utilities & Offsites' },
  '171': { name: 'VRCFP Cooling Tower & BCW Circulating', areaGroup: 'Utilities & Offsites' },
  '172': { name: 'Raw Water Intake Feed', areaGroup: 'Utilities & Offsites' },
  '180': { name: 'Main Fire Water Pumping Station', areaGroup: 'Utilities & Offsites' },
  '190': { name: 'Integrated Effluent & Bio-Treatment Plant', areaGroup: 'Utilities & Offsites' },
  '260': { name: 'OWS / CRWS Effluent Transfer', areaGroup: 'Utilities & Offsites' },
  '280': { name: 'Flare Knockout & Liquid Ring Compressor', areaGroup: 'Utilities & Offsites' },
  '281': { name: 'Hydrocarbon Blowdown System', areaGroup: 'Utilities & Offsites' },
  '295': { name: 'Sea Water Cooling Tower Complex (295)', areaGroup: 'Utilities & Offsites' },
  '296': { name: 'RO & ZLD Water Recovery Plant', areaGroup: 'Utilities & Offsites' },
  '297': { name: 'Sea Water Cooling Tower Complex (297)', areaGroup: 'Utilities & Offsites' },
  '401': { name: 'Fuel Oil Circulation & Blowdown', areaGroup: 'Utilities & Offsites' },
  '500': { name: 'Bitumen Drum Filling & BCLF Dispatch', areaGroup: 'Utilities & Offsites' },
  '600': { name: 'IOC / HPCL Slop Takeoff Station', areaGroup: 'Utilities & Offsites' },
  '701': { name: 'VRMP Feed Transfer & VGO Coastal Loading', areaGroup: 'VRMP / Modernized Units' },
  '900': { name: 'Product Quality Analyzer Houses', areaGroup: 'Utilities & Offsites' },
  R2: { name: 'Fire Foam Tenders & Emergency Response', areaGroup: 'Special Systems' },
  FOAM: { name: 'Foam Tank Unloading Facility', areaGroup: 'Special Systems' },
  SHOP: { name: 'Rotary Maintenance Workshop Air System', areaGroup: 'Special Systems' },
  HYDROJETTING: { name: 'High-Pressure Hydrojetting Cleaning Fleet', areaGroup: 'Special Systems' },
};

// VRMP unit codes present in VRMP VOCAB as on 11.11.2026.xlsx (tracked cleanly even when bearing index rows aren't yet loaded)
export const VRMP_MODERNIZED_UNITS: { code: string; name: string }[] = [
  { code: '501', name: 'VRMP Unit 501 · CDU-4 Crude Distillation' },
  { code: '502', name: 'VRMP Unit 502 · Process Unit' },
  { code: '503', name: 'VRMP Unit 503 · Process Unit' },
  { code: '504', name: 'VRMP Unit 504 · Process Unit' },
  { code: '505', name: 'VRMP Unit 505 · Process Unit' },
  { code: '506', name: 'VRMP Unit 506 · Process Unit' },
  { code: '507', name: 'VRMP Unit 507 · Process Unit' },
  { code: '508', name: 'VRMP Unit 508 · Process Unit' },
  { code: '509', name: 'VRMP Unit 509 · Process Unit' },
  { code: '510', name: 'VRMP Unit 510 · Process Unit' },
  { code: '511', name: 'VRMP Unit 511 · Process Unit' },
  { code: '601', name: 'VRMP Unit 601 · RUF / Hydroprocessing' },
  { code: '602', name: 'VRMP Unit 602 · Hydroprocessing' },
  { code: '603', name: 'VRMP Unit 603 · Hydroprocessing' },
  { code: '604', name: 'VRMP Unit 604 · Hydroprocessing' },
  { code: '605', name: 'VRMP Unit 605 · Hydroprocessing' },
  { code: '606', name: 'VRMP Unit 606 · Hydroprocessing' },
  { code: '607', name: 'VRMP Unit 607 · Treating & Sulphur' },
  { code: '608', name: 'VRMP Unit 608 · Treating & Sulphur' },
  { code: '609', name: 'VRMP Unit 609 · Treating & Sulphur' },
  { code: '610', name: 'VRMP Unit 610 · Treating & Sulphur' },
  { code: '611', name: 'VRMP Unit 611 · Treating & Sulphur' },
  { code: '612', name: 'VRMP Unit 612 · Treating & Sulphur' },
  { code: '613', name: 'VRMP Unit 613 · Offsites & Utilities' },
  { code: '614', name: 'VRMP Unit 614 · Offsites & Utilities' },
  { code: '615', name: 'VRMP Unit 615 · Offsites & Utilities' },
  { code: '616', name: 'VRMP Unit 616 · Offsites & Utilities' },
  { code: '617', name: 'VRMP Unit 617 · Offsites & Utilities' },
  { code: '618', name: 'VRMP Unit 618 · Offsites & Utilities' },
  { code: '702', name: 'VRMP Unit 702 · VRMP Tankage / Transfer' },
  { code: '710', name: 'VRMP Unit 710 · Utilities & Auxiliaries' },
  { code: '720', name: 'VRMP Unit 720 · Cooling & Water Systems' },
  { code: '730', name: 'VRMP Unit 730 · Effluent & Recovery' },
  { code: '751', name: 'VRMP Unit 751 · Modernized Dispatch' },
];

export const CATEGORY_LABELS: Record<EquipmentCategory, string> = {
  pumps: 'Process & Dosing Pumps',
  'compressors-blowers': 'Compressors & Blowers',
  'air-coolers-fans': 'Air Coolers & Fans',
  'agitators-mixers': 'Agitators & Mixers',
  'steam-turbines': 'Steam & Expansion Turbines',
  'gearboxes-reducers': 'Gearboxes & Reducers',
  'soot-blowers-dampers': 'Soot Blowers & Dampers',
  'centrifuges-skimmers': 'Centrifuges & Skimmers',
};

export function matchRelatedVideos(
  allMwps: MwpVideoItem[],
  context: {
    record?: RotaryEquipmentRecord | null;
    category?: EquipmentCategory | 'ALL';
    spareText?: string;
  },
): { item: MwpVideoItem; relevanceReason: string }[] {
  const scored = allMwps.map((item) => {
    let score = 0;
    const reasons: string[] = [];
    const rec = context.record;
    const cat = rec?.category ?? (context.category !== 'ALL' ? context.category : undefined);
    const haystack = `${item.title} ${item.summary} ${item.categoryLabel} ${item.mwpCode}`.toUpperCase();
    const recText = rec
      ? `${rec.eqptNo} ${rec.service} ${rec.make} ${rec.model} ${rec.drnBrgDe} ${rec.driverBrgDe}`.toUpperCase()
      : (context.spareText || '').toUpperCase();

    // Prioritize real produced MP4s slightly when generally relevant
    if (item.videoUrl) {
      score += 4;
    }

    if (cat === 'pumps') {
      if (item.mwpCode === 'MWP/ROT/02' || haystack.includes('GLAND') || haystack.includes('CENTRIFUGAL') || haystack.includes('PUMP')) {
        score += 18;
        reasons.push('Pump & Gland Maintenance Match');
      }
      if (item.moduleType === 'SEAL_PLAN_3D') {
        score += 12;
        reasons.push('API 682 Pump Seal Flushing');
      }
      if (item.mwpCode === 'MWP/ROT/01') {
        score += 15;
        reasons.push('Running PM & Bearing Checks');
      }
    } else if (cat === 'compressors-blowers') {
      if (haystack.includes('COMPRESSOR') || haystack.includes('BLOWER') || haystack.includes('SEAL PLAN 53') || haystack.includes('DRY GAS') || haystack.includes('TURBINE')) {
        score += 20;
        reasons.push('Compressor / Blower Assembly Match');
      }
      if (item.mwpCode === 'MWP/ROT/01') {
        score += 14;
        reasons.push('Running PM, Lube Oil & Vibration');
      }
    } else if (cat === 'steam-turbines') {
      if (haystack.includes('TURBINE') || haystack.includes('OVERHAUL') || haystack.includes('ALIGNMENT')) {
        score += 22;
        reasons.push('Steam Turbine Overhaul & Trip Checks');
      }
      if (item.mwpCode === 'MWP/ROT/01') {
        score += 12;
        reasons.push('Lube Oil & Bearing Temperature PM');
      }
    } else if (cat === 'air-coolers-fans' || cat === 'gearboxes-reducers' || cat === 'agitators-mixers') {
      if (haystack.includes('FAN') || haystack.includes('COOLER') || haystack.includes('BEARING') || haystack.includes('ALIGNMENT') || haystack.includes('PM')) {
        score += 18;
        reasons.push('Gearbox, Fan & Bearing Alignment');
      }
      if (item.mwpCode === 'MWP/ROT/01') {
        score += 15;
        reasons.push('Daily Running Check & Lubrication');
      }
    } else if (cat === 'soot-blowers-dampers' || cat === 'centrifuges-skimmers') {
      if (item.mwpCode === 'MWP/ROT/01' || haystack.includes('BEARING') || haystack.includes('PM') || haystack.includes('PACKING')) {
        score += 16;
        reasons.push('Preventive Maintenance & Drive Inspection');
      }
    }

    // Service / spare keyword boosts
    if (recText.includes('AMINE') || recText.includes('HYDROGEN') || recText.includes('LPG') || recText.includes('NAPHTHA') || recText.includes('SOUR')) {
      if (item.mwpCode.includes('52') || item.mwpCode.includes('53') || item.mwpCode.includes('54')) {
        score += 14;
        reasons.push('Hazardous Hydrocarbon / Dual Seal Plan');
      }
    }
    if (recText.includes('BFW') || recText.includes('BOILER') || recText.includes('CONDENSATE') || recText.includes('HOT')) {
      if (item.mwpCode.includes('21') || item.mwpCode.includes('23') || item.mwpCode === 'MWP/ROT/02') {
        score += 14;
        reasons.push('High-Temperature / Seal Cooling Match');
      }
    }
    if (recText.includes('SEAL') || recText.includes('O-RING') || recText.includes('GLAND')) {
      if (item.moduleType === 'SEAL_PLAN_3D' || item.mwpCode === 'MWP/ROT/02') {
        score += 20;
        reasons.push('Mechanical Seal & Packing Standard');
      }
    }
    if (recText.includes('BEARING') || recText.includes('63') || recText.includes('73') || recText.includes('NU ')) {
      if (haystack.includes('BEARING') || item.mwpCode === 'MWP/ROT/01' || item.moduleType === 'RCFA') {
        score += 12;
        reasons.push('Bearing Inspection & Failure Prevention');
      }
    }

    // Default fallback reason
    if (reasons.length === 0) {
      if (item.mwpCode === 'MWP/ROT/01') reasons.push('Core Rotary Running PM Standard');
      else if (item.mwpCode === 'MWP/ROT/02') reasons.push('Pump Gland Packing Standard');
      else reasons.push(`${item.categoryLabel} Training`);
    }

    return {
      item,
      score,
      relevanceReason: reasons[0],
    };
  });

  return scored
    .sort((a, b) => b.score - a.score)
    .slice(0, 6)
    .map(({ item, relevanceReason }) => ({ item, relevanceReason }));
}
