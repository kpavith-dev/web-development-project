import { useEffect, useState, useCallback, useMemo } from 'react';
import {
  FaCheckCircle,
  FaClock,
  FaCar,
  FaEdit,
  FaParking,
  FaPlus,
  FaTrash,
  FaMapMarkedAlt,
  FaMotorcycle,
  FaBicycle,
  FaBolt,
  FaExclamationTriangle
} from 'react-icons/fa';
import { toast } from 'react-toastify';
import { io } from 'socket.io-client';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import { Card3D, StatCard, Button, Badge, Modal, Input, Select } from '../components';

const emptySlot = {
  slotNumber: '',
  parkingArea: '',
  vehicleTypeAllowed: 'car',
  status: 'available',
  isActive: true
};

const statusBadgeConfig = {
  available: {
    variant: 'success',
    label: 'Available',
    dot: true
  },
  reserved: {
    variant: 'cyan',
    label: 'Reserved',
    dot: true
  },
  occupied: {
    variant: 'primary',
    label: 'Occupied',
    dot: true
  }
};

const getVehicleIcon = (type) => {
  switch (type) {
    case 'motorcycle':
      return <FaMotorcycle className="text-cyan-400/80 text-xs" />;
    case 'bicycle':
      return <FaBicycle className="text-cyan-400/80 text-xs" />;
    case 'ev':
      return <FaBolt className="text-cyan-400/80 text-xs" />;
    case 'car':
    default:
      return <FaCar className="text-cyan-400/80 text-xs" />;
  }
};

