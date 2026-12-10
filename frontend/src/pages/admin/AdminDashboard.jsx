import React, { useEffect, useState } from "react";
import * as adminApi from "../../api/admin.api";
import { useAuthStore } from "../../store/useAuthStore";
import { GraduationCap, Users, BookOpen, Plus, UserPlus } from "lucide-react";
import toast from "react-hot-toast";
import StatsCard from "../../components/admin/StatsCard";
import DepartmentCard from "../../components/admin/DepartmentCard";
import CreateDepartmentModal from "../../components/admin/CreateDepartmentModal";
import InviteAdminModal from "../../components/admin/InviteAdminModal";
import PendingTeachers from "../../components/admin/PendingTeachers";

const AdminDashboard = () => {
  const { token } = useAuthStore();
  const [isModalOpen, setModalOpen] = useState(false);
  const [isInviteOpen, setInviteOpen] = useState(false);
  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchDepartments = async () => {
      try {
        setLoading(true);
        const response = await adminApi.getDepartments();
        setDepartments(response.data.departments || []);
      } catch (error) {
        console.error("Failed to fetch departments:", error);
        toast.error("Could not fetch departments.");
      } finally {
        setLoading(false);
      }
    };
    if (token) {
      fetchDepartments();
    }
  }, [token]);

  const handleCreate = async (data) => {
    const toastId = toast.loading("Creating department...");
    try {
      const response = await adminApi.createDepartment(data);
      setDepartments([...departments, response.data.department]);
      setModalOpen(false);
      toast.success("Department created successfully!", { id: toastId });
    } catch (error) {
      console.error("Error creating department:", error);
      toast.error(
        error.response?.data?.message || "Failed to create department.",
        { id: toastId }
      );
    }
  };

  
  const totalStudents = departments.reduce(
    (a, b) => a + (b.totalStudents || 0),
    0
  );
  const totalFaculty = departments.reduce(
    (a, b) => a + (b.totalFaculty || 0),
    0
  );
  const totalDepartments = departments.length;

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b shadow-sm">
        <div className="max-w-7xl mx-auto px-6 py-4 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-gradient-to-br from-indigo-600 to-purple-600 p-2.5">
              <GraduationCap className="h-7 w-7 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold text-gray-900">
                College Admin
              </h1>
              <p className="text-sm text-gray-500">Management Dashboard</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setInviteOpen(true)}
              className="flex cursor-pointer items-center gap-2 rounded-lg border border-indigo-200 bg-white px-4 py-2 text-indigo-700 transition-all duration-300 ease-in-out hover:-translate-y-1 hover:bg-indigo-50"
            >
              <UserPlus className="h-4 w-4" />
              Invite Admin
            </button>
            <button
              onClick={() => setModalOpen(true)}
              className="flex cursor-pointer items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-white shadow-md transition-all duration-300 ease-in-out hover:-translate-y-1 hover:bg-indigo-700 hover:shadow-lg"
            >
              <Plus className="h-4 w-4" />
              New Department
            </button>
          </div>

          <InviteAdminModal isOpen={isInviteOpen} onClose={() => setInviteOpen(false)} />

          <CreateDepartmentModal
            isOpen={isModalOpen}
            onClose={() => setModalOpen(false)}
            onCreate={handleCreate}
          />
        </div>
      </header>

      {/* Stats Cards */}
      <main className="max-w-7xl mx-auto px-6 py-8">
        <PendingTeachers />
        <div className="grid gap-6 md:grid-cols-3 mb-12">
          <StatsCard
            title="Total Departments"
            value={totalDepartments}
            icon={<BookOpen className="h-6 w-6 text-indigo-600" />}
          />
          <StatsCard
            title="Total Students"
            value={totalStudents}
            icon={<Users className="h-6 w-6 text-indigo-600" />}
          />
          <StatsCard
            title="Total Faculty"
            value={totalFaculty}
            icon={<GraduationCap className="h-6 w-6 text-indigo-600" />}
          />
        </div>

        {/* Departments Section */}
        <div>
          <h2 className="text-2xl font-bold text-gray-900 mb-1">
            Departments
          </h2>
          <p className="text-gray-500 mb-6">
            Manage departments, faculty, students, and courses
          </p>

          {loading ? (
            <p className="text-center text-gray-500">Loading departments...</p>
          ) : (
            <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
              {departments.map((dept) => (
                <DepartmentCard key={dept._id} dept={dept} />
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};

export default AdminDashboard;