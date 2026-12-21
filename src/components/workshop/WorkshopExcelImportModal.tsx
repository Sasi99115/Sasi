import { useRef, useState, type ChangeEvent } from 'react';
import * as XLSX from 'xlsx';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload, X } from 'lucide-react';
import { apiRequest } from '../../utils/apiClient';

interface WorkshopExcelImportModalProps {
  open: boolean;
  editToken: string | null;
  onClose: () => void;
  onImported: (message: string) => void;
}

interface ParsedWorkshopWorkbook {
  sourceWorkbook: string;
  sheetNames: string[];
  schedules: Record<
    string,
    {
      jobs: Array<Record<string, string>>;
      welder: Array<Record<string, string>>;
      forklift: Array<Record<string, string>>;
      leaveInfo: string;
      actingInfo: string;
      subStore: string;
    }
  >;
  workshopJobs: Array<Record<string, string>>;
  completedShifted: Array<Record<string, string>>;
  actionItems: Array<Record<string, string>>;
  improvements: Array<Record<string, string>>;
}

function cell(v: unknown): string {
  if (v === null || v === undefined) return '';
  return String(v).trim();
}

function normalizeHeader(v: unknown): string {
  return cell(v).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function findCol(headers: string[], patterns: string[]): number {
  for (const p of patterns) {
    const idx = headers.findIndex((h) => h === p || h.includes(p));
    if (idx !== -1) return idx;
  }
  return -1;
}

function isDateSheetName(name: string): string | null {
  const s = name.trim();
  const m = s.match(/^(\d{1,2})[-./](\d{1,2})[-./](\d{2,4})$/);
  if (!m) return null;
  const dd = m[1].padStart(2, '0');
  const mm = m[2].padStart(2, '0');
  const yy = m[3].length === 4 ? m[3].slice(2) : m[3].padStart(2, '0');
  return `${dd}-${mm}-${yy}`;
}

function parseWorkbook(fileName: string, wb: XLSX.WorkBook): ParsedWorkshopWorkbook {
  const out: ParsedWorkshopWorkbook = {
    sourceWorkbook: fileName,
    sheetNames: wb.SheetNames,
    schedules: {},
    workshopJobs: [],
    completedShifted: [],
    actionItems: [],
    improvements: [],
  };

  for (const rawSheetName of wb.SheetNames) {
    const ws = wb.Sheets[rawSheetName];
    if (!ws) continue;
    const matrix = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, defval: '' });
    if (matrix.length === 0) continue;

    const lowerName = rawSheetName.trim().toLowerCase();
    const dateKey = isDateSheetName(rawSheetName);

    // 1. Daily schedule date sheets (from Job Schedule Dec.xlsx)
    if (dateKey) {
      const sheetData = {
        jobs: [] as Array<Record<string, string>>,
        welder: [] as Array<Record<string, string>>,
        forklift: [] as Array<Record<string, string>>,
        leaveInfo: '',
        actingInfo: '',
        subStore: '',
      };

      let section: 'jobs' | 'welder' | 'forklift' | 'none' = 'none';
      let headerIdx: Record<string, number> = {};

      for (const row of matrix) {
        if (!Array.isArray(row)) continue;
        const joined = row.map(cell).filter(Boolean).join(' ');
        if (!joined) continue;
        const lowJoined = joined.toLowerCase();

        if (/leave\s*:/i.test(joined) && !sheetData.leaveInfo) {
          sheetData.leaveInfo = joined;
          continue;
        }
        if (/acting\s*:|i\/c\s*:/i.test(joined) && !sheetData.actingInfo) {
          sheetData.actingInfo = joined;
          continue;
        }
        if (/sub\s*store/i.test(joined) && !sheetData.subStore) {
          sheetData.subStore = joined;
          continue;
        }

        const normHeaders = row.map(normalizeHeader);
        if (lowJoined.includes('welder') && (lowJoined.includes('job') || lowJoined.includes('area'))) {
          section = 'welder';
          headerIdx = {
            sno: findCol(normHeaders, ['s no', 'sno', 'sl no']),
            job: findCol(normHeaders, ['job', 'description', 'welder job']),
            area: findCol(normHeaders, ['area', 'unit', 'location']),
          };
          continue;
        }
        if (lowJoined.includes('forklift') && (lowJoined.includes('equipment') || lowJoined.includes('remarks') || lowJoined.includes('job'))) {
          section = 'forklift';
          headerIdx = {
            sno: findCol(normHeaders, ['s no', 'sno', 'sl no']),
            equipment: findCol(normHeaders, ['equipment', 'eqpt', 'job', 'description']),
            remarks: findCol(normHeaders, ['remarks', 'area', 'location']),
          };
          continue;
        }
        if (
          normHeaders.some((h) => h.includes('unit')) &&
          normHeaders.some((h) => h.includes('description') || h.includes('job') || h.includes('wo'))
        ) {
          section = 'jobs';
          headerIdx = {
            sno: findCol(normHeaders, ['s no', 'sno', 'sl no']),
            unit: findCol(normHeaders, ['unit']),
            woNos: findCol(normHeaders, ['wo nos', 'wo no', 'work order', 'wo']),
            desc: findCol(normHeaders, ['job description', 'description', 'job']),
            startDate: findCol(normHeaders, ['start date', 'start']),
            endDate: findCol(normHeaders, ['end date', 'end']),
            jobTomorrow: findCol(normHeaders, ['tomorrow', 'next day']),
            manpower: findCol(normHeaders, ['manpower', 'mp']),
            clw: findCol(normHeaders, ['clw']),
            norOt: findCol(normHeaders, ['nor ot', 'ot']),
            jobEngg: findCol(normHeaders, ['engg', 'engineer']),
            permit: findCol(normHeaders, ['permit']),
            status: findCol(normHeaders, ['status']),
            remarks: findCol(normHeaders, ['remarks', 'remark']),
          };
          continue;
        }

        if (section === 'jobs') {
          const unit = headerIdx.unit >= 0 ? cell(row[headerIdx.unit]) : '';
          const desc = headerIdx.desc >= 0 ? cell(row[headerIdx.desc]) : '';
          const woNos = headerIdx.woNos >= 0 ? cell(row[headerIdx.woNos]) : '';
          if (!unit && !desc) continue;
          sheetData.jobs.push({
            sno: headerIdx.sno >= 0 ? cell(row[headerIdx.sno]) : String(sheetData.jobs.length + 1),
            unit,
            woNos,
            desc,
            startDate: headerIdx.startDate >= 0 ? cell(row[headerIdx.startDate]) : '',
            endDate: headerIdx.endDate >= 0 ? cell(row[headerIdx.endDate]) : '',
            jobTomorrow: headerIdx.jobTomorrow >= 0 ? cell(row[headerIdx.jobTomorrow]) : '',
            manpower: headerIdx.manpower >= 0 ? cell(row[headerIdx.manpower]) : '',
            clw: headerIdx.clw >= 0 ? cell(row[headerIdx.clw]) : '',
            norOt: headerIdx.norOt >= 0 ? cell(row[headerIdx.norOt]) : '',
            jobEngg: headerIdx.jobEngg >= 0 ? cell(row[headerIdx.jobEngg]) : '',
            permit: headerIdx.permit >= 0 ? cell(row[headerIdx.permit]) : '',
            status: headerIdx.status >= 0 ? cell(row[headerIdx.status]) : '',
            remarks: headerIdx.remarks >= 0 ? cell(row[headerIdx.remarks]) : '',
          });
        } else if (section === 'welder') {
          const job = headerIdx.job >= 0 ? cell(row[headerIdx.job]) : cell(row[1]);
          const area = headerIdx.area >= 0 ? cell(row[headerIdx.area]) : cell(row[2]);
          if (!job && !area) continue;
          sheetData.welder.push({
            sno: headerIdx.sno >= 0 ? cell(row[headerIdx.sno]) : String(sheetData.welder.length + 1),
            job,
            area,
          });
        } else if (section === 'forklift') {
          const equipment = headerIdx.equipment >= 0 ? cell(row[headerIdx.equipment]) : cell(row[1]);
          const remarks = headerIdx.remarks >= 0 ? cell(row[headerIdx.remarks]) : cell(row[2]);
          if (!equipment && !remarks) continue;
          sheetData.forklift.push({
            sno: headerIdx.sno >= 0 ? cell(row[headerIdx.sno]) : String(sheetData.forklift.length + 1),
            equipment,
            remarks,
          });
        }
      }

      if (sheetData.jobs.length > 0 || sheetData.welder.length > 0 || sheetData.forklift.length > 0) {
        out.schedules[dateKey] = sheetData;
      }
      continue;
    }

    // 2. Skip summary/dashboard/pivot display sheets during row import
    if (lowerName.includes('summary') || lowerName.includes('dashboard') || lowerName.includes('pivot')) {
      continue;
    }

    // Locate header row within first 12 rows
    let hRowIndex = -1;
    let headers: string[] = [];
    for (let i = 0; i < Math.min(12, matrix.length); i++) {
      const candidate = (matrix[i] || []).map(normalizeHeader);
      if (
        candidate.some((h) => h.includes('equipment') || h.includes('eqpt') || h.includes('action') || h.includes('improvement') || h.includes('block')) &&
        candidate.filter(Boolean).length >= 3
      ) {
        hRowIndex = i;
        headers = candidate;
        break;
      }
    }
    if (hRowIndex === -1) continue;

    // 3. Completed & Shifted sheet
    if (lowerName.includes('shift') || lowerName.includes('northshed') || lowerName.includes('completed')) {
      const idx = {
        sno: findCol(headers, ['s no', 'sno', 'sl no']),
        block: findCol(headers, ['block', 'bay']),
        occupancy: findCol(headers, ['occupancy']),
        equipment: findCol(headers, ['equipment', 'eqpt', 'tag']),
        service: findCol(headers, ['service']),
        unit: findCol(headers, ['unit']),
        agency: findCol(headers, ['agency']),
        job: findCol(headers, ['job', 'description', 'scope']),
        dateIn: findCol(headers, ['date in', 'in date']),
        etc: findCol(headers, ['etc', 'comp date', 'target']),
        shiftDate: findCol(headers, ['shift date', 'actual out']),
        matlWait: findCol(headers, ['matl wait', 'material']),
        status: findCol(headers, ['status']),
        remarks: findCol(headers, ['remarks', 'remark']),
        planType: findCol(headers, ['plan type', 'plan']),
        jobEngg: findCol(headers, ['job engg', 'engg', 'engineer']),
        planner: findCol(headers, ['planner']),
      };
      for (let i = hRowIndex + 1; i < matrix.length; i++) {
        const r = matrix[i] || [];
        const eq = idx.equipment >= 0 ? cell(r[idx.equipment]) : '';
        const job = idx.job >= 0 ? cell(r[idx.job]) : '';
        if (!eq && !job) continue;
        out.completedShifted.push({
          sno: idx.sno >= 0 ? cell(r[idx.sno]) : String(out.completedShifted.length + 1),
          block: idx.block >= 0 ? cell(r[idx.block]) : '',
          occupancy: idx.occupancy >= 0 ? cell(r[idx.occupancy]) : '',
          equipment: eq,
          service: idx.service >= 0 ? cell(r[idx.service]) : '',
          unit: idx.unit >= 0 ? cell(r[idx.unit]) : '',
          agency: idx.agency >= 0 ? cell(r[idx.agency]) : '',
          job,
          dateIn: idx.dateIn >= 0 ? cell(r[idx.dateIn]) : '',
          etc: idx.etc >= 0 ? cell(r[idx.etc]) : '',
          shiftDate: idx.shiftDate >= 0 ? cell(r[idx.shiftDate]) : '',
          matlWait: idx.matlWait >= 0 ? cell(r[idx.matlWait]) : '',
          status: idx.status >= 0 ? cell(r[idx.status]) : 'Completed',
          remarks: idx.remarks >= 0 ? cell(r[idx.remarks]) : '',
          planType: idx.planType >= 0 ? cell(r[idx.planType]) : '',
          jobEngg: idx.jobEngg >= 0 ? cell(r[idx.jobEngg]) : '',
          planner: idx.planner >= 0 ? cell(r[idx.planner]) : '',
        });
      }
      continue;
    }

    // 4. Action Items
    if (lowerName.includes('action')) {
      const idx = {
        sno: findCol(headers, ['s no', 'sno', 'sl no']),
        item: findCol(headers, ['action item', 'item', 'point', 'description', 'activity']),
        resp: findCol(headers, ['resp', 'owner', 'engineer']),
        status: findCol(headers, ['status', 'remarks']),
        target: findCol(headers, ['target', 'etc', 'due']),
      };
      for (let i = hRowIndex + 1; i < matrix.length; i++) {
        const r = matrix[i] || [];
        const item = idx.item >= 0 ? cell(r[idx.item]) : '';
        if (!item) continue;
        out.actionItems.push({
          sno: idx.sno >= 0 ? cell(r[idx.sno]) : String(out.actionItems.length + 1),
          item,
          resp: idx.resp >= 0 ? cell(r[idx.resp]) : '',
          status: idx.status >= 0 ? cell(r[idx.status]) : '',
          target: idx.target >= 0 ? cell(r[idx.target]) : '',
        });
      }
      continue;
    }

    // 5. Improvements / Kaizens
    if (lowerName.includes('improv') || lowerName.includes('kaizen')) {
      const idx = {
        sno: findCol(headers, ['s no', 'sno', 'sl no']),
        desc: findCol(headers, ['description', 'desc', 'area', 'improvement']),
        action: findCol(headers, ['action', 'activity', 'plan']),
        etc: findCol(headers, ['etc', 'target']),
        status: findCol(headers, ['status']),
        remarks: findCol(headers, ['remarks', 'remark']),
        resp: findCol(headers, ['resp', 'owner']),
      };
      for (let i = hRowIndex + 1; i < matrix.length; i++) {
        const r = matrix[i] || [];
        const desc = idx.desc >= 0 ? cell(r[idx.desc]) : '';
        const action = idx.action >= 0 ? cell(r[idx.action]) : '';
        if (!desc && !action) continue;
        out.improvements.push({
          sno: idx.sno >= 0 ? cell(r[idx.sno]) : String(out.improvements.length + 1),
          desc,
          action,
          etc: idx.etc >= 0 ? cell(r[idx.etc]) : '',
          status: idx.status >= 0 ? cell(r[idx.status]) : '',
          remarks: idx.remarks >= 0 ? cell(r[idx.remarks]) : '',
          resp: idx.resp >= 0 ? cell(r[idx.resp]) : '',
        });
      }
      continue;
    }

    // 6. Main Workshop Job Status sheet
    if (headers.some((h) => h.includes('equipment') || h.includes('eqpt')) && headers.some((h) => h.includes('block') || h.includes('date in'))) {
      const idx = {
        block: findCol(headers, ['block', 'bay']),
        occupancy: findCol(headers, ['occupancy']),
        equipment: findCol(headers, ['equipment', 'eqpt', 'tag']),
        service: findCol(headers, ['service']),
        unit: findCol(headers, ['unit']),
        agency: findCol(headers, ['agency']),
        job: findCol(headers, ['job', 'description', 'scope']),
        dateIn: findCol(headers, ['date in', 'in date']),
        etc: findCol(headers, ['etc', 'target']),
        days: findCol(headers, ['days']),
        dateInElectrical: findCol(headers, ['electrical date', 'date in electrical', 'elec date']),
        actualOut: findCol(headers, ['actual out', 'out date', 'outdate']),
        manpower: findCol(headers, ['manpower deployed', 'manpower', 'mp']),
        manpowerNa: findCol(headers, ['manpower n a', 'manpower na', 'not deployed']),
        mcShop: findCol(headers, ['m c shop', 'mc shop', 'machine shop']),
        matlWait: findCol(headers, ['matl wait', 'material wait', 'waiting for material', 'material']),
        elecRep: findCol(headers, ['elec rep', 'electrical repairs', 'electrical']),
        weldRep: findCol(headers, ['weld rep', 'weld repairs', 'welding']),
        sparesFab: findCol(headers, ['spares fab', 'spares fabrication', 'fab']),
        status: findCol(headers, ['status']),
        remarks: findCol(headers, ['remarks', 'remark']),
        planType: findCol(headers, ['plan type', 'plan']),
        jobEngg: findCol(headers, ['job engg', 'engg', 'engineer']),
        planner: findCol(headers, ['planner']),
        projectInfo: findCol(headers, ['project', 'project info']),
      };
      let lastBlock = '';
      let lastOccupancy = '';
      for (let i = hRowIndex + 1; i < matrix.length; i++) {
        const r = matrix[i] || [];
        const rawBlock = idx.block >= 0 ? cell(r[idx.block]) : '';
        const rawOcc = idx.occupancy >= 0 ? cell(r[idx.occupancy]) : '';
        const equipment = idx.equipment >= 0 ? cell(r[idx.equipment]) : '';
        const job = idx.job >= 0 ? cell(r[idx.job]) : '';
        if (!equipment && !job) continue;
        const isContinuation = !rawBlock && Boolean(lastBlock);
        const effectiveBlock = rawBlock || lastBlock;
        const effectiveOcc = rawOcc || (isContinuation ? lastOccupancy : '');
        if (rawBlock) {
          lastBlock = rawBlock;
          lastOccupancy = rawOcc;
        }
        out.workshopJobs.push({
          block: effectiveBlock,
          occupancy: effectiveOcc,
          isContinuationRow: isContinuation ? '1' : '0',
          equipment,
          service: idx.service >= 0 ? cell(r[idx.service]) : '',
          unit: idx.unit >= 0 ? cell(r[idx.unit]) : '',
          agency: idx.agency >= 0 ? cell(r[idx.agency]) : '',
          job,
          dateIn: idx.dateIn >= 0 ? cell(r[idx.dateIn]) : '',
          etc: idx.etc >= 0 ? cell(r[idx.etc]) : '',
          days: idx.days >= 0 ? cell(r[idx.days]) : '',
          dateInElectrical: idx.dateInElectrical >= 0 ? cell(r[idx.dateInElectrical]) : '',
          actualOut: idx.actualOut >= 0 ? cell(r[idx.actualOut]) : '',
          manpower: idx.manpower >= 0 ? cell(r[idx.manpower]) : '',
          manpowerNa: idx.manpowerNa >= 0 ? cell(r[idx.manpowerNa]) : '',
          mcShop: idx.mcShop >= 0 ? cell(r[idx.mcShop]) : '',
          matlWait: idx.matlWait >= 0 ? cell(r[idx.matlWait]) : '',
          elecRep: idx.elecRep >= 0 ? cell(r[idx.elecRep]) : '',
          weldRep: idx.weldRep >= 0 ? cell(r[idx.weldRep]) : '',
          sparesFab: idx.sparesFab >= 0 ? cell(r[idx.sparesFab]) : '',
          status: idx.status >= 0 ? cell(r[idx.status]) : '',
          remarks: idx.remarks >= 0 ? cell(r[idx.remarks]) : '',
          planType: idx.planType >= 0 ? cell(r[idx.planType]) : '',
          jobEngg: idx.jobEngg >= 0 ? cell(r[idx.jobEngg]) : '',
          planner: idx.planner >= 0 ? cell(r[idx.planner]) : '',
          projectInfo: idx.projectInfo >= 0 ? cell(r[idx.projectInfo]) : '',
        });
      }
    }
  }

  return out;
}

