import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Ambulance,
  BarChart3,
  Building2,
  CheckCircle2,
  ClipboardList,
  Clock,
  CloudRain,
  Filter,
  Loader2,
  MapPin,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import {
  InteractiveBarChart,
  InteractiveDonutChart,
  InteractiveHorizontalBarChart,
} from '../components/AdminCharts';
import { AdminHeatmapPanel } from '../components/AdminHeatmapPanel';
import { AdminIncidentDetail } from '../components/AdminIncidentDetail';
import {
  AdminHazardsWeatherTab,
  AdminRiskZonesTab,
} from '../components/AdminRoadManagementTabs';
import { HospitalMatchingTab } from '../components/HospitalMatchingTab';
import { RescueAdminTab } from '../components/RescueAdminTab';
import { useAuth } from '../hooks/useAuth';
import {
  fetchAdminDataset,
  updateIncidentStatusAdmin,
  type AdminDataset,
} from '../services/adminAnalyticsService';
import { formatUserFacingError } from '../services/firebase';
import type { DispatchIncident } from '../types/models';
import {
  computeAdminAnalytics,
  formatDurationMinutes,
  incidentLocationBucket,
  timestampToMs,
  type AdminFilters,
  type DataScopeFilter,
  type DateRangePreset,
} from '../utils/adminAnalytics';
import { formatCoordinates } from '../utils/geo';

type AdminTab =
  | 'overview'
  | 'emergency'
  | 'incidents'
  | 'zones'
  | 'hazards'
  | 'volunteers'
  | 'hospitals';

