import { ActionsPage, type ActionsSp } from "@/components/ActionsPage";

/** 09/12 · Compliance › Actions: the corrective actions raised from findings and audits only. */
export default async function Actions({ searchParams }: { searchParams: Promise<ActionsSp> }) {
  return <ActionsPage searchParams={searchParams} scope="compliance" base="/comp/actions" />;
}
