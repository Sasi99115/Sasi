import fs from 'node:fs';
import path from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

const PDF_PATH = path.resolve('public/assets/aistudio/Index_File_Rotary_1c50f71e.pdf');
const OUT_DIR = path.resolve('public/data');
const OUT_PATH = path.join(OUT_DIR, 'rotary-dataset.json');

const HEADER_COLUMNS = [
  { key: 'eqptNo', match: 'EQPT NO' },
  { key: 'service', match: 'SERVICE' },
  { key: 'make', match: 'MAKE' },
  { key: 'model', match: 'MODEL' },
  { key: 'drnBrgDe', match: 'DRN BRG - DE' },
  { key: 'drnBrgNde', match: 'DRN BRG - NDE' },
  { key: 'motorMfg', match: 'MOTOR MFG' },
  { key: 'frame', match: 'FRAME' },
  { key: 'speed', match: 'SPEED' },
  { key: 'kwHp', match: 'KW (HP)' },
  { key: 'volts', match: 'VOLTS' },
  { key: 'driverBrgDe', match: 'DRIVER BRG-DE' },
  { key: 'driverBrgNde', match: 'DRIVER BRG - NDE' },
];

function isPlaceholder(val) {
  if (!val) return true;
  const trimmed = val.trim();
  if (!trimmed) return true;
  if (/^[-_.]+$/.test(trimmed)) return true;
  const upper = trimmed.toUpperCase();
  return (
    upper === 'N/A' ||
    upper === 'NA' ||
    upper === 'N/APPL' ||
    upper === 'NOT AVAILABLE'
  );
}

function cleanCell(val) {
  if (!val) return '';
  return val.replace(/\s+/g, ' ').trim();
}

