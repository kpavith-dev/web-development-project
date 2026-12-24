import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FaCalendarPlus,
  FaCalendarAlt,
  FaClock,
  FaCar,
  FaEdit,
  FaQrcode,
  FaStar,
  FaTimes,
  FaCheck,
  FaMapMarkedAlt,
} from 'react-icons/fa';
import { toast } from 'react-toastify';
import { io } from 'socket.io-client';
import api from '../services/api';
import { campusDateKey } from '../utils/campusTime';
import { Card3D, Button, Badge, Input, Select, Modal } from '../components';

const todayString = () => campusDateKey();

const initialForm = () => ({
  slot: '',
  vehicle: '',
  bookingDate: todayString(),
  arrivalTime: '08:00',
  departureTime: '10:00'
});

const statusBadgeVariant = {
  pending: 'warning',
  confirmed: 'success',
  cancelled: 'danger',
  expired: 'default',
  'checked-in': 'cyan',
  'checked-out': 'default'
};

const ReservationsPage = () => {
  const [form, setForm] = useState(initialForm);
  const [slots, setSlots] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [loadingReservations, setLoadingReservations] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  // Set synchronously, so a second submit before the next render (double Enter) is ignored.
  const submittingRef = useRef(false);
  const [cancellingId, setCancellingId] = useState(null);
  const [editingReservation, setEditingReservation] = useState(null);
  const [feedbackReservation, setFeedbackReservation] = useState(null);
  const [feedback, setFeedback] = useState({ rating: 5, comment: '' });
  const [feedbacks, setFeedbacks] = useState([]);
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const loadReservations = async () => {
    setLoadingReservations(true);
    try {
      const { data } = await api.get('/reservations');
      setReservations(data.data || []);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to load reservations.');
    } finally {
      setLoadingReservations(false);
    }
  };

  // Shown under the departure field instead of asking the API (which only answered with an error toast).
  const timeRangeError = form.arrivalTime && form.departureTime && form.arrivalTime >= form.departureTime
    ? 'Departure time must be after arrival time.'
    : '';

  const loadSlots = useCallback(async () => {
    if (!form.bookingDate || !form.arrivalTime || !form.departureTime) return;
    if (form.arrivalTime >= form.departureTime) {
      setSlots([]);
      return;
    }
    setLoadingSlots(true);
    try {
      const { data } = await api.get('/slots', {
        params: {
          date: form.bookingDate,
          arrivalTime: form.arrivalTime,
          departureTime: form.departureTime
          ,vehicleType: vehicles.find((vehicle) => vehicle._id === form.vehicle)?.vehicleType
        }
      });
      setSlots(data.data || []);
    } catch (error) {
      setSlots([]);
      toast.error(error.response?.data?.message || 'Unable to load available slots.');
    } finally {
      setLoadingSlots(false);
    }
  }, [form.bookingDate, form.arrivalTime, form.departureTime, form.vehicle, vehicles]);

  useEffect(() => {
    loadReservations();
    api.get('/feedback/mine').then(({ data }) => setFeedbacks(data.data || [])).catch(() => setFeedbacks([]));
  }, []);

  useEffect(() => {
    api.get('/vehicles').then(({ data }) => setVehicles((data.data || []).filter((vehicle) => vehicle.isActive && vehicle.verificationStatus === 'verified'))).catch(() => setVehicles([]));
  }, []);

  useEffect(() => {
    loadSlots();
  }, [loadSlots]);

  useEffect(() => {
    const socketUrl = import.meta.env.VITE_SOCKET_URL || (import.meta.env.DEV ? 'http://localhost:5000' : undefined);
    const socket = io(socketUrl, {
      auth: { token: localStorage.getItem('parking_token') }
    });
    socket.on('slot:updated', loadSlots);
    return () => socket.disconnect();
  }, [loadSlots]);

  const reserve = async (event) => {
    event.preventDefault();
    if (submittingRef.current || timeRangeError) return;
    if (!form.vehicle) {
      toast.error('Select a vehicle first.');
      return;
    }
    if (!form.slot) {
      toast.error('Select an available slot first.');
      return;
    }

    submittingRef.current = true;
    setSubmitting(true);
    try {
      if (editingReservation) await api.put(`/reservations/${editingReservation._id}`, form);
      else await api.post('/reservations', form);
      toast.success(editingReservation ? 'Reservation updated successfully.' : 'Reservation created successfully.');
      setShowForm(false);
      setEditingReservation(null);
      setForm(initialForm());
      await Promise.all([loadReservations(), loadSlots()]);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Reservation could not be created.');
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const editReservation = (reservation) => {
    setEditingReservation(reservation);
    setForm({ slot: reservation.slot?._id || '', vehicle: reservation.vehicle?._id || '', bookingDate: reservation.bookingDate?.slice(0, 10), arrivalTime: reservation.arrivalTime, departureTime: reservation.departureTime });
    setShowForm(true);
  };

  const submitFeedback = async (event) => {
    event.preventDefault();
    if (!feedbackReservation || submittingFeedback) return;
    setSubmittingFeedback(true);
    try {
      const { data } = await api.post('/feedback', { reservation: feedbackReservation._id, rating: Number(feedback.rating), comment: feedback.comment });
      setFeedbacks((current) => [...current, data.data]);
      setFeedbackReservation(null); setFeedback({ rating: 5, comment: '' });
      toast.success('Thanks for your feedback.');
    } catch (error) { toast.error(error.response?.data?.message || 'Could not submit feedback.'); }
    finally { setSubmittingFeedback(false); }
  };

  const cancelReservation = async (id) => {
    if (cancellingId || !window.confirm('Cancel this reservation?')) return;
    setCancellingId(id);
    try {
      await api.delete(`/reservations/${id}`);
      toast.success('Reservation cancelled.');
      await loadReservations();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not cancel reservation.');
    } finally {
      setCancellingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* ── Premium 3D Page Header ── */}
      <Card3D elevation="md" as="header">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {/* 3D Glowing Calendar Emblem */}
            <div className="relative flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary-500 via-primary-600 to-cyan-500 p-0.5 shadow-glow-cyan-sm">
              <div className="flex h-full w-full items-center justify-center rounded-[14px] bg-panel-deep/80 backdrop-blur-sm">
                <FaCalendarPlus className="h-5 w-5 sm:h-6 sm:w-6 text-cyan-300 drop-shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-text-main">
                  Reservations
                </h1>
                <span className="hidden sm:inline-block h-2 w-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#22D3EE]" />
              </div>
              <p className="mt-1 text-xs sm:text-sm font-medium text-slate-400">
                Book a slot, view your QR pass, and manage future visits.
              </p>
            </div>
          </div>
          <Button
            variant={showForm ? 'secondary' : 'primary'}
            size="md"
            onClick={() => {
              if (showForm) {
                setEditingReservation(null);
                setForm(initialForm());
              }
              setShowForm((current) => !current);
            }}
            leftIcon={showForm ? <FaTimes /> : <FaCalendarPlus />}
          >
            {showForm ? 'Close form' : 'New reservation'}
          </Button>
        </div>
      </Card3D>

      {/* ── Reservation Booking Form ── */}
      {showForm && (
        <Card3D elevation="md" as="section" aria-labelledby="reservation-form-heading">
          <div className="flex items-center gap-3 border-b border-contrast/5 pb-4 mb-5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-500/30 bg-cyan-950/40 text-cyan-300 shadow-[0_0_12px_-2px_rgba(34,211,238,0.25)]">
              {editingReservation ? <FaEdit className="text-base" /> : <FaCalendarPlus className="text-base" />}
            </div>
            <div>
              <h2 id="reservation-form-heading" className="text-lg font-bold tracking-tight text-text-main">
                {editingReservation ? 'Edit reservation' : 'New reservation'}
              </h2>
              <p className="mt-0.5 text-xs text-text-secondary">
                {editingReservation ? 'Update time slot or vehicle for your booking.' : 'Select date, time, vehicle, and an available parking slot.'}
              </p>
            </div>
          </div>

          <form onSubmit={reserve} className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
              <Input
                label="Booking date"
                type="date"
                required
                min={todayString()}
                value={form.bookingDate}
                onChange={(event) => setForm({ ...form, bookingDate: event.target.value, slot: '' })}
                leftIcon={<FaCalendarAlt className="text-sm" />}
              />
              <Input
                label="Arrival time"
                type="time"
                required
                value={form.arrivalTime}
                onChange={(event) => setForm({ ...form, arrivalTime: event.target.value, slot: '' })}
                leftIcon={<FaClock className="text-sm" />}
              />
              <Input
                label="Departure time"
                type="time"
                required
                value={form.departureTime}
                onChange={(event) => setForm({ ...form, departureTime: event.target.value, slot: '' })}
                error={timeRangeError}
                leftIcon={<FaClock className="text-sm" />}
              />
              <div className="w-full space-y-1.5">
                <Select
                  label="Vehicle"
                  required
                  value={form.vehicle}
                  onChange={(event) => setForm({ ...form, vehicle: event.target.value, slot: '' })}
                  leftIcon={<FaCar className="text-sm" />}
                >
                  <option value="">{vehicles.length ? 'Select a vehicle' : 'No verified active vehicle available'}</option>
                  {vehicles.map((vehicle) => (
                    <option key={vehicle._id} value={vehicle._id}>
                      {vehicle.vehicleNumber} · {vehicle.vehicleType}
                    </option>
                  ))}
                </Select>
                {!vehicles.length && (
                  <p className="text-xs text-amber-300">
                    No eligible vehicle found. Please visit your{' '}
                    <Link to="/profile" className="font-semibold underline hover:text-amber-200">
                      Profile
                    </Link>{' '}
                    to add a vehicle and complete verification.
                  </p>
                )}
              </div>
              <div className="w-full space-y-1.5">
                {loadingSlots ? (
                  <div className="space-y-1.5">
                    <span className="block text-xs font-semibold uppercase tracking-wider text-text-secondary">
                      Available slot<span className="ml-1 text-cyan-accent">*</span>
                    </span>
                    <div className="flex h-[48px] items-center justify-center rounded-xl border border-contrast/10 bg-secondary/90 text-sm text-text-secondary shadow-[inset_0_2px_4px_rgba(0,0,0,0.45)]">
                      <div className="flex items-center gap-2">
                        <div className="h-4 w-4 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" />
                        <span>Checking...</span>
                      </div>
                    </div>
                  </div>
                ) : (
                  <Select
                    label="Available slot"
                    required
                    value={form.slot}
                    onChange={(event) => setForm({ ...form, slot: event.target.value })}
                    leftIcon={<FaMapMarkedAlt className="text-sm" />}
                  >
                    <option value="">Select slot</option>
                    {slots.map((slot) => (
                      <option key={slot._id} value={slot._id}>
                        {slot.slotNumber} · {slot.parkingArea?.name || 'Campus area'}
                      </option>
                    ))}
                  </Select>
                )}
              </div>
            </div>

            {/* Stacked on phones so neither label is cut off; one row from 640px. */}
            <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center sm:justify-end">
              <Button
                type="button"
                variant="ghost"
                size="md"
                className="w-full sm:w-auto"
                onClick={() => {
                  setShowForm(false);
                  setEditingReservation(null);
                  setForm(initialForm());
                }}
                disabled={submitting}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="md"
                className="w-full sm:w-auto"
                loading={submitting}
                loadingText={editingReservation ? 'Saving...' : 'Booking...'}
                leftIcon={editingReservation ? <FaCheck /> : <FaCalendarPlus />}
              >
                {editingReservation ? 'Save changes' : 'Confirm reservation'}
              </Button>
            </div>
          </form>
        </Card3D>
      )}

      {/* ── My Reservations ── */}
      <Card3D elevation="md" as="section" aria-labelledby="reservations-list-heading">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-contrast/5 pb-4 mb-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-primary-500/30 bg-primary-950/40 text-primary-300 shadow-[0_0_12px_-2px_rgba(59,130,246,0.25)]">
              <FaCalendarAlt className="text-base" />
            </div>
            <div>
              <h2 id="reservations-list-heading" className="text-lg font-bold tracking-tight text-text-main">
                My reservations
              </h2>
              <p className="mt-0.5 text-xs text-text-secondary">
                Track status, cancellation, and QR access.
              </p>
            </div>
          </div>
          <Badge variant="default" size="sm" className="font-semibold text-text-secondary">
            {reservations.length} {reservations.length === 1 ? 'reservation' : 'reservations'}
          </Badge>
        </div>

        {loadingReservations ? (
          <div className="flex min-h-[240px] items-center justify-center">
            <div className="flex items-center gap-3 text-text-secondary">
              <div className="h-6 w-6 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent shadow-[0_0_12px_rgba(34,211,238,0.5)]" />
              <span className="text-sm font-medium">Loading reservations...</span>
            </div>
          </div>
        ) : reservations.length ? (
          <div className="grid gap-4 lg:grid-cols-2">
            {reservations.map((reservation) => (
              <article
                key={reservation._id}
                className="group relative overflow-hidden rounded-xl border border-contrast/10 bg-secondary/70 p-5 shadow-3d-sm transition-all duration-200 hover:border-cyan-500/30 hover:bg-card-hover/40 hover:shadow-3d"
              >
                {/* Top bevel highlight */}
                <div className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-white/15 to-transparent" />

                {/* Card Header: Reservation ID & Status */}
                <div className="mb-4 flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                      Reservation
                    </p>
                    <p className="mt-0.5 text-base font-bold tracking-tight text-text-main">
                      {reservation.reservationId}
                    </p>
                  </div>
                  <Badge
                    variant={statusBadgeVariant[reservation.status] || 'default'}
                    dot
                    size="sm"
                    className="capitalize shrink-0"
                  >
                    {reservation.status}
                  </Badge>
                </div>

                {/* Reservation Details Grid */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between rounded-xl border border-contrast/5 bg-canvas-subtle/50 px-3.5 py-2.5 text-sm">
                    <span className="flex items-center gap-2 text-text-secondary">
                      <FaMapMarkedAlt className="h-3 w-3 text-cyan-400/80" />
                      Slot
                    </span>
                    <span className="font-semibold text-text-main">
                      {reservation.slot?.parkingArea?.name ? `${reservation.slot.parkingArea.name} · ` : ''}
                      {reservation.slot?.slotNumber || 'Pending allocation'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-contrast/5 bg-canvas-subtle/50 px-3.5 py-2.5 text-sm">
                    <span className="flex items-center gap-2 text-text-secondary">
                      <FaCalendarAlt className="h-3 w-3 text-cyan-400/80" />
                      Date
                    </span>
                    <span className="font-semibold text-text-main">
                      {campusDateKey(reservation.bookingDate)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-contrast/5 bg-canvas-subtle/50 px-3.5 py-2.5 text-sm">
                    <span className="flex items-center gap-2 text-text-secondary">
                      <FaCar className="h-3 w-3 text-cyan-400/80" />
                      Vehicle
                    </span>
                    <span className="font-semibold text-text-main">
                      {reservation.vehicle?.vehicleNumber || 'No vehicle'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between rounded-xl border border-contrast/5 bg-canvas-subtle/50 px-3.5 py-2.5 text-sm">
                    <span className="flex items-center gap-2 text-text-secondary">
                      <FaClock className="h-3 w-3 text-cyan-400/80" />
                      Time
                    </span>
                    <span className="font-semibold text-text-main">
                      {reservation.arrivalTime} - {reservation.departureTime}
                    </span>
                  </div>
                </div>

                {/* QR Code Section */}
                {reservation.qrCode && (
                  <div className="mt-4 rounded-xl border border-cyan-500/20 bg-cyan-950/20 p-3.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
                    <div className="mb-2 flex items-center gap-2 text-cyan-300">
                      <FaQrcode className="text-sm" />
                      <span className="text-xs font-semibold uppercase tracking-wider">QR pass</span>
                    </div>
                    <img
                      src={reservation.qrCode}
                      alt="Reservation QR"
                      className="h-24 w-24 rounded-lg border border-contrast/15 bg-white p-1 shadow-sm"
                    />
                  </div>
                )}

                {/* Action Buttons */}
                {['pending', 'confirmed'].includes(reservation.status) && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-contrast/5 pt-3">
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => editReservation(reservation)}
                      leftIcon={<FaEdit className="text-xs text-cyan-300" />}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => cancelReservation(reservation._id)}
                      loading={cancellingId === reservation._id}
                      loadingText="Cancelling..."
                      disabled={Boolean(cancellingId)}
                      leftIcon={<FaTimes className="text-xs" />}
                      className="!border-rose-500/40 !text-rose-300 hover:!bg-rose-500/10 hover:!border-rose-400"
                    >
                      Cancel reservation
                    </Button>
                  </div>
                )}

                {/* Feedback Button or Submitted Indicator */}
                {reservation.status === 'checked-out' && (
                  <div className="mt-4 border-t border-contrast/5 pt-3">
                    {feedbacks.some(
                      (item) =>
                        item.reservation === reservation._id ||
                        item.reservation?._id === reservation._id
                    ) ? (
                      <Badge variant="success" dot size="sm" className="font-semibold">
                        Feedback submitted
                      </Badge>
                    ) : (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => setFeedbackReservation(reservation)}
                        leftIcon={<FaStar className="text-xs text-amber-300" />}
                      >
                        Leave feedback
                      </Button>
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-contrast/10 bg-canvas-subtle/40 px-6 py-10 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-contrast/5 bg-secondary/80 text-text-muted shadow-inner-depth">
              <FaCalendarAlt className="text-xl text-text-muted" />
            </div>
            <p className="text-sm font-medium text-text-secondary">
              No reservations found yet.
            </p>
            <p className="mt-1 text-xs text-text-muted max-w-sm">
              Create your first booking to get started.
            </p>
          </div>
        )}
      </Card3D>

      {/* ── Feedback Modal ── */}
      <Modal
        isOpen={Boolean(feedbackReservation)}
        onClose={() => {
          if (!submittingFeedback) {
            setFeedbackReservation(null);
            setFeedback({ rating: 5, comment: '' });
          }
        }}
        closeOnOverlayClick={!submittingFeedback}
        closeOnEscape={!submittingFeedback}
        title={`Feedback for ${feedbackReservation?.reservationId || ''}`}
        description="Help us improve campus parking by rating your experience."
        size="md"
        footer={
          <>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setFeedbackReservation(null);
                setFeedback({ rating: 5, comment: '' });
              }}
              disabled={submittingFeedback}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={submittingFeedback}
              loadingText="Sending..."
              onClick={submitFeedback}
              leftIcon={<FaStar className="text-xs" />}
            >
              Submit feedback
            </Button>
          </>
        }
      >
        <form
          onSubmit={submitFeedback}
          className="space-y-4"
          id="feedback-form"
        >
          <Select
            label="Rating"
            value={feedback.rating}
            onChange={(event) => setFeedback({ ...feedback, rating: event.target.value })}
            leftIcon={<FaStar className="text-sm text-amber-300" />}
            options={[
              { value: 5, label: '5 stars — Excellent' },
              { value: 4, label: '4 stars — Good' },
              { value: 3, label: '3 stars — Average' },
              { value: 2, label: '2 stars — Below average' },
              { value: 1, label: '1 star — Poor' },
            ]}
          />
          <div className="w-full space-y-1.5">
            <label
              htmlFor="feedback-comment"
              className="block text-xs font-semibold uppercase tracking-wider text-text-secondary"
            >
              Comment <span className="text-text-muted font-normal normal-case">(optional)</span>
            </label>
            <textarea
              id="feedback-comment"
              maxLength="500"
              value={feedback.comment}
              onChange={(event) => setFeedback({ ...feedback, comment: event.target.value })}
              placeholder="Share details about your parking experience..."
              className="w-full rounded-xl border border-contrast/10 bg-secondary/90 px-4 py-3 text-sm text-text-main placeholder-text-muted/60 shadow-[inset_0_2px_4px_rgba(0,0,0,0.45)] outline-none transition duration-200 hover:border-contrast/20 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 focus:shadow-[0_0_15px_-3px_rgba(34,211,238,0.25)] min-h-28 resize-y"
            />
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default ReservationsPage;
