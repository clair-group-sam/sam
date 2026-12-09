import { ActionsPage, type ActionsSp } from "@/components/ActionsPage";

/** 09/12 · Home › Actions: every action of the scope, grouped by category (compliance, safety, committees, other). */
export default async function Actions({ searchParams }: { searchParams: Promise<ActionsSp> }) {
  return <ActionsPage searchParams={searchParams} scope="all" base="/home/actions" />;
}