function extractUnitAndType(eqptNo, service, model) {
  const upperEq = eqptNo.toUpperCase();
  const upperSvc = (service || '').toUpperCase();
  const upperModel = (model || '').toUpperCase();

  let unitCode = 'GENERAL';
  let secondaryUnitCode;

  const compoundSlash = upperEq.match(/^(\d{3})\/(\d{3})([A-Z]+)/);
  const compoundDash = upperEq.match(/^(\d{3})-(\d{3})([A-Z]+)/);
  const stdUnit = upperEq.match(/^(\d{3})([A-Z]+)/);

  if (compoundSlash) {
    unitCode = compoundSlash[1];
    secondaryUnitCode = compoundSlash[2];
  } else if (compoundDash) {
    unitCode = compoundDash[1];
    secondaryUnitCode = compoundDash[2];
  } else if (stdUnit) {
    unitCode = stdUnit[1];
  } else if (upperEq.startsWith('R2')) {
    unitCode = 'R2';
  } else if (upperEq.includes('FOAM')) {
    unitCode = 'FOAM';
  } else if (upperEq.includes('SHOP')) {
    unitCode = 'SHOP';
  } else if (upperEq.includes('HYDROJETTING')) {
    unitCode = 'HYDROJETTING';
  }

  let typeCode = 'EQPT';
  const afterUnit = upperEq.replace(/^(?:\d{3}[/-])?\d{3}/, '').replace(/^R2/, '');
  const codeMatch = afterUnit.match(/^([A-Z]+)/);
  if (upperEq.includes('HYDROJETTING')) {
    typeCode = 'HYD';
  } else if (upperEq.includes('SHOP')) {
    typeCode = 'K';
  } else if (upperEq.includes('FOAM')) {
    typeCode = 'P';
  } else if (codeMatch) {
    typeCode = codeMatch[1] === 'KXXX' ? 'K' : codeMatch[1];
  }

  // Detect gearbox/reducer sub-rows
  const isGearboxRow =
    upperEq.includes('G/B') ||
    upperEq.includes('- GB') ||
    upperEq.includes('- G') ||
    upperEq.includes('XG') ||
    upperEq.includes('XMG') ||
    upperEq.includes('CLG') ||
    upperEq.includes('PTG') ||
    upperEq.includes('PXG') ||
    upperEq.includes('GB0') ||
    upperSvc.includes('GEAR BOX') ||
    upperSvc.includes('GEAR REDUCER') ||
    upperSvc.includes('REDUCTION UNIT') ||
    upperSvc.includes('SPEED INCR') ||
    upperSvc.includes('SPEED R') ||
    upperSvc.includes('SPPED REDUCER');

  // Detect turbine driver rows
  const isTurbineRow =
    typeCode === 'PT' ||
    typeCode === 'KT' ||
    typeCode === 'XT' ||
    upperSvc.includes('DRIVE TURBINE') ||
    upperSvc.includes('EXPANSION TURBINE') ||
    upperEq.includes('[T]');

  let category = 'pumps';
  let preset3d = 'centrifugal-pump';

  if (isGearboxRow) {
    category = 'gearboxes-reducers';
    preset3d = 'gearbox-reducer';
  } else if (isTurbineRow) {
    category = 'steam-turbines';
    preset3d = 'steam-turbine';
  } else if (
    typeCode === 'CG' ||
    typeCode === 'OS' ||
    upperSvc.includes('CENTRIFUGE') ||
    upperSvc.includes('OIL SKIMMER')
  ) {
    category = 'centrifuges-skimmers';
    preset3d = 'centrifugal-pump';
  } else if (
    typeCode === 'SDV' ||
    upperSvc.includes('SOOT') ||
    upperSvc.includes('DAMPER') ||
    upperSvc.includes('SAMPER') ||
    upperSvc.includes('SLIDE VALVE') ||
    upperModel.includes('LRS') ||
    upperModel.includes('LR1E') ||
    upperModel.includes('RB-1E') ||
    upperModel.includes('RB1E')
  ) {
    category = 'soot-blowers-dampers';
    preset3d = 'soot-blower-damper';
  } else if (
    typeCode === 'A' ||
    typeCode === 'AE' ||
    typeCode === 'AC' ||
    typeCode === 'E' ||
    typeCode === 'F' ||
    typeCode === 'FA' ||
    typeCode === 'KA' ||
    upperSvc.includes('AIR CONDENS') ||
    upperSvc.includes('AIR COOL') ||
    upperSvc.includes('HEAT EXCH') ||
    upperSvc.includes('CT FAN') ||
    upperSvc.includes('FD FAN') ||
    upperSvc.includes('ID FAN') ||
    upperSvc.includes('VENT FAN') ||
    upperSvc.includes('VENTILATION FAN') ||
    upperSvc.includes('SEAL AIR FAN') ||
    upperSvc.includes('AUG.AIR FAN') ||
    upperSvc.includes('SCAN AIR FAN') ||
    upperSvc.includes('EXHAUST FAN') ||
    upperSvc.includes('COOLER') ||
    upperSvc.includes('AERATOR') ||
    upperSvc.includes('SURFACT')
  ) {
    category = 'air-coolers-fans';
    preset3d = 'fin-fan-air-cooler';
  } else if (
    typeCode === 'AG' ||
    typeCode === 'MM' ||
    typeCode === 'MX' ||
    typeCode === 'XM' ||
    typeCode === 'CL' ||
    typeCode === 'PST' ||
    typeCode === 'DS' ||
    typeCode === 'DX' ||
    typeCode === 'MV' ||
    typeCode === 'S' ||
    typeCode === 'T' ||
    typeCode === 'M' ||
    upperSvc.includes('AGITATOR') ||
    upperSvc.includes('MIXER') ||
    upperSvc.includes('CLARIFIER') ||
    upperSvc.includes('THICKNER') ||
    upperSvc.includes('SCRAPPER') ||
    upperSvc.includes('DOSING') && (typeCode === 'MV' || typeCode === 'DX' || typeCode === 'MM')
  ) {
    category = 'agitators-mixers';
    preset3d = 'agitator-mixer';
  } else if (
    typeCode === 'K' ||
    typeCode === 'KM' ||
    typeCode === 'B' ||
    typeCode === 'BL' ||
    typeCode === 'X' ||
    typeCode === 'HYD' && upperSvc.includes('AIR') ||
    upperSvc.includes('COMPRESS') ||
    upperSvc.includes('BLOWER') ||
    upperSvc.includes('HPRT') ||
    upperSvc.includes('AIR WINCH') ||
    upperSvc.includes('ROTATING SCREENS')
  ) {
    if (
      upperSvc.includes('FAN') &&
      !upperSvc.includes('BLOWER') &&
      !upperSvc.includes('COMPRESS')
    ) {
      category = 'air-coolers-fans';
      preset3d = 'fin-fan-air-cooler';
    } else if (upperSvc.includes('AGITATOR')) {
      category = 'agitators-mixers';
      preset3d = 'agitator-mixer';
    } else {
      category = 'compressors-blowers';
      preset3d = 'compressor-blower';
    }
  } else {
    category = 'pumps';
    const isPd =
      upperSvc.includes('DOSING') ||
      upperSvc.includes('INJECTION') ||
      upperSvc.includes('INJ') ||
      upperSvc.includes('SCREW') ||
      upperSvc.includes('AOP') ||
      upperSvc.includes('LUBRICATOR') ||
      upperSvc.includes('METERING') ||
      upperModel.includes('WDD') ||
      upperModel.includes('WH-') ||
      upperModel.includes('MRA') ||
      upperModel.includes('T3S') ||
      upperModel.includes('HPG') ||
      upperModel.includes('RDRN');
    preset3d = isPd ? 'pd-pump' : 'centrifugal-pump';
  }

  return { unitCode, secondaryUnitCode, typeCode, category, preset3d };
}

