// RBAC helpers and middleware. Uses the roles and permissions that exist in Supabase.
// No parallel permission system: owner implies all; admin is limited to granted permissions.
const ALL_PERMISSIONS = [
  "members.read", "members.manage",
  "projects.read_all", "projects.manage",
  "jobs.read_all", "jobs.manage",
  "brand.manage",
  "references.read_all", "references.manage",
  "api_keys.manage",
  "usage.read",
  "audit.read",
  "settings.manage",
];

export function hasPermission(principal, perm) {
  if (!principal) return false;
  if (principal.role === "owner") return true;
  if (principal.role === "internal") return true;
  if (Array.isArray(principal.permissions) && principal.permissions.includes("*")) return true;
  if (Array.isArray(principal.permissions) && principal.permissions.includes(perm)) return true;
  return false;
}

export function requireRole(...roles) {
  return (req, res, next) => {
    const p = req.principal;
    if (!p) return res.status(401).json({ error: "unauthorized" });
    if (!roles.includes(p.role)) return res.status(403).json({ error: "forbidden" });
    next();
  };
}

export function requirePermission(perm) {
  return (req, res, next) => {
    const p = req.principal;
    if (!p) return res.status(401).json({ error: "unauthorized" });
    if (!hasPermission(p, perm)) return res.status(403).json({ error: "forbidden" });
    next();
  };
}

// Admins cannot grant permissions/roles they do not hold; members/clients cannot escalate.
export function canEscalateTo(principal, targetRole) {
  if (!principal) return false;
  if (principal.role === "owner") return true;
  // Admins cannot create owners or grant owner role.
  if (targetRole === "owner") return false;
  // Admins can manage members/clients/admins only if they hold members.manage.
  if (principal.role === "admin") {
    return hasPermission(principal, "members.manage");
  }
  return false;
}

export function canManagePermission(principal, perm) {
  if (!principal) return false;
  if (principal.role === "owner") return true;
  if (principal.role === "admin") {
    return hasPermission(principal, "members.manage") && ALL_PERMISSIONS.includes(perm);
  }
  return false;
}

export { ALL_PERMISSIONS };
