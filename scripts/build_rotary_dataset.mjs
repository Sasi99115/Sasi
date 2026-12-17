import fs from 'node:fs';
import path from 'node:path';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';

const PDF_PATH = path.resolve('public/assets/aistudio/Index_File_Rotary_1c50f71e.pdf');
const CSV_PATH = path.resolve('public/assets/aistudio/VR_VOCAB_d2eca519.csv');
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
    upper === 'NOT AVAILABLE' ||
    upper === 'NIL'
  );
}

function cleanCell(val) {
  if (!val) return '';
  return val.replace(/\s+/g, ' ').trim();
}

function normTag(tag) {
  return String(tag || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function parseCsvLine(line) {
  const out = [];
  let cur = '';
  let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (inQ && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQ = !inQ;
      }
    } else if (c === ',' && !inQ) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur.trim());
  return out;
}

function loadVrVocabBlocks() {
  if (!fs.existsSync(CSV_PATH)) return [];
  const lines = fs.readFileSync(CSV_PATH, 'utf8').split(/\r?\n/);
  const blocks = [];
  let cur = null;
  let mode = '';

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.every((c) => !c)) continue;
    const c0 = cols[0] || '';
    const c2 = cols[2] || '';

    if (/^Tag No$/i.test(c0) && c2) {
      if (cur) blocks.push(cur);
      cur = {
        tag: cleanCell(c2),
        service: '',
        model: '',
        make: '',
        serialNo: '',
        eqptBrgs: [],
        mtrBrgs: [],
      };
      mode = 'header';
      continue;
    }
    if (!cur) continue;
    if (/^Service$/i.test(c0)) {
      if (!cur.service && c2) cur.service = cleanCell(c2);
      mode = 'header';
      continue;
    }
    if (/^Model$/i.test(c0)) {
      if (!cur.model && c2) cur.model = cleanCell(c2);
      mode = 'header';
      continue;
    }
    if (/^Make$/i.test(c0)) {
      if (!cur.make && c2) cur.make = cleanCell(c2);
      mode = 'header';
      continue;
    }
    if (/^Serial no$/i.test(c0)) {
      if (!cur.serialNo && c2) cur.serialNo = cleanCell(c2);
      mode = 'header';
      continue;
    }
    if (/^Equipment Stock Setup$/i.test(c0)) {
      mode = 'spares';
      continue;
    }
    if (/^Equipment Bearings$/i.test(c0)) {
      mode = 'eqBrg';
      continue;
    }
    if (/^Motor Bearings$/i.test(c0)) {
      mode = 'mtrBrg';
      continue;
    }
    if (/^\s*Gear Box$/i.test(c0) || /^Coupling/i.test(c0)) {
      mode = 'other';
      continue;
    }

    if (mode === 'eqBrg' && c2) {
      cur.eqptBrgs.push(cleanCell(c2));
    } else if (mode === 'mtrBrg' && c2) {
      cur.mtrBrgs.push(cleanCell(c2));
    }
  }
  if (cur) blocks.push(cur);
  return blocks;
}

function fixSwappedElectricalFields(raw) {
  let { motorMfg, frame, speed, kwHp, volts } = raw;

  const voltagePat = /^(415|3300|6600|11000|220|230|240|380|400|440|690)(\s*V)?$/i;
  const rpmPat = /^(1[2345]\d{2}|2[89]\d{2}|3000|9\d{2}|7\d{2}|1000|750|5\d{2})$/;
  const kwHpPat = /^\d+(?:\.\d+)?\s*\(\d+(?:\.\d+)?\)$/;

  // Case 1: Shifted right (e.g. 014P052 A/B where speed="160 (215)", kwHp="415", volts="1480")
  if (kwHpPat.test(speed) && voltagePat.test(kwHp) && rpmPat.test(volts)) {
    const newKwHp = speed;
    const newVolts = kwHp;
    const newSpeed = volts;
    kwHp = newKwHp;
    volts = newVolts;
    speed = newSpeed;
    if (motorMfg.replace(/\s+/g, '') === frame.replace(/\s+/g, '')) {
      motorMfg = '';
    }
  }
  // Case 2: Swapped speed <-> volts (e.g. speed="415"|"3300", volts="2960"|"741")
  else if (voltagePat.test(speed) && rpmPat.test(volts)) {
    const tmp = speed;
    speed = volts;
    volts = tmp;
  }
  // Case 3: Duplicate voltage inside speed column (e.g. 042P035 C/D & 078A101 A/B speed="415", volts="415")
  else if (voltagePat.test(speed) && speed === volts) {
    speed = '';
  }

  return { motorMfg, frame, speed, kwHp, volts };
}

