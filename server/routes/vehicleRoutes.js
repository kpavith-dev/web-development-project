import express from 'express';
import { createVehicle, getVehicles, updateVehicle, deleteVehicle, getAdminVehicles, verifyVehicle, rejectVehicle, setVehicleActiveState } from '../controllers/vehicleController.js';
import { authenticate, authorizeRole } from '../middleware/authMiddleware.js';
import { createImageUpload } from '../middleware/uploadMiddleware.js';

// Validates declared type, size, and the file's actual content (magic bytes); the controller
// then stores it through the configured storage driver (services/storage).
const uploadVehicleImage = createImageUpload({ fieldName: 'image' });

const router = express.Router();

router.post('/', authenticate, uploadVehicleImage, createVehicle);
router.get('/admin', authenticate, authorizeRole('admin'), getAdminVehicles);
router.patch('/:id/verify', authenticate, authorizeRole('admin'), verifyVehicle);
router.patch('/:id/reject', authenticate, authorizeRole('admin'), rejectVehicle);
router.patch('/:id/active', authenticate, authorizeRole('admin'), setVehicleActiveState);
router.get('/', authenticate, getVehicles);
router.put('/:id', authenticate, uploadVehicleImage, updateVehicle);
router.delete('/:id', authenticate, deleteVehicle);

export default router;
