import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createVehicle, getVehicles, updateVehicle, deleteVehicle, getAdminVehicles, verifyVehicle, rejectVehicle, setVehicleActiveState } from '../controllers/vehicleController.js';
import { authenticate, authorizeRole } from '../middleware/authMiddleware.js';
import { createImageUpload } from '../middleware/uploadMiddleware.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const vehicleUploadDir = path.resolve(__dirname, '..', 'uploads', 'vehicles');

// Validates declared type, size, and the file's actual content (magic bytes).
const uploadVehicleImage = createImageUpload({ destination: vehicleUploadDir, fieldName: 'image' });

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
