export const relationshipChoices = [
  { value: "child_of", label: "Child of", newPersonLabel: "Child of the selected person" },
  { value: "parent_of", label: "Parent of", newPersonLabel: "Parent of the selected person" },
  { value: "adoptive_parent_of", label: "Adoptive parent of", newPersonLabel: "Adoptive parent of the selected person" },
  { value: "step_parent_of", label: "Step-parent of", newPersonLabel: "Step-parent of the selected person" },
  { value: "spouse", label: "Spouse of", newPersonLabel: "Spouse of the selected person" },
  { value: "partner", label: "Partner of", newPersonLabel: "Partner of the selected person" },
  { value: "sibling", label: "Sibling of", newPersonLabel: "Sibling of the selected person" },
] as const;

export function relationshipChoiceForStoredType(type: string): string {
  if (type === "biological_parent") return "parent_of";
  if (type === "adoptive_parent") return "adoptive_parent_of";
  if (type === "step_parent") return "step_parent_of";
  return type;
}

export function relationshipParticipantLabels(choice: string): [string, string] {
  if (choice === "child_of") return ["Child", "Parent"];
  if (choice === "parent_of") return ["Parent", "Child"];
  if (choice === "adoptive_parent_of") return ["Adoptive parent", "Child"];
  if (choice === "step_parent_of") return ["Step-parent", "Child"];
  return ["Person", "Related person"];
}

export function relationshipPayload(choice: string, firstPersonId: string, secondPersonId: string) {
  if (choice === "child_of") {
    return { fromPersonId: secondPersonId, toPersonId: firstPersonId, relationshipType: "biological_parent" };
  }
  if (choice === "parent_of") {
    return { fromPersonId: firstPersonId, toPersonId: secondPersonId, relationshipType: "biological_parent" };
  }
  if (choice === "adoptive_parent_of") {
    return { fromPersonId: firstPersonId, toPersonId: secondPersonId, relationshipType: "adoptive_parent" };
  }
  if (choice === "step_parent_of") {
    return { fromPersonId: firstPersonId, toPersonId: secondPersonId, relationshipType: "step_parent" };
  }
  return { fromPersonId: firstPersonId, toPersonId: secondPersonId, relationshipType: choice };
}
