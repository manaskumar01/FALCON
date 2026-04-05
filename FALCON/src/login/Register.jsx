import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { register } from "../auth";

export default function Register() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [violationId, setViolationId] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleRegister = async () => {
    if (!username || !password || !confirmPassword || !violationId) {
      setError("All fields are required");
      return;
    }
    if (password !== confirmPassword) {
      setError("Passwords do not match");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters");
      return;
    }

    const parsedViolationId = Number.parseInt(violationId, 10);
    if (!Number.isInteger(parsedViolationId) || parsedViolationId <= 0) {
      setError("Enter a valid violation ID");
      return;
    }

    setLoading(true);
    const { success, error: serverError } = await register(
      username,
      password,
      parsedViolationId,
    );
    setLoading(false);

    if (success) {
      alert("Registration successful! Please login.");
      navigate("/");
    } else {
      setError(serverError || "Registration failed");
    }
  };

  return (
    <div className="min-h-screen flex justify-center items-center bg-linear-to-br from-purple-900 via-indigo-800 to-blue-900 border-8 border-white">
      <div className="w-96 p-8 bg-white rounded-lg shadow-lg flex flex-col items-center">
        <h2 className="mb-5 text-slate-900 text-2xl font-bold">Register</h2>

        <input
          className="w-full p-2.5 mb-3 rounded border border-gray-300 outline-none disabled:opacity-50"
          placeholder="Username"
          value={username}
          onChange={(e) => {
            setUsername(e.target.value);
            setError("");
          }}
          disabled={loading}
        />

        <input
          type="password"
          className="w-full p-2.5 mb-3 rounded border border-gray-300 outline-none disabled:opacity-50"
          placeholder="Password"
          value={password}
          onChange={(e) => {
            setPassword(e.target.value);
            setError("");
          }}
          disabled={loading}
        />

        <input
          className="w-full p-2.5 mb-3 rounded border border-gray-300 outline-none disabled:opacity-50"
          placeholder="Violation ID (e.g. 177)"
          value={violationId}
          onChange={(e) => {
            setViolationId(e.target.value.replace(/[^0-9]/g, ""));
            setError("");
          }}
          disabled={loading}
        />

        <input
          type="password"
          className="w-full p-2.5 mb-3 rounded border border-gray-300 outline-none disabled:opacity-50"
          placeholder="Confirm Password"
          value={confirmPassword}
          onChange={(e) => {
            setConfirmPassword(e.target.value);
            setError("");
          }}
          disabled={loading}
        />

        <button
          onClick={handleRegister}
          disabled={loading}
          className="w-full p-2.5 rounded border-none bg-blue-600 text-white font-bold cursor-pointer mt-2.5 hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? "Registering..." : "Register"}
        </button>

        {error && <p className="text-red-600 mt-2.5">{error}</p>}

        <p className="mt-4 text-xs">
          Already have an account?{" "}
          <span
            className="text-blue-600 font-bold cursor-pointer hover:underline"
            onClick={() => navigate("/")}
          >
            Login here
          </span>
        </p>
      </div>
    </div>
  );
}
