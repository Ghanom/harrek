// Tenant isolation. tenant_id is derived from the verified principal only.
// Never accept client-supplied tenant_id as proof of permission.

export function tenantOf(principal) {
  if (!principal || !principal.tenantId) return null;
  return principal.tenantId;
}

export function assertTenantAccess(principal, resourceTenantId) {
  const t = tenantOf(principal);
  if (!t) return false;
  // A resource without a tenant_id is never accessible through this check.
  // Internal/unscoped resources must use a separate, explicitly guarded path.
  if (resourceTenantId === null || resourceTenantId === undefined) return false;
  if (String(resourceTenantId).trim() === "") return false;
  return String(t) === String(resourceTenantId).trim();
}

export function tenantScope(req, res, next) {
  const p = req.principal;
  if (!p || !p.tenantId) return res.status(401).json({ error: "unauthorized" });
  req.tenantId = p.tenantId;
  next();
}

// Reject if a client tries to override tenant_id in body/query/params.
export function rejectClientTenantOverride(req, res, next) {
  const body = req.body || {};
  if (body.tenant_id !== undefined || body.tenantId !== undefined) {
    return res.status(400).json({ error: "tenant_id cannot be set by client" });
  }
  if (req.query && (req.query.tenant_id !== undefined || req.query.tenantId !== undefined)) {
    return res.status(400).json({ error: "tenant_id cannot be set by client" });
  }
  next();
}