const SlotsPage = () => {
  const { user } = useAuth();
  const [slots, setSlots] = useState([]);
  const [areas, setAreas] = useState([]);
  const [form, setForm] = useState(emptySlot);
  const [editingId, setEditingId] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const isAdmin = user?.role === 'admin';

  const loadSlots = useCallback(async () => {
    try {
      setError(null);
      const [slotsRes, areasRes] = await Promise.all([api.get('/slots'), api.get('/areas')]);
      setSlots(slotsRes.data.data || []);
      setAreas(areasRes.data.data || []);
    } catch (err) {
      const message = err.response?.data?.message || 'Unable to load parking slots.';
      setError(message);
      toast.error(message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSlots();
  }, [loadSlots]);

  // Socket.IO real-time update listener with proper cleanup
  useEffect(() => {
    const socketUrl = import.meta.env.VITE_SOCKET_URL || (import.meta.env.DEV ? 'http://localhost:5000' : undefined);
    const socket = io(socketUrl, {
      auth: { token: localStorage.getItem('parking_token') }
    });

    socket.on('slot:updated', () => {
      loadSlots();
    });

    return () => {
      socket.off('slot:updated');
      socket.disconnect();
    };
  }, [loadSlots]);

  // Accurate KPI calculations directly from the slots API response
  const stats = useMemo(() => {
    const activeSlots = slots.length;
    const availableNow = slots.filter((slot) => slot.status === 'available').length;
    const reservedNow = slots.filter((slot) => slot.status === 'reserved').length;
    const currentlyOccupied = slots.filter((slot) => slot.status === 'occupied').length;

    return {
      activeSlots,
      availableNow,
      reservedNow,
      currentlyOccupied
    };
  }, [slots]);

  // Active parking area filter: for new slots only show active areas; for editing, preserve existing area even if inactive
  const selectableAreas = useMemo(() => {
    if (!editingId) {
      return areas.filter((area) => area.isActive !== false);
    }
    return areas.filter((area) => area.isActive !== false || area._id === form.parkingArea);
  }, [areas, editingId, form.parkingArea]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptySlot);
    setModalOpen(true);
  };

  const openEdit = (slot) => {
    setEditingId(slot._id);
    setForm({
      slotNumber: slot.slotNumber || '',
      parkingArea: slot.parkingArea?._id || '',
      vehicleTypeAllowed: slot.vehicleTypeAllowed || 'car',
      status: slot.status || 'available',
      isActive: slot.isActive !== false
    });
    setModalOpen(true);
  };

  const saveSlot = async (event) => {
    event.preventDefault();
    if (saving) return;

    if (!form.slotNumber.trim()) {
      toast.error('Slot number is required.');
      return;
    }
    if (!form.parkingArea) {
      toast.error('Please select a parking area.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        slotNumber: form.slotNumber.trim(),
        parkingArea: form.parkingArea,
        vehicleTypeAllowed: form.vehicleTypeAllowed || 'car',
        status: editingId ? (form.status || 'available') : 'available',
        isActive: Boolean(form.isActive)
      };

      if (editingId) {
        await api.put(`/slots/${editingId}`, payload);
        toast.success('Slot updated.');
      } else {
        await api.post('/slots', payload);
        toast.success('Slot created.');
      }
      setModalOpen(false);
      setForm(emptySlot);
      setEditingId(null);
      loadSlots();
    } catch (err) {
      const status = err.response?.status;
      const message = err.response?.data?.message;

      if (status === 409) {
        toast.error(message || 'Conflict: Unable to save slot due to area capacity or conflict.');
      } else {
        toast.error(message || 'Could not save slot.');
      }
    } finally {
      setSaving(false);
    }
  };

  const deleteSlot = async (id) => {
    if (!window.confirm('Delete this slot?')) return;
    try {
      await api.delete(`/slots/${id}`);
      toast.success('Slot deleted.');
      loadSlots();
    } catch (err) {
      const status = err.response?.status;
      const message = err.response?.data?.message;

      if (status === 409) {
        toast.error(message || 'This slot has active reservations and cannot be deleted.');
      } else {
        toast.error(message || 'Could not delete slot.');
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Premium 3D Page Header */}
      <Card3D elevation="md" as="header">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {/* 3D Glowing Parking Emblem */}
            <div className="relative flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary-500 via-primary-600 to-cyan-500 p-0.5 shadow-glow-cyan-sm">
              <div className="flex h-full w-full items-center justify-center rounded-[14px] bg-panel-deep/90 backdrop-blur-sm">
                <FaParking className="h-5 w-5 sm:h-6 sm:w-6 text-cyan-300 drop-shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-text-main">
                  Parking slots
                </h1>
                <span className="hidden sm:inline-block h-2 w-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#22D3EE]" />
              </div>
              <p className="mt-0.5 text-xs sm:text-sm font-medium text-slate-400">
                Review slot allocation and status across campus.
              </p>
            </div>
          </div>

          {isAdmin && (
            <Button
              variant="cyan"
              leftIcon={<FaPlus />}
              onClick={openCreate}
              className="shadow-glow-cyan-sm"
            >
              Add slot
            </Button>
          )}
        </div>
      </Card3D>

      {/* 3D KPI Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Active Slots"
          value={stats.activeSlots}
          subtitle="Operating slots across active zones"
          icon={<FaParking />}
          glow="cyan"
          loading={loading}
        />
        <StatCard
          title="Available Now"
          value={stats.availableNow}
          subtitle="Unoccupied and unreserved at this instant"
          icon={<FaCheckCircle />}
          glow="blue"
          loading={loading}
        />
        <StatCard
          title="Reserved Now"
          value={stats.reservedNow}
          subtitle="Active booking window in progress"
          icon={<FaClock />}
          glow="cyan"
          loading={loading}
        />
        <StatCard
          title="Currently Occupied"
          value={stats.currentlyOccupied}
          subtitle="Vehicles checked in"
          icon={<FaCar />}
          glow="blue"
          loading={loading}
        />
      </div>

      {/* Main Content Area */}
      {loading ? (
        <Card3D elevation="md" className="flex min-h-[240px] items-center justify-center">
          <div className="flex items-center gap-3 text-cyan-300">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent shadow-glow-cyan-sm" />
            <span className="font-medium text-slate-300">Loading slots...</span>
          </div>
        </Card3D>
      ) : error && slots.length === 0 ? (
        <Card3D elevation="md" className="flex min-h-[220px] flex-col items-center justify-center p-8 text-center">
          <p className="text-sm font-medium text-rose-400 mb-3">{error}</p>
          <Button variant="secondary" size="sm" onClick={loadSlots}>
            Retry
          </Button>
        </Card3D>
      ) : slots.length === 0 ? (
        <Card3D elevation="md" className="flex flex-col items-center justify-center p-12 text-center">
          <div className="relative mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-cyan-500/30 bg-cyan-950/40 text-cyan-accent shadow-[0_0_20px_-3px_rgba(34,211,238,0.25)]">
            <FaParking className="text-3xl text-cyan-300" />
          </div>
          <h3 className="text-lg font-semibold text-text-main">No parking slots found</h3>
          <p className="mt-1 max-w-md text-sm text-text-secondary">
            {isAdmin
              ? 'No operational parking slots match your current campus setup. Add a new slot to get started.'
              : 'No operational parking slots are currently active on campus.'}
          </p>
          {isAdmin && (
            <div className="mt-6">
              <Button variant="cyan" leftIcon={<FaPlus />} onClick={openCreate} className="shadow-glow-cyan-sm">
                Add slot
              </Button>
            </div>
          )}
        </Card3D>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {slots.map((slot) => {
            const statusConfig = statusBadgeConfig[slot.status] || {
              variant: 'default',
              label: slot.status,
              dot: false
            };

            return (
              <Card3D
                key={slot._id}
                elevation="md"
                className="group flex flex-col justify-between transition-all duration-200 hover:border-cyan-500/30 hover:shadow-glow-cyan-sm"
              >
                <div>
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">
                          Slot
                        </span>
                        {slot.isActive !== false ? (
                          <Badge variant="success" size="sm" dot>
                            Active
                          </Badge>
                        ) : (
                          <Badge variant="default" size="sm" dot>
                            Inactive
                          </Badge>
                        )}
                      </div>
                      <h2 className="text-xl font-bold tracking-tight text-text-main">
                        {slot.slotNumber}
                      </h2>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Badge
                        variant={statusConfig.variant}
                        size="sm"
                        dot={statusConfig.dot}
                        className="font-semibold capitalize"
                      >
                        {statusConfig.label}
                      </Badge>
                      {isAdmin && (
                        <div className="ml-1 flex items-center gap-1.5">
                          <Button
                            variant="secondary"
                            size="sm"
                            aria-label={`Edit slot ${slot.slotNumber}`}
                            icon={<FaEdit />}
                            onClick={() => openEdit(slot)}
                            className="h-8 w-8 !p-0 text-slate-300 hover:border-cyan-500/40 hover:text-cyan-300"
                          />
                          <Button
                            variant="danger"
                            size="sm"
                            aria-label={`Delete slot ${slot.slotNumber}`}
                            icon={<FaTrash />}
                            onClick={() => deleteSlot(slot._id)}
                            className="h-8 w-8 !p-0"
                          />
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Details */}
                  <div className="mt-4 space-y-2 pt-3 border-t border-contrast/5">
                    <div className="flex items-center justify-between rounded-xl border border-contrast/5 bg-panel-deep/60 px-3.5 py-2.5">
                      <span className="flex items-center gap-1.5 text-xs font-medium text-text-secondary">
                        <FaMapMarkedAlt className="text-xs text-cyan-400" />
                        Area
                      </span>
                      <span
                        className="max-w-[180px] truncate text-xs font-semibold text-text-main"
                        title={slot.parkingArea?.name || 'Unknown'}
                      >
                        {slot.parkingArea?.name || 'Unknown'}
                      </span>
                    </div>

                    <div className="flex items-center justify-between rounded-xl border border-contrast/5 bg-panel-deep/60 px-3.5 py-2.5">
                      <span className="flex items-center gap-1.5 text-xs font-medium text-text-secondary">
                        {getVehicleIcon(slot.vehicleTypeAllowed)}
                        Vehicle type
                      </span>
                      <Badge variant="cyan" size="sm" className="font-semibold uppercase tracking-wider">
                        {slot.vehicleTypeAllowed === 'ev' ? 'EV' : (slot.vehicleTypeAllowed || 'car')}
                      </Badge>
                    </div>
                  </div>
                </div>
              </Card3D>
            );
          })}
        </div>
      )}

      {/* Redesigned Premium 3D Create / Edit Slot Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => {
          if (!saving) setModalOpen(false);
        }}
        title={editingId ? 'Edit slot' : 'Create slot'}
        description={
          editingId
            ? 'Update parking slot configuration, operational zone, and access details.'
            : 'Add a new operational parking slot to an active campus parking zone.'
        }
        size="lg"
        glow="cyan"
        closeOnOverlayClick={!saving}
        closeOnEscape={!saving}
        showCloseButton={!saving}
        footer={
          <>
            <Button
              type="button"
              variant="ghost"
              onClick={() => setModalOpen(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              form="slot-form"
              variant="cyan"
              loading={saving}
              loadingText={editingId ? 'Updating…' : 'Creating…'}
              disabled={saving}
            >
              {editingId ? 'Update slot' : 'Create slot'}
            </Button>
          </>
        }
      >
        <form id="slot-form" onSubmit={saveSlot} className="space-y-4">
          {/* Warning for Reserved / Occupied Slots in Edit Mode */}
          {editingId && (form.status === 'reserved' || form.status === 'occupied') && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-3.5 text-xs text-amber-200/90 shadow-sm">
              <div className="flex items-start gap-2.5">
                <FaExclamationTriangle className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-amber-300">
                    Slot is currently {form.status}
                  </p>
                  <p className="leading-relaxed text-amber-200/80">
                    Modifying slot details (such as slot number, zone, or vehicle type) may affect active campus parking operations.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Slot Number */}
          <Input
            label="Slot number"
            id="slot-number-input"
            name="slotNumber"
            required
            placeholder="e.g. A-101, B-204"
            value={form.slotNumber}
            onChange={(event) => setForm({ ...form, slotNumber: event.target.value })}
            disabled={saving}
          />

          {/* Parking Area */}
          <div className="space-y-1">
            <Select
              label="Parking area"
              id="slot-parking-area-select"
              name="parkingArea"
              required
              value={form.parkingArea}
              onChange={(event) => setForm({ ...form, parkingArea: event.target.value })}
              disabled={saving}
            >
              <option value="" disabled className="bg-secondary text-text-muted">
                Select area
              </option>
              {selectableAreas.map((area) => (
                <option
                  key={area._id}
                  value={area._id}
                  className="bg-secondary text-text-main py-1"
                >
                  {area.name} {!area.isActive ? '(Inactive Area)' : ''}
                </option>
              ))}
            </Select>
            {editingId && areas.find((a) => a._id === form.parkingArea && !a.isActive) && (
              <p className="text-xs text-amber-300/90 flex items-center gap-1.5 mt-1">
                <FaExclamationTriangle className="text-[10px] shrink-0" />
                Current area is inactive. Inactive area slots are excluded from driver booking views.
              </p>
            )}
            {!editingId && selectableAreas.length === 0 && (
              <p className="text-xs text-amber-300/90 flex items-center gap-1.5 mt-1">
                <FaExclamationTriangle className="text-[10px] shrink-0" />
                No active parking areas available. Please activate an area in Parking Areas first.
              </p>
            )}
          </div>

          {/* Allowed Vehicle Type */}
          <Select
            label="Allowed vehicle type"
            id="slot-vehicle-type-select"
            name="vehicleTypeAllowed"
            required
            value={form.vehicleTypeAllowed}
            onChange={(event) => setForm({ ...form, vehicleTypeAllowed: event.target.value })}
            disabled={saving}
          >
            <option value="car" className="bg-secondary text-text-main py-1">Car</option>
            <option value="motorcycle" className="bg-secondary text-text-main py-1">Motorcycle</option>
            <option value="bicycle" className="bg-secondary text-text-main py-1">Bicycle</option>
            <option value="ev" className="bg-secondary text-text-main py-1">EV (Electric Vehicle)</option>
          </Select>

          {/* Status Selection / Initial State */}
          {!editingId ? (
            <div className="w-full space-y-1.5">
              <span className="block text-xs font-semibold uppercase tracking-wider text-text-secondary">
                Initial Status
              </span>
              <div className="flex items-center justify-between rounded-xl border border-contrast/10 bg-secondary/60 px-4 py-3 text-sm text-text-main">
                <span className="text-slate-300">Available (Default)</span>
                <Badge variant="success" size="sm" dot>
                  Available
                </Badge>
              </div>
              <p className="text-xs text-text-muted">
                New slots are created as available for campus parking reservations.
              </p>
            </div>
          ) : (
            <Select
              label="Slot status"
              id="slot-status-select"
              name="status"
              required
              value={form.status}
              onChange={(event) => setForm({ ...form, status: event.target.value })}
              disabled={saving}
            >
              <option value="available" className="bg-secondary text-text-main py-1">Available</option>
              <option value="reserved" className="bg-secondary text-text-main py-1">Reserved</option>
              <option value="occupied" className="bg-secondary text-text-main py-1">Occupied</option>
            </Select>
          )}

          {/* Slot Active Checkbox */}
          <label
            htmlFor="slot-is-active-input"
            className="flex items-center gap-3 cursor-pointer text-sm font-medium text-text-secondary select-none pt-1"
          >
            <input
              id="slot-is-active-input"
              name="isActive"
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
              disabled={saving}
              className="h-4 w-4 rounded border-contrast/20 bg-secondary text-cyan-accent focus:ring-cyan-400 focus:ring-offset-0 transition-all cursor-pointer"
            />
            <span>Slot is active</span>
          </label>
        </form>
      </Modal>
    </div>
  );
};

export default SlotsPage;