function parseNumericRpm(speedRaw, voltsRaw) {
  const check = (txt) => {
    if (!txt || isPlaceholder(txt)) return null;
    const nums = txt.match(/\d{3,4}(?:\.\d+)?/);
    if (!nums) return null;
    const v = Number(nums[0]);
    if (v >= 100 && v <= 12000) return Math.round(v);
    return null;
  };
  const s = check(speedRaw);
  // Handle occasional source PDF swap where speed='415' and volts='2960'
  if (s === 415 || s === 400 || s === 380) {
    const v = check(voltsRaw);
    if (v && v !== 415 && v !== 3300 && v !== 6600) return v;
  }
  return s;
}

function parseNumericKw(kwRaw) {
  if (!kwRaw || isPlaceholder(kwRaw)) return null;
  const m = kwRaw.match(/\d+(?:\.\d+)?/);
  if (!m) return null;
  return Number(m[0]);
}

function computeCompleteness(rec) {
  const hasDrivenBearings =
    !isPlaceholder(rec.drnBrgDe) || !isPlaceholder(rec.drnBrgNde);
  const hasDriverBearings =
    !isPlaceholder(rec.driverBrgDe) || !isPlaceholder(rec.driverBrgNde);
  const hasMotorSpecs =
    !isPlaceholder(rec.motorMfg) &&
    (!isPlaceholder(rec.speed) || !isPlaceholder(rec.volts));
  const hasModel = !isPlaceholder(rec.model);

  const missingFields = [];
  if (isPlaceholder(rec.service)) missingFields.push('Service');
  if (isPlaceholder(rec.make)) missingFields.push('Make');
  if (!hasModel) missingFields.push('Model');
  if (isPlaceholder(rec.drnBrgDe)) missingFields.push('Driven DE Brg');
  if (isPlaceholder(rec.drnBrgNde)) missingFields.push('Driven NDE Brg');
  if (isPlaceholder(rec.motorMfg)) missingFields.push('Motor Mfg');
  if (isPlaceholder(rec.frame)) missingFields.push('Motor Frame');
  if (isPlaceholder(rec.speed)) missingFields.push('Speed');
  if (isPlaceholder(rec.kwHp)) missingFields.push('kW / HP');
  if (isPlaceholder(rec.volts)) missingFields.push('Voltage');
  if (isPlaceholder(rec.driverBrgDe)) missingFields.push('Driver DE Brg');
  if (isPlaceholder(rec.driverBrgNde)) missingFields.push('Driver NDE Brg');

  const totalChecked = 12;
  const scorePercent = Math.round(
    ((totalChecked - missingFields.length) / totalChecked) * 100,
  );

  return {
    hasDrivenBearings,
    hasDriverBearings,
    hasMotorSpecs,
    hasModel,
    missingFields,
    scorePercent,
  };
}

