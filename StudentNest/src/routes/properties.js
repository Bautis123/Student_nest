const express = require('express');
const router = express.Router();
const {
  createProperty,
  getProperties,
  getPropertyById,
  addRooms,
  trackContactClick,
  getMyProperties,
  getMyPropertyById,
  getSchools,
  updateProperty,
  deletePropertyLandlord,
  updateRoomAvailability
} = require('../controllers/properties');
const { verifyToken, isLandlord } = require('../middleware/auth');
const listingReports = require('../controllers/listingReports');
const { limits } = require('../middleware/rateLimit');

// Static routes first - before any :id routes
router.get('/schools', getSchools);
router.get('/landlord/my-properties', verifyToken, isLandlord, getMyProperties);
router.get('/landlord/my-properties/:id', verifyToken, isLandlord, getMyPropertyById);

// Public routes
router.get('/', getProperties);
router.get('/:id', getPropertyById);
router.post('/:id/contact', trackContactClick);
router.post('/:id/report', limits.report, listingReports.reportListing);

// Landlord protected routes
router.post('/', verifyToken, isLandlord, createProperty);
router.post('/:property_id/rooms', verifyToken, isLandlord, addRooms);

//Available for landlords to update property details and room availability
router.patch('/rooms/:room_id', verifyToken, isLandlord, updateRoomAvailability);
router.patch('/:id', verifyToken, isLandlord, updateProperty);

module.exports = router;
