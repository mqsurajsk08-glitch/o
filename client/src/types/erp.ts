export interface ModulePermission {
  can_view: number;
  can_create: number;
  can_edit: number;
  can_approve: number;
  can_export: number;
  can_delete: number;
}

export interface AuthUser {
  id: number;
  companyId: number;
  companyName?: string;
  branchId: number | null;
  departmentId: number | null;
  roleId: number;
  roleCode: string;
  roleName: string;
  employeeCode: string | null;
  fullName: string;
  email: string;
  mfaEnabled?: boolean;
  permissions: Record<string, ModulePermission>;
}

export interface OrgMeta {
  company: { id: number; code: string; name: string; gstin: string; pan: string; address: string; currency: string };
  branches: Array<{ id: number; code: string; name: string; city: string; state: string }>;
  businessUnits: Array<{ id: number; code: string; name: string; description: string }>;
  departments: Array<{ id: number; branch_id: number; code: string; name: string }>;
}

export type PermissionAction = 'view' | 'create' | 'edit' | 'approve' | 'export' | 'delete';
