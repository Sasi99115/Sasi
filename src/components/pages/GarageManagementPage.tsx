import React, { useCallback, useEffect, useState } from 'react';
import {
  CarFront,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  Filter,
  Fuel,
  Loader2,
  PlusCircle,
  RefreshCw,
  Search,
  Settings2,
  ShieldCheck,
  Truck,
  Wrench,
} from 'lucide-react';
import type {
  AppRoute,
  AuthSession,
  GarageChangeSession,
  GarageDashboardKpis,
  GarageEquipmentRow,
  GaragePendingIntegrationRow,
  GarageRequestRow,
  GarageRequestType,
  GarageTechnicianRow,
  GarageVendorRow,
} from '../../types/rotary';
import { GarageHero3D } from '../garage/GarageHero3D';
import { GarageChangeAuthModal } from '../garage/GarageChangeAuthModal';
import { GarageRequestForm } from '../garage/GarageRequestForm';
import { GarageApprovalDashboard } from '../garage/GarageApprovalDashboard';
import { GarageEngineerDashboard } from '../garage/GarageEngineerDashboard';
import { GarageRequestDetailModal } from '../garage/GarageRequestDetailModal';
import { GarageTrackRequestBar } from '../garage/GarageTrackRequestBar';
import {
  GARAGE_REQUEST_TYPE_META,
  GARAGE_STATUS_META,
  formatGarageDate,
  getGarageStatusBadge,
} from '../garage/garageConstants';

interface GarageManagementPageProps {
  authSession: AuthSession;
  onNavigate: (route: AppRoute, search?: string) => void;
}

type GarageTab = 'dashboard' | 'new_request' | 'track' | 'approvals' | 'engineer' | 'pending';

const EMPTY_KPIS: GarageDashboardKpis = {
  totalRequests: 0,
  gerCount: 0,
  imaCount: 0,
  vrrCount: 0,
  flrCount: 0,
  atrCount: 0,
  pendingApprovals: 0,
  approvedRequests: 0,
  underExecution: 0,
  completedRequests: 0,
  rejectedRequests: 0,
  awaitingGarageEngineer: 0,
};

