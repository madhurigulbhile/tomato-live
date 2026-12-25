const jwt = require('jsonwebtoken');

// every error has the same shape
const fail = (res, status, code, message) =>
  res.status(status).json({ error: { code, message } });

const makeToken = (user) =>
  jwt.sign({ id: user.id, role: user.role }, process.env.JWT_SECRET, { expiresIn: '7d' });

// use as auth('rider') to allow only riders
const auth = (...roles) => (req, res, next) => {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return fail(res, 401, 'UNAUTHORIZED', 'Login required');
  }
  if (roles.length && !roles.includes(req.user.role))
    return fail(res, 403, 'FORBIDDEN', 'Not allowed for your role');
  next();
};

module.exports = { fail, makeToken, auth };