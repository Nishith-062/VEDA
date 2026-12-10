import { RoomServiceClient, AccessToken } from "livekit-server-sdk";
import "./env.js";

export const wsUrl = process.env.LIVEKIT_URL; // e.g. ws://localhost:7880
const apiKey = process.env.LIVEKIT_API_KEY;
const apiSecret = process.env.LIVEKIT_API_SECRET;

const roomService = () => new RoomServiceClient(wsUrl, apiKey, apiSecret);

// Creates the LiveKit room for a class (fire-and-forget, as before).
export const createRoom = (roomName) => {
  roomService()
    .createRoom({
      name: roomName,
      emptyTimeout: 1 * 60,
      maxParticipants: 20,
    })
    .then((room) => {
      console.log("room created", room);
    });
};

// Deletes the LiveKit room for a class (fire-and-forget, as before).
export const deleteRoom = (roomName) => {
  roomService()
    .deleteRoom(roomName)
    .then(() => {
      console.log("room deleted");
    });
};

// Returns a signed LiveKit join token for `identity` with the given room grant.
export const createAccessToken = (identity, grant) => {
  const at = new AccessToken(apiKey, apiSecret, { identity });
  at.addGrant(grant);
  return at.toJwt();
};
