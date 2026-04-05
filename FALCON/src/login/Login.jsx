import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { login } from "../auth";

export default function Login() {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleLogin = async () => {
    if (!username || !password) {
      setError("Please enter username and password");
      return;
    }
    setLoading(true);
    const { role, error: serverError } = await login(username, password);
    setLoading(false);
    if (!role) {
      setError(serverError || "Invalid Credentials");
    } else {
      navigate(role === "admin" ? "/admin" : "/user");
    }
  };

  return (
    <div className="min-h-screen flex justify-center items-center bg-linear-to-br from-purple-900 via-indigo-800 to-blue-900 border-8 border-white">
      <div className="w-96 p-8 bg-white rounded-lg shadow-lg flex flex-col items-center">
        <h2 className="mb-5 text-slate-900 text-2xl font-bold">Login</h2>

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

        <button
          onClick={handleLogin}
          disabled={loading}
          className="w-full p-2.5 rounded border-none bg-blue-600 text-white font-bold cursor-pointer mt-2.5 hover:bg-blue-700 disabled:opacity-50"
        >
          {loading ? "Logging in..." : "Login"}
        </button>

        {error && <p className="text-red-600 mt-2.5">{error}</p>}

        <p className="mt-4 text-xs">
          Don't have an account?{" "}
          <span
            className="text-blue-600 font-bold cursor-pointer hover:underline"
            onClick={() => navigate("/register")}
          >
            Register here
          </span>
        </p>
      </div>
    </div>
  );
}
