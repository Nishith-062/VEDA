import LiveClass from "../models/liveClass.model.js";
import Course from "../models/course.model.js";
import { wsUrl, createRoom, deleteRoom, createAccessToken } from "../config/livekit.js";

// Teacher: schedule a new video live class.
export const scheduleClass = async (req, res) => {
  try {
    const { title, description, startTime } = req.body;
    const faculty_id = req.user._id;

    const course = await Course.findOne({ faculty_id }).select("_id");
    if (!course) {
      return res.status(400).json({
        success: false,
        message: "No course is assigned to you yet. Ask your admin to create one.",
      });
    }

    const roomName = `class-${faculty_id}-${Date.now()}`;

    const newClass = await LiveClass.create({
      faculty_id,
      course_id: course._id,
      title,
      description,
      startTime,
      streamId: roomName, // used as the LiveKit room name
    });

    res.status(201).json({ success: true, class: newClass });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Teacher: their scheduled and live classes.
export const getTeacherClasses = async (req, res) => {
  try {
    const classes = await LiveClass.find({
      faculty_id: req.user._id,
      status: { $in: ["scheduled", "live"] },
    });
    res.json({ success: true, classes });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Teacher: start a class and get a publisher token.
export const startClass = async (req, res) => {
  try {
    const { id } = req.params;
    const liveClass = await LiveClass.findById(id);
    if (!liveClass) return res.status(404).json({ message: "Class not found" });

    await createRoom(liveClass.streamId);

    liveClass.status = "live";
    await liveClass.save();

    const token = await createAccessToken(req.user.fullName.toString(), {
      room: liveClass.streamId,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
    });

    return res.json({
      success: true,
      token,
      wsUrl,
      roomName: liveClass.streamId,
      class: liveClass,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Teacher: end a class and close its room.
export const endClass = async (req, res) => {
  try {
    const { id } = req.params;
    const liveClass = await LiveClass.findById(id);

    if (!liveClass) return res.status(404).json({ message: "Class not found" });

    liveClass.status = "ended";
    liveClass.endTime = new Date();
    await liveClass.save();

    await deleteRoom(liveClass.streamId);

    res.json({ success: true, class: liveClass });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Student: all video live classes.
export const getClasses = async (req, res) => {
  try {
    const classes = await LiveClass.find({}).populate("faculty_id", "fullName email");
    res.json({ success: true, classes });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

// Student: join a started class with a viewer token.
export const joinClass = async (req, res) => {
  try {
    const { id } = req.params;
    const liveClass = await LiveClass.findById(id);

    if (!liveClass) return res.status(404).json({ message: "Class not found" });
    if (liveClass.status === "scheduled") {
      return res.status(403).json({ message: "Class not started yet" });
    }

    const token = await createAccessToken(req.user.fullName.toString(), {
      room: liveClass.streamId,
      roomJoin: true,
      canPublish: false, // viewers cannot publish media
      canPublishData: true,
      canSubscribe: true,
    });

    res.json({
      success: true,
      token,
      wsUrl,
      roomName: liveClass.streamId,
      class: liveClass,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};
