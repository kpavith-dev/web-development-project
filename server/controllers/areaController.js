import mongoose from 'mongoose';
import ParkingArea from '../models/ParkingArea.js';
import ParkingSlot from '../models/ParkingSlot.js';
import Reservation from '../models/Reservation.js';
import { sendSuccess, sendError } from '../utils/response.js';

export const getAreas = async (req, res) => {
  try {
    if (!mongoose.connection.readyState || mongoose.connection.readyState !== 1) {
      return sendSuccess(res, [], 'Parking areas fetched');
    }
    const [areas, slotCounts] = await Promise.all([
      ParkingArea.find(),
      // Inactive slots cannot be booked, so they are left out, as on the dashboard and in reports.
      ParkingSlot.aggregate([{ $match: { isActive: true } }, { $group: { _id: { area: '$parkingArea', status: '$status' }, count: { $sum: 1 } } }])
    ]);
    const countsByArea = slotCounts.reduce((result, item) => {
      const key = item._id.area.toString();
      result[key] ||= { availableSlots: 0, reservedSlots: 0, occupiedSlots: 0, maintenanceSlots: 0 };
      result[key][`${item._id.status}Slots`] = item.count;
      return result;
    }, {});
    const enrichedAreas = areas.map((area) => ({ ...area.toObject(), ...(countsByArea[area._id.toString()] || {}) }));
    return sendSuccess(res, enrichedAreas, 'Parking areas fetched');
  } catch (error) {
    return sendError(res, error.message, 500);
  }
};

export const createArea = async (req, res) => {
  try {
    const fields = ['name', 'description', 'totalSlots', 'openingTime', 'closingTime', 'isActive'];
    const payload = fields.reduce((result, field) => {
      if (req.body[field] !== undefined) result[field] = req.body[field];
      return result;
    }, {});
    const area = await ParkingArea.create(payload);
    return sendSuccess(res, area, 'Parking area created', 201);
  } catch (error) {
    return sendError(res, error.message, 500);
  }
};

export const updateArea = async (req, res) => {
  try {
    const existing = await ParkingArea.findById(req.params.id);
    if (!existing) return sendError(res, 'Parking area not found', 404);
    if (req.body.totalSlots !== undefined) {
      const slotCount = await ParkingSlot.countDocuments({ parkingArea: req.params.id });
      if (Number(req.body.totalSlots) < slotCount) return sendError(res, `Capacity cannot be below the ${slotCount} existing slots`, 400);
    }
    const openingTime = req.body.openingTime ?? existing.openingTime;
    const closingTime = req.body.closingTime ?? existing.closingTime;
    if (closingTime <= openingTime) return sendError(res, 'Closing time must be after opening time', 400);
    const fields = ['name', 'description', 'totalSlots', 'openingTime', 'closingTime', 'isActive'];
    const payload = fields.reduce((result, field) => {
      if (req.body[field] !== undefined) result[field] = req.body[field];
      return result;
    }, {});
    const area = await ParkingArea.findByIdAndUpdate(req.params.id, payload, { new: true, runValidators: true });
    return sendSuccess(res, area, 'Parking area updated');
  } catch (error) {
    return sendError(res, error.message, 500);
  }
};

export const deleteArea = async (req, res) => {
  try {
    const area = await ParkingArea.findById(req.params.id);
    if (!area) return sendError(res, 'Parking area not found', 404);
    const slots = await ParkingSlot.find({ parkingArea: area._id }).select('_id');
    const slotIds = slots.map((slot) => slot._id);
    const activeReservation = slotIds.length && await Reservation.exists({ slot: { $in: slotIds }, status: { $in: ['pending', 'confirmed', 'checked-in'] } });
    if (activeReservation) return sendError(res, 'This area has active reservations and cannot be deleted', 409);
    if (slotIds.length) return sendError(res, 'Remove or deactivate the area’s parking slots before deleting it', 409);
    await area.deleteOne();
    return sendSuccess(res, null, 'Parking area deleted');
  } catch (error) {
    return sendError(res, error.message, 500);
  }
};
