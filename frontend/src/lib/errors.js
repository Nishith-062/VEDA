// Turns a failed API request (an axios error) into text for the person using the app.
// Pure function, so it can be unit-tested in Node.
//
// 4xx answers carry messages written for people ("Class not found", "Department already
// exists"). 5xx answers can carry internal error text (library or database messages), so
// they get a plain message instead, as do requests that never reached the server.

export const errorText = (err, t) => {
  const response = err?.response;
  if (!response) return t("errNetwork");
  const { status, data } = response;
  if (status >= 400 && status < 500) {
    const message = data?.message || data?.error;
    if (typeof message === "string" && message.trim()) return message;
  }
  return t("errServer");
};

// The server answered that this person can't have the item (not their course) or that it
// doesn't exist — unlike a failed connection, trying again won't help.
export const isAccessError = (err) => [403, 404].includes(err?.response?.status);
