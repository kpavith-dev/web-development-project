import { useEffect, useState, useMemo } from 'react';
import {
  FaClock,
  FaEdit,
  FaMapMarkedAlt,
  FaParking,
  FaPlus,
  FaTrash,
  FaCar,
  FaChartPie
} from 'react-icons/fa';
import { toast } from 'react-toastify';
import api from '../services/api';
import { useAuth } from '../context/AuthContext';
import {
  Card3D,
  Button,
  Badge,
  Input,
  Modal,
  StatCard
} from '../components';

const emptyArea = {
  name: '',
  description: '',
  totalSlots: '',
  openingTime: '08:00',
  closingTime: '18:00',
  isActive: true
};

const AreasPage = () => {
  const { user } = useAuth();
  const [areas, setAreas] = useState([]);
  const [form, setForm] = useState(emptyArea);
  const [editingId, setEditingId] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const isAdmin = user?.role === 'admin';

  const loadAreas = async () => {
    try {
      const { data } = await api.get('/areas');
      setAreas(data.data || []);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Unable to load parking areas.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAreas();
  }, []);

  useEffect(() => {
    const closeOnEscape = (event) => {
      if (event.key === 'Escape' && !saving) {
        setModalOpen(false);
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [saving]);

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyArea);
    setModalOpen(true);
  };

  const openEdit = (area) => {
    setEditingId(area._id);
    setForm({
      name: area.name || '',
      description: area.description || '',
      totalSlots: area.totalSlots ?? '',
      openingTime: area.openingTime || '08:00',
      closingTime: area.closingTime || '18:00',
      isActive: area.isActive !== false
    });
    setModalOpen(true);
  };

  const saveArea = async (event) => {
    event?.preventDefault?.();
    if (saving) return;
    setSaving(true);
    try {
      const payload = { ...form, totalSlots: Number(form.totalSlots) };
      if (editingId) {
        await api.put(`/areas/${editingId}`, payload);
        toast.success('Area updated.');
      } else {
        await api.post('/areas', payload);
        toast.success('Area created.');
      }
      setModalOpen(false);
      setForm(emptyArea);
      setEditingId(null);
      loadAreas();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not save area.');
    } finally {
      setSaving(false);
    }
  };

  const deleteArea = async (id) => {
    if (!window.confirm('Delete this parking area?')) return;
    try {
      await api.delete(`/areas/${id}`);
      toast.success('Area deleted.');
      loadAreas();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Could not delete area.');
    }
  };

  // Safe area metrics computation for campus-wide summary cards
  const stats = useMemo(() => {
    const totalZones = areas.length;
    const totalSlots = areas.reduce((sum, a) => sum + (Number(a.totalSlots) || 0), 0);
    const availableSlots = areas.reduce((sum, a) => sum + (Number(a.availableSlots) || 0), 0);
    const totalOccupied = areas.reduce((sum, a) => sum + (Number(a.occupiedSlots) || 0), 0);
    const totalReserved = areas.reduce((sum, a) => sum + (Number(a.reservedSlots) || 0), 0);
    const committedSlots = totalOccupied + totalReserved;
    const committedCapacity = totalSlots > 0
      ? Math.min(100, Math.max(0, Math.round((committedSlots / totalSlots) * 100)))
      : 0;

    return {
      totalZones,
      totalSlots,
      availableSlots,
      committedCapacity
    };
  }, [areas]);

  return (
    <div className="space-y-6">
      {/* Premium 3D Page Header */}
      <Card3D elevation="md" as="header">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {/* 3D Glowing Map / Zone Emblem */}
            <div className="relative flex h-12 w-12 sm:h-14 sm:w-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary-500 via-primary-600 to-cyan-500 p-0.5 shadow-glow-cyan-sm">
              <div className="flex h-full w-full items-center justify-center rounded-[14px] bg-[#0A1020]/90 backdrop-blur-sm">
                <FaMapMarkedAlt className="h-5 w-5 sm:h-6 sm:w-6 text-cyan-300 drop-shadow-[0_0_8px_rgba(34,211,238,0.8)]" />
              </div>
            </div>
            <div>
              <div className="flex items-center gap-2.5">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                  Parking areas
                </h1>
                <span className="hidden sm:inline-block h-2 w-2 rounded-full bg-cyan-400 shadow-[0_0_8px_#22D3EE]" />
              </div>
              <p className="mt-0.5 text-xs sm:text-sm font-medium text-slate-400">
                Manage campus parking zones and capacities.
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
              Add area
            </Button>
          )}
        </div>
      </Card3D>

      {/* Area Summary Cards (StatCards) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          title="Total Zones"
          value={stats.totalZones}
          icon={<FaMapMarkedAlt />}
          glow="cyan"
          loading={loading}
        />
        <StatCard
          title="Total Slots"
          value={stats.totalSlots}
          icon={<FaParking />}
          glow="blue"
          loading={loading}
        />
        <StatCard
          title="Available Slots"
          value={stats.availableSlots}
          icon={<FaCar />}
          glow="cyan"
          loading={loading}
        />
        <StatCard
          title="Committed Capacity"
          value={`${stats.committedCapacity}%`}
          icon={<FaChartPie />}
          glow="blue"
          loading={loading}
        />
      </div>

      {/* Main Content Area */}
      {loading ? (
        <Card3D elevation="md" className="flex min-h-[260px] flex-col items-center justify-center p-8">
          <div className="flex items-center gap-3 text-cyan-300">
            <div className="h-6 w-6 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent shadow-glow-cyan-sm" />
            <span className="font-medium text-slate-300">Loading areas...</span>
          </div>
        </Card3D>
      ) : areas.length === 0 ? (
        /* Empty State */
        <Card3D elevation="md" className="flex flex-col items-center justify-center p-12 text-center">
          <div className="relative mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-cyan-500/30 bg-cyan-950/40 text-cyan-accent shadow-[0_0_20px_-3px_rgba(34,211,238,0.25)]">
            <FaMapMarkedAlt className="text-3xl text-cyan-300" />
          </div>
          <h3 className="text-lg font-semibold text-text-main">No parking areas configured</h3>
          <p className="mt-1 max-w-md text-sm text-text-secondary">
            Create and manage campus parking zones, configure operating hours, and track real-time slot capacity.
          </p>
          {isAdmin && (
            <div className="mt-6">
              <Button variant="cyan" leftIcon={<FaPlus />} onClick={openCreate}>
                Add area
              </Button>
            </div>
          )}
        </Card3D>
      ) : (
        /* Area Cards Grid */
        <div className="grid gap-6 lg:grid-cols-2">
          {areas.map((area) => {
            const total = Number(area.totalSlots) || 0;
            const available = Number(area.availableSlots) || 0;
            const occupied = Number(area.occupiedSlots) || 0;
            const reserved = Number(area.reservedSlots) || 0;
            const committed = occupied + reserved;
            const committedPct = total > 0
              ? Math.min(100, Math.max(0, Math.round((committed / total) * 100)))
              : 0;

            return (
              <Card3D
                key={area._id}
                elevation="md"
                className="flex flex-col justify-between transition-all duration-200 hover:border-cyan-500/30"
              >
                <div className="space-y-4">
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-lg font-bold tracking-tight text-white">{area.name}</h2>
                        {area.isActive !== false ? (
                          <Badge variant="success" dot size="sm">Active</Badge>
                        ) : (
                          <Badge variant="default" dot size="sm">Inactive</Badge>
                        )}
                        <Badge variant="cyan" size="sm" icon={<FaClock className="text-[10px]" />}>
                          {area.openingTime || '08:00'} - {area.closingTime || '18:00'}
                        </Badge>
                      </div>
                      <p className="text-xs sm:text-sm text-text-secondary line-clamp-2">
                        {area.description || 'No description provided.'}
                      </p>
                    </div>

                    {isAdmin && (
                      <div className="flex shrink-0 items-center gap-2">
                        <Button
                          variant="secondary"
                          size="sm"
                          aria-label={`Edit ${area.name}`}
                          icon={<FaEdit />}
                          onClick={() => openEdit(area)}
                          className="h-8 w-8 !p-0"
                        />
                        <Button
                          variant="danger"
                          size="sm"
                          aria-label={`Delete ${area.name}`}
                          icon={<FaTrash />}
                          onClick={() => deleteArea(area._id)}
                          className="h-8 w-8 !p-0"
                        />
                      </div>
                    )}
                  </div>

                  {/* Capacity Progress Bar */}
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between text-xs font-medium">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-text-muted">
                        Capacity Breakdown
                      </span>
                      <span className="text-text-secondary">
                        <span className="font-bold text-cyan-300">{committedPct}%</span> committed
                      </span>
                    </div>
                    <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-slate-950/80 p-0.5 border border-white/5 shadow-inner">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-cyan-500 via-primary-500 to-primary-600 transition-all duration-300 shadow-glow-cyan-sm"
                        style={{ width: `${committedPct}%` }}
                        role="progressbar"
                        aria-valuenow={committedPct}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${area.name} capacity utilization`}
                      />
                    </div>
                  </div>

                  {/* 2x2 Metric Tiles */}
                  <div className="grid grid-cols-2 gap-3 pt-2">
                    <div className="rounded-xl border border-white/5 bg-secondary/50 p-3 shadow-inner-depth">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-400">Total slots</p>
                      <p className="mt-1 text-xl font-bold tracking-tight text-white">{area.totalSlots ?? 0}</p>
                    </div>
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/20 p-3 shadow-inner-depth">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-400">Available</p>
                      <p className="mt-1 text-xl font-bold tracking-tight text-emerald-300">{area.availableSlots ?? 0}</p>
                    </div>
                    <div className="rounded-xl border border-rose-500/20 bg-rose-950/20 p-3 shadow-inner-depth">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-rose-400">Occupied</p>
                      <p className="mt-1 text-xl font-bold tracking-tight text-rose-300">{area.occupiedSlots ?? 0}</p>
                    </div>
                    <div className="rounded-xl border border-amber-500/20 bg-amber-950/20 p-3 shadow-inner-depth">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-400">Reserved</p>
                      <p className="mt-1 text-xl font-bold tracking-tight text-amber-300">{area.reservedSlots ?? 0}</p>
                    </div>
                  </div>
                </div>
              </Card3D>
            );
          })}
        </div>
      )}

      {/* Create / Edit Area Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => {
          if (!saving) setModalOpen(false);
        }}
        title={editingId ? 'Edit area' : 'Add area'}
        description="Configure campus parking zone capacity, operating schedule, and availability."
        size="lg"
        glow="cyan"
        closeOnOverlayClick={!saving}
        closeOnEscape={false}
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
              form="area-form"
              variant="cyan"
              loading={saving}
              loadingText="Saving…"
              disabled={saving}
            >
              Save
            </Button>
          </>
        }
      >
        <form id="area-form" onSubmit={saveArea} className="space-y-4">
          <Input
            label="Area name"
            id="area-name-input"
            name="name"
            required
            value={form.name}
            onChange={(event) => setForm({ ...form, name: event.target.value })}
            placeholder="e.g. North Campus Lot A"
          />

          <div className="w-full space-y-1.5">
            <label
              htmlFor="area-description-input"
              className="block text-xs font-semibold uppercase tracking-wider text-text-secondary"
            >
              Description
            </label>
            <textarea
              id="area-description-input"
              name="description"
              rows={3}
              value={form.description}
              onChange={(event) => setForm({ ...form, description: event.target.value })}
              placeholder="Zone location details, capacity notes, or surface type..."
              className="w-full rounded-xl border border-white/10 bg-secondary/90 px-4 py-3 text-sm text-text-main placeholder-text-muted/60 transition-all duration-200 outline-none shadow-[inset_0_2px_4px_rgba(0,0,0,0.45)] hover:border-white/20 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/20 focus:shadow-[0_0_15px_-3px_rgba(34,211,238,0.25)] min-h-[90px]"
            />
          </div>

          <Input
            label="Total slots"
            id="area-total-slots-input"
            name="totalSlots"
            type="number"
            min="1"
            required
            value={form.totalSlots}
            onChange={(event) => setForm({ ...form, totalSlots: event.target.value })}
            placeholder="e.g. 50"
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Opening time"
              id="area-opening-time-input"
              name="openingTime"
              type="time"
              required
              value={form.openingTime}
              onChange={(event) => setForm({ ...form, openingTime: event.target.value })}
            />
            <Input
              label="Closing time"
              id="area-closing-time-input"
              name="closingTime"
              type="time"
              required
              value={form.closingTime}
              onChange={(event) => setForm({ ...form, closingTime: event.target.value })}
            />
          </div>

          <label
            htmlFor="area-is-active-input"
            className="flex items-center gap-3 cursor-pointer text-sm font-medium text-text-secondary select-none pt-1"
          >
            <input
              id="area-is-active-input"
              name="isActive"
              type="checkbox"
              checked={form.isActive}
              onChange={(event) => setForm({ ...form, isActive: event.target.checked })}
              className="h-4 w-4 rounded border-white/20 bg-secondary text-cyan-accent focus:ring-cyan-400 focus:ring-offset-0 transition-all cursor-pointer"
            />
            <span>Area is active</span>
          </label>
        </form>
      </Modal>
    </div>
  );
};

export default AreasPage;
