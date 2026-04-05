import { useNavigate } from "react-router-dom";
import { getUsername, logout } from "../auth";
import { useEffect, useState } from "react";

export default function UserDashboard() {
  const navigate = useNavigate();
  const username = getUsername() || "";
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  useEffect(() => {
    const fetchViolations = async () => {
      if (!username) {
        setLoading(false);
        setError("No logged in user found.");
        return;
      }

      try {
        setLoading(true);
        setError("");
        const response = await fetch(
          `http://localhost:5000/api/violations/user/${encodeURIComponent(username)}`,
        );
        const data = await response.json().catch(() => null);
        if (!response.ok || !data) {
          throw new Error(
            (data && data.error) || `Request failed (${response.status})`,
          );
        }
        setResult(data);
      } catch (fetchError) {
        setError(fetchError.message || "Failed to load your violations");
      } finally {
        setLoading(false);
      }
    };

    fetchViolations();
  }, [username]);

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  const redlightRecords = (result?.records || []).filter(
    (record) => record.type === "redlight",
  );
  const helmetRecords = (result?.records || []).filter(
    (record) => record.type === "helmet",
  );

  return (
    <div className="min-h-screen bg-linear-to-br from-purple-50 to-indigo-100 border-8 border-white">
      <nav className="flex justify-between items-center bg-linear-to-r from-purple-900 to-indigo-900 text-white px-6 py-4 shadow-lg">
        <h1 className="text-2xl font-bold">User Dashboard</h1>
        <button
          onClick={handleLogout}
          className="bg-red-600 hover:bg-red-700 px-4 py-2 rounded"
        >
          Logout
        </button>
      </nav>

      <div className="p-6 flex gap-6">
        {/* Left Section */}
        <div className="flex-1">
          <p className="text-lg text-slate-900 mb-4">
            View your traffic violation reports and evidence
          </p>

          {loading && (
            <div className="p-4 bg-white rounded-lg shadow">
              Loading violations...
            </div>
          )}

          {error && (
            <div className="p-4 bg-white rounded-lg shadow text-red-700 font-semibold">
              {error}
            </div>
          )}

          {!loading && !error && (
            <div className="space-y-4">
              <div className="p-4 bg-white rounded-lg shadow">
                <p className="font-semibold text-slate-900 text-lg">
                  Total Violations: {result?.summary?.totalViolations ?? 0}
                </p>
              </div>

              <div className="p-4 bg-white rounded-lg shadow">
                <p className="font-semibold text-red-700">
                  Red-Light Violations: {result?.redlight?.count ?? 0}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {redlightRecords.slice(0, 8).map((item, idx) => (
                    <a
                      key={`user-red-${idx}`}
                      href={`http://localhost:5000${item.imageUrl}`}
                      target="_blank"
                      rel="noreferrer"
                      className="block"
                    >
                      <img
                        src={`http://localhost:5000${item.imageUrl}`}
                        alt={`Red light evidence ${idx + 1}`}
                        className="w-full h-28 object-cover rounded border"
                      />
                      <p className="text-[11px] mt-1 text-slate-700 truncate">
                        Violation ID: {item.id}
                      </p>
                      <p className="text-[11px] mt-1 text-slate-700 truncate">
                        Plate: {item.detectedPlate || "Not detected"}
                      </p>
                    </a>
                  ))}
                </div>
              </div>

              <div className="p-4 bg-white rounded-lg shadow">
                <p className="font-semibold text-amber-700">
                  Helmet Violations: {result?.helmet?.count ?? 0}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {helmetRecords.slice(0, 8).map((item, idx) => (
                    <a
                      key={`user-helmet-${idx}`}
                      href={`http://localhost:5000${item.imageUrl}`}
                      target="_blank"
                      rel="noreferrer"
                      className="block"
                    >
                      <img
                        src={`http://localhost:5000${item.imageUrl}`}
                        alt={`Helmet evidence ${idx + 1}`}
                        className="w-full h-28 object-cover rounded border"
                      />
                      <p className="text-[11px] mt-1 text-slate-700 truncate">
                        Violation ID: {item.id}
                      </p>
                      <p className="text-[11px] mt-1 text-slate-700 truncate">
                        Plate: {item.detectedPlate || "Not detected"}
                      </p>
                    </a>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Section - User Information */}
        <div className="w-80 bg-white rounded-lg shadow-lg p-6">
          <div className="flex flex-col items-center">
            {/* User Photo */}
            <img
              src="https://via.placeholder.com/120?text=User"
              alt="User Profile"
              className="w-32 h-32 rounded-full border-4 border-indigo-400 mb-4 object-cover"
            />

            {/* User Details */}
            <h3 className="text-xl font-bold text-slate-900 mb-4">
              {username || "User"}
            </h3>

            <div className="w-full space-y-3">
              <div className="border-b pb-2">
                <p className="text-sm text-gray-600">Full Name</p>
                <p className="font-semibold text-slate-900">
                  {username || "N/A"}
                </p>
              </div>

              <div className="border-b pb-2">
                <p className="text-sm text-gray-600">Username</p>
                <p className="font-semibold text-slate-900">
                  {username || "N/A"}
                </p>
              </div>

              <div className="border-b pb-2">
                <p className="text-sm text-gray-600">Account Role</p>
                <p className="font-semibold text-slate-900">User</p>
              </div>

              <div className="border-b pb-2">
                <p className="text-sm text-gray-600">Total Violations</p>
                <p className="font-semibold text-slate-900">
                  {result?.summary?.totalViolations ?? 0}
                </p>
              </div>

              <div>
                <p className="text-sm text-gray-600">License Status</p>
                <p className="font-semibold text-green-600">Active</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
