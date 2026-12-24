import PropTypes from 'prop-types';

// Shared PropTypes shapes for data passed between layout components.
export const userShape = PropTypes.shape({
  id: PropTypes.string,
  _id: PropTypes.string,
  name: PropTypes.string,
  email: PropTypes.string,
  role: PropTypes.oneOf(['student', 'lecturer', 'staff', 'security', 'admin'])
});

export const notificationShape = PropTypes.shape({
  _id: PropTypes.string.isRequired,
  title: PropTypes.string,
  message: PropTypes.string,
  isRead: PropTypes.bool,
  createdAt: PropTypes.string
});