export function WorkshopExcelImportModal({
  open,
  editToken,
  onClose,
  onImported,
}: WorkshopExcelImportModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [parsed, setParsed] = useState<ParsedWorkshopWorkbook | null>(null);
  const [mergeMode, setMergeMode] = useState<'append' | 'upsert'>('upsert');
  const [error, setError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  if (!open) return null;

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError(null);
    setParsed(null);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: 'array', raw: false });
      const result = parseWorkbook(file.name, wb);
      const totalRows =
        result.workshopJobs.length +
        result.completedShifted.length +
        result.actionItems.length +
        result.improvements.length +
        Object.values(result.schedules).reduce(
          (acc, s) => acc + s.jobs.length + s.welder.length + s.forklift.length,
          0,
        );
      if (totalRows === 0) {
        setError(
          `No matching workshop tables detected in "${file.name}". Sheets checked: ${wb.SheetNames.join(', ')}.`,
        );
        return;
      }
      setParsed(result);
    } catch {
      setError('Could not read Excel file. Upload a valid .xlsx or .xls workbook.');
    }
  };

  const handleConfirmImport = async () => {
    if (!parsed || !editToken) return;
    setImporting(true);
    setError(null);
    try {
      const res = await apiRequest<{
        ok: boolean;
        imported: Record<string, number>;
        skippedDuplicates: Record<string, number>;
      }>('/api/workshop/import-excel', editToken, {
        method: 'POST',
        body: {
          sourceWorkbook: parsed.sourceWorkbook,
          mergeMode,
          schedules: parsed.schedules,
          workshopJobs: parsed.workshopJobs,
          completedShifted: parsed.completedShifted,
          actionItems: parsed.actionItems,
          improvements: parsed.improvements,
        },
      });
      const imp = res.imported;
      const msg = `Imported "${parsed.sourceWorkbook}" — Workshop Jobs: ${imp.workshopJobs || 0}, Completed/Shifted: ${imp.completedShifted || 0}, Schedule Dates: ${imp.scheduleDates || 0}, Daily Jobs: ${imp.scheduleJobs || 0}, Welder: ${imp.welder || 0}, Forklift: ${imp.forklift || 0}, Actions: ${imp.actionItems || 0}, Improvements: ${imp.improvements || 0}.`;
      setParsed(null);
      onImported(msg);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Excel merge failed.');
    } finally {
      setImporting(false);
    }
  };

  const schedDatesCount = parsed ? Object.keys(parsed.schedules).length : 0;
  const schedJobsCount = parsed
    ? Object.values(parsed.schedules).reduce((a, s) => a + s.jobs.length, 0)
    : 0;
  const schedWeldCount = parsed
    ? Object.values(parsed.schedules).reduce((a, s) => a + s.welder.length, 0)
    : 0;
  const schedForkCount = parsed
    ? Object.values(parsed.schedules).reduce((a, s) => a + s.forklift.length, 0)
    : 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 no-print">
      <div className="w-full max-w-2xl rounded-lg border border-[#CBD5E1] bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-[#CBD5E1] bg-[#003B73] px-4 py-3 text-white">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4" />
            <h3 className="text-sm font-bold">Import Workshop Excel Workbook (.xlsx)</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 hover:bg-white/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 p-4 text-xs text-[#334155]">
          <div className="rounded border border-blue-200 bg-blue-50 p-3 text-[#003B73]">
            Supports <strong>Rotary Daily Workshop Job Status.xlsx</strong> and{' '}
            <strong>Job Schedule Dec.xlsx</strong>. Records are safely merged into SQLite without deleting
            existing workshop rows, 43-block allocations, or audit logs.
          </div>

          <input
            ref={inputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => void handleFileChange(e)}
            className="hidden"
          />

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded bg-[#003B73] px-4 py-2 text-xs font-bold text-white hover:bg-[#002855] cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" /> Select Excel Workbook
            </button>

            <label className="inline-flex items-center gap-2 text-xs">
              <span className="font-semibold">Duplicate handling:</span>
              <select
                value={mergeMode}
                onChange={(e) => setMergeMode(e.target.value as 'append' | 'upsert')}
                className="rounded border border-[#CBD5E1] px-2 py-1 text-xs"
              >
                <option value="upsert">Update matching workshop jobs (Upsert)</option>
                <option value="append">Skip matching rows (Append Only)</option>
              </select>
            </label>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded border border-red-300 bg-red-50 p-3 text-red-800">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {parsed && (
            <div className="space-y-3 rounded border border-emerald-200 bg-emerald-50 p-3">
              <div className="flex items-center gap-2 font-bold text-emerald-900">
                <CheckCircle2 className="h-4 w-4" />
                Ready to Merge: <span className="font-mono">{parsed.sourceWorkbook}</span>
              </div>
              <div className="text-[11px] text-emerald-800">
                Sheets scanned ({parsed.sheetNames.length}): {parsed.sheetNames.join(', ')}
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: 'Workshop Jobs', val: parsed.workshopJobs.length },
                  { label: 'Completed / Shifted', val: parsed.completedShifted.length },
                  { label: 'Action Items', val: parsed.actionItems.length },
                  { label: 'Improvements', val: parsed.improvements.length },
                  { label: 'Date Sheets', val: schedDatesCount },
                  { label: 'Daily Jobs', val: schedJobsCount },
                  { label: 'Welder Rows', val: schedWeldCount },
                  { label: 'Forklift Rows', val: schedForkCount },
                ].map((c) => (
                  <div key={c.label} className="rounded border border-emerald-200 bg-white px-2.5 py-2">
                    <div className="text-[10px] font-bold uppercase text-[#64748B]">{c.label}</div>
                    <div className="font-mono text-lg font-extrabold text-[#003B73]">{c.val}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-[#E2E8F0] pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-semibold text-[#334155] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={!parsed || importing || !editToken}
              onClick={() => void handleConfirmImport()}
              className="rounded bg-[#166653] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#115242] disabled:opacity-40 cursor-pointer"
            >
              {importing ? 'Merging into SQLite...' : 'Merge into Workshop Database'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
