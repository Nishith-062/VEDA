// Responses for unexpected errors (500).
//
// The error's own message can name libraries, settings or database internals
// ("Must supply api_key", a Mongo error), so it is logged here for whoever runs the
// server and never sent to the client. Messages meant for people belong in 4xx answers.

export const SERVER_ERROR_MESSAGE = "Something went wrong on the server. Please try again later.";

// Logs `err` with the request it broke and sends a 500. `fields` keeps a route's usual
// response shape, e.g. { success: false }.
export const sendServerError = (res, err, fields = {}) => {
  const req = res.req;
  console.error(`${req?.method} ${req?.originalUrl} failed:`, err);
  return res.status(500).json({ ...fields, message: SERVER_ERROR_MESSAGE });
};
