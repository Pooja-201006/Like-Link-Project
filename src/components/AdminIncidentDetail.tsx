import React from 'react';
import { CheckCircle2, Loader2, MapPin, ShieldCheck, X, XCircle } from 'lucide-react';
import { RESPONSE_STATUS_META } from '../services/rescueMeshService';
import type { AmbulanceUnit, DispatchIncident, DispatchResponse } from '../types/models';
import { formatDurationMinutes, timestampToMs } from '../utils/adminAnalytics';
import { formatCoordinates, formatDistance } from '../utils/geo';

interface AdminIncidentDetailProps {
  incident: DispatchIncident;
  responses: DispatchResponse[];
  linkedAmbulances: AmbulanceUnit[];
  busy: boolean;
  onClose: () => void;
  onUpdateStatus: (incidentId: string, status: 'resolved' | 'cancelled') => void;
}

export const AdminIncidentDetail: React.FC<AdminIncidentDetailProps> = ({
  incident,
  responses,
  linkedAmbulances,
  busy,
  onClose,
  onUpdateStatus,
}) => {
  const createdMs = timestampToMs(incident.createdAt);
  const resolvedMs = timestampToMs(incident.resolvedAt);
  const resolutionMinutes =
    createdMs !== null && resolvedMs !== null && resolvedMs >= createdMs
      ? (resolvedMs - createdMs) / 60000
      : null;

  const isOpen = incident.status === 'open' || incident.status === 'active';

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 space-y-5 shadow-xs">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-4">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="text-base font-bold text-[#0B192C]">Incident Review</h3>
            <span
              className={`text-xs font-bold uppercase ${
                isOpen ? 'text-[#DC2626]' : 'text-[#16A34A]'
              }`}
            >
              {incident.status}
            </span>
            {incident.isTestEvent && (
              <span className="text-[11px] font-bold text-[#A16207]">DEMO DATA / TEST</span>
            )}
          </div>
          <p className="text-xs font-mono text-slate-500 truncate">ID: {incident.incidentId}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close incident details"
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 shrink-0"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-0.5">
          <div className="text-slate-500 font-medium">Trigger Source</div>
          <div className="font-bold text-[#0B192C]">
            {incident.triggerSource.replace(/_/g, ' ')}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-0.5">
          <div className="text-slate-500 font-medium flex items-center gap-1">
            <MapPin className="h-3.5 w-3.5" /> Coordinates
          </div>
          <div className="font-mono tabular-nums font-bold text-[#0B192C]">
            {formatCoordinates(incident.lat, incident.lng)}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-0.5">
          <div className="text-slate-500 font-medium">Resolution Time</div>
          <div className="font-mono tabular-nums font-bold text-[#0B192C]">
            {formatDurationMinutes(resolutionMinutes)}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs text-slate-600">
        <div>
          <span className="font-semibold text-slate-700">Created:</span>{' '}
          <span className="font-mono">
            {createdMs ? new Date(createdMs).toLocaleString() : 'Pending'}
          </span>
        </div>
        <div>
          <span className="font-semibold text-slate-700">FCM Push Status:</span>{' '}
          <span className="font-mono">{incident.fcmStatus}</span>
        </div>
        <div>
          <span className="font-semibold text-slate-700">Dispatch Radius:</span>{' '}
          <span className="font-mono tabular-nums">{incident.radiusKm} km</span>
        </div>
        <div>
          <span className="font-semibold text-slate-700">Linked Medical Info:</span>{' '}
          <span>Protected (excluded from dispatch)</span>
        </div>
      </div>

      {/* Volunteer Responses */}
      <div className="space-y-2.5">
        <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
          Volunteer Responses ({responses.length})
        </h4>
        {responses.length === 0 ? (
          <p className="text-xs text-slate-500 rounded-xl border border-dashed border-slate-200 p-3">
            No verified volunteer responses recorded for this incident.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {responses.map((r) => {
              const meta = RESPONSE_STATUS_META[r.status];
              const start = timestampToMs(r.createdAt);
              const end = timestampToMs(r.updatedAt);
              const respMin =
                r.status !== 'request_received' && start && end && end >= start
                  ? (end - start) / 60000
                  : null;
              return (
                <li key={r.responseId} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-1.5 font-bold text-[#0B192C]">
                      <ShieldCheck className="h-3.5 w-3.5 text-[#16A34A] shrink-0" />
                      <span>{r.volunteerName}</span>
                      {r.isTestVolunteer && (
                        <span className="text-[10px] font-bold text-[#A16207]">DEMO</span>
                      )}
                    </div>
                    <div className="text-slate-500">
                      {r.trainingLabel} · <span className="font-mono tabular-nums">{formatDistance(r.distanceKm)}</span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`font-semibold ${meta.textClass}`}>{meta.label}</div>
                    {respMin !== null && (
                      <div className="text-[11px] font-mono tabular-nums text-slate-500">
                        Resp: {formatDurationMinutes(respMin)}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Linked Ambulance Units */}
      {linkedAmbulances.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Assigned Ambulance ({linkedAmbulances.length})
          </h4>
          <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            {linkedAmbulances.map((a) => (
              <li key={a.ambulanceId} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div>
                  <div className="font-bold text-[#0B192C]">
                    {a.ambulanceId}
                    {a.isSimulated && (
                      <span className="ml-2 text-[10px] font-bold text-[#A16207]">SIMULATED</span>
                    )}
                  </div>
                  <div className="text-slate-500">
                    {a.driverName} · Dest: {a.destinationName || 'Not selected'}
                  </div>
                </div>
                <div className="text-right font-mono tabular-nums text-slate-700">
                  {a.availability.replace('_', ' ').toUpperCase()}
                  {typeof a.etaMinutes === 'number' ? ` · ETA ${a.etaMinutes}m` : ''}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {isOpen && (
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            disabled={busy}
            onClick={() => onUpdateStatus(incident.incidentId, 'cancelled')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <XCircle className="h-4 w-4" />
            Cancel Incident
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onUpdateStatus(incident.incidentId, 'resolved')}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#16A34A] px-4 text-xs font-semibold text-white hover:bg-green-700 disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            Mark Resolved
          </button>
        </div>
      )}
    </div>
  );
};