function extractUnitAndType(eqptNo, service, model) {
  const upperEq = eqptNo.toUpperCase();
  const upperSvc = (service || '').toUpperCase();
  const upperModel = (model || '').toUpperCase();

  let unitCode = 'GENERAL';
  let secondaryUnitCode;

  const compoundSlash = upperEq.match(/^(\d{3})\/(\d{3})([A-Z]+)/);
  const compoundDash = upperEq.match(/^(\d{3})-(\d{3})([A-Z]+)/);
  const stdUnit = upperEq.match(/^(\d{3})[-\s]?([A-Z]+)/);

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
  const afterUnit = upperEq.replace(/^(?:\d{3}[/-])?\d{3}[-\s]?/, '').replace(/^R2/, '');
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

  const isGearboxRow =
    upperEq.includes('G/B') ||
    upperEq.includes('G-BOX') ||
    upperEq.includes('- GB') ||
    /\bGB$/.test(upperEq) ||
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
    upperEq.includes(' M1') ||
    upperEq.includes(' M2') ||
    upperEq.includes(' M3') ||
    upperSvc.includes('AGITATOR') ||
    upperSvc.includes('MIXER') ||
    upperSvc.includes('CLARIFIER') ||
    upperSvc.includes('THICKNER') ||
    upperSvc.includes('SCRAPPER') ||
    (upperSvc.includes('DOSING') && (typeCode === 'MV' || typeCode === 'DX' || typeCode === 'MM'))
  ) {
    category = 'agitators-mixers';
    preset3d = 'agitator-mixer';
  } else if (
    typeCode === 'K' ||
    typeCode === 'KM' ||
    typeCode === 'B' ||
    typeCode === 'BL' ||
    typeCode === 'X' ||
    (typeCode === 'HYD' && upperSvc.includes('AIR')) ||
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

function parseNumericRpm(speedRaw) {
  if (!speedRaw || isPlaceholder(speedRaw)) return null;
  const nums = speedRaw.match(/\d{3,4}(?:\.\d+)?/);
  if (!nums) return null;
  const v = Number(nums[0]);
  if (v >= 100 && v <= 12000) return Math.round(v);
  return null;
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
  const vocabBlocks = loadVrVocabBlocks();
  const vocabByNorm = new Map();
  for (const b of vocabBlocks) {
    const k = normTag(b.tag);
    if (!vocabByNorm.has(k)) vocabByNorm.set(k, []);
    vocabByNorm.get(k).push(b);
  }

  const rawBuffer = new Uint8Array(fs.readFileSync(PDF_PATH));
  const doc = await pdfjs.getDocument({
    data: rawBuffer,
    verbosity: pdfjs.VerbosityLevel.ERRORS,
  }).promise;

  const records = [];
  const matchedVocabNorms = new Set();
  let rowSeq = 1;
  let swappedFixedCount = 0;
  let restoredServiceCount = 0;
  let enrichedFieldCount = 0;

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
    const bodyItems = items.filter((it) => {
      if (it.x <= headerMaxX) return false;
      const txt = it.str.trim();
      if (txt.startsWith('Incase of any Alteration')) return false;
      if (/^Page \d+$/.test(txt)) return false;
      if (it.x > 580) return false;
      return true;
    });

    bodyItems.sort((a, b) => a.x - b.x || a.y - b.y);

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

      let eqptNo = cleanCell(cellMap.eqptNo);
      if (!eqptNo) continue;

      let service = cleanCell(cellMap.service);
      let make = cleanCell(cellMap.make);
      let model = cleanCell(cellMap.model);
      let drnBrgDe = cleanCell(cellMap.drnBrgDe);
      let drnBrgNde = cleanCell(cellMap.drnBrgNde);
      const rawMotorMfg = cleanCell(cellMap.motorMfg);
      const rawFrame = cleanCell(cellMap.frame);
      const rawSpeed = cleanCell(cellMap.speed);
      const rawKwHp = cleanCell(cellMap.kwHp);
      const rawVolts = cleanCell(cellMap.volts);
      let driverBrgDe = cleanCell(cellMap.driverBrgDe);
      let driverBrgNde = cleanCell(cellMap.driverBrgNde);
      let serialNo = '';

      const fixed = fixSwappedElectricalFields({
        motorMfg: rawMotorMfg,
        frame: rawFrame,
        speed: rawSpeed,
        kwHp: rawKwHp,
        volts: rawVolts,
      });
      if (
        fixed.speed !== rawSpeed ||
        fixed.volts !== rawVolts ||
        fixed.kwHp !== rawKwHp
      ) {
        swappedFixedCount++;
      }

      // Cross-check & enrich strictly from verified VR_VOCAB.csv
      const k = normTag(eqptNo);
      let candidates = vocabByNorm.get(k);
      if (!candidates && eqptNo.length >= 10) {
        const prefixKeys = [];
        for (const bk of vocabByNorm.keys()) {
          if (bk.startsWith(k) && bk.length > k.length && bk.length <= k.length + 4) {
            prefixKeys.push(bk);
          }
        }
        if (prefixKeys.length === 1) {
          candidates = vocabByNorm.get(prefixKeys[0]);
          // Restore truncated suffix on clipped PDF tags (e.g. 016AE6 A1/A2/B/ -> 016AE6 A1/A2/B/B2)
          if (/[/-]$/.test(eqptNo) || eqptNo.endsWith(' - A') || eqptNo.endsWith(' - FA')) {
            eqptNo = candidates[0].tag;
          }
        }
      }

      if (candidates && candidates.length > 0) {
        let match = candidates[0];
        if (candidates.length > 1) {
          const svcPrefix = service.toUpperCase().slice(0, 8);
          const disambig = candidates.find((c) =>
            c.service.toUpperCase().startsWith(svcPrefix),
          );
          match = disambig || null;
        }
        if (match) {
          matchedVocabNorms.add(normTag(match.tag));
          const pdfSvc = service.toUpperCase();
          const csvSvc = match.service.toUpperCase();
          if (
            match.service &&
            !isPlaceholder(match.service) &&
            (isPlaceholder(service) ||
              (csvSvc.length > pdfSvc.length &&
                csvSvc.startsWith(pdfSvc.slice(0, Math.min(12, pdfSvc.length)))))
          ) {
            service = match.service;
            restoredServiceCount++;
          }
          if (isPlaceholder(make) && !isPlaceholder(match.make)) {
            make = match.make;
            enrichedFieldCount++;
          }
          if (isPlaceholder(model) && !isPlaceholder(match.model)) {
            model = match.model;
            enrichedFieldCount++;
          }
          if (isPlaceholder(drnBrgDe) && match.eqptBrgs[0] && !isPlaceholder(match.eqptBrgs[0])) {
            drnBrgDe = match.eqptBrgs[0];
            enrichedFieldCount++;
          }
          if (isPlaceholder(drnBrgNde) && match.eqptBrgs[1] && !isPlaceholder(match.eqptBrgs[1])) {
            drnBrgNde = match.eqptBrgs[1];
            enrichedFieldCount++;
          }
          if (isPlaceholder(driverBrgDe) && match.mtrBrgs[0] && !isPlaceholder(match.mtrBrgs[0])) {
            driverBrgDe = match.mtrBrgs[0];
            enrichedFieldCount++;
          }
          if (isPlaceholder(driverBrgNde) && match.mtrBrgs[1] && !isPlaceholder(match.mtrBrgs[1])) {
            driverBrgNde = match.mtrBrgs[1];
            enrichedFieldCount++;
          }
          if (match.serialNo && !isPlaceholder(match.serialNo)) {
            serialNo = match.serialNo;
          }
        }
      }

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
        motorMfg: fixed.motorMfg,
        frame: fixed.frame,
        speed: fixed.speed,
        kwHp: fixed.kwHp,
        volts: fixed.volts,
        driverBrgDe,
        driverBrgNde,
        ...(serialNo ? { serialNo } : {}),
        sourceDocument: 'Index File Rotary.pdf',
        rpmNumeric: parseNumericRpm(fixed.speed),
        kwNumeric: parseNumericKw(fixed.kwHp),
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

  // Append Unit 020 Tank Mixers & verified unique VR_VOCAB unit machines omitted from Index File Rotary.pdf
  // (Strictly Unit 020 tags starting with 020 which are completely absent from the 43-page PDF)
  const seenVocabAdded = new Set();
  let vocabAddedCount = 0;
  for (const b of vocabBlocks) {
    const k = normTag(b.tag);
    if (matchedVocabNorms.has(k) || seenVocabAdded.has(k)) continue;
    // Include verified Unit 020 OM&S Tank Farm Mixers & Gearboxes from VR_VOCAB.csv
    if (!/^020[A-Z0-9]/.test(b.tag.toUpperCase())) continue;
    if (isPlaceholder(b.service) && isPlaceholder(b.make) && isPlaceholder(b.model)) continue;

    seenVocabAdded.add(k);
    const { unitCode, secondaryUnitCode, typeCode, category, preset3d } =
      extractUnitAndType(b.tag, b.service, b.model);

    const rec = {
      id: `vr-voc-${String(++vocabAddedCount).padStart(4, '0')}`,
      page: 0,
      eqptNo: b.tag,
      unitCode,
      ...(secondaryUnitCode ? { secondaryUnitCode } : {}),
      typeCode,
      category,
      preset3d,
      service: b.service,
      make: b.make,
      model: b.model,
      drnBrgDe: b.eqptBrgs[0] || '',
      drnBrgNde: b.eqptBrgs[1] || '',
      motorMfg: '',
      frame: '',
      speed: '',
      kwHp: '',
      volts: '',
      driverBrgDe: b.mtrBrgs[0] || '',
      driverBrgNde: b.mtrBrgs[1] || '',
      ...(b.serialNo ? { serialNo: b.serialNo } : {}),
      sourceDocument: 'VR_VOCAB.csv',
      rpmNumeric: null,
      kwNumeric: null,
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

  fs.mkdirSync(OUT_DIR, { recursive: true });
  const payload = {
    sourceDocument: 'Index File Rotary.pdf + VR_VOCAB.csv',
    totalPages: doc.numPages,
    totalRecords: records.length,
    generatedAt: new Date().toISOString(),
    records,
  };
  fs.writeFileSync(OUT_PATH, JSON.stringify(payload, null, 2), 'utf-8');

  const uniqueUnits = new Set(records.map((r) => r.unitCode));
  console.log(
    `Generated ${records.length} verified records (${doc.numPages} PDF pages + ${vocabAddedCount} Unit 020 VR_VOCAB entries).`,
  );
  console.log(
    `Fixed ${swappedFixedCount} swapped electrical/RPM rows, restored ${restoredServiceCount} truncated services, enriched ${enrichedFieldCount} empty fields.`,
  );
  console.log(`Unique unit codes (${uniqueUnits.size}):`, [...uniqueUnits].sort().join(', '));
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
