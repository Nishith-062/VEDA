import { RoomServiceClient, AccessToken } from "livekit-server-sdk";
import "./env.js";

export const wsUrl = process.env.LIVEKIT_URL; // e.g. ws://localhost:7880
const apiKey = process.env.LIVEKIT_API_KEY;
const apiSecret = process.env.LIVEKIT_API_SECRET;

const roomService = () => new RoomServiceClient(wsUrl, apiKey, apiSecret);

// Creates the LiveKit room for a class. Resolves if the room already exists; throws on other errors.
export const createRoom = async (roomName) => {
  try {
    await roomService().createRoom({
      name: roomName,
      emptyTimeout: 60, // seconds before an empty room closes
      maxParticipants: 20,
    });
  } catch (err) {
    if (!String(err?.message).includes("already exists")) throw err;
  }
};

// Deletes the LiveKit room for a class. Never throws: the class is already marked ended,
// and LiveKit closes empty rooms on its own after emptyTimeout.
export const deleteRoom = async (roomName) => {
  try {
    await roomService().deleteRoom(roomName);
  } catch (err) {
    console.error(`Failed to delete LiveKit room ${roomName}:`, err.message);
  }
};

// Returns a signed LiveKit join token for `identity` with the given room grant.
export const createAccessToken = (identity, grant) => {
  const at = new AccessToken(apiKey, apiSecret, { identity });
  at.addGrant(grant);
  return at.toJwt();
};
