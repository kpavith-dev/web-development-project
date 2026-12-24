export const sendSuccess = (res, data, message = 'Success', statusCode = 200, pagination) => {
  return res.status(statusCode).json({ success: true, message, data, ...(pagination ? { pagination } : {}) });
};

// `details` adds machine-readable fields (e.g. `code`) that clients can branch on.
export const sendError = (res, message = 'Server error', statusCode = 500, details) => {
  return res.status(statusCode).json({ success: false, message, ...(details || {}) });
};