export const AdminDashboardPage: React.FC = () => {
  const { user, isAdmin, isEmailVerified, profileLoading } = useAuth();

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [dataset, setDataset] = useState<AdminDataset | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyIncidentId, setBusyIncidentId] = useState<string | null>(null);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string | null>(null);

  const [filters, setFilters] = useState<AdminFilters>({
    datePreset: 'all',
    customFrom: '',
    customTo: '',
    location: 'all',
    dataScope: 'all',
  });

  const loadData = useCallback(async () => {
    if (!user || !isEmailVerified || !isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const next = await fetchAdminDataset();
      setDataset(next);
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setLoading(false);
    }
  }, [user, isEmailVerified, isAdmin]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const analytics = useMemo(() => {
    if (!dataset) return null;
    return computeAdminAnalytics(dataset, filters);
  }, [dataset, filters]);

  const handleUpdateIncidentStatus = async (
    incidentId: string,
    status: 'resolved' | 'cancelled'
  ) => {
    setBusyIncidentId(incidentId);
    setError(null);
    setNotice(null);
    try {
      await updateIncidentStatusAdmin(incidentId, status);
      setNotice(`Incident ${incidentId} marked ${status}.`);
      await loadData();
    } catch (err) {
      setError(formatUserFacingError(err));
    } finally {
      setBusyIncidentId(null);
    }
  };

  const handleInspectIncident = (inc: DispatchIncident) => {
    setSelectedIncidentId(inc.incidentId);
    setActiveTab('incidents');
  };

  // RBAC Gate — block non-admins cleanly
  if (profileLoading) {
    return (
      <div className="flex min-h-[320px] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-[#0B192C]" />
      </div>
    );
  }

  if (!isAdmin || !isEmailVerified) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-red-200 bg-white p-8 text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-red-50 text-[#DC2626]">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h2 className="text-lg font-bold text-[#0B192C]">Administrator Access Required</h2>
        <p className="text-sm text-slate-600 leading-relaxed">
          The LIFE LINK Admin Dashboard is protected by Firebase Authentication and role-based access control. Your account does not currently have administrator privileges.
        </p>
        <Link
          to="/"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[#0B192C] px-5 text-sm font-semibold text-white hover:bg-[#132744]"
        >
          Return to Home
        </Link>
      </div>
    );
  }

  const selectedIncident =
    analytics?.filtered.incidents.find((i) => i.incidentId === selectedIncidentId) || null;
  const selectedResponses =
    selectedIncident && dataset
      ? dataset.responses.filter((r) => r.incidentId === selectedIncident.incidentId)
      : [];
  const selectedAmbulances =
    selectedIncident && dataset
      ? dataset.ambulances.filter((a) => a.assignedIncidentId === selectedIncident.incidentId)
      : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-bold text-[#0B192C]">Admin Command Dashboard</h2>
          <p className="text-sm text-slate-600 mt-0.5">
            Real-time road safety analytics, emergency response metrics, and platform management.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData()}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-[#0B192C] hover:bg-slate-50 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
            Refresh Data
          </button>
        </div>
      </div>

      {/* Data Transparency Banner */}
      <div className="rounded-xl border border-slate-200 bg-slate-100 px-4 py-2.5 text-xs text-slate-700 leading-relaxed">
        <strong>Live Database Statistics:</strong> Overview counts and charts are computed directly from Firestore records. Synthetic test incidents, sample hospitals, simulated ambulances, and demo risk markers are explicitly labeled <strong>DEMO DATA</strong>. Use the scope filter below to inspect live-only records.
      </div>

      {error && (
        <div role="alert" className="flex items-start gap-2.5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <AlertTriangle className="h-5 w-5 text-[#DC2626] shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div role="status" className="flex items-start gap-2.5 rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-900">
          <CheckCircle2 className="h-5 w-5 text-[#16A34A] shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {/* Global Filter Bar */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-[#0B192C]">
          <Filter className="h-4 w-4" />
          Filters
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="adm-date" className="block text-[11px] font-semibold text-slate-500 mb-1">
              Date Range
            </label>
            <select
              id="adm-date"
              value={filters.datePreset}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, datePreset: e.target.value as DateRangePreset }))
              }
              className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B192C]"
            >
              <option value="all">All Time</option>
              <option value="24h">Last 24 Hours</option>
              <option value="7d">Last 7 Days</option>
              <option value="30d">Last 30 Days</option>
              <option value="90d">Last 90 Days</option>
              <option value="custom">Custom Range</option>
            </select>
          </div>

          <div>
            <label htmlFor="adm-loc" className="block text-[11px] font-semibold text-slate-500 mb-1">
              Location Filter
            </label>
            <select
              id="adm-loc"
              value={filters.location}
              onChange={(e) => setFilters((prev) => ({ ...prev, location: e.target.value }))}
              className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B192C]"
            >
              <option value="all">All Locations</option>
              {analytics?.locations.map((loc) => (
                <option key={loc} value={loc}>
                  {loc}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="adm-scope" className="block text-[11px] font-semibold text-slate-500 mb-1">
              Data Scope
            </label>
            <select
              id="adm-scope"
              value={filters.dataScope}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, dataScope: e.target.value as DataScopeFilter }))
              }
              className="w-full min-h-[40px] rounded-xl border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B192C]"
            >
              <option value="all">All Records (Live + DEMO DATA)</option>
              <option value="live">Live / Non-Demo Only</option>
              <option value="demo">DEMO DATA Only</option>
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={() => {
                setFilters({
                  datePreset: 'all',
                  customFrom: '',
                  customTo: '',
                  location: 'all',
                  dataScope: 'all',
                });
                setSelectedCategoryFilter(null);
              }}
              className="min-h-[40px] w-full rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Reset Filters
            </button>
          </div>
        </div>

        {filters.datePreset === 'custom' && (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 pt-2 border-t border-slate-100">
            <div>
              <label htmlFor="adm-from" className="block text-[11px] font-semibold text-slate-500 mb-1">
                From Date
              </label>
              <input
                id="adm-from"
                type="date"
                value={filters.customFrom}
                onChange={(e) => setFilters((prev) => ({ ...prev, customFrom: e.target.value }))}
                className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
              />
            </div>
            <div>
              <label htmlFor="adm-to" className="block text-[11px] font-semibold text-slate-500 mb-1">
                To Date
              </label>
              <input
                id="adm-to"
                type="date"
                value={filters.customTo}
                onChange={(e) => setFilters((prev) => ({ ...prev, customTo: e.target.value }))}
                className="w-full min-h-[40px] rounded-xl border border-slate-300 px-3 text-xs"
              />
            </div>
          </div>
        )}
      </section>

      {/* 6 Overview KPI Cards */}
      {analytics && (
        <section className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <Users className="h-3.5 w-3.5" /> Registered Users
            </div>
            <div className="text-2xl font-extrabold font-mono tabular-nums text-[#0B192C]">
              {analytics.overview.totalUsers}
            </div>
            <div className="text-[10px] text-slate-400">From user registry</div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <ClipboardList className="h-3.5 w-3.5" /> Total Incidents
            </div>
            <div className="text-2xl font-extrabold font-mono tabular-nums text-[#0B192C]">
              {analytics.overview.totalIncidents}
            </div>
            <div className="text-[10px] text-slate-500">
              {analytics.overview.demoIncidents} demo / test
            </div>
          </div>

          <div className="rounded-2xl border border-red-200 bg-red-50/40 p-4 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#DC2626]">
              <Activity className="h-3.5 w-3.5" /> Active Incidents
            </div>
            <div className="text-2xl font-extrabold font-mono tabular-nums text-[#DC2626]">
              {analytics.overview.activeIncidents}
            </div>
            <div className="text-[10px] text-slate-500">Open or active now</div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <ShieldCheck className="h-3.5 w-3.5" /> Volunteers
            </div>
            <div className="text-2xl font-extrabold font-mono tabular-nums text-[#0B192C]">
              {analytics.overview.totalVolunteers}
            </div>
            <div className="text-[10px] text-[#16A34A] font-medium">
              {analytics.overview.verifiedVolunteers} verified · {analytics.overview.pendingVolunteers} pending
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <Ambulance className="h-3.5 w-3.5" /> Available Ambulances
            </div>
            <div className="text-2xl font-extrabold font-mono tabular-nums text-[#16A34A]">
              {analytics.overview.availableAmbulances}
              <span className="text-sm font-semibold text-slate-400">
                /{analytics.overview.totalAmbulances}
              </span>
            </div>
            <div className="text-[10px] text-slate-500">
              {analytics.overview.demoAmbulances} demo unit(s)
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-1">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
              <Building2 className="h-3.5 w-3.5" /> Hospitals
            </div>
            <div className="text-2xl font-extrabold font-mono tabular-nums text-[#0B192C]">
              {analytics.overview.totalHospitals}
            </div>
            <div className="text-[10px] text-slate-500">
              {analytics.overview.sampleHospitals} sample record(s)
            </div>
          </div>
        </section>
      )}

      {/* Underline Tab Bar */}
      <div className="flex border-b border-slate-200 overflow-x-auto" role="tablist">
        {(
          [
            { id: 'overview', label: 'Road Safety Analytics', icon: BarChart3 },
            { id: 'emergency', label: 'Emergency Analytics', icon: Clock },
            { id: 'incidents', label: 'Incidents', icon: ClipboardList },
            { id: 'zones', label: 'Risk Zones', icon: MapPin },
            { id: 'hazards', label: 'Hazards & Weather', icon: CloudRain },
            { id: 'volunteers', label: 'Volunteers', icon: Users },
            { id: 'hospitals', label: 'Hospitals', icon: Building2 },
          ] as { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[]
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex min-h-[44px] items-center gap-2 border-b-2 px-4 text-xs sm:text-sm font-semibold whitespace-nowrap transition ${
                activeTab === tab.id
                  ? 'border-[#0B192C] text-[#0B192C]'
                  : 'border-transparent text-slate-500 hover:text-[#0B192C]'
              }`}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {loading && !analytics ? (
        <div className="flex min-h-[260px] items-center justify-center rounded-2xl border border-slate-200 bg-white">
          <Loader2 className="h-6 w-6 animate-spin text-[#0B192C]" />
        </div>
      ) : (
        analytics &&
        dataset && (
          <>
            {/* ROAD SAFETY ANALYTICS */}
            {activeTab === 'overview' && (
              <div className="space-y-6">
                <AdminHeatmapPanel
                  heatPoints={analytics.heatPoints}
                  incidents={analytics.filtered.incidents}
                  riskZones={
                    selectedCategoryFilter
                      ? analytics.filtered.riskZones.filter(
                          (z) => z.category === selectedCategoryFilter
                        )
                      : analytics.filtered.riskZones
                  }
                  hazards={analytics.filtered.hazards}
                  ambulances={dataset.ambulances}
                  hospitals={dataset.hospitals}
                  onSelectIncident={handleInspectIncident}
                />

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <InteractiveBarChart
                    title="Incidents by Location Cluster"
                    subtitle="Rounded ~1.1 km coordinate clusters from actual incident records"
                    data={analytics.incidentsByLocation}
                    emptyMessage="No reported incidents match the active filters."
                    onSelect={(datum) =>
                      setFilters((prev) => ({
                        ...prev,
                        location: prev.location === datum.key ? 'all' : datum.key,
                      }))
                    }
                    selectedKey={filters.location !== 'all' ? filters.location : null}
                  />

                  <InteractiveHorizontalBarChart
                    title="Risk Zone Categories"
                    subtitle="Click a category to filter the heatmap above"
                    data={analytics.riskCategoryBreakdown}
                    emptyMessage="No risk zones found for the active filters."
                    selectedKey={selectedCategoryFilter}
                    onSelect={(datum) =>
                      setSelectedCategoryFilter((prev) => (prev === datum.key ? null : datum.key))
                    }
                  />

                  <InteractiveDonutChart
                    title="Reported Road Hazards"
                    subtitle="Status distribution across submitted road hazard reports"
                    data={analytics.hazardStatusBreakdown}
                    centerValue={String(analytics.filtered.hazards.length)}
                    centerLabel="Hazards"
                    emptyMessage="No road hazard reports recorded yet."
                  />

                  <InteractiveDonutChart
                    title="Weather-Related Risk Reports"
                    subtitle="Severity breakdown of logged weather driving advisories"
                    data={analytics.weatherRiskBreakdown}
                    centerValue={String(analytics.filtered.weatherReports.length)}
                    centerLabel="Reports"
                    emptyMessage="No weather-related risk reports logged yet."
                  />
                </div>
              </div>
            )}

            {/* EMERGENCY ANALYTICS */}
            {activeTab === 'emergency' && (
              <div className="space-y-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1">
                    <div className="text-xs font-semibold text-slate-500">
                      Avg Volunteer Response Time
                    </div>
                    <div className="text-2xl font-extrabold font-mono tabular-nums text-[#0B192C]">
                      {formatDurationMinutes(analytics.emergency.avgResponseMinutes)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Based on {analytics.emergency.respondedCount} response(s)
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1">
                    <div className="text-xs font-semibold text-slate-500">
                      Volunteer Acceptance Rate
                    </div>
                    <div className="text-2xl font-extrabold font-mono tabular-nums text-[#16A34A]">
                      {analytics.emergency.acceptanceRatePct !== null
                        ? `${analytics.emergency.acceptanceRatePct}%`
                        : 'No data yet'}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {analytics.emergency.acceptedCount} accepted · {analytics.emergency.declinedCount} declined
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1">
                    <div className="text-xs font-semibold text-slate-500">
                      Avg Ambulance Arrival Time
                    </div>
                    <div className="text-2xl font-extrabold font-mono tabular-nums text-[#0B192C]">
                      {formatDurationMinutes(analytics.emergency.avgAmbulanceArrivalMinutes)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      {analytics.emergency.ambulanceArrivalsCount > 0
                        ? `From ${analytics.emergency.ambulanceArrivalsCount} logged arrival(s)`
                        : analytics.emergency.avgAmbulanceEtaMinutes !== null
                        ? `Active ETA avg ~${Math.round(analytics.emergency.avgAmbulanceEtaMinutes)} min`
                        : 'No completed arrivals logged yet'}
                    </div>
                  </div>

                  <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-1">
                    <div className="text-xs font-semibold text-slate-500">
                      Avg Incident Resolution Time
                    </div>
                    <div className="text-2xl font-extrabold font-mono tabular-nums text-[#0B192C]">
                      {formatDurationMinutes(analytics.emergency.avgResolutionMinutes)}
                    </div>
                    <div className="text-[11px] text-slate-500">
                      Resolved &amp; cancelled incidents
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
                  <InteractiveDonutChart
                    title="Ambulance Assignment Status"
                    subtitle="Current availability across fleet units"
                    data={analytics.emergency.ambulanceAvailabilityChart}
                    centerValue={String(analytics.overview.totalAmbulances)}
                    centerLabel="Units"
                    emptyMessage="No ambulance units registered yet."
                  />

                  <InteractiveDonutChart
                    title="Ambulance Request Decisions"
                    subtitle="Accept vs reject status of dispatch requests"
                    data={analytics.emergency.ambulanceRequestChart}
                    centerValue={String(analytics.overview.totalAmbulances)}
                    centerLabel="Units"
                    emptyMessage="No ambulance request data yet."
                  />

                  <InteractiveDonutChart
                    title="Hospital Arrival Status"
                    subtitle="Transfers linked to a destination hospital"
                    data={analytics.emergency.hospitalArrivalChart}
                    centerValue={String(analytics.overview.totalAmbulances)}
                    centerLabel="Transfers"
                    emptyMessage="No hospital transfer status recorded yet."
                  />
                </div>
              </div>
            )}

            {/* INCIDENTS REVIEW */}
            {activeTab === 'incidents' && (
              <div className="space-y-5">
                {selectedIncident && (
                  <AdminIncidentDetail
                    incident={selectedIncident}
                    responses={selectedResponses}
                    linkedAmbulances={selectedAmbulances}
                    busy={busyIncidentId === selectedIncident.incidentId}
                    onClose={() => setSelectedIncidentId(null)}
                    onUpdateStatus={(id, status) => void handleUpdateIncidentStatus(id, status)}
                  />
                )}

                <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                  {analytics.filtered.incidents.length === 0 ? (
                    <div className="p-8 text-center text-sm text-slate-500">
                      No emergency incidents match the selected filters.
                    </div>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                        <tr>
                          <th className="px-4 py-3 font-semibold">Incident</th>
                          <th className="px-4 py-3 font-semibold">Status</th>
                          <th className="px-4 py-3 font-semibold">Source</th>
                          <th className="px-4 py-3 font-semibold">Location Cluster</th>
                          <th className="px-4 py-3 font-semibold">Time</th>
                          <th className="px-4 py-3 font-semibold text-right">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {analytics.filtered.incidents.map((inc) => {
                          const ms = timestampToMs(inc.createdAt);
                          const isOpen = inc.status === 'open' || inc.status === 'active';
                          return (
                            <tr key={inc.incidentId} className="hover:bg-slate-50/70">
                              <td className="px-4 py-3">
                                <div className="font-mono font-bold text-[#0B192C]">
                                  {inc.incidentId.slice(0, 14)}
                                </div>
                                {inc.isTestEvent && (
                                  <span className="text-[10px] font-bold text-[#A16207]">
                                    DEMO DATA / TEST
                                  </span>
                                )}
                              </td>
                              <td className="px-4 py-3 font-bold uppercase whitespace-nowrap">
                                <span className={isOpen ? 'text-[#DC2626]' : 'text-[#16A34A]'}>
                                  {inc.status}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                                {inc.triggerSource.replace(/_/g, ' ')}
                              </td>
                              <td className="px-4 py-3 font-mono tabular-nums text-slate-600 whitespace-nowrap">
                                <span title={formatCoordinates(inc.lat, inc.lng)}>
                                  {incidentLocationBucket(inc.lat, inc.lng)}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-slate-500 whitespace-nowrap">
                                {ms ? new Date(ms).toLocaleString() : 'Pending'}
                              </td>
                              <td className="px-4 py-3 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => setSelectedIncidentId(inc.incidentId)}
                                  className="min-h-[32px] rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-[#0B192C] hover:bg-slate-50"
                                >
                                  Review
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}

            {/* RISK ZONES MANAGEMENT */}
            {activeTab === 'zones' && (
              <AdminRiskZonesTab riskZones={analytics.filtered.riskZones} onRefresh={loadData} />
            )}

            {/* HAZARDS & WEATHER REPORTS */}
            {activeTab === 'hazards' && (
              <AdminHazardsWeatherTab
                hazards={analytics.filtered.hazards}
                weatherReports={analytics.filtered.weatherReports}
                onRefresh={loadData}
              />
            )}

            {/* VOLUNTEER MANAGEMENT */}
            {activeTab === 'volunteers' && <RescueAdminTab />}

            {/* HOSPITAL MANAGEMENT */}
            {activeTab === 'hospitals' && (
              <HospitalMatchingTab
                hospitals={dataset.hospitals}
                selectedHospitalId={null}
                onSelectHospitalDestination={() => setActiveTab('emergency')}
                originLat={null}
                originLng={null}
              />
            )}
          </>
        )
      )}
    </div>
  );
};
