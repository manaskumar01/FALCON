import { useNavigate } from "react-router-dom";
import { logout } from "../auth";
import { useState } from "react";

export default function AdminDashboard() {
  const navigate = useNavigate();
  const [videoFile, setVideoFile] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const handleLogout = () => {
    logout();
    navigate("/");
  };

  const handleVideoUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      setError("");
      setResult(null);
      setVideoFile(file);
    }
  };

  const handleProcessVideo = async () => {
    if (!videoFile) {
      setError("Please select a video first.");
      return;
    }

    setProcessing(true);
    setError("");

    try {
      const formData = new FormData();
      formData.append("video", videoFile);

      const response = await fetch(
        "http://localhost:5000/api/violations/process",
        {
          method: "POST",
          body: formData,
        },
      );

      const data = await response.json().catch(() => null);
      if (!response.ok || !data) {
        const serverMessage = data
          ? [data.error, data.details].filter(Boolean).join(": ")
          : null;
        throw new Error(serverMessage || `Request failed (${response.status})`);
      }

      setResult(data);
    } catch (uploadError) {
      setError(uploadError.message || "Failed to process video");
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-linear-to-br from-purple-50 to-indigo-100 border-8 border-white">
      <nav className="flex justify-between items-center bg-linear-to-r from-purple-900 to-indigo-900 text-white px-6 py-4 shadow-lg">
        <h1 className="text-2xl font-bold">Admin Dashboard</h1>
        <button
          onClick={handleLogout}
          className="bg-red-600 hover:bg-red-700 px-4 py-2 rounded"
        >
          Logout
        </button>
      </nav>

      <div className="p-6">
        <p>Welcome, Admin</p>

        <div className="mt-6 p-6 bg-white rounded-lg shadow-md border-2 border-dashed border-indigo-400">
          <p className="text-sm text-indigo-700 bg-indigo-50 border border-indigo-200 rounded px-3 py-2 mb-4">
            Violations are assigned automatically and the generated ID is
            stamped on each image.
          </p>

          <label className="flex flex-col items-center justify-center cursor-pointer">
            <div className="text-center">
              <p className="text-lg font-semibold text-slate-900 mb-2">
                Upload Traffic Video
              </p>
              <p className="text-sm text-gray-600 mb-4">
                Drag and drop your video or click to browse
              </p>
              {videoFile ? (
                <p className="text-green-600 font-semibold">{videoFile.name}</p>
              ) : (
                <p className="text-gray-500">No file selected</p>
              )}
            </div>
            <input
              type="file"
              accept="video/*"
              onChange={handleVideoUpload}
              className="hidden"
            />
          </label>

          <div className="mt-4 flex justify-center">
            <button
              onClick={handleProcessVideo}
              disabled={!videoFile || processing}
              className="bg-indigo-700 hover:bg-indigo-800 disabled:opacity-50 disabled:cursor-not-allowed text-white px-5 py-2 rounded"
            >
              {processing ? "Processing video..." : "Run Violation Detection"}
            </button>
          </div>

          {error && (
            <p className="mt-3 text-center text-red-600 font-semibold">
              {error}
            </p>
          )}
        </div>

        {result && (
          <div className="mt-6 space-y-4">
            <div className="p-4 bg-white rounded-lg shadow">
              <p className="text-slate-900 font-semibold text-lg">
                Total Violations: {result.summary?.totalViolations ?? 0}
              </p>
              <p className="text-sm text-green-700 mt-1">
                Auto-assigned: {result.summary?.autoAssignedCount ?? 0}
              </p>
              <p className="text-sm text-amber-700 mt-1">
                Unassigned: {result.summary?.unassignedCount ?? 0}
              </p>
            </div>

            {result.autoAssignedSummary &&
              Object.keys(result.autoAssignedSummary).length > 0 && (
                <div className="p-4 bg-white rounded-lg shadow">
                  <p className="font-semibold text-slate-900 mb-2">
                    Assigned Users Summary
                  </p>
                  <ul className="space-y-2">
                    {Object.entries(result.autoAssignedSummary).map(
                      ([username, stats]) => (
                        <li key={username} className="text-sm text-slate-700">
                          <span className="font-semibold">{username}</span>:{" "}
                          {stats.total} total ({stats.redlight} red-light,{" "}
                          {stats.helmet} helmet)
                        </li>
                      ),
                    )}
                  </ul>
                </div>
              )}

            {(result.unassignedEvidence || []).length > 0 && (
              <div className="p-4 rounded-lg shadow border border-amber-200 bg-amber-50">
                <p className="font-semibold text-amber-800 mb-2">
                  Unassigned Evidence
                </p>
                <ul className="space-y-2 text-sm text-amber-900">
                  {result.unassignedEvidence.slice(0, 8).map((item, idx) => (
                    <li key={`unassigned-${idx}`}>
                      {item.type} - {item.detectedPlate || "No plate"} (
                      {item.reason})
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="grid md:grid-cols-2 gap-4">
              <div className="p-4 bg-white rounded-lg shadow">
                <p className="font-semibold text-red-700">
                  Red-Light Violations: {result.redlight?.count ?? 0}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Click any photo to open full size.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {(result.redlight?.evidence || [])
                    .slice(0, 6)
                    .map((imgUrl, idx) => (
                      <a
                        key={`red-${idx}`}
                        href={`http://localhost:5000${imgUrl}`}
                        target="_blank"
                        rel="noreferrer"
                        className="block"
                      >
                        <img
                          src={`http://localhost:5000${imgUrl}`}
                          alt={`Red light evidence ${idx + 1}`}
                          className="w-full h-28 object-cover rounded border cursor-pointer hover:opacity-90"
                        />
                      </a>
                    ))}
                </div>
              </div>

              <div className="p-4 bg-white rounded-lg shadow">
                <p className="font-semibold text-amber-700">
                  Helmet Violations: {result.helmet?.count ?? 0}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Click any photo to open full size.
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {(result.helmet?.evidence || [])
                    .slice(0, 6)
                    .map((imgUrl, idx) => (
                      <a
                        key={`helmet-${idx}`}
                        href={`http://localhost:5000${imgUrl}`}
                        target="_blank"
                        rel="noreferrer"
                        className="block"
                      >
                        <img
                          src={`http://localhost:5000${imgUrl}`}
                          alt={`Helmet evidence ${idx + 1}`}
                          className="w-full h-28 object-cover rounded border cursor-pointer hover:opacity-90"
                        />
                      </a>
                    ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
