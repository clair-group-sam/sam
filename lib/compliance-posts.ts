/** 14/12 (Guillaume) · the compliance (CMM and deputy, compliance staff, super admin) may start, move or finish any task of a
 *  project, even one that is not theirs. Roles are given as the base posts (lib/session basePost). */
export const COMPLIANCE_POSTS = ["SUPERADMIN", "CMM", "COMPLIANCE", "CMS"];
export const isCompliancePost = (bases: string[]) => bases.some((r) => COMPLIANCE_POSTS.includes(r));
