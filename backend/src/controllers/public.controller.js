import College from "../models/college.model.js";
import Department from "../models/department.model.js";
import { sendServerError } from "../services/serverError.service.js";

// GET /api/public/colleges — colleges and their departments for the signup form.
// Small, rarely changes, so browsers may cache it for an hour.
export const getColleges = async (req, res) => {
  try {
    const [colleges, departments] = await Promise.all([
      College.find().select("name").sort({ name: 1 }).lean(),
      Department.find().select("name college_id").sort({ name: 1 }).lean(),
    ]);

    const byCollege = new Map(colleges.map((c) => [String(c._id), { _id: c._id, name: c.name, departments: [] }]));
    for (const d of departments) {
      byCollege.get(String(d.college_id))?.departments.push({ _id: d._id, name: d.name });
    }

    res.set("Cache-Control", "public, max-age=3600");
    res.status(200).json({ colleges: [...byCollege.values()] });
  } catch (err) {
    sendServerError(res, err);
  }
};
