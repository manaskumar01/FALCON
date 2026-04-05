export const login = async (username, password) => {
  try {
    const response = await fetch("http://localhost:5000/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      // non-JSON response
    }

    if (response.ok && data) {
      localStorage.setItem("role", data.role);
      localStorage.setItem("username", data.username);
      window.dispatchEvent(new Event("loginSuccess"));
      return { role: data.role, error: null };
    }

    const errorMsg = (data && data.error) || `HTTP ${response.status}`;
    console.error("Login failed:", errorMsg);
    return { role: null, error: errorMsg };
  } catch (error) {
    console.error("Login error:", error);
    return { role: null, error: "Network/Server unreachable" };
  }
};

export const register = async (username, password, violationId) => {
  try {
    const response = await fetch("http://localhost:5000/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password, violationId }),
    });
    const data = await response.json().catch(() => null);

    if (response.ok && data) {
      return { success: true, error: null };
    }
    const errorMsg = (data && data.error) || `HTTP ${response.status}`;
    console.error("Registration failed:", errorMsg);
    return { success: false, error: errorMsg };
  } catch (error) {
    console.error("Registration error:", error);
    return { success: false, error: "Network/Server unreachable" };
  }
};

export const logout = () => {
  localStorage.clear();
};

export const getRole = () => localStorage.getItem("role");

export const getUsername = () => localStorage.getItem("username");
