export type EquipmentCategory =
  | 'pumps'
  | 'compressors-blowers'
  | 'air-coolers-fans'
  | 'agitators-mixers'
  | 'steam-turbines'
  | 'gearboxes-reducers'
  | 'soot-blowers-dampers'
  | 'centrifuges-skimmers';

export type Machine3DPreset =
  | 'centrifugal-pump'
  | 'pd-pump'
  | 'compressor-blower'
  | 'fin-fan-air-cooler'
  | 'agitator-mixer'
  | 'steam-turbine'
  | 'gearbox-reducer'
  | 'soot-blower-damper';

export interface EquipmentCompleteness {
  hasDrivenBearings: boolean;
  hasDriverBearings: boolean;
  hasMotorSpecs: boolean;
  hasModel: boolean;
  missingFields: string[];
  scorePercent: number;
}

export interface RotaryEquipmentRecord {
  id: string;
  page: number;
  eqptNo: string;
  unitCode: string;
  secondaryUnitCode?: string;
  typeCode: string;
  category: EquipmentCategory;
  preset3d: Machine3DPreset;
  service: string;
  make: string;
  model: string;
  drnBrgDe: string;
  drnBrgNde: string;
  motorMfg: string;
  frame: string;
  speed: string;
  kwHp: string;
  volts: string;
  driverBrgDe: string;
  driverBrgNde: string;
  rpmNumeric: number | null;
  kwNumeric: number | null;
  completeness: EquipmentCompleteness;
}

export interface UnitSummary {
  unitCode: string;
  unitName: string;
  areaGroup: 'Refinery Process' | 'Utilities & Offsites' | 'VRMP / Modernized Units' | 'Special Systems';
  equipmentCount: number;
  vrmpVocabTracked: boolean;
  hasBearingIndexData: boolean;
  categories: Record<EquipmentCategory, number>;
}

export interface RotaryDatasetPayload {
  sourceDocument: string;
  totalPages: number;
  totalRecords: number;
  generatedAt: string;
  records: RotaryEquipmentRecord[];
}

export interface SparePartRow {
  id: string;
  sourceWorkbook: string;
  sheetName: string;
  stockClass: string;
  maximoStockNo: string;
  sapStockNo: string;
  shortDescription: string;
  partNo: string;
  partCode: string;
  uom: string;
  qtyPerEqpt: string;
  noOfEqpt: string;
  installedQty: string;
  eqptNo: string;
  unitCode: string;
  erto: string;
  make: string;
  categoryGroup: string;
}

export interface UploadedWorkbookMeta {
  id: string;
  fileName: string;
  uploadedAt: string;
  sheetNames: string[];
  rowCount: number;
}

export type AppRoute =
  | '/'
  | '/units'
  | '/equipment'
  | '/spares'
  | '/studio3d'
  | '/mwp-videos'
  | '/api-seal-plans'
  | '/equipment-demos'
  | '/add-videos';