async function run() {
  const rawBuffer = new Uint8Array(fs.readFileSync(PDF_PATH));
  const doc = await pdfjs.getDocument({
    data: rawBuffer,
    verbosity: pdfjs.VerbosityLevel.ERRORS,
  }).promise;

  const records = [];
  let rowSeq = 1;

  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const items = tc.items
      .map((it) => ({
        str: it.str,
        x: it.transform[4],
        y: it.transform[5],
      }))
      .filter((it) => it.str.trim().length > 0);

    // Find column headers on this page
    const colPositions = [];
    for (const col of HEADER_COLUMNS) {
      const hit = items.find(
        (it) =>
          it.x >= 68 &&
          it.x <= 80 &&
          it.str.trim().toUpperCase() === col.match.toUpperCase(),
      );
      if (hit) {
        colPositions.push({ key: col.key, y: hit.y });
      }
    }

    if (colPositions.length !== HEADER_COLUMNS.length) {
      throw new Error(
        `Page ${p}: Expected 13 header columns, found ${colPositions.length}`,
      );
    }

    const headerMaxX = 79;
    // Exclude header banner, header labels, and footer notice
    const bodyItems = items.filter((it) => {
      if (it.x <= headerMaxX) return false;
      const txt = it.str.trim();
      if (txt.startsWith('Incase of any Alteration')) return false;
      if (/^Page \d+$/.test(txt)) return false;
      if (it.x > 580) return false;
      return true;
    });

    // Sort body items by ascending x (each row runs vertically at constant x in rotated PDF)
    bodyItems.sort((a, b) => a.x - b.x || a.y - b.y);

    // Cluster into rows using Δx <= 4.5 from cluster anchor x
    const rows = [];
    for (const item of bodyItems) {
      const lastRow = rows[rows.length - 1];
      if (!lastRow || Math.abs(item.x - lastRow.anchorX) > 4.5) {
        rows.push({ anchorX: item.x, items: [item] });
      } else {
        lastRow.items.push(item);
      }
    }

    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const row = rows[rIdx];
      const cellMap = {};
      for (const item of row.items) {
        // Assign item to nearest column y
        let bestCol = colPositions[0];
        let bestDist = Infinity;
        for (const col of colPositions) {
          const d = Math.abs(item.y - col.y);
          if (d < bestDist) {
            bestDist = d;
            bestCol = col;
          }
        }
        cellMap[bestCol.key] = cellMap[bestCol.key]
          ? `${cellMap[bestCol.key]} ${item.str.trim()}`
          : item.str.trim();
      }

      const eqptNo = cleanCell(cellMap.eqptNo);
      if (!eqptNo) continue;

      const service = cleanCell(cellMap.service);
      const make = cleanCell(cellMap.make);
      const model = cleanCell(cellMap.model);
      const drnBrgDe = cleanCell(cellMap.drnBrgDe);
      const drnBrgNde = cleanCell(cellMap.drnBrgNde);
      const motorMfg = cleanCell(cellMap.motorMfg);
      const frame = cleanCell(cellMap.frame);
      const speed = cleanCell(cellMap.speed);
      const kwHp = cleanCell(cellMap.kwHp);
      const volts = cleanCell(cellMap.volts);
      const driverBrgDe = cleanCell(cellMap.driverBrgDe);
      const driverBrgNde = cleanCell(cellMap.driverBrgNde);

      const { unitCode, secondaryUnitCode, typeCode, category, preset3d } =
        extractUnitAndType(eqptNo, service, model);

      const rec = {
        id: `vr-rot-${String(rowSeq++).padStart(4, '0')}`,
        page: p,
        eqptNo,
        unitCode,
        ...(secondaryUnitCode ? { secondaryUnitCode } : {}),
        typeCode,
        category,
        preset3d,
        service,
        make,
        model,
        drnBrgDe,
        drnBrgNde,
        motorMfg,
        frame,
        speed,
        kwHp,
        volts,
        driverBrgDe,
        driverBrgNde,
        rpmNumeric: parseNumericRpm(speed, volts),
        kwNumeric: parseNumericKw(kwHp),
        completeness: {
          hasDrivenBearings: false,
          hasDriverBearings: false,
          hasMotorSpecs: false,
          hasModel: false,
          missingFields: [],
          scorePercent: 0,
        },
      };
      rec.completeness = computeCompleteness(rec);
      records.push(rec);
    }
  }

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const payload = {
    sourceDocument: 'Index File Rotary.pdf',
    totalPages: doc.numPages,
    totalRecords: records.length,
    generatedAt: new Date().toISOString(),
    records,
  };
  fs.writeFileSync(OUT_PATH, JSON.stringify(payload, null, 2), 'utf-8');

  // Verification stats
  const uniqueUnits = new Set(records.map((r) => r.unitCode));
  const categoryCounts = {};
  for (const r of records) {
    categoryCounts[r.category] = (categoryCounts[r.category] || 0) + 1;
  }

  console.log(`Extracted ${records.length} rows across ${doc.numPages} pages.`);
  console.log(`Unique unit codes (${uniqueUnits.size}):`, [...uniqueUnits].sort().join(', '));
  console.log('Category breakdown:', categoryCounts);
  console.log('Sample Page 1 row 1:', records[0]);
  console.log('Sample 014K001X:', records.find((r) => r.eqptNo === '014K001X'));
  console.log('Sample Page 43 last:', records[records.length - 1]);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