export const GarageManagementPage: React.FC<GarageManagementPageProps> = ({
  authSession,
  onNavigate,
}) => {
  const isAdmin = authSession.role === 'ADMINISTRATOR';
  const [mode, setMode] = useState<'DISPLAY' | 'CHANGE'>('DISPLAY');
  // Strictly held in React memory (never persisted in localStorage)
  const [changeSession, setChangeSession] = useState<GarageChangeSession | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);

  const [activeTab, setActiveTab] = useState<GarageTab>('dashboard');
  const [formType, setFormType] = useState<GarageRequestType | null>(null);
  const [trackSeedQuery, setTrackSeedQuery] = useState('');
  const [lastCreatedNo, setLastCreatedNo] = useState<string | null>(null);

  const [equipmentMaster, setEquipmentMaster] = useState<GarageEquipmentRow[]>([]);
  const [vendors, setVendors] = useState<GarageVendorRow[]>([]);
  const [technicians, setTechnicians] = useState<GarageTechnicianRow[]>([]);
  const [pendingIntegrations, setPendingIntegrations] = useState<GaragePendingIntegrationRow[]>([]);
  const [kpis, setKpis] = useState<GarageDashboardKpis>(EMPTY_KPIS);
  const [eqStats, setEqStats] = useState<{ total: number; available: number; underBreakdown: number }>({
    total: 0,
    available: 0,
    underBreakdown: 0,
  });
  const [requests, setRequests] = useState<GarageRequestRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);

  // Filters
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  const [searchQ, setSearchQ] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reqTypeFilter, setReqTypeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [requestedByFilter, setRequestedByFilter] = useState('');
  const [roNameFilter, setRoNameFilter] = useState('');
  const [approvedByFilter, setApprovedByFilter] = useState('');
  const [unitFilter, setUnitFilter] = useState('');
  const [equipmentFilter, setEquipmentFilter] = useState('');
  const [vehicleFilter, setVehicleFilter] = useState('');
  const [engineerFilter, setEngineerFilter] = useState('');
  const [technicianFilter, setTechnicianFilter] = useState('');
  const [vendorFilter, setVendorFilter] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const headers = { Authorization: `Bearer ${authSession.token}` };
      const dashQs = new URLSearchParams();
      if (startDate) dashQs.set('startDate', startDate);
      if (endDate) dashQs.set('endDate', endDate);
      if (reqTypeFilter !== 'ALL') dashQs.set('requestType', reqTypeFilter);
      if (statusFilter !== 'ALL') dashQs.set('status', statusFilter);

      const listQs = new URLSearchParams();
      if (reqTypeFilter !== 'ALL') listQs.set('requestType', reqTypeFilter);
      if (statusFilter !== 'ALL') listQs.set('status', statusFilter);
      if (startDate) listQs.set('startDate', startDate);
      if (endDate) listQs.set('endDate', endDate);
      if (searchQ.trim()) listQs.set('q', searchQ.trim());
      if (requestedByFilter.trim()) listQs.set('requestedBy', requestedByFilter.trim());
      if (roNameFilter.trim()) listQs.set('roName', roNameFilter.trim());
      if (approvedByFilter.trim()) listQs.set('approvedBy', approvedByFilter.trim());
      if (unitFilter.trim()) listQs.set('unit', unitFilter.trim());
      if (equipmentFilter.trim()) listQs.set('equipment', equipmentFilter.trim());
      if (vehicleFilter.trim()) listQs.set('vehicle', vehicleFilter.trim());
      if (engineerFilter.trim()) listQs.set('engineer', engineerFilter.trim());
      if (technicianFilter.trim()) listQs.set('technician', technicianFilter.trim());
      if (vendorFilter.trim()) listQs.set('vendor', vendorFilter.trim());

      const [mRes, dRes, rRes] = await Promise.all([
        fetch('/api/garage/masters', { headers }),
        fetch(`/api/garage/dashboard?${dashQs.toString()}`, { headers }),
        fetch(`/api/garage/requests?${listQs.toString()}`, { headers }),
      ]);
      if (!mRes.ok || !dRes.ok || !rRes.ok) {
        throw new Error('Unable to load Garage Management (GERS) records.');
      }
      const mData = await mRes.json();
      const dData = await dRes.json();
      const rData = await rRes.json();

      setEquipmentMaster(mData.equipment || []);
      setVendors(mData.vendors || []);
      setTechnicians(mData.technicians || []);
      setPendingIntegrations(mData.pendingIntegrations || []);
      setKpis(dData.kpis || EMPTY_KPIS);
      setEqStats(dData.equipmentStats || { total: 0, available: 0, underBreakdown: 0 });
      setRequests(rData.rows || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load Garage data.');
    } finally {
      setLoading(false);
    }
  }, [
    authSession.token,
    startDate,
    endDate,
    reqTypeFilter,
    statusFilter,
    searchQ,
    requestedByFilter,
    roNameFilter,
    approvedByFilter,
    unitFilter,
    equipmentFilter,
    vehicleFilter,
    engineerFilter,
    technicianFilter,
    vendorFilter,
  ]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleRequestChange = () => {
    if (changeSession) {
      setMode('CHANGE');
    } else {
      setShowAuthModal(true);
    }
  };

  const handleLogoutChange = async () => {
    const tok = changeSession?.changeToken;
    setChangeSession(null);
    setMode('DISPLAY');
    if (tok) {
      try {
        await fetch('/api/garage/auth/logout', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${authSession.token}`,
            'X-Garage-Change-Token': tok,
          },
        });
      } catch {
        // Already cleared client-side
      }
    }
    setToast('Garage Incharge session ended. Returned to DISPLAY mode.');
  };

  const clearAllFilters = () => {
    setSearchQ('');
    setStartDate('');
    setEndDate('');
    setReqTypeFilter('ALL');
    setStatusFilter('ALL');
    setRequestedByFilter('');
    setRoNameFilter('');
    setApprovedByFilter('');
    setUnitFilter('');
    setEquipmentFilter('');
    setVehicleFilter('');
    setEngineerFilter('');
    setTechnicianFilter('');
    setVendorFilter('');
  };

  const kpiCards = [
    { label: 'Total Requests', value: kpis.totalRequests, cls: 'border-[#003B73] text-[#003B73]' },
    { label: 'GER Requests', value: kpis.gerCount, cls: 'border-blue-600 text-blue-900' },
    { label: 'IMA Requests', value: kpis.imaCount, cls: 'border-teal-600 text-teal-900' },
    { label: 'VRR Requests', value: kpis.vrrCount, cls: 'border-amber-600 text-amber-900' },
    { label: 'FLR Requests', value: kpis.flrCount, cls: 'border-indigo-600 text-indigo-900' },
    { label: 'ATR (Pending Integration)', value: kpis.atrCount, cls: 'border-slate-500 text-slate-700' },
    { label: 'Pending Approvals', value: kpis.pendingApprovals, cls: 'border-amber-500 text-amber-900' },
    { label: 'Approved Requests', value: kpis.approvedRequests, cls: 'border-sky-600 text-sky-900' },
    { label: 'Under Execution', value: kpis.underExecution, cls: 'border-indigo-500 text-indigo-900' },
    { label: 'Completed / Closed', value: kpis.completedRequests, cls: 'border-emerald-600 text-emerald-900' },
    { label: 'Rejected', value: kpis.rejectedRequests, cls: 'border-rose-600 text-rose-900' },
    { label: 'Awaiting Garage Engineer', value: kpis.awaitingGarageEngineer, cls: 'border-purple-600 text-purple-900' },
  ];

  return (
    <div className="mx-auto w-full max-w-[1440px] space-y-4 px-4 py-5 sm:px-6">
      <GarageHero3D
        mode={mode}
        changeSession={changeSession}
        onSelectDisplay={() => setMode('DISPLAY')}
        onRequestChange={handleRequestChange}
        onLogoutChange={() => void handleLogoutChange()}
        onPickRequestType={(type) => {
          setFormType(type);
          setActiveTab('new_request');
        }}
      />

      {toast && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900">
          <span className="flex flex-wrap items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{toast}</span>
            {lastCreatedNo && (
              <button
                type="button"
                onClick={() => {
                  setTrackSeedQuery(lastCreatedNo);
                  setActiveTab('track');
                }}
                className="cursor-pointer rounded bg-[#003B73] px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-[#002855]"
              >
                Track {lastCreatedNo}
              </button>
            )}
          </span>
          <button
            type="button"
            onClick={() => {
              setToast(null);
              setLastCreatedNo(null);
            }}
            className="cursor-pointer underline"
          >
            Dismiss
          </button>
        </div>
      )}

      {error && (
        <div className="rounded border border-red-300 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-900">
          {error}
        </div>
      )}

      {/* Primary Module Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#CBD5E1] pb-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { key: 'dashboard', label: 'Dashboard & Register', icon: ClipboardList },
            { key: 'new_request', label: 'New Request', icon: PlusCircle },
            { key: 'track', label: 'Track Request', icon: Search },
            { key: 'approvals', label: `RO / RVO Approval (${kpis.pendingApprovals})`, icon: ShieldCheck },
            { key: 'engineer', label: 'Garage Engineer & Tech', icon: Wrench },
            { key: 'pending', label: `Pending Integrations (${pendingIntegrations.length})`, icon: Settings2 },
          ].map((t) => {
            const Icon = t.icon;
            const active = activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => {
                  setActiveTab(t.key as GarageTab);
                  if (t.key === 'new_request') {
                    setFormType(null);
                  }
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-3.5 py-2 text-xs font-extrabold uppercase tracking-wider transition-colors ${
                  active
                    ? 'border-[#003B73] bg-[#003B73] text-white'
                    : 'border-[#CBD5E1] bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadData()}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-bold text-[#003B73] hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
          {authSession.role === 'ADMINISTRATOR' && (
            <button
              type="button"
              onClick={() => onNavigate('/audit')}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-[#CBD5E1] bg-white px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-50"
            >
              <Settings2 className="h-3.5 w-3.5" />
              Garage Admin
            </button>
          )}
        </div>
      </div>

      {/* TAB 1: DASHBOARD & REGISTER */}
      {activeTab === 'dashboard' && (
        <div className="space-y-4">
          {/* 12 KPI Cards */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {kpiCards.map((c) => (
              <div
                key={c.label}
                className={`rounded-lg border-l-4 bg-white p-3 shadow-xs border-y border-r border-y-slate-200 border-r-slate-200 ${c.cls}`}
              >
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{c.label}</div>
                <div className="mt-1 font-mono text-2xl font-extrabold tabular-nums">{c.value}</div>
              </div>
            ))}
          </div>

          {/* Equipment Availability Summary */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#CBD5E1] bg-white px-4 py-2.5 text-xs">
            <div className="font-bold text-[#003B73]">
              Garage Equipment Master Status: <span className="font-mono">{eqStats.total}</span> Total Equipment ·{' '}
              <span className="text-emerald-800 font-mono">{eqStats.available}</span> Available ·{' '}
              <span className="text-rose-700 font-mono">{eqStats.underBreakdown}</span> Under Breakdown / Out of Service
            </div>
            <div className="text-[11px] font-semibold text-amber-900">
              Approval Authority Configuration: <strong>ADMIN IS WORKING ON IT</strong> (Grade D+ GER/IMA/VRR/FLR · Grade F+ ATR)
            </div>
          </div>

          {/* Filter Panel */}
          <div className="portal-card overflow-hidden bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wider text-[#003B73]">
                <Filter className="h-3.5 w-3.5" />
                Request Register Filters
              </span>
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setShowAdvancedFilters((p) => !p)}
                  className="cursor-pointer font-bold text-[#003B73] hover:underline"
                >
                  {showAdvancedFilters ? 'Hide Advanced Filters' : 'All 11 Register Filters'}
                </button>
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="cursor-pointer font-semibold text-slate-600 hover:text-slate-900"
                >
                  Reset
                </button>
              </div>
            </div>
            <div className="space-y-3 p-3 text-xs">
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
                <div className="relative lg:col-span-2">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder="Search Request No., requester, unit, equipment, RIN..."
                    className="w-full rounded border border-[#CBD5E1] py-1.5 pl-8 pr-2.5"
                  />
                </div>
                <select value={reqTypeFilter} onChange={(e) => setReqTypeFilter(e.target.value)} className="rounded border border-[#CBD5E1] px-2.5 py-1.5 font-semibold">
                  <option value="ALL">All Categories</option>
                  <option value="GER">GER — Equipment</option>
                  <option value="IMA">IMA — Inspection / Maint.</option>
                  <option value="VRR">VRR — Vehicle Repair</option>
                  <option value="FLR">FLR — Fuel / Lubricant</option>
                  <option value="ATR">ATR — Adhoc Taxi</option>
                </select>
                <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="rounded border border-[#CBD5E1] px-2.5 py-1.5 font-semibold">
                  <option value="ALL">All Statuses</option>
                  {Object.entries(GARAGE_STATUS_META).map(([key, meta]) => (
                    <option key={key} value={key}>{meta.label}</option>
                  ))}
                </select>
                <div className="flex items-center gap-1.5">
                  <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="w-full rounded border border-[#CBD5E1] px-2 py-1.5" />
                  <span className="text-slate-400">–</span>
                  <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="w-full rounded border border-[#CBD5E1] px-2 py-1.5" />
                </div>
              </div>

              {showAdvancedFilters && (
                <div className="grid grid-cols-2 gap-2 border-t border-slate-200 pt-3 sm:grid-cols-3 lg:grid-cols-5">
                  <input value={requestedByFilter} onChange={(e) => setRequestedByFilter(e.target.value)} placeholder="Requested By (Name)" className="rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                  <input value={roNameFilter} onChange={(e) => setRoNameFilter(e.target.value)} placeholder="RO Name" className="rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                  <input value={approvedByFilter} onChange={(e) => setApprovedByFilter(e.target.value)} placeholder="Approved By (Name)" className="rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                  <input value={unitFilter} onChange={(e) => setUnitFilter(e.target.value)} placeholder="Unit" className="rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                  <input value={equipmentFilter} onChange={(e) => setEquipmentFilter(e.target.value)} placeholder="Equipment Name" className="rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                  <input value={vehicleFilter} onChange={(e) => setVehicleFilter(e.target.value)} placeholder="Vehicle RIN / No." className="rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                  <input value={engineerFilter} onChange={(e) => setEngineerFilter(e.target.value)} placeholder="Garage Engineer" className="rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                  <input value={technicianFilter} onChange={(e) => setTechnicianFilter(e.target.value)} placeholder="Garage Technician" className="rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                  <input value={vendorFilter} onChange={(e) => setVendorFilter(e.target.value)} placeholder="Vendor" className="rounded border border-[#CBD5E1] px-2.5 py-1.5" />
                </div>
              )}
            </div>
          </div>

          {/* 13-Column Request Register */}
          <div className="portal-card overflow-hidden bg-white">
            <div className="card-hdr-blue flex items-center justify-between px-4 py-2.5 text-white">
              <span className="text-xs font-bold uppercase tracking-wider">
                Garage Request Register ({requests.length} records)
              </span>
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 text-left text-[11px] text-[#003B73]">
                    <th className="border border-[#CBD5E1] p-2">Service Request No.</th>
                    <th className="border border-[#CBD5E1] p-2">Category</th>
                    <th className="border border-[#CBD5E1] p-2">Date</th>
                    <th className="border border-[#CBD5E1] p-2">Requested By</th>
                    <th className="border border-[#CBD5E1] p-2">Unit / Location</th>
                    <th className="border border-[#CBD5E1] p-2">Equipment / Vehicle</th>
                    <th className="border border-[#CBD5E1] p-2">Job Description</th>
                    <th className="border border-[#CBD5E1] p-2">From – To</th>
                    <th className="border border-[#CBD5E1] p-2">RO / Approved By</th>
                    <th className="border border-[#CBD5E1] p-2">Garage Engineer</th>
                    <th className="border border-[#CBD5E1] p-2">Technician / Vendor</th>
                    <th className="border border-[#CBD5E1] p-2">Status</th>
                    <th className="border border-[#CBD5E1] p-2">Remarks</th>
                  </tr>
                </thead>
                <tbody>
                  {requests.length === 0 ? (
                    <tr>
                      <td colSpan={13} className="p-8 text-center text-slate-500">
                        No Garage requests recorded yet matching these filters. Use <strong>New Request</strong> to submit a GER, IMA, VRR, or FLR request.
                      </td>
                    </tr>
                  ) : (
                    requests.map((r) => {
                      const badge = getGarageStatusBadge(r.status);
                      return (
                        <tr key={r.id} className="hover:bg-blue-50/40 align-top">
                          <td className="border border-[#CBD5E1] p-2 whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setDetailId(r.id)}
                              className="cursor-pointer font-mono font-extrabold text-[#003B73] hover:text-[#D9232E] hover:underline"
                            >
                              {r.request_no}
                            </button>
                          </td>
                          <td className="border border-[#CBD5E1] p-2 font-mono font-bold">{r.request_type}</td>
                          <td className="border border-[#CBD5E1] p-2 whitespace-nowrap">{formatGarageDate(r.request_date)}</td>
                          <td className="border border-[#CBD5E1] p-2 font-semibold">{r.requested_by_name}</td>
                          <td className="border border-[#CBD5E1] p-2">
                            <div className="font-semibold">{r.unit}</div>
                            <div className="text-[10px] text-slate-500">{r.report_location}</div>
                          </td>
                          <td className="border border-[#CBD5E1] p-2 text-[11px]">
                            {r.equipment_name || r.vehicle_rin_no || '—'}
                            {r.is_crane_30t_plus === 1 && (
                              <span className="ml-1 rounded bg-purple-100 px-1 text-[9px] font-bold text-purple-900">30T+</span>
                            )}
                          </td>
                          <td className="max-w-[200px] border border-[#CBD5E1] p-2 text-[11px]">{r.job_description}</td>
                          <td className="border border-[#CBD5E1] p-2 whitespace-nowrap text-[11px]">
                            {formatGarageDate(r.from_date)} – {formatGarageDate(r.to_date)}
                          </td>
                          <td className="border border-[#CBD5E1] p-2 text-[11px]">
                            <div>RO: {r.ro_name || '—'}</div>
                            <div className="text-emerald-800 font-semibold">{r.approved_by_name || '—'}</div>
                          </td>
                          <td className="border border-[#CBD5E1] p-2 text-[11px]">{r.garage_engineer_name || '—'}</td>
                          <td className="border border-[#CBD5E1] p-2 text-[11px]">
                            {r.garage_technician_name || r.vrr_vendor_name || '—'}
                          </td>
                          <td className="border border-[#CBD5E1] p-2">
                            <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${badge.cls}`}>
                              {badge.label}
                            </span>
                          </td>
                          <td className="max-w-[160px] border border-[#CBD5E1] p-2 text-[11px] text-slate-600">
                            {r.rejection_reason || r.schedule_remarks || r.remarks || '—'}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: NEW REQUEST (Selection cards first — open only ONE selected form) */}
      {activeTab === 'new_request' && (
        formType === null ? (
          <div className="portal-card bg-white p-5">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold uppercase tracking-wide text-[#003B73]">
                  Select a Garage Request Type
                </h3>
                <p className="mt-0.5 text-xs text-slate-600">
                  Choose one category below to open only that request form. All other forms remain hidden.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('dashboard')}
                className="cursor-pointer rounded border border-[#CBD5E1] bg-slate-50 px-3 py-1.5 text-xs font-bold text-[#003B73] hover:bg-slate-100"
              >
                Back to Dashboard
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {(['GER', 'IMA', 'VRR', 'FLR', 'ATR'] as GarageRequestType[]).map((code) => {
                const meta = GARAGE_REQUEST_TYPE_META[code];
                const CardIcon =
                  code === 'GER'
                    ? Truck
                    : code === 'IMA'
                      ? ClipboardCheck
                      : code === 'VRR'
                        ? Wrench
                        : code === 'FLR'
                          ? Fuel
                          : CarFront;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setFormType(code)}
                    className="flex cursor-pointer flex-col items-start rounded-lg border border-[#CBD5E1] bg-slate-50 p-4 text-left transition-colors hover:border-[#003B73] hover:bg-blue-50/60"
                  >
                    <div className="flex w-full items-center justify-between">
                      <span className="font-mono text-sm font-extrabold text-[#003B73]">{code}</span>
                      <CardIcon className="h-4 w-4 text-[#003B73]" />
                    </div>
                    <div className="mt-1.5 text-xs font-extrabold text-slate-900">{meta.label}</div>
                    <p className="mt-1 text-[11px] text-slate-600">{meta.shortDesc}</p>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <GarageRequestForm
            key={formType}
            portalToken={authSession.token}
            equipmentMaster={equipmentMaster}
            initialType={formType}
            onClose={() => setFormType(null)}
            onSubmitted={(created) => {
              setLastCreatedNo(created.request_no);
              setToast(`Service Request submitted — Request No: ${created.request_no} (${created.request_type}).`);
              setFormType(null);
              setActiveTab('dashboard');
              void loadData();
            }}
          />
        )
      )}

      {/* TAB: TRACK REQUEST */}
      {activeTab === 'track' && (
        <GarageTrackRequestBar
          key={trackSeedQuery || 'track-all'}
          portalToken={authSession.token}
          requests={requests}
          initialQuery={trackSeedQuery}
          onViewDetail={(id) => setDetailId(id)}
        />
      )}

      {/* TAB 3: RO / RVO APPROVAL */}
      {activeTab === 'approvals' && (
        <GarageApprovalDashboard
          portalToken={authSession.token}
          isAdmin={isAdmin}
          changeSession={changeSession}
          requests={requests}
          onRequireChangeAuth={handleRequestChange}
          onViewDetail={(id) => setDetailId(id)}
          onRefresh={() => void loadData()}
        />
      )}

      {/* TAB 4: GARAGE ENGINEER & TECHNICIAN */}
      {activeTab === 'engineer' && (
        <GarageEngineerDashboard
          portalToken={authSession.token}
          isAdmin={isAdmin}
          changeSession={changeSession}
          requests={requests}
          equipmentMaster={equipmentMaster}
          technicians={technicians}
          vendors={vendors}
          onRequireChangeAuth={handleRequestChange}
          onViewDetail={(id) => setDetailId(id)}
          onRefresh={() => void loadData()}
        />
      )}

      {/* TAB 5: PENDING INTEGRATIONS */}
      {activeTab === 'pending' && (
        <div className="space-y-3">
          {pendingIntegrations.map((p) => (
            <div key={p.id} className="portal-card bg-white p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-extrabold text-[#003B73]">{p.feature_name}</h3>
                  <p className="mt-1 text-xs text-slate-600">{p.reason_pending}</p>
                  {p.admin_remarks && (
                    <p className="mt-1 text-[11px] font-semibold text-slate-700">
                      Admin Remarks: {p.admin_remarks}
                    </p>
                  )}
                </div>
                <span className="rounded border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-900">
                  {p.current_status}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {showAuthModal && (
        <GarageChangeAuthModal
          portalToken={authSession.token}
          onSuccess={(session) => {
            setChangeSession(session);
            setMode('CHANGE');
            setShowAuthModal(false);
            setToast(`GARAGE INCHARGE – AUTHORISED ACCESS unlocked (${session.loginId}).`);
          }}
          onCancel={() => setShowAuthModal(false)}
        />
      )}

      {detailId !== null && (
        <GarageRequestDetailModal
          portalToken={authSession.token}
          requestId={detailId}
          onClose={() => setDetailId(null)}
        />
      )}
    </div>
  );
};
