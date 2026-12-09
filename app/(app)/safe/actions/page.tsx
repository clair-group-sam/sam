import { ActionsPage, type ActionsSp } from "@/components/ActionsPage";

/** Safety › Actions: the actions of safety (reports, investigations, hazards, RA / MOC, committees, promotion). */
export default async function Actions({ searchParams }: { searchParams: Promise<ActionsSp> }) {
  return <ActionsPage searchParams={searchParams} scope="safety" base="/safe/actions" />;
}
