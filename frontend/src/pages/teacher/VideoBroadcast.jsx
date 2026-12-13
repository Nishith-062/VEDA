import React, { useEffect, useState } from "react";
import {
  LiveKitRoom,
  useTracks,
  ControlBar,
  GridLayout,
  ParticipantTile,
  useParticipantContext,
  useParticipants,
} from "@livekit/components-react";
import { Track } from "livekit-client";
import { VideoOff } from "lucide-react";
import { useNavigate, useParams } from "react-router-dom";
import * as liveClassApi from "../../api/liveClass.api";
import { notifyLiveClassStarted } from "../../api/notification.api";

import "@livekit/components-styles"; // ✅ add this
import { useAuthStore } from "../../store/useAuthStore";

// import { ParticipantLoop, ParticipantName } from "@livekit/components-react";

// function ParticipantNamesView() {
//   const participants = useParticipants();

//   return (
//     <div>
//       <ParticipantLoop participants={participants}>
//         <div
//           style={{
//             margin: "4px",
//             padding: "4px 8px",
//             display: "inline-block",
//             border: "1px solid #ccc",
//             borderRadius: "4px",
//           }}
//         >
//           <ParticipantName />
//         </div>
//       </ParticipantLoop>
//     </div>
//   );
// }

const TracksView = () => {
  // ✅ useTracks is inside LiveKitRoom context

  const tracks = useTracks(
    [
      { source: Track.Source.Camera, withPlaceholder: false },
      { source: Track.Source.ScreenShare, withPlaceholder: false },
    ],
    { onlySubscribed: true }
  );
  return (
    <GridLayout
      tracks={tracks}
      style={{ height: "calc(100vh - var(--lk-control-bar-height))" }}
    >
      {/* The GridLayout accepts zero or one child. The child is used
      as a template to render all passed in tracks. */}
      <ParticipantTile />
    </GridLayout>
  );
};

const VideoBroadcast = () => {
  const { token, authUser } = useAuthStore();
  // console.log(authUser._id);
  const { id } = useParams();
  const navigate = useNavigate();

  // console.log(token);
  const [details, setDetails] = useState({
    token: "",
    wsUrl: "",
    roomName: "",
    class: "",
  });
  const [startError, setStartError] = useState("");

  useEffect(() => {
    if (!token) return; // wait until token is ready

    const fetchData = async () => {
      try {
        const res = await liveClassApi.startClass(id);

        setDetails({
          token: res.data.token,
          wsUrl: res.data.wsUrl,
          roomName: res.data.roomName,
          class: res.data.class,
        });

      } catch (error) {
        console.error("Error starting class:", error);
        // 4xx messages are meant for people ("Class not found"); 5xx ones are internal
        const status = error.response?.status;
        const serverMessage = status >= 400 && status < 500 ? error.response?.data?.message : "";
        setStartError(serverMessage || "The class could not be started. Please try again.");
      }
    };

    fetchData();
  }, [id, token]);

  // Tell students only once the class has really started
  useEffect(() => {
    if (!details.token) return;
    async function pushNotification() {
      try {
        const res = await notifyLiveClassStarted();
        console.log(res.data);
      } catch (error) {
        console.error("Error fetching class details:", error);
      }
    }
    pushNotification();
  }, [details.token, token]);

  // console.log(details);
  async function Disconnect() {
    try {
      await liveClassApi.endClass(id);

      navigate("/teacher");
    } catch (error) {
      console.error("Error fetching class details:", error);
    }
  }

  if (startError) {
    return (
      <div className="h-screen flex items-center justify-center bg-gradient-to-br from-red-50 to-pink-100 px-6">
        <div className="text-center max-w-md">
          <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
            <VideoOff size={32} className="text-red-500" />
          </div>
          <p className="text-gray-800 text-lg font-medium">Unable to start the live class</p>
          <p className="text-gray-600 mt-2">{startError}</p>
          <button
            onClick={() => navigate("/teacher/live")}
            className="mt-6 px-6 py-2 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700 cursor-pointer"
          >
            Back to live classes
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ height: "100vh" }}>
      <LiveKitRoom
        audio
        video
        token={details.token}
        serverUrl={details.wsUrl}
        data-lk-theme="default" // optional LiveKit styling
        onDisconnected={Disconnect} // ✅ redirect after leave
      >
        <TracksView />
        <ControlBar />
        {/* <ParticipantNamesView /> */}
      </LiveKitRoom>
    </div>
  );
};

export default VideoBroadcast;
