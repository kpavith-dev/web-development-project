import { useEffect, useState } from 'react';
import {
  FaQrcode,
  FaSignInAlt,
  FaSignOutAlt,
  FaShieldAlt,
  FaClock
} from 'react-icons/fa';
import { toast } from 'react-toastify';
import api from '../services/api';
import { campusDateKey } from '../utils/campusTime';
import { Card3D, Button, Badge, Input } from '../components';

const statusBadgeVariant = {
  pending: 'warning',
  confirmed: 'success',
  cancelled: 'danger',
  expired: 'default',
  'checked-in': 'cyan',
  'checked-out': 'default'
};

const SecurityPage = () => {
  const [reservationId, setReservationId] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [reservations, setReservations] = useState([]);
  const [loading, setLoading] = useState(true);

  const loadReservations = async () => {
    try {
      const today = campusDateKey();
      const { data } = await api.get('/reservations', { params: { date: today, limit: 100 } });
      setReservations(data.data || []);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to load today\'s reservations.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReservations();
  }, []);

  const requestBody = () => {
    const value = reservationId.trim();
    return value.split('.').length === 3 ? { qrData: value } : { reservationId: value };
  };

  const verify = async () => {
    if (!reservationId.trim()) {
      toast.info('Enter a reservation reference or scan a QR pass first.');
      return;
    }

    setBusy(true);
    try {
      const { data } = await api.post('/security/verify', requestBody());
      setResult(data.data || null);
      toast.success(data.message || 'Parking pass verified.');
    } catch (error) {
      setResult(null);
      toast.error(error.response?.data?.message || 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async (action) => {
    if (!result) return;
    setBusy(true);
    try {
      const { data } = await api.post(`/security/${action}`, requestBody());
      setResult(data.data || null);
      toast.success(data.message || `${action === 'check-in' ? 'Check-in' : 'Check-out'} approved.`);
      loadReservations();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Security action failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      {/* Premium Page Header with Security/Shield Visual */}
      <Card3D elevation="md" as="header">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {/* 3D Glowing Shield Emblem */}
            <div className="relative flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary-500 via-primary-600 to-cyan-500 p-0.5 shadow-glow-cyan-sm">
              <div className="flex h-full w-full items-center justify-center rounded-[14px] bg-panel-deep/90 backdrop-blur-sm">
                <FaShieldAlt className="h-6 w-6 text-cyan-300 drop-shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
              </div>
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-text-main">
                Entry & exit verification
              </h1>
              <p className="mt-0.5 text-sm text-text-secondary">
                Approve check-in or check-out with a reservation reference or signed QR pass.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="cyan" size="md" dot>
              Active Checkpoint
            </Badge>
          </div>
        </div>
      </Card3D>

      {/* Two-Column Responsive Layout */}
      <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        {/* Left Column: Verification Terminal inside Card3D */}
        <Card3D as="section" elevation="md" aria-labelledby="verification-terminal-heading" className="flex flex-col justify-between">
          <div>
            <div className="mb-6 flex items-center justify-between border-b border-contrast/5 pb-4">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-950/40 text-cyan-accent shadow-[0_0_12px_-2px_rgba(34,211,238,0.25)]">
                  <FaQrcode className="text-base" />
                </div>
                <div>
                  <h2 id="verification-terminal-heading" className="text-base font-semibold text-text-main">
                    Pass Scanner Terminal
                  </h2>
                  <p className="text-xs text-text-secondary">Scan QR pass or enter reservation reference</p>
                </div>
              </div>
              <Badge variant="primary" size="sm" dot>
                Live Gate
              </Badge>
            </div>

            <form onSubmit={(e) => { e.preventDefault(); verify(); }} className="space-y-4">
              <Input
                autoFocus
                id="security-pass-input"
                name="reservationId"
                label="Reservation ID or QR pass data"
                value={reservationId}
                onChange={(event) => {
                  setReservationId(event.target.value);
                  setResult(null);
                }}
                placeholder="e.g. RES-... or scan QR pass"
                leftIcon={<FaQrcode className="text-cyan-400" />}
              />

              <Button
                disabled={busy}
                loading={busy}
                onClick={verify}
                variant="primary"
                size="md"
                fullWidth
                leftIcon={<FaQrcode />}
              >
                Verify pass
              </Button>
            </form>

            {/* Verified Reservation Result Card with Cyan Glow */}
            {result && (
              <Card3D
                elevation="md"
                glow="cyan"
                className="mt-6 border-cyan-500/40 bg-gradient-card shadow-glow-cyan"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
                      Verified reservation
                    </h3>
                    <p className="mt-1 text-lg font-bold tracking-tight text-text-main">
                      {result.reservationId}
                    </p>
                  </div>
                  <Badge
                    variant={statusBadgeVariant[result.status] || 'cyan'}
                    dot
                    size="sm"
                    className="capitalize shrink-0"
                  >
                    {result.status}
                  </Badge>
                </div>

                <div className="mt-4 grid gap-2.5 rounded-xl border border-contrast/5 bg-secondary/50 p-4 text-sm sm:grid-cols-2">
                  <p>
                    <span className="text-text-secondary">User:</span>{' '}
                    <span className="font-medium text-text-main">
                      {result.user?.name || 'Unavailable'}
                    </span>
                  </p>
                  <p>
                    <span className="text-text-secondary">Vehicle:</span>{' '}
                    <span className="font-medium text-text-main">
                      {result.vehicle?.vehicleNumber || 'Unavailable'}
                    </span>
                  </p>
                  <p>
                    <span className="text-text-secondary">Area:</span>{' '}
                    <span className="font-medium text-text-main">
                      {result.slot?.parkingArea?.name || 'Unavailable'}
                    </span>
                  </p>
                  <p>
                    <span className="text-text-secondary">Slot:</span>{' '}
                    <span className="font-medium text-text-main">
                      {result.slot?.slotNumber || 'Unavailable'}
                    </span>
                  </p>
                  <p>
                    <span className="text-text-secondary">Arrival:</span>{' '}
                    <span className="font-medium text-text-main">
                      {result.arrivalTime}
                    </span>
                  </p>
                  <p>
                    <span className="text-text-secondary">Departure:</span>{' '}
                    <span className="font-medium text-text-main">
                      {result.departureTime}
                    </span>
                  </p>
                </div>

                <p className="mt-4 font-medium capitalize text-cyan-300">
                  Current status: {result.status}
                </p>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {['pending', 'confirmed'].includes(result.status) && (
                    <Button
                      disabled={busy}
                      loading={busy}
                      onClick={() => submit('check-in')}
                      leftIcon={<FaSignInAlt />}
                      fullWidth
                      className="col-span-full sm:col-span-2 text-white shadow-3d-sm hover:shadow-[0_0_20px_-3px_rgba(16,185,129,0.5)] active:shadow-inner-depth !bg-gradient-to-r !from-emerald-600 !to-emerald-500 !border-emerald-400/40 py-3"
                    >
                      Approve entry
                    </Button>
                  )}
                  {result.status === 'checked-in' && (
                    <Button
                      disabled={busy}
                      loading={busy}
                      onClick={() => submit('check-out')}
                      leftIcon={<FaSignOutAlt />}
                      fullWidth
                      className="col-span-full sm:col-span-2 text-white shadow-3d-sm hover:shadow-[0_0_20px_-3px_rgba(245,158,11,0.5)] active:shadow-inner-depth !bg-gradient-to-r !from-amber-600 !to-amber-500 !border-amber-400/40 py-3"
                    >
                      Approve exit
                    </Button>
                  )}
                </div>
              </Card3D>
            )}
          </div>
        </Card3D>

        {/* Right Column: Today's Reservations Queue */}
        <Card3D
          as="section"
          elevation="md"
          aria-labelledby="todays-reservations-heading"
          className="flex flex-col justify-between"
        >
          <div>
            <div className="flex items-center justify-between border-b border-contrast/5 pb-4 mb-4">
              <div>
                <h2 id="todays-reservations-heading" className="text-lg font-semibold tracking-tight text-text-main">
                  Today&apos;s reservations
                </h2>
                <p className="mt-0.5 text-xs text-text-secondary">
                  Monitor the active list for approval.
                </p>
              </div>
              <Badge variant="cyan" size="sm" dot>
                {reservations.length} Active
              </Badge>
            </div>

            {loading ? (
              <div className="mt-5 flex items-center justify-center rounded-2xl border border-contrast/5 bg-secondary/40 py-10 text-text-secondary">
                <div className="flex items-center gap-3">
                  <div className="h-5 w-5 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
                  <span className="text-sm font-medium text-text-secondary">Loading reservations...</span>
                </div>
              </div>
            ) : reservations.length ? (
              <div className="mt-5 space-y-3 max-h-[580px] overflow-y-auto pr-1">
                {reservations.map((reservation) => (
                  <Card3D
                    key={reservation._id}
                    elevation="sm"
                    interactive
                    className="border-contrast/5 bg-secondary/60 hover:border-cyan-500/30 [&>div.p-6]:!p-3.5 sm:[&>div.p-6]:!p-4"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-text-main text-sm sm:text-base">
                          {reservation.reservationId}
                        </p>
                        <p className="mt-0.5 text-xs text-text-secondary">
                          {reservation.slot?.slotNumber || 'Slot pending'} · {reservation.arrivalTime} - {reservation.departureTime}
                        </p>
                      </div>
                      <Badge
                        variant={statusBadgeVariant[reservation.status] || 'cyan'}
                        dot
                        size="sm"
                        className="capitalize shrink-0"
                      >
                        {reservation.status}
                      </Badge>
                    </div>
                  </Card3D>
                ))}
              </div>
            ) : (
              <div className="mt-5 flex flex-col items-center justify-center rounded-2xl border border-dashed border-contrast/10 bg-secondary/30 p-8 text-center text-text-secondary">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-contrast/5 text-text-muted">
                  <FaClock className="text-xl" />
                </div>
                <p className="text-sm text-text-secondary">
                  No reservations were found for today.
                </p>
              </div>
            )}
          </div>
        </Card3D>
      </div>
    </div>
  );
};

export default SecurityPage;
